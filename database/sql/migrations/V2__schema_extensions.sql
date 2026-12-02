/* =====================================================================
   Ludikard · V2 · Extensión aditiva del esquema (sección 4.2, 5 y 6)
   ---------------------------------------------------------------------
   Este script NO modifica ni borra migraciones ya aplicadas: solo AGREGA
   columnas, tablas, índices y restricciones nuevas sobre el esquema de
   V1__structureBDLudikard.sql.

   Reglas aplicadas:
     · Cambios 100% aditivos (ALTER TABLE ... ADD y CREATE TABLE).
     · Dinero en colones sin céntimos: BIGINT en todas las columnas nuevas.
       Las columnas de dinero heredadas de V1 (products.price, order.total_price,
       order_details.price, payment.amount, shopping_cart_details.unit_price_at_add)
       se conservan tal cual porque sus CHECK CONSTRAINT los referencian y la
       política del proyecto es no alterar migraciones aplicadas.
     · Sin IVA: los precios ya lo incluyen.
     · Los passwords se guardan solo como hash bcrypt (VARCHAR(100)).
   ===================================================================== */

-- Nota: no se usa "USE [LudikardDB]" porque Flyway ya ejecuta las migraciones
-- sobre esa base y el cambio de contexto genera un warning en el log.
SET NOCOUNT ON;
GO

/* ---------------------------------------------------------------------
   1. Catálogo: costo, destacado y estado de lanzamiento (preventa)
   --------------------------------------------------------------------- */

-- products.cost: costo de adquisición del producto. Necesario para R7
-- (rentabilidad con costo histórico) y para 5.1 (precio vigente y costo).
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID(N'dbo.products') AND name = N'cost')
BEGIN
    ALTER TABLE dbo.products ADD cost BIGINT NOT NULL CONSTRAINT df_products_cost DEFAULT 0;
END
GO

-- products.is_featured: marca los productos destacados del catálogo (5.2).
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID(N'dbo.products') AND name = N'is_featured')
BEGIN
    ALTER TABLE dbo.products ADD is_featured BIT NOT NULL CONSTRAINT df_products_is_featured DEFAULT 0;
END
GO

-- products.estado_lanzamiento: 'anunciado' | 'preventas' | 'lanzado'.
-- Un producto con estado distinto de 'lanzado' todavía no está en el
-- mercado y admite suscripciones de preventa (funcionalidad nueva).
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID(N'dbo.products') AND name = N'estado_lanzamiento')
BEGIN
    ALTER TABLE dbo.products
        ADD estado_lanzamiento VARCHAR(20) NOT NULL
            CONSTRAINT df_products_estado_lanzamiento DEFAULT 'lanzado'
            CONSTRAINT ck_products_estado_lanzamiento
                CHECK (estado_lanzamiento IN ('anunciado', 'preventas', 'lanzado'));
END
GO

/* ---------------------------------------------------------------------
   2. Pedidos: desglose de totales e importes históricos por línea
   --------------------------------------------------------------------- */

-- order.subtotal / discount_amount / shipping_cost: el total del pedido
-- (order.total_price, heredado de V1) se descompone para poder auditar
-- subtotal - descuento + envío = total (5.2 y 5.3).
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID(N'dbo.[order]') AND name = N'subtotal')
BEGIN
    ALTER TABLE dbo.[order] ADD subtotal BIGINT NOT NULL CONSTRAINT df_order_subtotal DEFAULT 0;
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID(N'dbo.[order]') AND name = N'discount_amount')
BEGIN
    ALTER TABLE dbo.[order] ADD discount_amount BIGINT NOT NULL CONSTRAINT df_order_discount_amount DEFAULT 0;
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID(N'dbo.[order]') AND name = N'shipping_cost')
BEGIN
    ALTER TABLE dbo.[order] ADD shipping_cost BIGINT NOT NULL CONSTRAINT df_order_shipping_cost DEFAULT 0;
END
GO

-- order_details.discount: porcentaje de descuento histórico de la línea
-- (fracción 0..1, misma semántica que products.discount).
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID(N'dbo.order_details') AND name = N'discount')
BEGIN
    ALTER TABLE dbo.order_details
        ADD discount NUMERIC(3, 2) NOT NULL CONSTRAINT df_order_details_discount DEFAULT 0
            CONSTRAINT ck_order_details_discount_range CHECK (discount >= 0 AND discount <= 1);
END
GO

-- order_details.unit_cost: costo histórico unitario (R7 no puede usar el
-- costo actual del catálogo: debe congelar el costo del momento de la venta).
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID(N'dbo.order_details') AND name = N'unit_cost')
BEGIN
    ALTER TABLE dbo.order_details ADD unit_cost BIGINT NOT NULL CONSTRAINT df_order_details_unit_cost DEFAULT 0;
END
GO

-- order_details.discount_amount: descuento de la línea en colones.
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID(N'dbo.order_details') AND name = N'discount_amount')
BEGIN
    ALTER TABLE dbo.order_details ADD discount_amount BIGINT NOT NULL CONSTRAINT df_order_details_discount_amount DEFAULT 0;
END
GO

-- order_details.amount_total: importe neto histórico de la línea
-- (precio unitario histórico x cantidad - descuento). Es el "importe
-- histórico almacenado en el detalle" que exigen los reportes de la
-- sección 7: no se recalcula con el precio actual del catálogo.
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID(N'dbo.order_details') AND name = N'amount_total')
BEGIN
    ALTER TABLE dbo.order_details ADD amount_total BIGINT NOT NULL CONSTRAINT df_order_details_amount_total DEFAULT 0;
END
GO

-- shipping.shipping_cost: costo de envío congelado del pedido.
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID(N'dbo.shipping') AND name = N'shipping_cost')
BEGIN
    ALTER TABLE dbo.shipping ADD shipping_cost BIGINT NOT NULL CONSTRAINT df_shipping_shipping_cost DEFAULT 0;
END
GO

/* ---------------------------------------------------------------------
   3. Estados del pedido: transiciones válidas (5.3)
   --------------------------------------------------------------------- */

IF OBJECT_ID(N'dbo.order_status_transitions', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.order_status_transitions
    (
        id          BIGINT      NOT NULL IDENTITY(1, 1) PRIMARY KEY,
        from_status VARCHAR(25) NOT NULL,
        to_status   VARCHAR(25) NOT NULL,
        description VARCHAR(200) NOT NULL,
        CONSTRAINT ck_order_status_transitions_from
            CHECK (from_status IN ('pending', 'confirmed', 'processing', 'shipped', 'delivered', 'completed', 'cancelled', 'refunded')),
        CONSTRAINT ck_order_status_transitions_to
            CHECK (to_status   IN ('pending', 'confirmed', 'processing', 'shipped', 'delivered', 'completed', 'cancelled', 'refunded')),
        CONSTRAINT ck_order_status_transitions_distintos CHECK (from_status <> to_status),
        CONSTRAINT ck_order_status_transitions_unique UNIQUE (from_status, to_status)
    );

    INSERT INTO dbo.order_status_transitions (from_status, to_status, description)
    VALUES
        ('pending',    'confirmed',  'El administrador confirma el pedido.'),
        ('pending',    'cancelled',  'El cliente o el administrador cancela antes de preparar.'),
        ('confirmed',  'processing', 'El pedido pasa a preparación en bodega.'),
        ('confirmed',  'cancelled',  'Cancelación antes de la preparación.'),
        ('processing', 'shipped',    'El pedido sale de la bodega hacia el cliente.'),
        ('processing', 'cancelled',  'Cancelación antes del envío.'),
        ('shipped',    'delivered',  'El pedido fue entregado al cliente.'),
        ('shipped',    'completed',  'Alias histórico de entregado.'),
        ('delivered',  'refunded',   'Devolución económica posterior a la entrega.'),
        ('completed',  'refunded',   'Devolución económica posterior a la entrega.');
END
GO

/* ---------------------------------------------------------------------
   4. Auditoría genérica de cambios (5.4 y 6)
   --------------------------------------------------------------------- */

IF OBJECT_ID(N'dbo.audit_log', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.audit_log
    (
        id          BIGINT        NOT NULL IDENTITY(1, 1) PRIMARY KEY,
        entity_name VARCHAR(50)  NOT NULL,
        entity_id   BIGINT        NOT NULL,
        field_name  VARCHAR(50)  NOT NULL,
        old_value   VARCHAR(255) NULL,
        new_value   VARCHAR(255) NULL,
        changed_by  BIGINT        NULL,
        changed_at  DATETIME2     NOT NULL CONSTRAINT df_audit_log_changed_at DEFAULT SYSDATETIME(),
        CONSTRAINT fk_audit_log_changed_by FOREIGN KEY (changed_by) REFERENCES dbo.users (id)
    );

    CREATE INDEX ix_audit_log_entity
        ON dbo.audit_log (entity_name, entity_id, changed_at DESC)
        INCLUDE (field_name, old_value, new_value, changed_by);

    CREATE INDEX ix_audit_log_changed_at
        ON dbo.audit_log (changed_at DESC);
END
GO

/* ---------------------------------------------------------------------
   5. Zonas y tarifas de envío (5.2)
   --------------------------------------------------------------------- */

IF OBJECT_ID(N'dbo.shipping_zones', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.shipping_zones
    (
        id        BIGINT       NOT NULL IDENTITY(1, 1) PRIMARY KEY,
        name      VARCHAR(100) NOT NULL,
        province  VARCHAR(100) NULL,
        city      VARCHAR(100) NULL,
        cost      BIGINT       NOT NULL,
        is_active BIT          NOT NULL CONSTRAINT df_shipping_zones_is_active DEFAULT 1,
        CONSTRAINT ck_shipping_zones_cost CHECK (cost >= 0),
        CONSTRAINT ck_shipping_zones_unique UNIQUE (name, province, city)
    );

    CREATE INDEX ix_shipping_zones_busqueda
        ON dbo.shipping_zones (is_active, province, city);
END
GO

/* ---------------------------------------------------------------------
   6. Catálogo con borrado lógico (4.2: preferir desactivación)
   --------------------------------------------------------------------- */

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID(N'dbo.brands') AND name = N'is_active')
BEGIN
    ALTER TABLE dbo.brands ADD is_active BIT NOT NULL CONSTRAINT df_brands_is_active DEFAULT 1;
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID(N'dbo.categories') AND name = N'is_active')
BEGIN
    ALTER TABLE dbo.categories ADD is_active BIT NOT NULL CONSTRAINT df_categories_is_active DEFAULT 1;
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID(N'dbo.promotions') AND name = N'is_active')
BEGIN
    ALTER TABLE dbo.promotions ADD is_active BIT NOT NULL CONSTRAINT df_promotions_is_active DEFAULT 1;
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID(N'dbo.coupons') AND name = N'is_active')
BEGIN
    ALTER TABLE dbo.coupons ADD is_active BIT NOT NULL CONSTRAINT df_coupons_is_active DEFAULT 1;
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID(N'dbo.reviews') AND name = N'is_active')
BEGIN
    ALTER TABLE dbo.reviews ADD is_active BIT NOT NULL CONSTRAINT df_reviews_is_active DEFAULT 1;
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID(N'dbo.address') AND name = N'is_active')
BEGIN
    ALTER TABLE dbo.address ADD is_active BIT NOT NULL CONSTRAINT df_address_is_active DEFAULT 1;
END
GO

/* ---------------------------------------------------------------------
   7. Inventario: existencia mínima y trazabilidad de movimientos
   --------------------------------------------------------------------- */

-- stock.min_stock: mínimo de inventario por producto y bodega (5.1, 5.4, R6).
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID(N'dbo.stock') AND name = N'min_stock')
BEGIN
    ALTER TABLE dbo.stock ADD min_stock INT NOT NULL CONSTRAINT df_stock_min_stock DEFAULT 0;
END
GO

-- audit_inventory.order_id: mueve el movimiento al pedido que lo originó,
-- para poder probar que la devolución por cancelación ocurre una sola vez.
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID(N'dbo.audit_inventory') AND name = N'order_id')
BEGIN
    ALTER TABLE dbo.audit_inventory ADD order_id BIGINT NULL;
    ALTER TABLE dbo.audit_inventory
        ADD CONSTRAINT fk_audit_inventory_order_id FOREIGN KEY (order_id) REFERENCES dbo.[order] (id);
END
GO

-- audit_inventory.quantity: cantidad moveida en el movimiento (5.4).
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID(N'dbo.audit_inventory') AND name = N'quantity')
BEGIN
    ALTER TABLE dbo.audit_inventory ADD quantity INT NOT NULL CONSTRAINT df_audit_inventory_quantity DEFAULT 0;
END
GO

-- audit_inventory.nota: detalle libre del motivo (5.4 exige motivo y nota).
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID(N'dbo.audit_inventory') AND name = N'nota')
BEGIN
    ALTER TABLE dbo.audit_inventory ADD nota VARCHAR(255) NULL;
END
GO

/* ---------------------------------------------------------------------
   8. Estados del pedido: ampliación de los CHECK de V1
   ---------------------------------------------------------------------
   Se conservan todos los estados de V1 y se agregan 'shipped' (Enviado)
   y 'delivered' (Entregado), que la especificación 5.3 exige.
   --------------------------------------------------------------------- */

IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = N'ck_order_valid_status')
BEGIN
    ALTER TABLE dbo.[order] DROP CONSTRAINT ck_order_valid_status;
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = N'ck_order_valid_status')
BEGIN
    ALTER TABLE dbo.[order]
        ADD CONSTRAINT ck_order_valid_status
            CHECK (status IN ('pending', 'confirmed', 'processing', 'shipped', 'delivered', 'completed', 'cancelled', 'refunded'));
END
GO

IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = N'ck_order_status_history_valid_status')
BEGIN
    ALTER TABLE dbo.order_status_history DROP CONSTRAINT ck_order_status_history_valid_status;
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = N'ck_order_status_history_valid_status')
BEGIN
    ALTER TABLE dbo.order_status_history
        ADD CONSTRAINT ck_order_status_history_valid_status
            CHECK (status IN ('pending', 'confirmed', 'processing', 'shipped', 'delivered', 'completed', 'cancelled', 'refunded'));
END
GO

/* ---------------------------------------------------------------------
   9. Lista de preventas (funcionalidad nueva)
   ---------------------------------------------------------------------
   Un usuario se suscribe a un juego de mesa que todavía no está en el
   mercado para recibir un aviso cuando esté disponible.
   --------------------------------------------------------------------- */

IF OBJECT_ID(N'dbo.preventa_suscripcion', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.preventa_suscripcion
    (
        id                 BIGINT       NOT NULL IDENTITY(1, 1) PRIMARY KEY,
        user_id            BIGINT       NOT NULL,
        product_id         BIGINT       NOT NULL,
        canal_preferido    VARCHAR(20)  NOT NULL,
        correo             VARCHAR(255) NULL,
        telefono           VARCHAR(20)  NULL,
        estado             VARCHAR(20)  NOT NULL CONSTRAINT df_preventa_suscripcion_estado DEFAULT 'pendiente',
        fecha_registro     DATETIME2    NOT NULL CONSTRAINT df_preventa_suscripcion_fecha_registro DEFAULT SYSDATETIME(),
        fecha_notificacion DATETIME2    NULL,
        CONSTRAINT fk_preventa_suscripcion_user_id FOREIGN KEY (user_id) REFERENCES dbo.users (id),
        CONSTRAINT fk_preventa_suscripcion_product_id FOREIGN KEY (product_id) REFERENCES dbo.products (id),
        CONSTRAINT ck_preventa_suscripcion_canal
            CHECK (canal_preferido IN ('correo', 'telefono', 'ambos')),
        CONSTRAINT ck_preventa_suscripcion_estado
            CHECK (estado IN ('pendiente', 'notificado', 'cancelado')),
        CONSTRAINT ck_preventa_suscripcion_contacto CHECK
        (
               (canal_preferido = 'correo'    AND correo   IS NOT NULL AND LEN(LTRIM(RTRIM(correo))) > 3)
            OR (canal_preferido = 'telefono'  AND telefono IS NOT NULL AND LEN(LTRIM(RTRIM(telefono))) >= 8)
            OR (canal_preferido = 'ambos'     AND correo   IS NOT NULL AND LEN(LTRIM(RTRIM(correo))) > 3
                                             AND telefono IS NOT NULL AND LEN(LTRIM(RTRIM(telefono))) >= 8)
        ),
        CONSTRAINT ck_preventa_suscripcion_notificacion
            CHECK (estado <> 'notificado' OR fecha_notificacion IS NOT NULL),
        CONSTRAINT ck_preventa_suscripcion_unique UNIQUE (user_id, product_id)
    );

    -- Índices para consultar por juego y por estado (requisito explícito).
    CREATE INDEX ix_preventa_suscripcion_producto
        ON dbo.preventa_suscripcion (product_id, estado)
        INCLUDE (canal_preferido, fecha_registro, fecha_notificacion);

    CREATE INDEX ix_preventa_suscripcion_estado
        ON dbo.preventa_suscripcion (estado, product_id)
        INCLUDE (user_id, canal_preferido, fecha_registro);

    CREATE INDEX ix_preventa_suscripcion_usuario
        ON dbo.preventa_suscripcion (user_id, estado);
END
GO

/* ---------------------------------------------------------------------
   10. Catálogo de errores de negocio (6)
   ---------------------------------------------------------------------
   Cada caso distinto tiene su propio código; el mensaje que ve el usuario
   final es el que lanza el procedimiento con THROW.
   --------------------------------------------------------------------- */

IF OBJECT_ID(N'dbo.error_catalog', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.error_catalog
    (
        codigo        INT          NOT NULL PRIMARY KEY,
        codigo_negocio VARCHAR(50) NOT NULL,
        modulo        VARCHAR(50)  NOT NULL,
        mensaje_base  VARCHAR(255) NOT NULL,
        CONSTRAINT ck_error_catalog_codigo_negocio UNIQUE (codigo_negocio)
    );
END
GO

IF NOT EXISTS (SELECT 1 FROM dbo.error_catalog)
BEGIN
    INSERT INTO dbo.error_catalog (codigo, codigo_negocio, modulo, mensaje_base)
    VALUES
        (50001, 'STOCK_INSUFICIENTE',   'inventario',  'No hay existencias suficientes para completar la operación.'),
        (50002, 'STOCK_NEGATIVO',       'inventario',  'La operación dejaría la existencia en negativo.'),
        (50003, 'TRANSICION_INVALIDA',  'pedidos',     'La transición de estado solicitada no está permitida.'),
        (50004, 'CANCELACION_INVALIDA', 'pedidos',     'El pedido no se puede cancelar en su estado actual.'),
        (50005, 'CANCELACION_YA_APLICADA', 'pedidos',  'El pedido ya fue cancelado y las existencias ya fueron reintegradas.'),
        (50006, 'PARAMETRO_INVALIDO',   'general',     'Uno o más parámetros tienen un valor inválido.'),
        (50007, 'NO_ENCONTRADO',        'general',     'El registro solicitado no existe.'),
        (50008, 'DUPLICADO',            'general',     'Ya existe un registro con esos valores únicos.'),
        (50009, 'CARRITO_VACIO',        'carrito',     'El carrito no tiene líneas para procesar.'),
        (50010, 'PRODUCTO_INACTIVO',    'productos',   'El producto no está disponible en el catálogo.'),
        (50011, 'DIRECCION_INVALIDA',   'direcciones', 'La dirección no existe o no pertenece al usuario.'),
        (50012, 'METODO_PAGO_INVALIDO', 'pedidos',     'El método de pago no está permitido.'),
        (50013, 'CUPON_INVALIDO',       'carrito',     'El cupón no existe o no está activo.'),
        (50014, 'CUPON_VENCIDO',        'carrito',     'El cupón está vencido.'),
        (50015, 'PROMOCION_INVALIDA',   'promociones', 'La promoción tiene un período o descuento inválido.'),
        (50016, 'RANGO_FECHA_INVALIDO', 'general',     'El rango de fechas es inválido.'),
        (50017, 'USUARIO_NO_ENCONTRADO','usuarios',    'El usuario no existe.'),
        (50018, 'USUARIO_INACTIVO',     'usuarios',    'El usuario está inactivo.'),
        (50019, 'RESENA_DUPLICADA',     'resenas',     'El cliente ya publicó una reseña para ese producto.'),
        (50020, 'RESENA_SIN_COMPRA',    'resenas',     'Solo los clientes que compraron el producto pueden reseñarlo.'),
        (50021, 'MOVIMIENTO_INVALIDO',  'inventario',  'El tipo o el motivo del movimiento no son válidos.'),
        (50022, 'EXISTENCIA_NEGATIVA',  'inventario',  'La existencia no puede quedar en negativo.'),
        (50023, 'ENVIO_SIN_ZONA',       'envios',      'No existe una zona de envío para el destino indicado.'),
        (50024, 'ORDEN_ESTADO_INVALIDO','pedidos',     'El valor de ordenamiento solicitado no es válido.'),
        (50025, 'CARRITO_CANTIDAD_INVALIDA', 'carrito','La cantidad debe ser un entero entre 1 y 999.'),
        (50026, 'STOCK_SIN_REGISTRO',   'inventario',  'El producto no tiene registro de existencias en esa bodega.'),
        (50027, 'USUARIO_NO_AUTORIZADO','general',     'El usuario no tiene permisos para realizar la operación.'),
        (50028, 'DELETE_FISICO_PROHIBIDO', 'general', 'El borrado físico está prohibido: use la desactivación lógica.'),
        (50029, 'PRODUCTO_NO_LANZADO',  'preventa',     'El producto ya está en el mercado o no admite preventas.'),
        (50030, 'CONTACTO_INVALIDO',    'preventa',     'El medio de contacto seleccionado no es válido.'),
        (50031, 'CAMPOS_OBLIGATORIOS',  'general',     'Faltan campos obligatorios para completar la operación.');
END
GO

/* ---------------------------------------------------------------------
   11. Índices no agrupados adicionales (4.2)
   --------------------------------------------------------------------- */

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'ix_order_details_order_id' AND object_id = OBJECT_ID(N'dbo.order_details'))
BEGIN
    CREATE NONCLUSTERED INDEX ix_order_details_order_id
        ON dbo.order_details (order_id)
        INCLUDE (product_id, quantity, price, amount_total, discount, unit_cost);
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'ix_order_details_product_id' AND object_id = OBJECT_ID(N'dbo.order_details'))
BEGIN
    CREATE NONCLUSTERED INDEX ix_order_details_product_id
        ON dbo.order_details (product_id)
        INCLUDE (order_id, quantity, amount_total, unit_cost);
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'ix_products_brand_id' AND object_id = OBJECT_ID(N'dbo.products'))
BEGIN
    CREATE NONCLUSTERED INDEX ix_products_brand_id
        ON dbo.products (brand)
        INCLUDE (name, price, discount, cost, is_active, is_featured);
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'ix_stock_product_id' AND object_id = OBJECT_ID(N'dbo.stock'))
BEGIN
    CREATE NONCLUSTERED INDEX ix_stock_product_id
        ON dbo.stock (product_id)
        INCLUDE (warehouse_id, quantity, min_stock);
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'ix_reviews_product_id' AND object_id = OBJECT_ID(N'dbo.reviews'))
BEGIN
    CREATE NONCLUSTERED INDEX ix_reviews_product_id
        ON dbo.reviews (product_id, is_active)
        INCLUDE (user_id, score, content, created_at);
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'ix_order_created_at_status' AND object_id = OBJECT_ID(N'dbo.[order]'))
BEGIN
    CREATE NONCLUSTERED INDEX ix_order_created_at_status
        ON dbo.[order] (created_at DESC, status)
        INCLUDE (user_id, total_price, subtotal, discount_amount, shipping_cost);
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'ix_product_categories_category_id' AND object_id = OBJECT_ID(N'dbo.product_categories'))
BEGIN
    CREATE NONCLUSTERED INDEX ix_product_categories_category_id
        ON dbo.product_categories (category_id)
        INCLUDE (product_id);
END
GO

PRINT 'Ludikard V2: extensión aditiva del esquema aplicada.';
GO
