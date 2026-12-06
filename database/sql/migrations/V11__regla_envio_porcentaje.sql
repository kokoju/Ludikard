/* =====================================================================
   V11 · Regla única de envío: 8 % del subtotal redondeado al colón
   ---------------------------------------------------------------------
   La regla de envío queda en la base de datos como única fuente de verdad:

     envío = ROUND(subtotal × tasa, 0)          tasa = 0.0800 (8 %)

   · `dbo.shipping_rule` guarda la configuración (una sola fila lógica).
   · `dbo.fn_envio_costo` es la autoridad del cálculo: la usan el carrito,
     el checkout, la corrección de la semilla y las auditorías.
   · `shipping_zones` conserva la cobertura geográfica (de dónde se puede
     entregar) pero ya no tiene tarifa: se elimina la columna `cost` para
     que no exista una segunda fuente de precio.
   · Todos los pedidos sembrados se recalculan con la misma función y se
     sincronizan el pago y la copia del envío.

   Redondeo: se redondea al colón entero más cercano; cuando el resultado
   queda exactamente en .5 el redondeo es hacia arriba (comportamiento de
   `ROUND` en SQL Server). Los montos nunca llevan decimales.
   ===================================================================== */

SET NOCOUNT ON;
GO

/* ---------------------------------------------------------------------
   1. Configuración de la regla (una sola fila: `envio_subtotal`).
   --------------------------------------------------------------------- */
IF OBJECT_ID(N'dbo.shipping_rule', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.shipping_rule (
        rule_code  NVARCHAR(50) NOT NULL CONSTRAINT PK_shipping_rule PRIMARY KEY,
        rate       NUMERIC(6,4) NOT NULL,
        base       NVARCHAR(20) NOT NULL CONSTRAINT DF_shipping_rule_base DEFAULT N'subtotal',
        rounding   NVARCHAR(20) NOT NULL CONSTRAINT DF_shipping_rule_rounding DEFAULT N'entero',
        created_at DATETIME2    NOT NULL CONSTRAINT DF_shipping_rule_created DEFAULT SYSDATETIME(),
        updated_at DATETIME2    NOT NULL CONSTRAINT DF_shipping_rule_updated DEFAULT SYSDATETIME(),
        CONSTRAINT CK_shipping_rule_rate CHECK (rate > 0 AND rate <= 1),
        CONSTRAINT CK_shipping_rule_base CHECK (base = N'subtotal'),
        CONSTRAINT CK_shipping_rule_rounding CHECK (rounding = N'entero')
    );
END
GO

IF NOT EXISTS (SELECT 1 FROM dbo.shipping_rule WHERE rule_code = N'envio_subtotal')
BEGIN
    INSERT INTO dbo.shipping_rule (rule_code, rate)
    VALUES (N'envio_subtotal', 0.0800);
END
ELSE
BEGIN
    UPDATE dbo.shipping_rule
    SET rate = 0.0800, updated_at = SYSDATETIME()
    WHERE rule_code = N'envio_subtotal';
END
GO

/* ---------------------------------------------------------------------
   2. Autoridad del cálculo.
   --------------------------------------------------------------------- */
CREATE OR ALTER FUNCTION dbo.fn_envio_costo (@subtotal BIGINT)
RETURNS BIGINT
WITH SCHEMABINDING
AS
BEGIN
    DECLARE @rate NUMERIC(6,4);

    IF @subtotal IS NULL OR @subtotal < 0
        RETURN 0;

    SELECT @rate = r.rate
    FROM dbo.shipping_rule r
    WHERE r.rule_code = N'envio_subtotal';

    -- Una función escalar no puede lanzar errores (SQL Server lo prohíbe), así
    -- que la fila de configuración la garantiza la migración: si faltara, el
    -- envío valdría 0 y `sp_envios_auditar_regla` lo reportaría.
    IF @rate IS NULL
        RETURN 0;

    -- ROUND(..., 0) redondea al entero mas cercano (0.5 sube) y el resultado
    -- se convierte a BIGINT: el envio siempre es un numero entero de colones.
    RETURN CONVERT(BIGINT, ROUND(@subtotal * @rate, 0));
END
GO

/* ---------------------------------------------------------------------
   3. Carrito: el envio sale de la regla, no de la zona.
   --------------------------------------------------------------------- */
CREATE OR ALTER PROCEDURE dbo.sp_carrito_obtener
    @usuario_id BIGINT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @cart_id BIGINT, @coupon NVARCHAR(50), @valid_until DATETIME2, @cupon_pct NUMERIC(3,2) = 0;

    SELECT @cart_id = sc.id,
           @coupon = sc.coupon_code,
           @valid_until = sc.valid_until
    FROM dbo.shopping_cart sc
    WHERE sc.user_id = @usuario_id;

    IF @coupon IS NOT NULL
        SELECT @cupon_pct = ISNULL(c.discount, 0)
        FROM dbo.coupons c
        WHERE c.code = @coupon AND c.is_active = 1 AND c.valid_until >= SYSDATETIME();

    WITH lineas AS (
        SELECT p.id AS product_id,
               p.name AS product_name,
               scd.quantity,
               scd.unit_price_at_add,
               p.price AS current_price,
               p.discount AS dprod,
               ca.dcat,
               ca.tiene_promo
        FROM dbo.shopping_cart_details scd
        JOIN dbo.products p ON p.id = scd.product_id
        CROSS APPLY (
            SELECT ISNULL(MAX(pr.discount), 0) AS dcat,
                   CASE WHEN COUNT(pr.id) > 0 THEN 1 ELSE 0 END AS tiene_promo
            FROM dbo.product_categories pc
            JOIN dbo.promotions pr ON pr.category_id = pc.category_id
                                    AND pr.is_active = 1
                                    AND pr.start_date <= SYSDATETIME()
                                    AND pr.end_date   >= SYSDATETIME()
            WHERE pc.product_id = p.id
        ) ca
        WHERE scd.shopping_cart_id = @cart_id
    ),
    calc AS (
        SELECT l.product_id,
               l.product_name,
               l.quantity,
               l.unit_price_at_add,
               l.current_price,
               l.tiene_promo,
               CAST(l.current_price * l.quantity AS BIGINT) AS bruto,
               CAST(ROUND(l.current_price * l.quantity *
                            (CASE WHEN l.dcat > l.dprod THEN l.dcat ELSE l.dprod END), 0) AS BIGINT) AS monto_desc
        FROM lineas l
    ),
    tot AS (
        SELECT ISNULL(SUM(bruto), 0) AS subtotal,
               ISNULL(SUM(monto_desc), 0) AS descuento_productos,
               ISNULL(SUM(CASE WHEN tiene_promo = 0 THEN bruto - monto_desc ELSE 0 END), 0) AS base_cupon,
               COUNT(*) AS lineas_numero
        FROM calc
    )
    SELECT ISNULL((SELECT id FROM dbo.shopping_cart WHERE user_id = @usuario_id), 0) AS id,
           @usuario_id AS user_id,
           @coupon AS coupon_code,
           @valid_until AS valid_until,
           ISNULL((SELECT (SELECT c.product_id   AS product_id,
                                  c.product_name AS product_name,
                                  c.quantity     AS quantity,
                                  c.unit_price_at_add AS unit_price_at_add,
                                  c.current_price    AS current_price,
                                  CAST(c.bruto - c.monto_desc AS BIGINT) AS subtotal
                           FROM calc c ORDER BY c.product_id FOR JSON PATH, INCLUDE_NULL_VALUES)), '[]') AS items,
           t.subtotal,
           t.descuento_productos
               + CAST(ROUND(t.base_cupon * @cupon_pct, 0) AS BIGINT) AS discount_amount,
           e.envio AS shipping_cost,
           t.subtotal
               - t.descuento_productos
               - CAST(ROUND(t.base_cupon * @cupon_pct, 0) AS BIGINT)
               + e.envio AS total,
           t.lineas_numero AS numero_lineas
    FROM tot t
    CROSS APPLY (SELECT dbo.fn_envio_costo(t.subtotal) AS envio) e;
END
GO

/* ---------------------------------------------------------------------
   4. Checkout: el envio es el 8 % del subtotal; la zona solo valida
      la cobertura del destino.
   --------------------------------------------------------------------- */
CREATE OR ALTER PROCEDURE dbo.sp_pedidos_confirmar
    @usuario_id   BIGINT,
    @direccion_id BIGINT,
    @metodo_pago  NVARCHAR(25),
    @referencia   NVARCHAR(100),
    @codigo_cupon NVARCHAR(50) = NULL,
    @pedido_id    BIGINT        OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @cart_id BIGINT,
            @bodega_id BIGINT,
            @subtotal BIGINT = 0,
            @desc_productos BIGINT = 0,
            @cupon_monto BIGINT = 0,
            @cupon_pct NUMERIC(3,2) = 0,
            @desc_total BIGINT = 0,
            @envio BIGINT = 0,
            @total BIGINT = 0,
            @desc_pct NUMERIC(3,2) = 0,
            @addr_province NVARCHAR(100),
            @addr_city NVARCHAR(100),
            @addr_zip NVARCHAR(20),
            @addr_line1 NVARCHAR(255),
            @addr_line2 NVARCHAR(255),
            @addr_lat DECIMAL(9,6),
            @addr_lon DECIMAL(9,6);

    DECLARE @lineas TABLE (
        product_id     BIGINT PRIMARY KEY,
        product_name   NVARCHAR(255),
        quantity       INT,
        price          INT,
        dlin           NUMERIC(3,2),
        promo_categoria BIT,
        unit_cost      BIGINT,
        bruto          BIGINT,
        monto_desc     BIGINT,
        neto           BIGINT
    );

    BEGIN TRY
        -- Se registra el actor para que los triggers de auditoría lo asocien
        -- al cambio (se hace fuera de la transacción: si la clave ya tenía un
        -- valor, SQL Server no permite volver a fijarla en NULL).
        BEGIN TRY
            EXEC sys.sp_set_session_context @key = N'ludikard_usuario_pedido', @value = @usuario_id;
        END TRY
        BEGIN CATCH
        END CATCH

        BEGIN TRANSACTION;

        -- 9.1 Usuario y dirección de entrega.
        IF NOT EXISTS (SELECT 1 FROM dbo.users WHERE id = @usuario_id AND is_active = 1)
            THROW 50017, '[USUARIO_NO_ENCONTRADO] El usuario no existe o está inactivo.', 1;

        SELECT @addr_province = a.province,
               @addr_city     = a.city,
               @addr_zip      = a.zip_code,
               @addr_line1    = a.line_1,
               @addr_line2    = a.line_2,
               @addr_lat      = a.latitude,
               @addr_lon      = a.longitude
        FROM dbo.address a WITH (UPDLOCK, HOLDLOCK)
        WHERE a.id = @direccion_id AND a.user_id = @usuario_id AND a.is_active = 1;

        IF @@ROWCOUNT = 0
            THROW 50011, '[DIRECCION_INVALIDA] La dirección no existe o no pertenece al usuario.', 1;

        -- 9.2 Pago simulado.
        IF @metodo_pago NOT IN (N'credit_card', N'paypal', N'bank_transfer', N'cash_on_delivery')
            THROW 50012, '[METODO_PAGO_INVALIDO] El método de pago no está permitido.', 1;

        IF @referencia IS NULL OR LEN(LTRIM(RTRIM(@referencia))) < 3
            THROW 50006, '[PARAMETRO_INVALIDO] La referencia del pago es obligatoria.', 1;

        IF EXISTS (SELECT 1 FROM dbo.payment WHERE reference = @referencia)
            THROW 50008, '[DUPLICADO] Ya existe un pago registrado con esa referencia.', 1;

        -- 9.3 Carrito con líneas.
        SELECT @cart_id = sc.id
        FROM dbo.shopping_cart sc WITH (UPDLOCK, HOLDLOCK)
        WHERE sc.user_id = @usuario_id;

        IF @cart_id IS NULL
            THROW 50009, '[CARRITO_VACIO] El carrito no tiene líneas para procesar.', 1;

        IF NOT EXISTS (SELECT 1 FROM dbo.shopping_cart_details WHERE shopping_cart_id = @cart_id)
            THROW 50009, '[CARRITO_VACIO] El carrito no tiene líneas para procesar.', 1;

        -- 9.4 Bodega de venta: la bodega activa de menor identificador.
        SELECT TOP (1) @bodega_id = w.id
        FROM dbo.warehouses w
        WHERE w.is_active = 1
        ORDER BY w.id;

        IF @bodega_id IS NULL
            THROW 50026, '[STOCK_SIN_REGISTRO] No hay bodegas activas para registrar la venta.', 1;

        -- 9.5 Líneas del carrito con precio y descuento históricos.
        INSERT INTO @lineas (product_id, product_name, quantity, price, dlin, promo_categoria,
                             unit_cost, bruto, monto_desc, neto)
        SELECT p.id,
               p.name,
               scd.quantity,
               p.price,
               CASE WHEN ca.dcat > p.discount THEN ca.dcat ELSE p.discount END,
               ca.tiene_promo,
               p.cost,
               CAST(p.price * scd.quantity AS BIGINT),
               CAST(ROUND(p.price * scd.quantity *
                            (CASE WHEN ca.dcat > p.discount THEN ca.dcat ELSE p.discount END), 0) AS BIGINT),
               CAST(p.price * scd.quantity AS BIGINT)
                   - CAST(ROUND(p.price * scd.quantity *
                                (CASE WHEN ca.dcat > p.discount THEN ca.dcat ELSE p.discount END), 0) AS BIGINT)
        FROM dbo.shopping_cart_details scd
        JOIN dbo.products p ON p.id = scd.product_id
        CROSS APPLY (
            SELECT ISNULL(MAX(pr.discount), 0) AS dcat,
                   CASE WHEN COUNT(pr.id) > 0 THEN 1 ELSE 0 END AS tiene_promo
            FROM dbo.product_categories pc
            JOIN dbo.promotions pr ON pr.category_id = pc.category_id
                                    AND pr.is_active = 1
                                    AND pr.start_date <= SYSDATETIME()
                                    AND pr.end_date   >= SYSDATETIME()
            WHERE pc.product_id = p.id
        ) ca
        WHERE scd.shopping_cart_id = @cart_id;

        IF EXISTS (SELECT 1 FROM @lineas l JOIN dbo.products p ON p.id = l.product_id WHERE p.is_active = 0)
            THROW 50010, '[PRODUCTO_INACTIVO] El carrito contiene un producto que ya no está disponible.', 1;

        -- 9.6 Bloqueo explícito del stock, siempre en orden ascendente por producto.
        SELECT st.product_id, st.quantity
        INTO #stock_bloqueado
        FROM dbo.stock st WITH (UPDLOCK, HOLDLOCK)
        WHERE st.warehouse_id = @bodega_id
          AND st.product_id IN (SELECT l.product_id FROM @lineas l)
        ORDER BY st.product_id;

        IF EXISTS (SELECT 1 FROM @lineas l
                   LEFT JOIN #stock_bloqueado s ON s.product_id = l.product_id
                   WHERE s.product_id IS NULL)
            THROW 50026, '[STOCK_SIN_REGISTRO] Uno de los productos no tiene registro de existencias en la bodega de venta.', 1;

        IF EXISTS (SELECT 1 FROM @lineas l
                   JOIN #stock_bloqueado s ON s.product_id = l.product_id
                   WHERE s.quantity < l.quantity)
            THROW 50001, '[STOCK_INSUFICIENTE] No hay existencias suficientes para completar el pedido.', 1;

        -- 9.7 Cupón: solo aplica a las líneas sin promoción de categoría.
        IF @codigo_cupon IS NOT NULL AND LEN(LTRIM(RTRIM(@codigo_cupon))) > 0
        BEGIN
            IF NOT EXISTS (SELECT 1 FROM dbo.coupons WHERE code = @codigo_cupon AND is_active = 1)
                THROW 50013, '[CUPON_INVALIDO] El cupón no existe o no está activo.', 1;

            IF EXISTS (SELECT 1 FROM dbo.coupons WHERE code = @codigo_cupon AND valid_until < SYSDATETIME())
                THROW 50014, '[CUPON_VENCIDO] El cupón está vencido.', 1;

            SELECT @cupon_pct = discount FROM dbo.coupons WHERE code = @codigo_cupon;

            SELECT @cupon_monto = CAST(ROUND(ISNULL(SUM(CASE WHEN l.promo_categoria = 0 THEN l.neto ELSE 0 END), 0) * @cupon_pct, 0) AS BIGINT)
            FROM @lineas l;
        END

        -- 9.8 Cobertura del destino: la zona ya no define precio, solo indica
        --      si ese lugar recibe entregas.
        IF NOT EXISTS (
            SELECT 1
            FROM dbo.shipping_zones z
            WHERE z.is_active = 1
              AND z.province = @addr_province
              AND (z.city = @addr_city OR z.city IS NULL)
        )
            THROW 50023, '[ENVIO_SIN_ZONA] No existe una zona de envío para el destino indicado.', 1;

        -- 9.9 Totales del pedido: el envío es la regla del 8 % del subtotal.
        SELECT @subtotal       = ISNULL(SUM(l.bruto), 0),
               @desc_productos = ISNULL(SUM(l.monto_desc), 0)
        FROM @lineas l;

        SET @envio       = dbo.fn_envio_costo(@subtotal);
        SET @desc_total = @desc_productos + @cupon_monto;
        SET @total      = @subtotal - @desc_total + @envio;

        IF @total <= 0
            THROW 50006, '[PARAMETRO_INVALIDO] El total del pedido debe ser mayor que cero.', 1;

        SET @desc_pct = CASE WHEN @subtotal > 0
                             THEN CAST(ROUND(@desc_total * 1.0 / @subtotal, 2) AS NUMERIC(3,2))
                             ELSE 0 END;

        -- 9.10 Encabezado del pedido.
        INSERT INTO dbo.[order] (user_id, status, total_price, discount, created_at, updated_at,
                                 subtotal, discount_amount, shipping_cost)
        VALUES (@usuario_id, N'pending', @total, @desc_pct, SYSDATETIME(), SYSDATETIME(),
                @subtotal, @desc_total, @envio);

        SET @pedido_id = CAST(SCOPE_IDENTITY() AS BIGINT);

        INSERT INTO dbo.order_status_history (order_id, status, date, changed_by)
        VALUES (@pedido_id, N'pending', SYSDATETIME(), @usuario_id);

        UPDATE dbo.[order] SET status = N'confirmed', updated_at = SYSDATETIME() WHERE id = @pedido_id;

        INSERT INTO dbo.order_status_history (order_id, status, date, changed_by)
        VALUES (@pedido_id, N'confirmed', SYSDATETIME(), @usuario_id);

        -- 9.11 Detalle con precio, descuento y costo históricos.
        INSERT INTO dbo.order_details (order_id, product_id, name, quantity, price,
                                       discount, unit_cost, discount_amount, amount_total)
        SELECT @pedido_id, l.product_id, l.product_name, l.quantity, l.price,
               l.dlin, l.unit_cost, l.monto_desc, l.neto
        FROM @lineas l;

        -- 9.12 Pago y envío simulados.
        INSERT INTO dbo.payment (order_id, user_id, method, amount, reference, status, created_at, updated_at)
        VALUES (@pedido_id, @usuario_id, @metodo_pago, @total, @referencia, N'approved', SYSDATETIME(), SYSDATETIME());

        INSERT INTO dbo.shipping (order_id, address_id, province, city, zip_code, line_1, line_2,
                                  latitude, longitude, status, created_at, updated_at, shipping_cost)
        VALUES (@pedido_id, @direccion_id, @addr_province, @addr_city, @addr_zip, @addr_line1, @addr_line2,
                @addr_lat, @addr_lon, N'pending', SYSDATETIME(), SYSDATETIME(), @envio);

        -- 9.13 Descuento de existencias y movimientos de inventario.
        UPDATE st
        SET st.quantity = st.quantity - l.quantity
        FROM dbo.stock st
        JOIN @lineas l ON l.product_id = st.product_id
        WHERE st.warehouse_id = @bodega_id;

        INSERT INTO dbo.audit_inventory (warehouse_id, product_id, action, reason, old_quantity, new_quantity,
                                         changed_by, created_at, order_id, quantity, nota)
        SELECT @bodega_id, s.product_id, N'remove', N'sale', s.quantity, s.quantity - l.quantity,
               @usuario_id, SYSDATETIME(), @pedido_id, l.quantity,
               CONCAT('Venta del pedido ', @pedido_id)
        FROM #stock_bloqueado s
        JOIN @lineas l ON l.product_id = s.product_id;

        -- 9.14 El carrito queda vacío tras confirmar.
        DELETE FROM dbo.shopping_cart_details WHERE shopping_cart_id = @cart_id;

        UPDATE dbo.shopping_cart
        SET coupon_code = NULL,
            updated_at  = SYSDATETIME()
        WHERE id = @cart_id;

        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END
GO

/* ---------------------------------------------------------------------
   5. Envíos: cobertura, costo por subtotal y regla pública.
   --------------------------------------------------------------------- */
CREATE OR ALTER PROCEDURE dbo.sp_envios_calcular_costo
    @provincia NVARCHAR(100),
    @ciudad    NVARCHAR(100) = NULL,
    @subtotal  BIGINT        = 0,
    @costo     BIGINT        OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF @subtotal IS NULL OR @subtotal < 0
        THROW 50006, '[PARAMETRO_INVALIDO] El subtotal no puede ser negativo.', 1;

    IF NOT EXISTS (
        SELECT 1
        FROM dbo.shipping_zones z
        WHERE z.is_active = 1
          AND z.province = @provincia
          AND (z.city = @ciudad OR z.city IS NULL)
    )
        THROW 50023, '[ENVIO_SIN_ZONA] No existe una zona de envío para el destino indicado.', 1;

    SET @costo = dbo.fn_envio_costo(@subtotal);
END
GO

CREATE OR ALTER PROCEDURE dbo.sp_envios_zonas_listar
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    SELECT z.id,
           z.name,
           z.province,
           z.city,
           z.is_active
    FROM dbo.shipping_zones z
    WHERE z.is_active = 1
    ORDER BY z.province, z.city;
END
GO

/* Regla de envío: la lee el frontend (página de tarifas) y la auditoría. */
CREATE OR ALTER PROCEDURE dbo.sp_envios_regla_obtener
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    SELECT r.rate     AS tasa,
           r.base     AS base,
           r.rounding AS redondeo
    FROM dbo.shipping_rule r
    WHERE r.rule_code = N'envio_subtotal';

    -- Ejemplos que muestra la página de tarifas: los calcula la misma
    -- función que usa el carrito y el checkout.
    SELECT e.subtotal,
           dbo.fn_envio_costo(e.subtotal) AS costo
    FROM (VALUES (12347), (39000), (58000)) AS e(subtotal)
    ORDER BY e.subtotal;
END
GO

/* Auditoría de la regla: una fila con los conteos de inconsistencias. */
CREATE OR ALTER PROCEDURE dbo.sp_envios_auditar_regla
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    SELECT
        (SELECT COUNT(*) FROM dbo.[order] o
          WHERE o.shipping_cost <> dbo.fn_envio_costo(o.subtotal)) AS pedidos_envio_incorrecto,
        (SELECT COUNT(*) FROM dbo.[order] o
          WHERE o.total_price <> o.subtotal - o.discount_amount + o.shipping_cost) AS pedidos_total_incorrecto,
        (SELECT COUNT(*) FROM dbo.shipping s
          JOIN dbo.[order] o ON o.id = s.order_id
          WHERE s.shipping_cost <> o.shipping_cost) AS envios_incorrectos,
        (SELECT COUNT(*) FROM dbo.payment p
          JOIN dbo.[order] o ON o.id = p.order_id
          WHERE p.amount <> o.total_price) AS pagos_incorrectos,
        (SELECT COUNT(*) FROM dbo.[order]) AS pedidos_totales,
        (SELECT COUNT(*) FROM dbo.shipping_rule
          WHERE rule_code = N'envio_subtotal' AND rate = 0.0800) AS regla_configurada;
END
GO

/* ---------------------------------------------------------------------
   6. Corrección de todos los pedidos sembrados con la regla nueva.
   --------------------------------------------------------------------- */
UPDATE o
SET shipping_cost = dbo.fn_envio_costo(o.subtotal),
    total_price   = o.subtotal - o.discount_amount + dbo.fn_envio_costo(o.subtotal),
    updated_at    = SYSDATETIME()
FROM dbo.[order] o;
GO

UPDATE s
SET s.shipping_cost = o.shipping_cost,
    s.updated_at    = SYSDATETIME()
FROM dbo.shipping s
JOIN dbo.[order] o ON o.id = s.order_id;
GO

UPDATE p
SET p.amount     = o.total_price,
    p.updated_at = SYSDATETIME()
FROM dbo.payment p
JOIN dbo.[order] o ON o.id = p.order_id;
GO

/* ---------------------------------------------------------------------
   7. La tarifa fija de la tabla de zonas deja de existir: la regla del
      subtotal es la única fuente de verdad del precio del envío.
   --------------------------------------------------------------------- */
IF EXISTS (
    SELECT 1 FROM sys.columns
    WHERE object_id = OBJECT_ID(N'dbo.shipping_zones') AND name = N'cost'
)
BEGIN
    IF EXISTS (
        SELECT 1 FROM sys.check_constraints
        WHERE name = N'ck_shipping_zones_cost'
    )
        ALTER TABLE dbo.shipping_zones DROP CONSTRAINT ck_shipping_zones_cost;

    ALTER TABLE dbo.shipping_zones DROP COLUMN cost;
END
GO

/* ---------------------------------------------------------------------
   8. Permisos del rol de aplicación (mínimo privilegio).
   --------------------------------------------------------------------- */
GRANT EXECUTE ON OBJECT::dbo.fn_envio_costo TO [LudikardAppRole];
GRANT EXECUTE ON OBJECT::dbo.sp_carrito_obtener TO [LudikardAppRole];
GRANT EXECUTE ON OBJECT::dbo.sp_pedidos_confirmar TO [LudikardAppRole];
GRANT EXECUTE ON OBJECT::dbo.sp_envios_calcular_costo TO [LudikardAppRole];
GRANT EXECUTE ON OBJECT::dbo.sp_envios_zonas_listar TO [LudikardAppRole];
GRANT EXECUTE ON OBJECT::dbo.sp_envios_regla_obtener TO [LudikardAppRole];
GRANT EXECUTE ON OBJECT::dbo.sp_envios_auditar_regla TO [LudikardAppRole];
GO

/* ---------------------------------------------------------------------
   9. Guard de la migración: si algún dato no cumple la regla, la
      instalación falla en lugar de dejar pedidos inconsistentes.
   --------------------------------------------------------------------- */
DECLARE @pedidos_incorrectos INT, @envios_incorrectos INT, @pagos_incorrectos INT;

SELECT @pedidos_incorrectos =
    (SELECT COUNT(*) FROM dbo.[order] o
      WHERE o.shipping_cost <> dbo.fn_envio_costo(o.subtotal)
         OR o.total_price <> o.subtotal - o.discount_amount + o.shipping_cost),
    @envios_incorrectos =
    (SELECT COUNT(*) FROM dbo.shipping s
      JOIN dbo.[order] o ON o.id = s.order_id
      WHERE s.shipping_cost <> o.shipping_cost),
    @pagos_incorrectos =
    (SELECT COUNT(*) FROM dbo.payment p
      JOIN dbo.[order] o ON o.id = p.order_id
      WHERE p.amount <> o.total_price);

IF @pedidos_incorrectos > 0 OR @envios_incorrectos > 0 OR @pagos_incorrectos > 0
    THROW 50006, N'[MIGRACION] Hay pedidos, envios o pagos que no cumplen la regla de envio.', 1;
GO

PRINT 'Ludikard V11: regla de envio por porcentaje (8 % del subtotal) aplicada y verificada.';
GO
