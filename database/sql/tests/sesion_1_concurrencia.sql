/* =====================================================================
   Ludikard · Prueba de concurrencia · SESIÓN 1 (escenario preparado)
   ---------------------------------------------------------------------
   Objetivo: demostrar que dos compras simultáneas del último stock no
   producen sobreventa. La sesión 1 deja el escenario preparado (el stock
   del producto de prueba queda en 4 unidades) y bloquea explícitamente la
   fila de existencias; la sesión 2 intenta comprar al mismo tiempo.

   Cómo ejecutarlo (dos terminales, en este orden):

     1) sqlcmd ... -i database/sql/tests/sesion_1_concurrencia.sql
     2) sqlcmd ... -i database/sql/tests/sesion_2_concurrencia.sql

   La sesión 1 espera a que la sesión 2 se anuncie y, al terminar,
   verifica el invariante, restaura las existencias y limpia los datos
   de prueba.

   Resultado esperado:
     · La sesión 2 completa la compra.
     · La sesión 1 recibe el error 50001 [STOCK_INSUFICIENTE].
     · Nunca hay existencias negativas ni dos pedidos sobre el mismo stock.
   ===================================================================== */

SET NOCOUNT ON;
GO

/* ---------------------------------------------------------------------
   1. Preparación del escenario
   --------------------------------------------------------------------- */
IF OBJECT_ID('dbo.zz_concurrencia_semaforo', 'U') IS NULL
    EXEC (N'CREATE TABLE dbo.zz_concurrencia_semaforo (
             sesion        INT NOT NULL PRIMARY KEY,
             listo         BIT NOT NULL DEFAULT 0,
             referencia    NVARCHAR(100) NULL,
             pedido_id     BIGINT NULL,
             resultado     NVARCHAR(200) NULL,
             stock_inicial INT NULL);');
GO

DECLARE @producto_id  BIGINT = 10;
DECLARE @usuario_id   BIGINT = 2;
DECLARE @direccion_id BIGINT = 1;
DECLARE @cantidad     INT    = 4;
DECLARE @bodega_id    BIGINT = 1;
DECLARE @referencia   NVARCHAR(100) = N'QA-CONC-S1-' + FORMAT(SYSDATETIME(), 'yyyyMMddHHmmssfff');
DECLARE @stock_inicial INT, @movimiento_id BIGINT;

-- Existencias con las que arranca la prueba (4 unidades) y anotación del
-- valor original para restaurarlo al final.
SELECT @stock_inicial = s.quantity
FROM dbo.stock s
WHERE s.product_id = @producto_id AND s.warehouse_id = @bodega_id;

IF @stock_inicial IS NULL
    THROW 50026, '[PRUEBA] El producto de prueba no tiene registro de existencias.', 1;

EXEC dbo.sp_inventario_registrar_movimiento
     @producto_id = @producto_id, @bodega_id = @bodega_id, @cantidad = @cantidad,
     @accion = N'update', @motivo = N'other', @usuario_id = 1,
     @movimiento_id = @movimiento_id OUTPUT;

-- El carrito del cliente de prueba debe quedar limpio.
EXEC dbo.sp_carrito_vaciar @usuario_id = @usuario_id;

IF NOT EXISTS (SELECT 1 FROM dbo.zz_concurrencia_semaforo WHERE sesion = 1)
    INSERT INTO dbo.zz_concurrencia_semaforo (sesion, listo, referencia, stock_inicial)
    VALUES (1, 1, @referencia, @stock_inicial);
ELSE
    UPDATE dbo.zz_concurrencia_semaforo
    SET listo = 1, referencia = @referencia, pedido_id = NULL,
        resultado = NULL, stock_inicial = @stock_inicial
    WHERE sesion = 1;

PRINT CONCAT(N'[SESIÓN 1] Escenario preparado: producto ', @producto_id,
              N' con ', @cantidad, N' unidades (existencias originales: ', @stock_inicial, N').');
GO

/* ---------------------------------------------------------------------
   2. Espera a que la sesión 2 se anuncie
   --------------------------------------------------------------------- */
DECLARE @esperado INT = 0, @intentos INT = 0;

WHILE @esperado = 0 AND @intentos < 120
BEGIN
    IF EXISTS (SELECT 1 FROM dbo.zz_concurrencia_semaforo WHERE sesion = 2 AND listo = 1)
        SET @esperado = 1;
    ELSE
    BEGIN
        WAITFOR DELAY '00:00:01';
        SET @intentos = @intentos + 1;
    END
END

IF @esperado = 0
    THROW 50006, '[PRUEBA] La sesión 2 no se anunció dentro del tiempo esperado.', 1;

PRINT N'[SESIÓN 1] La sesión 2 está lista. Se bloquea la fila de existencias.';
GO

/* ---------------------------------------------------------------------
   3. Bloqueo explícito de la fila de existencias (10 segundos)
   --------------------------------------------------------------------- */
BEGIN TRANSACTION;

SELECT s.quantity
FROM dbo.stock s WITH (UPDLOCK, HOLDLOCK)
WHERE s.product_id = 10 AND s.warehouse_id = 1;

WAITFOR DELAY '00:00:10';

COMMIT TRANSACTION;

PRINT N'[SESIÓN 1] Bloqueo liberado. La sesión 2 debe haber tomado el stock.';
GO

/* ---------------------------------------------------------------------
   4. Intento de compra: debe fallar con 50001 (stock insuficiente)
   --------------------------------------------------------------------- */
DECLARE @producto_id  BIGINT = 10;
DECLARE @usuario_id   BIGINT = 2;
DECLARE @direccion_id BIGINT = 1;
DECLARE @cantidad     INT    = 4;
DECLARE @carrito_id   BIGINT, @pedido_id BIGINT = NULL;
DECLARE @referencia   NVARCHAR(100), @error_num INT = 0, @error_msg NVARCHAR(400) = N'';

SELECT @referencia = referencia FROM dbo.zz_concurrencia_semaforo WHERE sesion = 1;

WAITFOR DELAY '00:00:05';

EXEC dbo.sp_carrito_agregar @usuario_id = @usuario_id, @producto_id = @producto_id,
                             @cantidad = @cantidad, @carrito_id = @carrito_id OUTPUT;

BEGIN TRY
    EXEC dbo.sp_pedidos_confirmar
         @usuario_id   = @usuario_id,
         @direccion_id = @direccion_id,
         @metodo_pago  = N'credit_card',
         @referencia   = @referencia,
         @codigo_cupon = NULL,
         @pedido_id    = @pedido_id OUTPUT;
END TRY
BEGIN CATCH
    SET @error_num = ERROR_NUMBER();
    SET @error_msg = ERROR_MESSAGE();
END CATCH;

UPDATE dbo.zz_concurrencia_semaforo
SET pedido_id = @pedido_id,
    resultado = CASE WHEN @error_num = 0
                     THEN N'ACEPTADO (inesperado)'
                     ELSE CONCAT(N'ERROR ', @error_num, N' — ', @error_msg) END
WHERE sesion = 1;

IF @error_num = 50001
    PRINT N'[SESIÓN 1] PASS · La compra se rechazó con 50001 [STOCK_INSUFICIENTE].';
ELSE
    PRINT CONCAT(N'[SESIÓN 1] FAIL · La compra no fue rechazada (error ', @error_num, N').');
GO

/* ---------------------------------------------------------------------
   5. Verificación del invariante y limpieza
   --------------------------------------------------------------------- */
DECLARE @producto_id BIGINT = 10;
DECLARE @stock_final INT, @pedidos INT, @referencia_s1 NVARCHAR(100), @referencia_s2 NVARCHAR(100);
DECLARE @pedido_ganador BIGINT, @usuario_ganador BIGINT, @stock_inicial INT;

SELECT @referencia_s1 = referencia, @stock_inicial = stock_inicial
FROM dbo.zz_concurrencia_semaforo WHERE sesion = 1;

SELECT @referencia_s2 = referencia
FROM dbo.zz_concurrencia_semaforo WHERE sesion = 2;

SELECT @stock_final = s.quantity
FROM dbo.stock s
WHERE s.product_id = @producto_id AND s.warehouse_id = 1;

SELECT @pedidos = COUNT(*)
FROM dbo.payment p
WHERE p.reference IN (@referencia_s1, @referencia_s2);

IF @stock_final < 0
    PRINT CONCAT(N'[SESIÓN 1] FAIL · Existen existencias negativas (', @stock_final, N').');
ELSE IF @pedidos <> 1
    PRINT CONCAT(N'[SESIÓN 1] FAIL · Se crearon ', @pedidos, N' pedidos; debía existir exactamente uno.');
ELSE
    PRINT N'[SESIÓN 1] PASS · Un solo pedido sobre el stock limitado y existencias nunca negativas.';

-- El pedido ganador se cancela para devolver el stock y dejar el historial
-- coherente (el pedido cancelado conserva su trazabilidad).
SELECT TOP (1) @pedido_ganador = o.id, @usuario_ganador = o.user_id
FROM dbo.[order] o
JOIN dbo.payment p ON p.order_id = o.id
WHERE p.reference IN (@referencia_s1, @referencia_s2);

IF @pedido_ganador IS NOT NULL
BEGIN
    BEGIN TRY
        EXEC dbo.sp_pedidos_cancelar @pedido_id = @pedido_ganador, @usuario_id = @usuario_ganador,
                                      @motivo = N'Limpieza de la prueba de concurrencia V8';
    END TRY
    BEGIN CATCH
        PRINT CONCAT(N'[SESIÓN 1] Aviso: no se pudo cancelar el pedido de prueba: ', ERROR_MESSAGE());
    END CATCH;
END

-- Se restauran las existencias originales del producto de prueba.
IF @stock_inicial IS NOT NULL
BEGIN
    DECLARE @movimiento_id BIGINT;

    BEGIN TRY
        EXEC dbo.sp_inventario_registrar_movimiento
             @producto_id = @producto_id, @bodega_id = 1, @cantidad = @stock_inicial,
             @accion = N'update', @motivo = N'other', @usuario_id = 1,
             @movimiento_id = @movimiento_id OUTPUT;
    END TRY
    BEGIN CATCH
        PRINT CONCAT(N'[SESIÓN 1] Aviso: no se pudieron restaurar las existencias: ', ERROR_MESSAGE());
    END CATCH;
END

-- Carritos de prueba: se vacían y se elimina la fila si la creó la prueba.
EXEC dbo.sp_carrito_vaciar @usuario_id = 2;
EXEC dbo.sp_carrito_vaciar @usuario_id = 3;

DELETE FROM dbo.shopping_cart_details
WHERE shopping_cart_id IN (SELECT id FROM dbo.shopping_cart WHERE user_id IN (2, 3));

DELETE FROM dbo.shopping_cart WHERE user_id IN (2, 3);

DELETE FROM dbo.zz_concurrencia_semaforo;

DROP TABLE IF EXISTS dbo.zz_concurrencia_semaforo;

PRINT N'[SESIÓN 1] Fin de la prueba de concurrencia.';
GO
