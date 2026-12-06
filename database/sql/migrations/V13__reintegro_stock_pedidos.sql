-- Los llamadores mantienen bloqueada la cabecera del pedido durante el reintegro.
CREATE PROCEDURE dbo.sp_pedidos_reintegrar_stock
    @pedido_id BIGINT,
    @usuario_id BIGINT,
    @motivo NVARCHAR(500),
    @devolucion_id BIGINT = NULL
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @vendido TABLE (product_id BIGINT PRIMARY KEY, quantity BIGINT NOT NULL);
    INSERT INTO @vendido
    SELECT product_id, SUM(CONVERT(BIGINT, quantity))
    FROM dbo.order_details WHERE order_id = @pedido_id GROUP BY product_id;

    DECLARE @movimientos TABLE (
        product_id BIGINT, warehouse_id BIGINT, vendido BIGINT, devuelto BIGINT,
        PRIMARY KEY (product_id, warehouse_id)
    );
    INSERT INTO @movimientos
    SELECT ai.product_id, ai.warehouse_id,
           SUM(CASE WHEN ai.action = N'remove' THEN CONVERT(BIGINT, ai.quantity) ELSE 0 END),
           SUM(CASE WHEN ai.action = N'add' THEN CONVERT(BIGINT, ai.quantity) ELSE 0 END)
    FROM dbo.audit_inventory ai
    WHERE ai.order_id = @pedido_id
      AND ((ai.action = N'remove' AND ai.reason = N'sale') OR (ai.action = N'add' AND ai.reason = N'return'))
    GROUP BY ai.product_id, ai.warehouse_id;

    IF NOT EXISTS (SELECT 1 FROM @vendido)
       OR EXISTS (
           SELECT 1 FROM @vendido v
           LEFT JOIN @movimientos m ON m.product_id = v.product_id
           GROUP BY v.product_id, v.quantity
           HAVING ISNULL(SUM(m.vendido), 0) <> v.quantity
       )
       OR EXISTS (
           SELECT 1 FROM @movimientos m LEFT JOIN @vendido v ON v.product_id = m.product_id
           WHERE v.product_id IS NULL OR m.devuelto > m.vendido
       )
        THROW 50026, '[STOCK_SIN_REGISTRO] Falta trazabilidad de la venta en la bodega original.', 1;

    DECLARE @solicitado TABLE (product_id BIGINT PRIMARY KEY, cantidad BIGINT NOT NULL);
    IF @devolucion_id IS NULL
        INSERT INTO @solicitado SELECT product_id, SUM(vendido - devuelto)
        FROM @movimientos GROUP BY product_id;
    ELSE
        INSERT INTO @solicitado SELECT producto_id, SUM(CONVERT(BIGINT, cantidad))
        FROM dbo.devolucion_detalle WHERE devolucion_id = @devolucion_id GROUP BY producto_id;

    IF EXISTS (
        SELECT 1 FROM @solicitado s LEFT JOIN @movimientos m ON m.product_id = s.product_id
        GROUP BY s.product_id, s.cantidad
        HAVING s.cantidad > ISNULL(SUM(m.vendido - m.devuelto), 0)
    )
        THROW 50036, '[DEVOLUCION_CANTIDAD_EXCEDIDA] La cantidad supera las unidades pendientes de reintegro.', 1;

    DECLARE @producto BIGINT, @bodega BIGINT, @cantidad INT, @anterior INT;
    DECLARE reintegros CURSOR LOCAL FAST_FORWARD FOR
        SELECT product_id, warehouse_id,
               CASE WHEN cantidad - previo < disponible THEN cantidad - previo ELSE disponible END
        FROM (
            SELECT m.product_id, m.warehouse_id, s.cantidad, m.vendido - m.devuelto AS disponible,
                   ISNULL(SUM(m.vendido - m.devuelto) OVER (
                       PARTITION BY m.product_id ORDER BY m.warehouse_id
                       ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING), 0) AS previo
            FROM @movimientos m JOIN @solicitado s ON s.product_id = m.product_id
        ) r
        WHERE disponible > 0 AND cantidad > previo
        ORDER BY product_id, warehouse_id;

    OPEN reintegros;
    FETCH NEXT FROM reintegros INTO @producto, @bodega, @cantidad;
    WHILE @@FETCH_STATUS = 0
    BEGIN
        SET @anterior = NULL;
        SELECT @anterior = quantity FROM dbo.stock WITH (UPDLOCK, HOLDLOCK)
        WHERE product_id = @producto AND warehouse_id = @bodega;
        IF @anterior IS NULL
            THROW 50026, '[STOCK_SIN_REGISTRO] Falta el inventario de la bodega original.', 1;

        UPDATE dbo.stock SET quantity = @anterior + @cantidad
        WHERE product_id = @producto AND warehouse_id = @bodega;

        INSERT INTO dbo.audit_inventory (warehouse_id, product_id, action, reason, old_quantity,
                                         new_quantity, changed_by, created_at, order_id, quantity, nota)
        VALUES (@bodega, @producto, N'add', N'return', @anterior, @anterior + @cantidad,
                @usuario_id, SYSDATETIME(), @pedido_id, @cantidad, @motivo);

        FETCH NEXT FROM reintegros INTO @producto, @bodega, @cantidad;
    END
    CLOSE reintegros;
    DEALLOCATE reintegros;
END;
GO

CREATE OR ALTER PROCEDURE dbo.sp_pedidos_cancelar
    @pedido_id  BIGINT,
    @usuario_id BIGINT,
    @motivo     NVARCHAR(500) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @estado_actual NVARCHAR(25), @propietario BIGINT;

    BEGIN TRY
        BEGIN TRY
            EXEC sys.sp_set_session_context @key = N'ludikard_usuario_pedido', @value = @usuario_id;
        END TRY
        BEGIN CATCH
        END CATCH

        BEGIN TRANSACTION;

        SELECT @estado_actual = o.status, @propietario = o.user_id
        FROM dbo.[order] o WITH (UPDLOCK, HOLDLOCK)
        WHERE o.id = @pedido_id;

        IF @estado_actual IS NULL
            THROW 50007, '[NO_ENCONTRADO] El pedido no existe.', 1;

        IF @propietario <> @usuario_id
           AND NOT EXISTS (SELECT 1 FROM dbo.users WHERE id = @usuario_id AND role = N'admin' AND is_active = 1)
            THROW 50027, '[USUARIO_NO_AUTORIZADO] El pedido pertenece a otro cliente.', 1;

        IF @estado_actual IN (N'cancelled', N'refunded')
            THROW 50005, '[CANCELACION_YA_APLICADA] El pedido ya fue cancelado y las existencias ya fueron reintegradas.', 1;

        IF NOT EXISTS (SELECT 1 FROM dbo.order_status_transitions
                       WHERE from_status = @estado_actual AND to_status = N'cancelled')
            THROW 50004, '[CANCELACION_INVALIDA] El estado actual del pedido no permite cancelarlo.', 1;

        SET @motivo = COALESCE(NULLIF(@motivo, N''), CONCAT(N'Cancelación del pedido ', @pedido_id));
        EXEC dbo.sp_pedidos_reintegrar_stock @pedido_id, @usuario_id, @motivo;

        UPDATE dbo.[order] SET status = N'cancelled', updated_at = SYSDATETIME() WHERE id = @pedido_id;

        INSERT INTO dbo.order_status_history (order_id, status, date, changed_by)
        VALUES (@pedido_id, N'cancelled', SYSDATETIME(), @usuario_id);

        UPDATE dbo.payment SET status = N'refunded', updated_at = SYSDATETIME() WHERE order_id = @pedido_id AND status = N'approved';

        UPDATE dbo.shipping SET status = N'failed', updated_at = SYSDATETIME() WHERE order_id = @pedido_id;

        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END
GO

CREATE OR ALTER PROCEDURE dbo.sp_pedidos_cambiar_estado
    @pedido_id  BIGINT,
    @estado    NVARCHAR(25),
    @usuario_id BIGINT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @estado_actual NVARCHAR(25);

    BEGIN TRY
        BEGIN TRY
            EXEC sys.sp_set_session_context @key = N'ludikard_usuario_pedido', @value = @usuario_id;
        END TRY
        BEGIN CATCH
        END CATCH

        BEGIN TRANSACTION;

        SELECT @estado_actual = o.status
        FROM dbo.[order] o WITH (UPDLOCK, HOLDLOCK)
        WHERE o.id = @pedido_id;

        IF @estado_actual IS NULL
            THROW 50007, '[NO_ENCONTRADO] El pedido no existe.', 1;

        IF @estado NOT IN (N'pending', N'confirmed', N'processing', N'shipped', N'delivered',
                           N'completed', N'cancelled', N'refunded')
            THROW 50003, '[TRANSICION_INVALIDA] El estado solicitado no es válido.', 1;

        IF @estado = @estado_actual
            THROW 50003, '[TRANSICION_INVALIDA] El pedido ya se encuentra en ese estado.', 1;

        IF NOT EXISTS (SELECT 1 FROM dbo.order_status_transitions
                       WHERE from_status = @estado_actual AND to_status = @estado)
            THROW 50003, '[TRANSICION_INVALIDA] La transición de estado solicitada no está permitida.', 1;

        IF @estado = N'cancelled'
        BEGIN
            EXEC dbo.sp_pedidos_cancelar @pedido_id, @usuario_id;
            COMMIT TRANSACTION;
            RETURN;
        END;

        UPDATE dbo.[order] SET status = @estado, updated_at = SYSDATETIME() WHERE id = @pedido_id;

        INSERT INTO dbo.order_status_history (order_id, status, date, changed_by)
        VALUES (@pedido_id, @estado, SYSDATETIME(), @usuario_id);

        IF @estado IN (N'shipped', N'delivered', N'completed')
            UPDATE dbo.shipping
            SET status  = CASE WHEN @estado = N'shipped' THEN N'shipped' ELSE N'delivered' END,
                updated_at = SYSDATETIME()
            WHERE order_id = @pedido_id;

        IF @estado = N'refunded'
        BEGIN
            DECLARE @motivo NVARCHAR(500) = CONCAT(N'Devolución del pedido ', @pedido_id);
            EXEC dbo.sp_pedidos_reintegrar_stock @pedido_id, @usuario_id, @motivo;
            UPDATE dbo.payment  SET status = N'refunded', updated_at = SYSDATETIME() WHERE order_id = @pedido_id AND status = N'approved';
            UPDATE dbo.shipping SET status = N'returned', updated_at = SYSDATETIME() WHERE order_id = @pedido_id;
        END

        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END
GO

CREATE OR ALTER PROCEDURE dbo.sp_devoluciones_resolver
    @devolucion_id BIGINT,
    @estado        NVARCHAR(20),
    @usuario_id    BIGINT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @pedido_id BIGINT, @estado_actual VARCHAR(20), @pedido_estado VARCHAR(25);

    BEGIN TRY
        BEGIN TRANSACTION;

        SELECT @pedido_id = d.pedido_id, @estado_actual = d.estado
        FROM dbo.devolucion d WITH (UPDLOCK, HOLDLOCK)
        WHERE d.id = @devolucion_id;

        IF @pedido_id IS NULL
            THROW 50007, '[NO_ENCONTRADO] La devolución no existe.', 1;

        IF @estado NOT IN (N'aprobada', N'rechazada', N'completada')
            THROW 50038, '[DEVOLUCION_ESTADO_INVALIDO] La resolución debe ser "aprobada", "rechazada" o "completada".', 1;

        IF @estado_actual <> N'solicitada'
            THROW 50037, '[DEVOLUCION_YA_RESUELTA] La devolución ya fue resuelta.', 1;

        IF @estado IN (N'aprobada', N'completada')
        BEGIN
            SELECT @pedido_estado = status FROM dbo.[order] WITH (UPDLOCK, HOLDLOCK) WHERE id = @pedido_id;
            IF @pedido_estado NOT IN (N'delivered', N'completed')
                THROW 50034, '[DEVOLUCION_PEDIDO_INVALIDO] El pedido ya no admite devoluciones.', 1;

            DECLARE @motivo NVARCHAR(500) = CONCAT(N'Devolución ', @devolucion_id, N' del pedido ', @pedido_id);
            EXEC dbo.sp_pedidos_reintegrar_stock @pedido_id, @usuario_id, @motivo, @devolucion_id;

            -- Una devolución parcial conserva el estado del pago. El reembolso
            -- total del pedido pasa por sp_pedidos_cambiar_estado.
        END;

        UPDATE dbo.devolucion
        SET estado = @estado,
            fecha_resolucion = SYSDATETIME(),
            resuelto_por = @usuario_id
        WHERE id = @devolucion_id;

        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END
GO
GRANT EXECUTE ON OBJECT::dbo.sp_pedidos_cancelar TO LudikardAppRole;
GRANT EXECUTE ON OBJECT::dbo.sp_pedidos_cambiar_estado TO LudikardAppRole;
GRANT EXECUTE ON OBJECT::dbo.sp_devoluciones_resolver TO LudikardAppRole;
GO
