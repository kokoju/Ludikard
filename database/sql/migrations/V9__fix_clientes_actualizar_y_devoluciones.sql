/* =====================================================================
   Ludikard · V9 · Corrección del contrato de procedimientos
   ---------------------------------------------------------------------
   Motivación (ver `database/AUDITORIA_CONTRATO.md`, hallazgos H2 y H8):

   1. H2 · `sp_clientes_actualizar` estaba roto por una colisión de
      nombres. La base usa la collation `SQL_Latin1_General_CP1_CI_AS`,
      que NO distingue mayúsculas de minúsculas, así que
      `sp_Clientes_Actualizar` (alias creado al final de V4) y
      `sp_clientes_actualizar` (procedimiento canónico) son **el mismo
      objeto**. Como el alias se compila después, `CREATE OR ALTER` lo
      reemplazó y el cuerpo que quedó fue `EXEC dbo.sp_clientes_actualizar`,
      es decir, el procedimiento se llama a sí mismo. En runtime eso
      produce el error 217 ("Maximum stored procedure ... nesting level
      exceeded") y `PUT /clientes/{id}` respondía 500.

      Con esta migración se elimina el alias que colisiona y se restaura
      el cuerpo canónico. El alias `sp_Clientes_Actualizar` deja de
      existir como objeto propio: bajo la collation `CI_AS` es imposible
      que conviva con el procedimiento canónico.

   2. H8 · `sp_pedidos_cambiar_estado` marcaba el pago como `refunded` y
      el envío como `returned`, pero **no reintegraba las existencias**:
      tras una devolución el stock quedaba descontado y no había ningún
      movimiento de inventario que lo reflejara. Ahora la transición a
      `refunded` reintegra el stock una sola vez y registra el movimiento
      `add`/`return`, con el mismo patrón y las mismas protecciones que
      usa `sp_pedidos_cancelar`.

   La firma de `sp_pedidos_cambiar_estado` NO cambia: el backend ya la
   invoca con `@pedido_id, @estado, @usuario_id`.
   ===================================================================== */

SET NOCOUNT ON;

/* ---------------------------------------------------------------------
   1. Eliminar el alias que colisiona con el procedimiento canónico.
   Con la collation `CI_AS`, este `DROP` elimina también el objeto
   `sp_clientes_actualizar`, que es el que queda corrupto.
   --------------------------------------------------------------------- */
DROP PROCEDURE IF EXISTS dbo.sp_Clientes_Actualizar;
GO

/* ---------------------------------------------------------------------
   2. Restaurar el procedimiento canónico de actualización de clientes.
   --------------------------------------------------------------------- */
CREATE OR ALTER PROCEDURE dbo.sp_clientes_actualizar
    @cliente_id   BIGINT,
    @first_name   NVARCHAR(100) = NULL,
    @last_name    NVARCHAR(100) = NULL,
    @phone_number NVARCHAR(20)  = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    BEGIN TRY
        BEGIN TRANSACTION;

        IF NOT EXISTS (SELECT 1 FROM dbo.users WHERE id = @cliente_id AND role = N'client')
            THROW 50007, '[NO_ENCONTRADO] El cliente no existe.', 1;

        UPDATE dbo.users
        SET first_name   = COALESCE(@first_name, first_name),
            last_name    = COALESCE(@last_name, last_name),
            phone_number = CASE WHEN @phone_number IS NULL THEN phone_number ELSE @phone_number END
        WHERE id = @cliente_id;

        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END
GO

/* ---------------------------------------------------------------------
   3. `sp_pedidos_cambiar_estado` reintegra existencias al devolvever.
   --------------------------------------------------------------------- */
CREATE OR ALTER PROCEDURE dbo.sp_pedidos_cambiar_estado
    @pedido_id  BIGINT,
    @estado    NVARCHAR(25),
    @usuario_id BIGINT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @estado_actual NVARCHAR(25), @bodega_id BIGINT;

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
            -- Reintegro de existencias por devolución: una sola vez por producto
            -- y pedido. El movimiento queda registrado en `audit_inventory` con
            -- la acción `add` y el motivo `return`, igual que en la cancelación.
            SELECT TOP (1) @bodega_id = w.id
            FROM dbo.warehouses w
            WHERE w.is_active = 1
            ORDER BY w.id;

            IF @bodega_id IS NOT NULL
            BEGIN
                DECLARE @devoluciones TABLE (product_id BIGINT PRIMARY KEY, quantity INT, old_quantity INT);

                SELECT od.product_id,
                       SUM(od.quantity) AS quantity,
                       ISNULL(st.quantity, 0) AS old_quantity
                INTO #detalle_devolucion
                FROM dbo.order_details od
                LEFT JOIN dbo.stock st ON st.product_id = od.product_id AND st.warehouse_id = @bodega_id
                WHERE od.order_id = @pedido_id
                GROUP BY od.product_id, st.quantity;

                INSERT INTO @devoluciones (product_id, quantity, old_quantity)
                SELECT d.product_id, d.quantity, d.old_quantity
                FROM #detalle_devolucion d
                WHERE NOT EXISTS (
                    SELECT 1 FROM dbo.audit_inventory ai
                    WHERE ai.order_id = @pedido_id
                      AND ai.product_id = d.product_id
                      AND ai.action = N'add'
                      AND ai.reason = N'return'
                );

                IF EXISTS (SELECT 1 FROM @devoluciones)
                BEGIN
                    UPDATE st
                    SET st.quantity = ISNULL(st.quantity, 0) + d.quantity
                    FROM dbo.stock st
                    JOIN @devoluciones d ON d.product_id = st.product_id
                    WHERE st.warehouse_id = @bodega_id;

                    INSERT INTO dbo.audit_inventory (warehouse_id, product_id, action, reason, old_quantity, new_quantity,
                                                     changed_by, created_at, order_id, quantity, nota)
                    SELECT @bodega_id, d.product_id, N'add', N'return', d.old_quantity, d.old_quantity + d.quantity,
                           @usuario_id, SYSDATETIME(), @pedido_id, d.quantity,
                           CONCAT('Devolución del pedido ', @pedido_id)
                    FROM @devoluciones d;
                END
            END

            UPDATE dbo.payment  SET status = N'refunded', updated_at = SYSDATETIME() WHERE order_id = @pedido_id;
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

PRINT 'Ludikard V9: contrato de procedimientos corregido (clientes_actualizar y devoluciones).';
GO
