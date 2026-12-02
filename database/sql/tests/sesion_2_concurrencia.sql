/* =====================================================================
   Ludikard · Prueba de concurrencia · SESIÓN 2 (comprador simultáneo)
   ---------------------------------------------------------------------
   Objetivo: demostrar que dos compras simultáneas del último stock no
   producen sobreventa. La sesión 2 se anuncia, espera a que la sesión 1
   bloquee la fila de existencias y compra 4 unidades del mismo producto
   mientras la otra sesión está a punto de comprar las mismas.

   Cómo ejecutarlo (dos terminales, en este orden):

     1) sqlcmd ... -i database/sql/tests/sesion_1_concurrencia.sql
     2) sqlcmd ... -i database/sql/tests/sesion_2_concurrencia.sql

   Resultado esperado:
     · La sesión 2 completa la compra (gana el lock de existencias).
     · La sesión 1 recibe el error 50001 [STOCK_INSUFICIENTE].
     · Nunca hay existencias negativas ni dos pedidos sobre el mismo stock.
   ===================================================================== */

SET NOCOUNT ON;
GO

/* ---------------------------------------------------------------------
   1. Espera a que la sesión 1 prepare el escenario
   --------------------------------------------------------------------- */
DECLARE @intentos INT = 0, @preparado BIT = 0;

WHILE @preparado = 0 AND @intentos < 120
BEGIN
    IF EXISTS (SELECT 1 FROM dbo.zz_concurrencia_semaforo WHERE sesion = 1 AND listo = 1)
        SET @preparado = 1;
    ELSE
    BEGIN
        WAITFOR DELAY '00:00:01';
        SET @intentos = @intentos + 1;
    END
END

IF @preparado = 0
    THROW 50006, '[PRUEBA] La sesión 1 no preparó el escenario dentro del tiempo esperado.', 1;

PRINT N'[SESIÓN 2] Escenario detectado. Se anuncia la participación.';
GO

/* ---------------------------------------------------------------------
   2. Anuncio y preparación de la compra
   --------------------------------------------------------------------- */
DECLARE @producto_id  BIGINT = 10;
DECLARE @usuario_id   BIGINT = 3;
DECLARE @direccion_id BIGINT = 2;
DECLARE @cantidad     INT    = 4;
DECLARE @referencia   NVARCHAR(100) = N'QA-CONC-S2-' + FORMAT(SYSDATETIME(), 'yyyyMMddHHmmssfff');
DECLARE @carrito_id   BIGINT;

EXEC dbo.sp_carrito_vaciar @usuario_id = @usuario_id;

IF NOT EXISTS (SELECT 1 FROM dbo.zz_concurrencia_semaforo WHERE sesion = 2)
    INSERT INTO dbo.zz_concurrencia_semaforo (sesion, listo, referencia)
    VALUES (2, 1, @referencia);
ELSE
    UPDATE dbo.zz_concurrencia_semaforo
    SET listo = 1, referencia = @referencia, pedido_id = NULL, resultado = NULL
    WHERE sesion = 2;

EXEC dbo.sp_carrito_agregar @usuario_id = @usuario_id, @producto_id = @producto_id,
                             @cantidad = @cantidad, @carrito_id = @carrito_id OUTPUT;

-- Margen para que la sesión 1 tome el lock de la fila de existencias.
WAITFOR DELAY '00:00:03';

PRINT N'[SESIÓN 2] Compra en curso: 4 unidades del producto 10.';
GO

/* ---------------------------------------------------------------------
   3. Compra: debe completarse con el stock restante
   --------------------------------------------------------------------- */
DECLARE @producto_id  BIGINT = 10;
DECLARE @usuario_id   BIGINT = 3;
DECLARE @direccion_id BIGINT = 2;
DECLARE @pedido_id    BIGINT = NULL;
DECLARE @referencia   NVARCHAR(100);
DECLARE @error_num    INT = 0, @error_msg NVARCHAR(400) = N'';

SELECT @referencia = referencia FROM dbo.zz_concurrencia_semaforo WHERE sesion = 2;

BEGIN TRY
    EXEC dbo.sp_pedidos_confirmar
         @usuario_id   = @usuario_id,
         @direccion_id = @direccion_id,
         @metodo_pago  = N'paypal',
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
                     THEN N'ACEPTADO'
                     ELSE CONCAT(N'ERROR ', @error_num, N' — ', @error_msg) END
WHERE sesion = 2;

IF @error_num = 0 AND @pedido_id IS NOT NULL
    PRINT CONCAT(N'[SESIÓN 2] PASS · Pedido ', @pedido_id, N' confirmado con el stock disponible.');
ELSE
    PRINT CONCAT(N'[SESIÓN 2] FAIL · La compra no se completó (error ', @error_num, N': ', @error_msg, N').');
GO
