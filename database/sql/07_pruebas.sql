-- ===== Pruebas de aceptación SQL =====
/* =====================================================================
   Ludikard · 07 · Pruebas de aceptación de la capa de datos
   ---------------------------------------------------------------------
   Ejecutar sin una transacción externa: las fases negativas llaman a
   procedimientos con SET XACT_ABORT ON que pueden revertirla y eliminar
   las tablas temporales de trabajo de la prueba.

   14 casos de prueba con veredicto PASS/FAIL. Cada caso es independiente
   y deja la base en el mismo estado en que la encontró:

   · Las fases positivas se ejecutan dentro de una transacción que se
     revierte al terminar, de modo que no quedan pedidos, carritos ni
     reseñas de prueba.
   · Las fases negativas (las que deben fallar con un código de error
     concreto) se ejecutan FUERA de toda transacción, porque los
     procedimientos usan XACT_ABORT ON y un error invalidaría la
     transacción externa.
   · Los carritos creados fuera de una transacción se eliminan al final.

   Si algún caso falla, la migración termina con error para que no se
   despliegue una base que incumple el contrato de negocio.
   ===================================================================== */

SET NOCOUNT ON;
GO

/* ---------------------------------------------------------------------
   Tablas de trabajo de la sesión.
   --------------------------------------------------------------------- */
CREATE TABLE #tmp_resultados (
    orden     INT IDENTITY(1,1) PRIMARY KEY,
    prueba    NVARCHAR(120) NOT NULL,
    veredicto CHAR(4) NOT NULL,
    detalle   NVARCHAR(400) NULL
);

CREATE TABLE #tmp_carritos_previos (user_id BIGINT PRIMARY KEY);

CREATE TABLE #tmp_carrito (
    id              BIGINT,
    user_id         BIGINT,
    coupon_code     NVARCHAR(50),
    valid_until     DATETIME2(7),
    items           NVARCHAR(MAX),
    subtotal        BIGINT,
    discount_amount BIGINT,
    shipping_cost   BIGINT,
    total           BIGINT,
    numero_lineas   INT
);

CREATE TABLE #tmp_credenciales (
    usuario_id    BIGINT,
    role          VARCHAR(10),
    is_active     BIT,
    password_hash VARCHAR(100)
);

CREATE TABLE #tmp_pendientes (
    id              BIGINT,
    user_id         BIGINT,
    usuario_nombre  NVARCHAR(30),
    email           NVARCHAR(255),
    product_id      BIGINT,
    producto_nombre NVARCHAR(255),
    canal_preferido NVARCHAR(20),
    correo          NVARCHAR(255),
    telefono        NVARCHAR(20),
    estado          NVARCHAR(20),
    fecha_registro  DATETIME2(7)
);

CREATE TABLE #tmp_resenas (
    id         BIGINT,
    product_id BIGINT,
    user_id    BIGINT,
    user_name  NVARCHAR(30),
    score      SMALLINT,
    content    NVARCHAR(500),
    created_at DATETIME2(7),
    updated_at DATETIME2(7),
    compra_verificada BIT
);

CREATE TABLE #tmp_conteo (
    reporte NVARCHAR(60) NOT NULL,
    filas   INT NOT NULL
);

INSERT INTO #tmp_carritos_previos (user_id) SELECT user_id FROM dbo.shopping_cart;
GO

/* =====================================================================
   T01 · Usuarios: registro, validación de credenciales y duplicados
   ===================================================================== */
DECLARE @usuario_id BIGINT = NULL;
DECLARE @hash VARCHAR(100) = '$2b$10$q7DdbooKmxJ9MLYILsmS/uGMCxEXFRequ/tfaI4rwrQIbtL8n413e';
DECLARE @ok BIT = 0, @neg_ok BIT = 0;
DECLARE @detalle NVARCHAR(400) = N'';
DECLARE @veredicto CHAR(4) = 'FAIL';

BEGIN TRY
    BEGIN TRANSACTION;

    EXEC dbo.sp_usuarios_registrar
         @username      = N'qa_prueba_v8',
         @first_name    = N'QA',
         @last_name     = N'Prueba',
         @email         = N'qa_prueba_v8@ludikard.cr',
         @password_hash = @hash,
         @role          = N'client',
         @usuario_id    = @usuario_id OUTPUT;

    IF @usuario_id IS NULL
        THROW 50006, N'[PRUEBA] El procedimiento no devolvió el identificador del usuario.', 1;

    IF NOT EXISTS (SELECT 1 FROM dbo.users
                   WHERE id = @usuario_id AND email = N'qa_prueba_v8@ludikard.cr' AND role = N'client')
        THROW 50006, N'[PRUEBA] El usuario no quedó registrado con los datos esperados.', 1;

    INSERT INTO #tmp_credenciales (usuario_id, role, is_active, password_hash)
    EXEC dbo.sp_ValidarCredencialesUsuario @email = N'qa_prueba_v8@ludikard.cr', @password_hash = @hash;

    IF NOT EXISTS (SELECT 1 FROM #tmp_credenciales
                   WHERE usuario_id = @usuario_id AND role = N'client' AND is_active = 1)
        THROW 50006, N'[PRUEBA] La validación de credenciales no devolvió el usuario esperado.', 1;

    ROLLBACK TRANSACTION;
    SET @ok = 1;
    SET @detalle = CONCAT(N'Usuario ', @usuario_id, N' registrado y credenciales validadas.');
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
    SET @ok = 0;
    SET @detalle = ERROR_MESSAGE();
END CATCH;

-- Fase negativa: el correo duplicado debe rechazarse con el código 50008.
BEGIN TRY
    EXEC dbo.sp_usuarios_registrar
         @username      = N'qa_prueba_v8_dup',
         @first_name    = N'QA',
         @last_name     = N'Prueba',
         @email         = N'admin@ludikard.cr',
         @password_hash = @hash,
         @role          = N'client',
         @usuario_id    = @usuario_id OUTPUT;
END TRY
BEGIN CATCH
    IF ERROR_NUMBER() = 50008
        SET @neg_ok = 1;
    ELSE
        SET @detalle = CONCAT(@detalle, N' | Duplicado: ', ERROR_MESSAGE());
END CATCH;

IF @ok = 1 AND @neg_ok = 1
BEGIN
    SET @veredicto = 'PASS';
    SET @detalle = CASE WHEN @detalle = N''
                        THEN N'Usuario registrado, credenciales validadas y duplicado rechazado con 50008.'
                        ELSE @detalle END;
END
ELSE
BEGIN
    SET @veredicto = 'FAIL';
    SET @detalle = CASE WHEN @detalle = N''
                        THEN N'El correo duplicado no fue rechazado con el código 50008.'
                        ELSE @detalle END;
END

INSERT INTO #tmp_resultados (prueba, veredicto, detalle)
VALUES (N'T01 · Registro de usuario y validación de credenciales', @veredicto, @detalle);

PRINT CONCAT(N'[', @veredicto, N'] T01 · Registro de usuario y validación de credenciales');
GO

/* =====================================================================
   T02 · Carrito: líneas, cupón vigente y regla de descuentos
   ===================================================================== */
DECLARE @carrito_id BIGINT = NULL;
DECLARE @items NVARCHAR(MAX), @subtotal BIGINT, @descuento BIGINT, @envio BIGINT, @total BIGINT, @lineas INT;
DECLARE @producto_catan BIGINT, @producto_pandemic BIGINT;
DECLARE @ok BIT = 0;
DECLARE @detalle NVARCHAR(400) = N'';
DECLARE @veredicto CHAR(4) = 'FAIL';

BEGIN TRY
    BEGIN TRANSACTION;

    SELECT @producto_catan = id FROM dbo.products WHERE name = N'Catan: El juego';
    SELECT @producto_pandemic = id FROM dbo.products WHERE name = N'Pandemic';

    IF @producto_catan IS NULL OR @producto_pandemic IS NULL
        THROW 50006, N'[PRUEBA] Los productos de referencia del carrito no existen en la semilla.', 1;

    EXEC dbo.sp_carrito_agregar @usuario_id = 2, @producto_id = @producto_catan, @cantidad = 2, @carrito_id = @carrito_id OUTPUT;
    EXEC dbo.sp_carrito_agregar @usuario_id = 2, @producto_id = @producto_pandemic, @cantidad = 1, @carrito_id = @carrito_id OUTPUT;
    EXEC dbo.sp_carrito_aplicar_cupon @usuario_id = 2, @codigo = N'BIENVENIDA10';

    DELETE FROM #tmp_carrito;
    INSERT INTO #tmp_carrito (id, user_id, coupon_code, valid_until, items, subtotal,
                              discount_amount, shipping_cost, total, numero_lineas)
    EXEC dbo.sp_carrito_obtener @usuario_id = 2;

    SELECT @items = items, @subtotal = subtotal, @descuento = discount_amount,
           @envio = shipping_cost, @total = total, @lineas = numero_lineas
    FROM #tmp_carrito;

    IF @lineas <> 2
        THROW 50006, N'[PRUEBA] El carrito no contiene las dos líneas esperadas.', 1;

    IF @subtotal IS NULL OR @subtotal <= 0 OR @descuento IS NULL OR @descuento <= 0
        THROW 50006, N'[PRUEBA] El carrito no calculó el subtotal ni el descuento.', 1;

    IF @total <> @subtotal - @descuento + @envio
        THROW 50006, N'[PRUEBA] El total del carrito no cuadra con subtotal, descuento y envío.', 1;

    IF NOT EXISTS (SELECT 1 FROM #tmp_carrito WHERE coupon_code = N'BIENVENIDA10')
        THROW 50006, N'[PRUEBA] El cupón no quedó aplicado al carrito.', 1;

    -- Regla de combinación: por línea se aplica el mayor entre el descuento
    -- del producto y la promoción vigente de su categoría; el cupón no se
    -- acumula sobre líneas que ya tienen promoción de categoría.
    IF EXISTS (
        SELECT 1
        FROM OPENJSON(@items) WITH (
                product_id    BIGINT '$.product_id',
                quantity      INT    '$.quantity',
                current_price INT    '$.current_price',
                subtotal      BIGINT '$.subtotal') j
        JOIN dbo.products p ON p.id = j.product_id
        CROSS APPLY (
            SELECT ISNULL(MAX(pr.discount), 0) AS dcat
            FROM dbo.product_categories pc
            JOIN dbo.promotions pr ON pr.category_id = pc.category_id
                                    AND pr.is_active = 1
                                    AND pr.start_date <= SYSDATETIME()
                                    AND pr.end_date   >= SYSDATETIME()
            WHERE pc.product_id = p.id
        ) ca
        WHERE j.subtotal <> CAST(j.current_price * j.quantity AS BIGINT)
                          - CAST(ROUND(j.current_price * j.quantity *
                              (CASE WHEN ca.dcat > p.discount THEN ca.dcat ELSE p.discount END), 0) AS BIGINT)
    )
        THROW 50006, N'[PRUEBA] El descuento por línea no aplica la regla del mayor entre producto y categoría.', 1;

    ROLLBACK TRANSACTION;
    SET @ok = 1;
    SET @detalle = CONCAT(N'Carrito con ', @lineas, N' líneas: subtotal ', @subtotal,
                          N', descuento ', @descuento, N', envío ', @envio, N', total ', @total, N'.');
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
    SET @ok = 0;
    SET @detalle = ERROR_MESSAGE();
END CATCH;

IF @ok = 1
    SET @veredicto = 'PASS';

INSERT INTO #tmp_resultados (prueba, veredicto, detalle)
VALUES (N'T02 · Carrito: líneas, cupón y regla de descuentos', @veredicto, @detalle);

PRINT CONCAT(N'[', @veredicto, N'] T02 · Carrito: líneas, cupón y regla de descuentos');
GO

/* =====================================================================
   T03 · Cupones: cupón vencido y cupón inexistente
   ===================================================================== */
DECLARE @ok_vencido BIT = 0, @ok_inexistente BIT = 0;
DECLARE @detalle NVARCHAR(400) = N'';
DECLARE @veredicto CHAR(4) = 'FAIL';

BEGIN TRY
    EXEC dbo.sp_carrito_aplicar_cupon @usuario_id = 3, @codigo = N'VERANO15';
END TRY
BEGIN CATCH
    IF ERROR_NUMBER() = 50014
        SET @ok_vencido = 1;
    ELSE
        SET @detalle = CONCAT(@detalle, N' | Cupón vencido: ', ERROR_MESSAGE());
END CATCH;

BEGIN TRY
    EXEC dbo.sp_carrito_aplicar_cupon @usuario_id = 3, @codigo = N'NOEXISTE99';
END TRY
BEGIN CATCH
    IF ERROR_NUMBER() = 50013
        SET @ok_inexistente = 1;
    ELSE
        SET @detalle = CONCAT(@detalle, N' | Cupón inexistente: ', ERROR_MESSAGE());
END CATCH;

IF @ok_vencido = 1 AND @ok_inexistente = 1
BEGIN
    SET @veredicto = 'PASS';
    SET @detalle = N'El cupón vencido se rechazó con 50014 y el inexistente con 50013.';
END
ELSE IF @detalle = N''
    SET @detalle = N'Uno de los rechazos no devolvió el código de error esperado.';

INSERT INTO #tmp_resultados (prueba, veredicto, detalle)
VALUES (N'T03 · Cupones: vencido (50014) e inexistente (50013)', @veredicto, @detalle);

PRINT CONCAT(N'[', @veredicto, N'] T03 · Cupones: vencido (50014) e inexistente (50013)');
GO

/* =====================================================================
   T04 · Checkout: pedido, pago, envío, stock y auditoría de inventario
   ===================================================================== */
DECLARE @pedido_id BIGINT = NULL, @carrito_id BIGINT = NULL;
DECLARE @producto_cascadia BIGINT;
DECLARE @stock_antes INT, @stock_despues INT;
DECLARE @ok BIT = 0;
DECLARE @detalle NVARCHAR(400) = N'';
DECLARE @veredicto CHAR(4) = 'FAIL';

BEGIN TRY
    BEGIN TRANSACTION;

    SELECT @producto_cascadia = id FROM dbo.products WHERE name = N'Cascadia';
    IF @producto_cascadia IS NULL
        THROW 50006, N'[PRUEBA] El producto Cascadia no existe en la semilla.', 1;

    SELECT @stock_antes = s.quantity
    FROM dbo.stock s
    WHERE s.product_id = @producto_cascadia AND s.warehouse_id = 1;

    EXEC dbo.sp_carrito_agregar @usuario_id = 3, @producto_id = @producto_cascadia, @cantidad = 1, @carrito_id = @carrito_id OUTPUT;

    EXEC dbo.sp_pedidos_confirmar
         @usuario_id   = 3,
         @direccion_id = 2,
         @metodo_pago  = N'credit_card',
         @referencia   = N'QA-V7-T04-0001',
         @codigo_cupon = NULL,
         @pedido_id    = @pedido_id OUTPUT;

    IF @pedido_id IS NULL
        THROW 50006, N'[PRUEBA] El checkout no devolvió el identificador del pedido.', 1;

    SELECT @stock_despues = s.quantity
    FROM dbo.stock s
    WHERE s.product_id = @producto_cascadia AND s.warehouse_id = 1;

    IF @stock_despues <> @stock_antes - 1
        THROW 50006, N'[PRUEBA] El stock no se descontó correctamente.', 1;

    IF NOT EXISTS (SELECT 1 FROM dbo.audit_inventory
                   WHERE order_id = @pedido_id AND product_id = @producto_cascadia
                     AND action = N'remove' AND reason = N'sale'
                     AND old_quantity = @stock_antes AND new_quantity = @stock_despues
                     AND quantity = 1)
        THROW 50006, N'[PRUEBA] No se registró el movimiento de inventario de la venta.', 1;

    IF NOT EXISTS (SELECT 1 FROM dbo.[order] o
                   WHERE o.id = @pedido_id AND o.status = N'confirmed'
                     AND o.total_price = o.subtotal - o.discount_amount + o.shipping_cost
                     AND o.discount_amount = 0)
        THROW 50006, N'[PRUEBA] Los totales del pedido no cuadran.', 1;

    IF NOT EXISTS (SELECT 1 FROM dbo.payment p
                   WHERE p.order_id = @pedido_id
                     AND p.method = N'credit_card'
                     AND p.amount = (SELECT o.total_price FROM dbo.[order] o WHERE o.id = @pedido_id)
                     AND p.status = N'approved')
        THROW 50006, N'[PRUEBA] No se registró el pago del pedido.', 1;

    IF NOT EXISTS (SELECT 1 FROM dbo.shipping s
                   WHERE s.order_id = @pedido_id AND s.shipping_cost > 0)
        THROW 50006, N'[PRUEBA] No se registró el envío del pedido.', 1;

    IF EXISTS (SELECT 1 FROM dbo.shopping_cart_details d
               JOIN dbo.shopping_cart c ON c.id = d.shopping_cart_id
               WHERE c.user_id = 3)
        THROW 50006, N'[PRUEBA] El carrito no quedó vacío tras confirmar el pedido.', 1;

    ROLLBACK TRANSACTION;
    SET @ok = 1;
    SET @detalle = CONCAT(N'Pedido ', @pedido_id, N' confirmado; stock ', @stock_antes, N' → ', @stock_despues, N'.');
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
    SET @ok = 0;
    SET @detalle = ERROR_MESSAGE();
END CATCH;

IF @ok = 1
    SET @veredicto = 'PASS';

INSERT INTO #tmp_resultados (prueba, veredicto, detalle)
VALUES (N'T04 · Checkout: pedido, pago, envío, stock y auditoría', @veredicto, @detalle);

PRINT CONCAT(N'[', @veredicto, N'] T04 · Checkout: pedido, pago, envío, stock y auditoría');
GO

/* =====================================================================
   T05 · Cancelación: reintegro de existencias una sola vez
   ===================================================================== */
DECLARE @pedido_id BIGINT = NULL, @carrito_id BIGINT = NULL;
DECLARE @producto_cascadia BIGINT;
DECLARE @stock_antes INT, @stock_final INT;
DECLARE @ok BIT = 0, @neg_ok BIT = 0;
DECLARE @detalle NVARCHAR(400) = N'';
DECLARE @veredicto CHAR(4) = 'FAIL';
DECLARE @pedido_cancelado BIGINT, @dueno BIGINT;

BEGIN TRY
    BEGIN TRANSACTION;

    SELECT @producto_cascadia = id FROM dbo.products WHERE name = N'Cascadia';
    IF @producto_cascadia IS NULL
        THROW 50006, N'[PRUEBA] El producto Cascadia no existe en la semilla.', 1;

    SELECT @stock_antes = s.quantity
    FROM dbo.stock s
    WHERE s.product_id = @producto_cascadia AND s.warehouse_id = 1;

    EXEC dbo.sp_carrito_agregar @usuario_id = 4, @producto_id = @producto_cascadia, @cantidad = 2, @carrito_id = @carrito_id OUTPUT;

    EXEC dbo.sp_pedidos_confirmar
         @usuario_id   = 4,
         @direccion_id = 3,
         @metodo_pago  = N'paypal',
         @referencia   = N'QA-V7-T05-0001',
         @codigo_cupon = NULL,
         @pedido_id    = @pedido_id OUTPUT;

    EXEC dbo.sp_pedidos_cancelar @pedido_id = @pedido_id, @usuario_id = 4, @motivo = N'Prueba de aceptación V7';

    SELECT @stock_final = s.quantity
    FROM dbo.stock s
    WHERE s.product_id = @producto_cascadia AND s.warehouse_id = 1;

    IF @stock_final <> @stock_antes
        THROW 50006, N'[PRUEBA] La cancelación no reintegró las existencias.', 1;

    IF NOT EXISTS (SELECT 1 FROM dbo.audit_inventory
                   WHERE order_id = @pedido_id AND product_id = @producto_cascadia
                     AND action = N'add' AND reason = N'return'
                     AND old_quantity = @stock_antes - 2 AND new_quantity = @stock_antes)
        THROW 50006, N'[PRUEBA] No se registró el reintegro de inventario de la cancelación.', 1;

    IF NOT EXISTS (SELECT 1 FROM dbo.[order] WHERE id = @pedido_id AND status = N'cancelled')
        THROW 50006, N'[PRUEBA] El pedido no quedó en estado cancelado.', 1;

    IF NOT EXISTS (SELECT 1 FROM dbo.payment WHERE order_id = @pedido_id AND status = N'refunded')
        THROW 50006, N'[PRUEBA] El pago no pasó a reembolsado.', 1;

    ROLLBACK TRANSACTION;
    SET @ok = 1;
    SET @detalle = CONCAT(N'Pedido ', @pedido_id, N' cancelado; stock reintegrado a ', @stock_final, N'.');
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
    SET @ok = 0;
    SET @detalle = ERROR_MESSAGE();
END CATCH;

-- Fase negativa: cancelar dos veces el mismo pedido debe fallar con 50005.
SELECT TOP (1) @pedido_cancelado = id, @dueno = user_id
FROM dbo.[order]
WHERE status = N'cancelled'
ORDER BY id;

BEGIN TRY
    EXEC dbo.sp_pedidos_cancelar @pedido_id = @pedido_cancelado, @usuario_id = @dueno;
END TRY
BEGIN CATCH
    IF ERROR_NUMBER() = 50005
        SET @neg_ok = 1;
    ELSE
        SET @detalle = CONCAT(@detalle, N' | Doble cancelación: ', ERROR_MESSAGE());
END CATCH;

IF @ok = 1 AND @neg_ok = 1
BEGIN
    SET @veredicto = 'PASS';
    SET @detalle = CASE WHEN @detalle = N''
                        THEN N'Reintegro aplicado una sola vez; la segunda cancelación se rechazó con 50005.'
                        ELSE @detalle END;
END
ELSE IF @detalle = N''
    SET @detalle = N'La segunda cancelación no fue rechazada con el código 50005.';

INSERT INTO #tmp_resultados (prueba, veredicto, detalle)
VALUES (N'T05 · Cancelación con reintegro único (50005)', @veredicto, @detalle);

PRINT CONCAT(N'[', @veredicto, N'] T05 · Cancelación con reintegro único (50005)');
GO

/* =====================================================================
   T06 · Anti-sobreventa: stock insuficiente (50001)
   ===================================================================== */
DECLARE @carrito_id BIGINT = NULL, @pedido_id BIGINT = NULL;
DECLARE @producto_id BIGINT, @usuario_id BIGINT = 5;
DECLARE @stock INT, @stock_final INT, @cantidad INT;
DECLARE @ok BIT = 0;
DECLARE @detalle NVARCHAR(400) = N'';
DECLARE @veredicto CHAR(4) = 'FAIL';

BEGIN TRY
    SELECT @producto_id = id FROM dbo.products WHERE name = N'Azul';
    IF @producto_id IS NULL
        THROW 50006, N'[PRUEBA] El producto Azul no existe en la semilla.', 1;

    SELECT @stock = s.quantity
    FROM dbo.stock s
    WHERE s.product_id = @producto_id AND s.warehouse_id = 1;

    SET @cantidad = @stock + 1;

    EXEC dbo.sp_carrito_agregar @usuario_id = @usuario_id, @producto_id = @producto_id,
                                 @cantidad = @cantidad, @carrito_id = @carrito_id OUTPUT;

    BEGIN TRY
        EXEC dbo.sp_pedidos_confirmar
             @usuario_id   = @usuario_id,
             @direccion_id = 4,
             @metodo_pago  = N'bank_transfer',
             @referencia   = N'QA-V7-T06-0001',
             @codigo_cupon = NULL,
             @pedido_id    = @pedido_id OUTPUT;
        SET @detalle = N'El pedido con existencias insuficientes fue aceptado.';
    END TRY
    BEGIN CATCH
        SELECT @stock_final = s.quantity
        FROM dbo.stock s
        WHERE s.product_id = @producto_id AND s.warehouse_id = 1;

        IF ERROR_NUMBER() = 50001 AND @stock_final = @stock
        BEGIN
            SET @ok = 1;
            SET @detalle = CONCAT(N'Pedido de ', @cantidad, N' unidades rechazado con 50001; existencias sin cambios (', @stock_final, N').');
        END
        ELSE
            SET @detalle = CONCAT(N'Error inesperado: ', ERROR_MESSAGE());
    END CATCH;
END TRY
BEGIN CATCH
    SET @ok = 0;
    SET @detalle = ERROR_MESSAGE();
END CATCH;

-- Se vacía el carrito de prueba (la fila se elimina en la limpieza final).
EXEC dbo.sp_carrito_vaciar @usuario_id = @usuario_id;

IF @ok = 1
    SET @veredicto = 'PASS';

INSERT INTO #tmp_resultados (prueba, veredicto, detalle)
VALUES (N'T06 · Anti-sobreventa: existencias insuficientes (50001)', @veredicto, @detalle);

PRINT CONCAT(N'[', @veredicto, N'] T06 · Anti-sobreventa: existencias insuficientes (50001)');
GO

/* =====================================================================
   T07 · Estados del pedido: transición válida, inválida (50003) y auditoría
   ===================================================================== */
DECLARE @pedido_id BIGINT, @admin_id BIGINT = 1;
DECLARE @ok BIT = 0, @neg_ok BIT = 0;
DECLARE @detalle NVARCHAR(400) = N'';
DECLARE @veredicto CHAR(4) = 'FAIL';

SELECT TOP (1) @pedido_id = id
FROM dbo.[order]
WHERE status = N'confirmed'
ORDER BY id;

BEGIN TRY
    BEGIN TRANSACTION;

    EXEC dbo.sp_pedidos_cambiar_estado @pedido_id = @pedido_id, @estado = N'processing', @usuario_id = @admin_id;

    IF NOT EXISTS (SELECT 1 FROM dbo.[order] WHERE id = @pedido_id AND status = N'processing')
        THROW 50006, N'[PRUEBA] El pedido no cambió de estado.', 1;

    IF NOT EXISTS (SELECT 1 FROM dbo.order_status_history
                   WHERE order_id = @pedido_id AND status = N'processing' AND changed_by = @admin_id)
        THROW 50006, N'[PRUEBA] No se registró el historial del cambio de estado.', 1;

    IF NOT EXISTS (SELECT 1 FROM dbo.audit_log
                   WHERE entity_name = N'order' AND entity_id = @pedido_id
                     AND field_name = N'status' AND old_value = N'confirmed' AND new_value = N'processing')
        THROW 50006, N'[PRUEBA] El trigger de auditoría no registró el cambio de estado.', 1;

    ROLLBACK TRANSACTION;
    SET @ok = 1;
    SET @detalle = CONCAT(N'Pedido ', @pedido_id, N': confirmed → processing auditado en audit_log.');
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
    SET @ok = 0;
    SET @detalle = ERROR_MESSAGE();
END CATCH;

-- Fase negativa: la transición confirmed → delivered no está permitida.
BEGIN TRY
    EXEC dbo.sp_pedidos_cambiar_estado @pedido_id = @pedido_id, @estado = N'delivered', @usuario_id = @admin_id;
END TRY
BEGIN CATCH
    IF ERROR_NUMBER() = 50003
        SET @neg_ok = 1;
    ELSE
        SET @detalle = CONCAT(@detalle, N' | Transición inválida: ', ERROR_MESSAGE());
END CATCH;

IF @ok = 1 AND @neg_ok = 1
BEGIN
    SET @veredicto = 'PASS';
    SET @detalle = CASE WHEN @detalle = N''
                        THEN N'Transición válida auditada; la transición no permitida se rechazó con 50003.'
                        ELSE @detalle END;
END
ELSE IF @detalle = N''
    SET @detalle = N'La transición no permitida no fue rechazada con el código 50003.';

INSERT INTO #tmp_resultados (prueba, veredicto, detalle)
VALUES (N'T07 · Estados del pedido: válida, inválida (50003) y auditoría', @veredicto, @detalle);

PRINT CONCAT(N'[', @veredicto, N'] T07 · Estados del pedido: válida, inválida (50003) y auditoría');
GO

/* =====================================================================
   T08 · Preventas: suscripción, duplicado, notificación y cancelación
   ===================================================================== */
DECLARE @suscripcion_id BIGINT = NULL, @usuario_id BIGINT, @producto_id BIGINT;
DECLARE @ok BIT = 0, @neg_ok BIT = 0, @neg_ok_canal BIT = 0;
DECLARE @detalle NVARCHAR(400) = N'';
DECLARE @veredicto CHAR(4) = 'FAIL';
DECLARE @usuario_dup BIGINT, @producto_dup BIGINT;

SELECT TOP (1) @producto_id = id
FROM dbo.products
WHERE estado_lanzamiento = N'preventas' AND is_active = 1
ORDER BY id;

IF @producto_id IS NULL
    THROW 50006, N'[PRUEBA] No hay un producto en preventa para la prueba.', 1;

SELECT TOP (1) @usuario_id = u.id
FROM dbo.users u
WHERE u.role = N'client' AND u.is_active = 1
  AND NOT EXISTS (SELECT 1 FROM dbo.preventa_suscripcion ps
                  WHERE ps.user_id = u.id AND ps.product_id = @producto_id);

BEGIN TRY
    BEGIN TRANSACTION;

    EXEC dbo.sp_preventas_suscribir
         @usuario_id      = @usuario_id,
         @producto_id     = @producto_id,
         @canal_preferido = N'correo',
         @correo          = N'qa_preventa@ludikard.cr',
         @suscripcion_id  = @suscripcion_id OUTPUT;

    IF @suscripcion_id IS NULL
        THROW 50006, N'[PRUEBA] La suscripción a la preventa no devolvió identificador.', 1;

    IF NOT EXISTS (SELECT 1 FROM dbo.preventa_suscripcion
                   WHERE id = @suscripcion_id AND estado = N'pendiente' AND canal_preferido = N'correo')
        THROW 50006, N'[PRUEBA] La suscripción no quedó en estado pendiente.', 1;

    DELETE FROM #tmp_pendientes;
    INSERT INTO #tmp_pendientes (id, user_id, usuario_nombre, email, product_id, producto_nombre,
                                 canal_preferido, correo, telefono, estado, fecha_registro)
    EXEC dbo.sp_preventas_pendientes @producto_id = @producto_id;

    IF NOT EXISTS (SELECT 1 FROM #tmp_pendientes WHERE id = @suscripcion_id)
        THROW 50006, N'[PRUEBA] La preventa no aparece en la lista de pendientes.', 1;

    EXEC dbo.sp_preventas_notificar @suscripcion_id = @suscripcion_id;

    IF NOT EXISTS (SELECT 1 FROM dbo.preventa_suscripcion
                   WHERE id = @suscripcion_id AND estado = N'notificado' AND fecha_notificacion IS NOT NULL)
        THROW 50006, N'[PRUEBA] La preventa no quedó notificada.', 1;

    EXEC dbo.sp_preventas_cancelar @suscripcion_id = @suscripcion_id, @usuario_id = @usuario_id;

    IF NOT EXISTS (SELECT 1 FROM dbo.preventa_suscripcion WHERE id = @suscripcion_id AND estado = N'cancelado')
        THROW 50006, N'[PRUEBA] La preventa no quedó cancelada.', 1;

    ROLLBACK TRANSACTION;
    SET @ok = 1;
    SET @detalle = CONCAT(N'Preventa del producto ', @producto_id, N' para el usuario ', @usuario_id,
                          N': pendiente → notificado → cancelado.');
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
    SET @ok = 0;
    SET @detalle = ERROR_MESSAGE();
END CATCH;

-- Una suscripción repetida devuelve el mismo ID. El canal inválido sigue rechazado.
DECLARE @original BIGINT;
SELECT TOP (1) @original = id, @usuario_dup = user_id, @producto_dup = product_id
FROM dbo.preventa_suscripcion
WHERE estado <> N'cancelado'
ORDER BY id;

BEGIN TRY
    EXEC dbo.sp_preventas_suscribir
         @usuario_id = @usuario_dup, @producto_id = @producto_dup,
         @canal_preferido = N'correo', @correo = N'qa_preventa@ludikard.cr',
         @suscripcion_id = @suscripcion_id OUTPUT;
    IF @suscripcion_id = @original SET @neg_ok = 1;
END TRY
BEGIN CATCH
    SET @detalle = CONCAT(@detalle, N' | Preventa repetida: ', ERROR_MESSAGE());
END CATCH;

BEGIN TRY
    EXEC dbo.sp_preventas_suscribir
         @usuario_id      = @usuario_dup,
         @producto_id     = @producto_dup,
         @canal_preferido = N'sms',
         @correo          = N'qa_preventa@ludikard.cr',
         @suscripcion_id  = @suscripcion_id OUTPUT;
END TRY
BEGIN CATCH
    IF ERROR_NUMBER() = 50030
        SET @neg_ok_canal = 1;
    ELSE
        SET @detalle = CONCAT(@detalle, N' | Canal inválido: ', ERROR_MESSAGE());
END CATCH;

IF @ok = 1 AND @neg_ok = 1 AND @neg_ok_canal = 1
BEGIN
    SET @veredicto = 'PASS';
    SET @detalle = CASE WHEN @detalle = N''
                        THEN N'Ciclo de estados correcto; suscripción idempotente y canal inválido con 50030.'
                        ELSE @detalle END;
END
ELSE IF @detalle = N''
    SET @detalle = N'Una de las validaciones de preventa no devolvió el código esperado.';

INSERT INTO #tmp_resultados (prueba, veredicto, detalle)
VALUES (N'T08 · Preventas: ciclo de estados, reintento y canal inválido', @veredicto, @detalle);

PRINT CONCAT(N'[', @veredicto, N'] T08 · Preventas: ciclo de estados, reintento y canal inválido');
GO

/* =====================================================================
   T09 · Borrado lógico de direcciones y bloqueo del borrado de pedidos
   ===================================================================== */
DECLARE @direccion_id BIGINT, @pedido_id BIGINT;
DECLARE @ok_logico BIT = 0, @neg_ok BIT = 0;
DECLARE @detalle NVARCHAR(400) = N'';
DECLARE @veredicto CHAR(4) = 'FAIL';

SELECT TOP (1) @direccion_id = id FROM dbo.address WHERE is_active = 1 ORDER BY id;

BEGIN TRY
    BEGIN TRANSACTION;

    DELETE FROM dbo.address WHERE id = @direccion_id;

    IF NOT EXISTS (SELECT 1 FROM dbo.address WHERE id = @direccion_id AND is_active = 0)
        THROW 50006, N'[PRUEBA] El borrado de la dirección no se tradujo en desactivación lógica.', 1;

    ROLLBACK TRANSACTION;
    SET @ok_logico = 1;
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
    SET @detalle = ERROR_MESSAGE();
END CATCH;

-- Fase negativa: el borrado físico de pedidos está prohibido (50028).
SELECT TOP (1) @pedido_id = id FROM dbo.[order] ORDER BY id;

BEGIN TRY
    DELETE FROM dbo.[order] WHERE id = @pedido_id;
END TRY
BEGIN CATCH
    IF ERROR_NUMBER() = 50028
        SET @neg_ok = 1;
    ELSE
        SET @detalle = CONCAT(@detalle, N' | Borrado de pedido: ', ERROR_MESSAGE());
END CATCH;

IF @ok_logico = 1 AND @neg_ok = 1
BEGIN
    SET @veredicto = 'PASS';
    SET @detalle = CASE WHEN @detalle = N''
                        THEN N'DIRECCIÓN: desactivada lógicamente. PEDIDO: borrado físico rechazado con 50028.'
                        ELSE @detalle END;
END
ELSE IF @detalle = N''
    SET @detalle = N'Una de las dos comprobaciones no se cumplió.';

INSERT INTO #tmp_resultados (prueba, veredicto, detalle)
VALUES (N'T09 · Borrado lógico de dirección y bloqueo de borrado de pedido (50028)', @veredicto, @detalle);

PRINT CONCAT(N'[', @veredicto, N'] T09 · Borrado lógico de dirección y bloqueo de borrado de pedido (50028)');
GO

/* =====================================================================
   T10 · Reseñas (compra obligatoria) y respuesta de los 10 reportes
   ===================================================================== */
DECLARE @resena_id BIGINT = NULL;
DECLARE @usuario_id BIGINT, @producto_id BIGINT, @usuario_sin_compra BIGINT;
DECLARE @ok_resena BIT = 0, @neg_ok BIT = 0, @ok_reportes BIT = 0;
DECLARE @detalle NVARCHAR(400) = N'';
DECLARE @veredicto CHAR(4) = 'FAIL';
DECLARE @reporte NVARCHAR(60), @sql NVARCHAR(MAX), @args NVARCHAR(200);
DECLARE @reportes_ejecutados INT = 0, @reportes_con_datos INT = 0;

SELECT TOP (1) @usuario_id = o.user_id, @producto_id = od.product_id
FROM dbo.[order] o
JOIN dbo.order_details od ON od.order_id = o.id
WHERE o.status NOT IN (N'cancelled', N'refunded')
  AND NOT EXISTS (SELECT 1 FROM dbo.reviews r
                  WHERE r.product_id = od.product_id AND r.user_id = o.user_id)
ORDER BY o.id, od.id;

BEGIN TRY
    BEGIN TRANSACTION;

    EXEC dbo.sp_resenas_crear @producto_id = @producto_id, @usuario_id = @usuario_id,
                               @puntaje = 5, @comentario = N'Reseña de aceptación V7',
                               @resena_id = @resena_id OUTPUT;

    IF @resena_id IS NULL
        THROW 50006, N'[PRUEBA] La reseña no devolvió identificador.', 1;

    DELETE FROM #tmp_resenas;
    INSERT INTO #tmp_resenas (id, product_id, user_id, user_name, score, content, created_at, updated_at, compra_verificada)
    EXEC dbo.sp_resenas_listar_por_producto @producto_id = @producto_id;

    IF NOT EXISTS (SELECT 1 FROM #tmp_resenas WHERE id = @resena_id AND score = 5 AND compra_verificada = 1)
        THROW 50006, N'[PRUEBA] La reseña no aparece en el listado del producto.', 1;

    EXEC dbo.sp_Resenas_DescartarSpam @resena_id = @resena_id;

    IF NOT EXISTS (SELECT 1 FROM dbo.reviews WHERE id = @resena_id AND is_active = 0)
        THROW 50006, N'[PRUEBA] El descarte de spam no desactivó la reseña.', 1;

    ROLLBACK TRANSACTION;
    SET @ok_resena = 1;
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
    SET @detalle = ERROR_MESSAGE();
END CATCH;

-- Fase negativa: reseñar sin compra previa debe fallar con 50020.
SELECT TOP (1) @usuario_sin_compra = u.id
FROM dbo.users u
WHERE u.role = N'client' AND u.is_active = 1
  AND NOT EXISTS (SELECT 1 FROM dbo.[order] o
                  WHERE o.user_id = u.id AND o.status NOT IN (N'cancelled', N'refunded'));

BEGIN TRY
    EXEC dbo.sp_resenas_crear @producto_id = @producto_id, @usuario_id = @usuario_sin_compra,
                               @puntaje = 1, @comentario = N'Debe ser rechazada',
                               @resena_id = @resena_id OUTPUT;
END TRY
BEGIN CATCH
    IF ERROR_NUMBER() = 50020
        SET @neg_ok = 1;
    ELSE
        SET @detalle = CONCAT(@detalle, N' | Reseña sin compra: ', ERROR_MESSAGE());
END CATCH;

-- Los diez reportes analíticos deben ejecutarse sin error.
DECLARE report_cur CURSOR LOCAL FAST_FORWARD FOR
    SELECT v.n FROM (VALUES
        (N'sp_reporte_r1_top_clientes'),
        (N'sp_reporte_r2_matriz_cliente_categoria'),
        (N'sp_reporte_r3_ventas_mensuales_marca'),
        (N'sp_reporte_r4_evolucion_mensual'),
        (N'sp_reporte_r5_productos_mas_vendidos'),
        (N'sp_reporte_r6_inventario_critico'),
        (N'sp_reporte_r7_rentabilidad'),
        (N'sp_reporte_r8_clientes_sin_compras'),
        (N'sp_reporte_r9_comparacion_temporal'),
        (N'sp_reporte_r10_resumen_pedidos')) AS v(n);

OPEN report_cur;
FETCH NEXT FROM report_cur INTO @reporte;

WHILE @@FETCH_STATUS = 0
BEGIN
    SET @args = CASE
        WHEN @reporte IN (N'sp_reporte_r3_ventas_mensuales_marca',
                          N'sp_reporte_r4_evolucion_mensual',
                          N'sp_reporte_r7_rentabilidad',
                          N'sp_reporte_r9_comparacion_temporal') THEN N' @anio = 2026'
        WHEN @reporte = N'sp_reporte_r5_productos_mas_vendidos' THEN N' @anio = 2026, @top_n = 10'
        ELSE N''
    END;

    SET @sql = N'DECLARE @n INT = 0;
                BEGIN TRY
                    EXEC dbo.' + @reporte + @args + N';
                    SET @n = @@ROWCOUNT;
                END TRY
                BEGIN CATCH
                    SET @n = -1;
                END CATCH;
                INSERT INTO #tmp_conteo (reporte, filas) VALUES (@reporte, @n);';

    EXEC sp_executesql @sql, N'@reporte NVARCHAR(60)', @reporte = @reporte;

    FETCH NEXT FROM report_cur INTO @reporte;
END

CLOSE report_cur;
DEALLOCATE report_cur;

SELECT @reportes_ejecutados = COUNT(*),
       @reportes_con_datos = SUM(CASE WHEN filas > 0 THEN 1 ELSE 0 END)
FROM #tmp_conteo;

IF EXISTS (SELECT 1 FROM #tmp_conteo WHERE filas < 0)
    SET @ok_reportes = 0;
ELSE IF @reportes_con_datos >= 8
    SET @ok_reportes = 1;

IF @ok_resena = 1 AND @neg_ok = 1 AND @ok_reportes = 1
BEGIN
    SET @veredicto = 'PASS';
    SET @detalle = CONCAT(N'Reseña publicada y descartada (', @resena_id, N'); ',
                          @reportes_ejecutados, N' reportes ejecutados, ', @reportes_con_datos, N' con datos.');
END
ELSE IF @detalle = N''
    SET @detalle = N'Una de las comprobaciones de reseñas o reportes no se cumplió.';

INSERT INTO #tmp_resultados (prueba, veredicto, detalle)
VALUES (N'T10 · Reseñas (compra obligatoria) y respuesta de los reportes R1–R10', @veredicto, @detalle);

PRINT CONCAT(N'[', @veredicto, N'] T10 · Reseñas (compra obligatoria) y respuesta de los reportes R1–R10');
GO

/* =====================================================================
   T11 · Inventario de imágenes y reglas de envío de la semilla
   ---------------------------------------------------------------------
   Valida dos invariantes que dependen de los datos reales de 02_datos.sql:
     1. Cada producto tiene exactamente una imagen principal.
     2. Los precios y existencias usados por las pruebas siguen vigentes.

   ===================================================================== */
DECLARE @imagenes_invalidas INT;
DECLARE @referencias_invalidas INT;
DECLARE @detalle NVARCHAR(400) = N'';
DECLARE @veredicto CHAR(4) = 'FAIL';

SELECT @imagenes_invalidas = COUNT(*)
FROM dbo.products p
WHERE p.is_active = 1
  AND (SELECT COUNT(*)
       FROM dbo.product_images pi
       JOIN dbo.files f ON f.id = pi.image_id
       WHERE pi.product_id = p.id AND pi.number_image = 1) <> 1;

SELECT @referencias_invalidas = COUNT(*)
FROM (VALUES
    (N'Catan: El juego', 35000),
    (N'Cascadia', 28000),
    (N'Pandemic', 30000),
    (N'Azul', 25000),
    (N'Root', 24000)
) AS refs(nombre, precio)
LEFT JOIN dbo.products p ON p.name = refs.nombre AND p.price = refs.precio
LEFT JOIN dbo.stock s ON s.product_id = p.id AND s.warehouse_id = 1
WHERE p.id IS NULL OR s.quantity IS NULL;

IF @imagenes_invalidas = 0 AND @referencias_invalidas = 0
    SET @veredicto = 'PASS'
ELSE
BEGIN
    SET @veredicto = 'FAIL';
    SET @detalle = CONCAT(N'Productos sin imagen principal: ', @imagenes_invalidas,
                          N'; referencias de producto o stock inválidas: ', @referencias_invalidas, N'.');
END

INSERT INTO #tmp_resultados (prueba, veredicto, detalle)
VALUES (N'T11 · Imágenes de producto y referencias de la semilla', @veredicto, @detalle);

PRINT CONCAT(N'[', @veredicto, N'] T11 · Imágenes de producto y referencias de la semilla');
GO

-- ===== T12 · Checkout de dos productos con una línea sin stock =====
DECLARE @cliente BIGINT = 5, @carrito BIGINT, @pedido BIGINT, @error INT = 0;
DECLARE @azul BIGINT = (SELECT id FROM dbo.products WHERE name = N'Azul');
DECLARE @cascadia BIGINT = (SELECT id FROM dbo.products WHERE name = N'Cascadia');
DECLARE @stock_azul INT = (SELECT quantity FROM dbo.stock WHERE warehouse_id = 1 AND product_id = @azul);
DECLARE @stock_cascadia INT = (SELECT quantity FROM dbo.stock WHERE warehouse_id = 1 AND product_id = @cascadia);
DECLARE @cantidad INT = @stock_azul + 1;
DECLARE @pedidos INT = (SELECT COUNT(*) FROM dbo.[order]);
DECLARE @movimientos INT = (SELECT COUNT(*) FROM dbo.audit_inventory);

BEGIN TRY
    EXEC dbo.sp_carrito_agregar @usuario_id = @cliente, @producto_id = @cascadia,
        @cantidad = 1, @carrito_id = @carrito OUTPUT;
    EXEC dbo.sp_carrito_agregar @usuario_id = @cliente, @producto_id = @azul,
        @cantidad = @cantidad, @carrito_id = @carrito OUTPUT;
    BEGIN TRY
        EXEC dbo.sp_pedidos_confirmar @usuario_id = @cliente, @direccion_id = 4,
            @metodo_pago = N'bank_transfer', @referencia = N'QA-T12-ROLLBACK',
            @codigo_cupon = NULL, @pedido_id = @pedido OUTPUT;
    END TRY
    BEGIN CATCH
        SET @error = ERROR_NUMBER();
    END CATCH;

    IF @error <> 50001 OR @pedido IS NOT NULL
        OR (SELECT COUNT(*) FROM dbo.[order]) <> @pedidos
        OR (SELECT COUNT(*) FROM dbo.audit_inventory) <> @movimientos
        OR EXISTS (SELECT 1 FROM dbo.payment WHERE reference = N'QA-T12-ROLLBACK')
        OR NOT EXISTS (SELECT 1 FROM dbo.stock WHERE warehouse_id = 1 AND product_id = @azul AND quantity = @stock_azul)
        OR NOT EXISTS (SELECT 1 FROM dbo.stock WHERE warehouse_id = 1 AND product_id = @cascadia AND quantity = @stock_cascadia)
        THROW 50099, N'El checkout mixto modificó datos o no devolvió el error 50001.', 1;

    INSERT #tmp_resultados (prueba, veredicto, detalle)
    VALUES (N'T12 · Checkout mixto', 'PASS', N'50001, sin pedido, pago, movimiento ni cambio de existencias.');
END TRY
BEGIN CATCH
    INSERT #tmp_resultados (prueba, veredicto, detalle)
    VALUES (N'T12 · Checkout mixto', 'FAIL', ERROR_MESSAGE());
END CATCH;

EXEC dbo.sp_carrito_vaciar @usuario_id = @cliente;
GO

-- ===== T13 · Auditoría multi-fila y precios históricos =====
DECLARE @objetivos TABLE (id BIGINT PRIMARY KEY, precio BIGINT);
INSERT @objetivos (id, precio)
SELECT TOP (2) p.id, p.price FROM dbo.products p
WHERE EXISTS (SELECT 1 FROM dbo.order_details l WHERE l.product_id = p.id)
ORDER BY p.id;
DECLARE @historico TABLE (id BIGINT PRIMARY KEY, precio BIGINT);
INSERT @historico (id, precio)
SELECT l.id, l.price FROM dbo.order_details l JOIN @objetivos p ON p.id = l.product_id;
DECLARE @auditoria BIGINT = ISNULL((SELECT MAX(id) FROM dbo.audit_log), 0);

BEGIN TRY
    BEGIN TRANSACTION;
    EXEC sys.sp_set_session_context @key = N'ludikard_usuario_producto', @value = 1;
    UPDATE p SET price = p.price + 100 FROM dbo.products p JOIN @objetivos a ON a.id = p.id;
    IF @@ROWCOUNT <> 2 OR
       (SELECT COUNT(*) FROM dbo.audit_log a JOIN @objetivos p ON p.id = a.entity_id
        WHERE a.id > @auditoria AND a.entity_name = N'products' AND a.field_name = N'price'
          AND TRY_CONVERT(BIGINT, a.old_value) = p.precio AND TRY_CONVERT(BIGINT, a.new_value) = p.precio + 100
          AND a.changed_by = 1 AND a.changed_at IS NOT NULL) <> 2
       OR EXISTS (SELECT id, precio FROM @historico
                  EXCEPT SELECT id, price FROM dbo.order_details)
        THROW 50099, N'La actualización de precios perdió auditoría o alteró el histórico.', 1;

    ROLLBACK TRANSACTION;
    INSERT #tmp_resultados (prueba, veredicto, detalle)
    VALUES (N'T13 · Auditoría y precio histórico', 'PASS', N'Dos filas auditadas con actor y valores; detalles históricos intactos.');
END TRY
BEGIN CATCH
    IF XACT_STATE() <> 0 ROLLBACK TRANSACTION;
    INSERT #tmp_resultados (prueba, veredicto, detalle)
    VALUES (N'T13 · Auditoría y precio histórico', 'FAIL', ERROR_MESSAGE());
END CATCH;
EXEC sys.sp_set_session_context @key = N'ludikard_usuario_producto', @value = NULL;
GO

-- ===== T14 · Restricción UNIQUE observada directamente =====
DECLARE @categoria VARCHAR(100) = (SELECT TOP (1) name FROM dbo.categories ORDER BY id);
DECLARE @error INT = 0;
BEGIN TRY
    BEGIN TRANSACTION;
    INSERT dbo.categories (name) VALUES (@categoria);
    ROLLBACK TRANSACTION;
END TRY
BEGIN CATCH
    SET @error = ERROR_NUMBER();
    IF XACT_STATE() <> 0 ROLLBACK TRANSACTION;
END CATCH;

INSERT #tmp_resultados (prueba, veredicto, detalle)
VALUES (N'T14 · Rechazo UNIQUE', CASE WHEN @error IN (2601, 2627) THEN 'PASS' ELSE 'FAIL' END,
        CONCAT(N'Intento de duplicar el nombre de una categoría; error de SQL Server: ', @error, N'.'));
GO

/* =====================================================================
   Limpieza y resumen
   ---------------------------------------------------------------------
   Los carritos creados fuera de una transacción se eliminan: no tienen
   historial asociado y solo existen por causa de las pruebas.
   ===================================================================== */
DELETE FROM dbo.shopping_cart_details
WHERE shopping_cart_id IN (
    SELECT id FROM dbo.shopping_cart
    WHERE user_id NOT IN (SELECT user_id FROM #tmp_carritos_previos));

DELETE FROM dbo.shopping_cart
WHERE user_id NOT IN (SELECT user_id FROM #tmp_carritos_previos);
GO

SELECT orden, prueba, veredicto, detalle
FROM #tmp_resultados
ORDER BY orden;

SELECT veredicto, COUNT(*) AS total
FROM #tmp_resultados
GROUP BY veredicto;

IF (SELECT COUNT(*) FROM #tmp_resultados) <> 14
   OR EXISTS (SELECT 1 FROM #tmp_resultados WHERE veredicto = 'FAIL')
    THROW 50099, '[PRUEBAS_FALLIDAS] Al menos un caso de prueba de la capa de datos falló; revise la tabla de resultados.', 1;

PRINT 'Ludikard 07: las 14 pruebas de aceptación pasaron.';
GO
