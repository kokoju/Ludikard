/* =====================================================================
   V8 · Devoluciones y moderación de reseñas
   ---------------------------------------------------------------------
   Migración ADITIVA: no altera ninguna tabla ni procedimiento de
   V1…V7 en el código. Lo que hace es:

     · agregar 7 códigos de negocio a `dbo.error_catalog` (50032…50038);
     · crear las tablas `dbo.devolucion` y `dbo.devolucion_detalle` con
       claves foráneas, CHECK e índices;
     · crear `sp_resenas_listar_todas` (moderación: todas las reseñas con
       filtros y paginación);
     · redefinir `sp_AprobarResena` y `sp_Resenas_DescartarSpam` (CREATE OR
       ALTER) para que informen con un código de negocio cuando la acción
       ya se aplicó: antes eran idempotentes y el backend no podía
       distinguir "aprobada ahora" de "ya estaba aprobada";
     · crear los cinco procedimientos del dominio de devoluciones, con
       reintegro de inventario **una sola vez** (patrón `NOT EXISTS` de
       `sp_pedidos_cambiar_estado`).

   Reglas que se respetan:
     · dinero en colones enteros (BIGINT), sin céntimos y sin IVA;
     · toda escritura va en transacción con `TRY…CATCH` y `THROW`;
     · los errores usan `THROW <código>, '[<CODIGO_NEGOCIO>] mensaje', 1`;
     · las listas de entrada son CSV y las de salida JSON (`FOR JSON PATH`).
   ===================================================================== */

/* ---------------------------------------------------------------------
   1. Códigos de negocio nuevos
   --------------------------------------------------------------------- */
INSERT INTO dbo.error_catalog (codigo, codigo_negocio, modulo, mensaje_base)
VALUES (50032, 'RESENA_YA_APROBADA',          'resenas',     'La reseña ya está aprobada.'),
       (50033, 'RESENA_YA_DESCARTADA',        'resenas',     'La reseña ya fue descartada.'),
       (50034, 'DEVOLUCION_PEDIDO_INVALIDO',  'devoluciones','El pedido no admite devoluciones en su estado actual.'),
       (50035, 'DEVOLUCION_LINEA_INVALIDA',   'devoluciones','Una línea de la devolución no corresponde al pedido.'),
       (50036, 'DEVOLUCION_CANTIDAD_EXCEDIDA','devoluciones','La cantidad supera lo comprado o lo ya devuelto.'),
       (50037, 'DEVOLUCION_YA_RESUELTA',      'devoluciones','La devolución ya fue resuelta.'),
       (50038, 'DEVOLUCION_ESTADO_INVALIDO',  'devoluciones','El estado de la devolución no es válido.');
GO

/* ---------------------------------------------------------------------
   2. Tablas de devoluciones
   --------------------------------------------------------------------- */
CREATE TABLE dbo.devolucion(
    id              BIGINT NOT NULL IDENTITY(1, 1) PRIMARY KEY,
    pedido_id       BIGINT NOT NULL,
    usuario_id      BIGINT NOT NULL,
    motivo          NVARCHAR(500) NOT NULL,
    -- Estados: solicitada → aprobada | rechazada | completada.
    estado          VARCHAR(20) NOT NULL CONSTRAINT df_devolucion_estado DEFAULT 'solicitada',
    fecha_solicitud DATETIME2 NOT NULL CONSTRAINT df_devolucion_fecha_solicitud DEFAULT SYSDATETIME(),
    fecha_resolucion DATETIME2 NULL,
    -- Administrador que resolvió la devolución.
    resuelto_por    BIGINT NULL,
    -- Monto en colones enteros (IVA incluido en los precios del pedido).
    monto_total     BIGINT NOT NULL CONSTRAINT df_devolucion_monto_total DEFAULT 0
);

ALTER TABLE dbo.devolucion
    ADD CONSTRAINT fk_devolucion_pedido_id FOREIGN KEY (pedido_id) REFERENCES dbo.[order] (id);
ALTER TABLE dbo.devolucion
    ADD CONSTRAINT fk_devolucion_usuario_id FOREIGN KEY (usuario_id) REFERENCES dbo.users (id);
ALTER TABLE dbo.devolucion
    ADD CONSTRAINT fk_devolucion_resuelto_por FOREIGN KEY (resuelto_por) REFERENCES dbo.users (id);

ALTER TABLE dbo.devolucion
    ADD CONSTRAINT ck_devolucion_estado CHECK (estado IN ('solicitada', 'aprobada', 'rechazada', 'completada'));
ALTER TABLE dbo.devolucion
    ADD CONSTRAINT ck_devolucion_monto_total CHECK (monto_total >= 0);
ALTER TABLE dbo.devolucion
    ADD CONSTRAINT ck_devolucion_resolucion CHECK (
        (estado = 'solicitada' AND fecha_resolucion IS NULL AND resuelto_por IS NULL)
     OR (estado <> 'solicitada' AND fecha_resolucion IS NOT NULL)
    );

CREATE NONCLUSTERED INDEX ix_devolucion_pedido_id
    ON dbo.devolucion (pedido_id);
CREATE NONCLUSTERED INDEX ix_devolucion_usuario_estado
    ON dbo.devolucion (usuario_id, estado);
CREATE NONCLUSTERED INDEX ix_devolucion_estado_fecha
    ON dbo.devolucion (estado, fecha_solicitud DESC);
GO

CREATE TABLE dbo.devolucion_detalle(
    id              BIGINT NOT NULL IDENTITY(1, 1) PRIMARY KEY,
    devolucion_id   BIGINT NOT NULL,
    producto_id     BIGINT NOT NULL,
    cantidad        INT NOT NULL,
    -- Precio unitario histórico (el del pedido, con IVA incluido).
    precio_unitario BIGINT NOT NULL CONSTRAINT df_devolucion_detalle_precio_unitario DEFAULT 0,
    -- Monto neto de las unidades devueltas de esta línea, en colones enteros.
    monto           BIGINT NOT NULL CONSTRAINT df_devolucion_detalle_monto DEFAULT 0
);

ALTER TABLE dbo.devolucion_detalle
    ADD CONSTRAINT fk_devolucion_detalle_devolucion_id FOREIGN KEY (devolucion_id) REFERENCES dbo.devolucion (id);
ALTER TABLE dbo.devolucion_detalle
    ADD CONSTRAINT fk_devolucion_detalle_producto_id FOREIGN KEY (producto_id) REFERENCES dbo.products (id);

ALTER TABLE dbo.devolucion_detalle
    ADD CONSTRAINT ck_devolucion_detalle_cantidad CHECK (cantidad > 0);
ALTER TABLE dbo.devolucion_detalle
    ADD CONSTRAINT ck_devolucion_detalle_monto CHECK (monto >= 0);
ALTER TABLE dbo.devolucion_detalle
    ADD CONSTRAINT ck_devolucion_detalle_unico UNIQUE (devolucion_id, producto_id);

CREATE NONCLUSTERED INDEX ix_devolucion_detalle_producto_id
    ON dbo.devolucion_detalle (producto_id);
GO

/* ---------------------------------------------------------------------
   3. Moderación de reseñas
   --------------------------------------------------------------------- */
CREATE OR ALTER PROCEDURE dbo.sp_resenas_listar_todas
    @estado      NVARCHAR(20) = NULL,
    @puntaje     SMALLINT     = NULL,
    @producto_id BIGINT       = NULL,
    @offset      INT          = 0,
    @limit       INT          = 50
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF @limit IS NULL OR @limit <= 0 OR @limit > 500
        THROW 50006, '[PARAMETRO_INVALIDO] El límite debe estar entre 1 y 500.', 1;

    IF @estado IS NOT NULL AND @estado NOT IN (N'aprobada', N'descartada')
        THROW 50006, '[PARAMETRO_INVALIDO] El estado de la reseña debe ser "aprobada" o "descartada".', 1;

    IF @puntaje IS NOT NULL AND (@puntaje < 1 OR @puntaje > 5)
        THROW 50006, '[PARAMETRO_INVALIDO] La puntuación debe estar entre 1 y 5.', 1;

    -- El estado de moderación se deriva de `reviews.is_active`: 1 = aprobada
    -- (visible en la tienda), 0 = descartada (borrado lógico).
    SELECT r.id,
           r.product_id,
           p.name AS product_name,
           r.user_id,
           u.username AS user_name,
           r.score,
           r.content,
           CASE WHEN r.is_active = 1 THEN N'aprobada' ELSE N'descartada' END AS status,
           r.is_active,
           r.created_at,
           r.updated_at
    FROM dbo.reviews r
    JOIN dbo.users u ON u.id = r.user_id
    JOIN dbo.products p ON p.id = r.product_id
    WHERE (@estado IS NULL
           OR (CASE WHEN r.is_active = 1 THEN N'aprobada' ELSE N'descartada' END) = @estado)
      AND (@puntaje IS NULL OR r.score = @puntaje)
      AND (@producto_id IS NULL OR r.product_id = @producto_id)
    ORDER BY r.created_at DESC, r.id DESC
    OFFSET ISNULL(@offset, 0) ROWS FETCH NEXT @limit ROWS ONLY;
END
GO

CREATE OR ALTER PROCEDURE dbo.sp_resenas_obtener_moderacion
    @resena_id BIGINT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    -- Igual que `sp_resenas_listar_todas`, pero de una sola reseña y sin
    -- filtrar por `is_active`: el moderador también consulta las que ya
    -- descartó.
    SELECT r.id,
           r.product_id,
           p.name AS product_name,
           r.user_id,
           u.username AS user_name,
           r.score,
           r.content,
           CASE WHEN r.is_active = 1 THEN N'aprobada' ELSE N'descartada' END AS status,
           r.is_active,
           r.created_at,
           r.updated_at
    FROM dbo.reviews r
    JOIN dbo.users u ON u.id = r.user_id
    JOIN dbo.products p ON p.id = r.product_id
    WHERE r.id = @resena_id;
END
GO

CREATE OR ALTER PROCEDURE dbo.sp_AprobarResena
    @resena_id  BIGINT,
    @usuario_id BIGINT = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    -- "Aprobar" una reseña activa es reactivarla tras una moderación.
    UPDATE dbo.reviews
    SET is_active = 1,
        updated_at = SYSDATETIME()
    WHERE id = @resena_id AND is_active = 0;

    IF @@ROWCOUNT = 0
    BEGIN
        IF NOT EXISTS (SELECT 1 FROM dbo.reviews WHERE id = @resena_id)
            THROW 50007, '[NO_ENCONTRADO] La reseña no existe.', 1;

        THROW 50032, '[RESENA_YA_APROBADA] La reseña ya está aprobada.', 1;
    END

    -- La moderación queda registrada en la bitácora genérica.
    IF @usuario_id IS NOT NULL
        EXEC dbo.sp_auditoria_registrar @entidad = N'reviews',
                                        @entidad_id = @resena_id,
                                        @campo = N'is_active',
                                        @valor_anterior = N'0',
                                        @valor_nuevo = N'1',
                                        @usuario_id = @usuario_id;
END
GO

CREATE OR ALTER PROCEDURE dbo.sp_Resenas_DescartarSpam
    @resena_id  BIGINT,
    @usuario_id BIGINT = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    -- Borrado lógico: la reseña se conserva para auditoría.
    UPDATE dbo.reviews
    SET is_active = 0,
        updated_at = SYSDATETIME()
    WHERE id = @resena_id AND is_active = 1;

    IF @@ROWCOUNT = 0
    BEGIN
        IF NOT EXISTS (SELECT 1 FROM dbo.reviews WHERE id = @resena_id)
            THROW 50007, '[NO_ENCONTRADO] La reseña no existe.', 1;

        THROW 50033, '[RESENA_YA_DESCARTADA] La reseña ya fue descartada.', 1;
    END

    IF @usuario_id IS NOT NULL
        EXEC dbo.sp_auditoria_registrar @entidad = N'reviews',
                                        @entidad_id = @resena_id,
                                        @campo = N'is_active',
                                        @valor_anterior = N'1',
                                        @valor_nuevo = N'0',
                                        @usuario_id = @usuario_id;
END
GO

/* ---------------------------------------------------------------------
   4. Devoluciones
   --------------------------------------------------------------------- */
CREATE OR ALTER PROCEDURE dbo.sp_devoluciones_solicitar
    @pedido_id  BIGINT,
    @usuario_id BIGINT,
    @motivo     NVARCHAR(500),
    @detalle    NVARCHAR(2000),
    @devolucion_id BIGINT OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @estado NVARCHAR(25), @propietario BIGINT;

    BEGIN TRY
        BEGIN TRANSACTION;

        SELECT @estado = o.status, @propietario = o.user_id
        FROM dbo.[order] o WITH (UPDLOCK, HOLDLOCK)
        WHERE o.id = @pedido_id;

        IF @estado IS NULL
            THROW 50007, '[NO_ENCONTRADO] El pedido no existe.', 1;

        IF @propietario <> @usuario_id
            THROW 50027, '[USUARIO_NO_AUTORIZADO] El pedido pertenece a otro cliente.', 1;

        IF @estado NOT IN (N'delivered', N'completed')
            THROW 50034, '[DEVOLUCION_PEDIDO_INVALIDO] Solo los pedidos entregados o completados admiten devoluciones.', 1;

        IF @motivo IS NULL OR LEN(LTRIM(RTRIM(@motivo))) = 0
            THROW 50006, '[PARAMETRO_INVALIDO] El motivo de la devolución es obligatorio.', 1;

        -- El detalle llega como CSV de pares "producto_id:cantidad".
        DECLARE @lineas TABLE (orden INT IDENTITY(1, 1) PRIMARY KEY,
                               producto_id BIGINT,
                               cantidad INT);

        INSERT INTO @lineas (producto_id, cantidad)
        SELECT TRY_CONVERT(BIGINT, LTRIM(RTRIM(CASE WHEN CHARINDEX(':', p.value) > 0
                                                     THEN SUBSTRING(p.value, 1, CHARINDEX(':', p.value) - 1)
                                                     ELSE p.value END))),
               TRY_CONVERT(INT, LTRIM(RTRIM(CASE WHEN CHARINDEX(':', p.value) > 0
                                                 THEN SUBSTRING(p.value, CHARINDEX(':', p.value) + 1, 100)
                                                 ELSE '' END)))
        FROM STRING_SPLIT(@detalle, ',', 1) AS p
        WHERE LTRIM(RTRIM(p.value)) <> '';

        IF NOT EXISTS (SELECT 1 FROM @lineas)
            THROW 50006, '[PARAMETRO_INVALIDO] La devolución debe incluir al menos una línea.', 1;

        IF EXISTS (SELECT 1 FROM @lineas
                   WHERE producto_id IS NULL OR cantidad IS NULL OR cantidad <= 0)
            THROW 50035, '[DEVOLUCION_LINEA_INVALIDA] Las líneas de la devolución no son válidas.', 1;

        IF EXISTS (SELECT 1 FROM @lineas GROUP BY producto_id HAVING COUNT(*) > 1)
            THROW 50035, '[DEVOLUCION_LINEA_INVALIDA] No se puede repetir un producto en la misma devolución.', 1;

        -- Cada producto devuelto tiene que estar en el pedido.
        IF EXISTS (
            SELECT 1
            FROM @lineas l
            WHERE NOT EXISTS (
                SELECT 1 FROM dbo.order_details od
                WHERE od.order_id = @pedido_id AND od.product_id = l.producto_id
            )
        )
            THROW 50035, '[DEVOLUCION_LINEA_INVALIDA] Algún producto no fue comprado en ese pedido.', 1;

        -- La cantidad no puede superar lo comprado ni lo ya devuelto
        -- (las devoluciones rechazadas no cuentan).
        IF EXISTS (
            SELECT 1
            FROM @lineas l
            CROSS APPLY (
                SELECT ISNULL(SUM(od.quantity), 0) AS comprado
                FROM dbo.order_details od
                WHERE od.order_id = @pedido_id AND od.product_id = l.producto_id
            ) c
            CROSS APPLY (
                SELECT ISNULL(SUM(dd.cantidad), 0) AS devuelto
                FROM dbo.devolucion_detalle dd
                JOIN dbo.devolucion d ON d.id = dd.devolucion_id
                WHERE d.pedido_id = @pedido_id
                  AND dd.producto_id = l.producto_id
                  AND d.estado <> N'rechazada'
            ) dv
            WHERE l.cantidad > c.comprado - dv.devuelto
        )
            THROW 50036, '[DEVOLUCION_CANTIDAD_EXCEDIDA] La cantidad supera lo comprado o lo ya devuelto.', 1;

        INSERT INTO dbo.devolucion (pedido_id, usuario_id, motivo, estado, fecha_solicitud, monto_total)
        VALUES (@pedido_id, @usuario_id, LTRIM(RTRIM(@motivo)), N'solicitada', SYSDATETIME(), 0);

        SET @devolucion_id = CAST(SCOPE_IDENTITY() AS BIGINT);

        -- El precio histórico del pedido se congela en la línea; el monto es
        -- el neto de las unidades devueltas (el mismo cálculo del checkout).
        INSERT INTO dbo.devolucion_detalle (devolucion_id, producto_id, cantidad, precio_unitario, monto)
        SELECT @devolucion_id,
               l.producto_id,
               l.cantidad,
               od.price,
               CAST(od.price * l.cantidad
                    - CAST(ROUND(od.price * l.cantidad * od.discount, 0) AS BIGINT) AS BIGINT)
        FROM @lineas l
        JOIN dbo.order_details od
          ON od.order_id = @pedido_id AND od.product_id = l.producto_id;

        UPDATE d
        SET d.monto_total = (SELECT ISNULL(SUM(dd.monto), 0)
                             FROM dbo.devolucion_detalle dd
                             WHERE dd.devolucion_id = d.id)
        FROM dbo.devolucion d
        WHERE d.id = @devolucion_id;

        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END
GO

CREATE OR ALTER PROCEDURE dbo.sp_devoluciones_obtener_por_id
    @devolucion_id BIGINT,
    @usuario_id    BIGINT = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    SELECT d.id,
           d.pedido_id AS order_id,
           d.usuario_id AS user_id,
           u.username AS user_name,
           d.motivo AS reason,
           d.estado AS status,
           d.fecha_solicitud AS requested_at,
           d.fecha_resolucion AS resolved_at,
           d.resuelto_por AS resolved_by,
           d.monto_total AS total_amount,
           ISNULL((SELECT (SELECT dd.producto_id AS product_id,
                                  p.name AS product_name,
                                  dd.cantidad AS quantity,
                                  dd.precio_unitario AS unit_price,
                                  dd.monto AS amount
                           FROM dbo.devolucion_detalle dd
                           JOIN dbo.products p ON p.id = dd.producto_id
                           WHERE dd.devolucion_id = d.id
                           ORDER BY dd.id
                           FOR JSON PATH, INCLUDE_NULL_VALUES)), '[]') AS detail
    FROM dbo.devolucion d
    JOIN dbo.users u ON u.id = d.usuario_id
    WHERE d.id = @devolucion_id
      AND (@usuario_id IS NULL OR d.usuario_id = @usuario_id);
END
GO

CREATE OR ALTER PROCEDURE dbo.sp_devoluciones_listar_propias
    @usuario_id BIGINT,
    @estado    NVARCHAR(20) = NULL,
    @offset    INT          = 0,
    @limit     INT          = 50
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF @limit IS NULL OR @limit <= 0 OR @limit > 500
        THROW 50006, '[PARAMETRO_INVALIDO] El límite debe estar entre 1 y 500.', 1;

    IF @estado IS NOT NULL AND @estado NOT IN (N'solicitada', N'aprobada', N'rechazada', N'completada')
        THROW 50038, '[DEVOLUCION_ESTADO_INVALIDO] El estado de la devolución no es válido.', 1;

    SELECT d.id,
           d.pedido_id AS order_id,
           d.usuario_id AS user_id,
           u.username AS user_name,
           d.motivo AS reason,
           d.estado AS status,
           d.fecha_solicitud AS requested_at,
           d.fecha_resolucion AS resolved_at,
           d.resuelto_por AS resolved_by,
           d.monto_total AS total_amount,
           ISNULL((SELECT (SELECT dd.producto_id AS product_id,
                                  p.name AS product_name,
                                  dd.cantidad AS quantity,
                                  dd.precio_unitario AS unit_price,
                                  dd.monto AS amount
                           FROM dbo.devolucion_detalle dd
                           JOIN dbo.products p ON p.id = dd.producto_id
                           WHERE dd.devolucion_id = d.id
                           ORDER BY dd.id
                           FOR JSON PATH, INCLUDE_NULL_VALUES)), '[]') AS detail
    FROM dbo.devolucion d
    JOIN dbo.users u ON u.id = d.usuario_id
    WHERE d.usuario_id = @usuario_id
      AND (@estado IS NULL OR d.estado = @estado)
    ORDER BY d.fecha_solicitud DESC, d.id DESC
    OFFSET ISNULL(@offset, 0) ROWS FETCH NEXT @limit ROWS ONLY;
END
GO

CREATE OR ALTER PROCEDURE dbo.sp_devoluciones_listar_todas
    @estado     NVARCHAR(20) = NULL,
    @pedido_id  BIGINT       = NULL,
    @usuario_id BIGINT       = NULL,
    @desde      DATE         = NULL,
    @hasta      DATE         = NULL,
    @offset     INT          = 0,
    @limit      INT          = 50
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF @limit IS NULL OR @limit <= 0 OR @limit > 500
        THROW 50006, '[PARAMETRO_INVALIDO] El límite debe estar entre 1 y 500.', 1;

    IF @estado IS NOT NULL AND @estado NOT IN (N'solicitada', N'aprobada', N'rechazada', N'completada')
        THROW 50038, '[DEVOLUCION_ESTADO_INVALIDO] El estado de la devolución no es válido.', 1;

    SELECT d.id,
           d.pedido_id AS order_id,
           d.usuario_id AS user_id,
           u.username AS user_name,
           d.motivo AS reason,
           d.estado AS status,
           d.fecha_solicitud AS requested_at,
           d.fecha_resolucion AS resolved_at,
           d.resuelto_por AS resolved_by,
           d.monto_total AS total_amount,
           ISNULL((SELECT (SELECT dd.producto_id AS product_id,
                                  p.name AS product_name,
                                  dd.cantidad AS quantity,
                                  dd.precio_unitario AS unit_price,
                                  dd.monto AS amount
                           FROM dbo.devolucion_detalle dd
                           JOIN dbo.products p ON p.id = dd.producto_id
                           WHERE dd.devolucion_id = d.id
                           ORDER BY dd.id
                           FOR JSON PATH, INCLUDE_NULL_VALUES)), '[]') AS detail
    FROM dbo.devolucion d
    JOIN dbo.users u ON u.id = d.usuario_id
    WHERE (@estado IS NULL OR d.estado = @estado)
      AND (@pedido_id IS NULL OR d.pedido_id = @pedido_id)
      AND (@usuario_id IS NULL OR d.usuario_id = @usuario_id)
      AND (@desde IS NULL OR CAST(d.fecha_solicitud AS DATE) >= @desde)
      AND (@hasta IS NULL OR CAST(d.fecha_solicitud AS DATE) <= @hasta)
    ORDER BY d.fecha_solicitud DESC, d.id DESC
    OFFSET ISNULL(@offset, 0) ROWS FETCH NEXT @limit ROWS ONLY;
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

    DECLARE @pedido_id BIGINT, @estado_actual VARCHAR(20), @bodega_id BIGINT;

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

        -- Reintegro de existencias: SOLO las líneas devueltas y una sola vez
        -- (mismo patrón `NOT EXISTS` que `sp_pedidos_cambiar_estado`).
        IF @estado IN (N'aprobada', N'completada')
        BEGIN
            SELECT TOP (1) @bodega_id = w.id
            FROM dbo.warehouses w
            WHERE w.is_active = 1
            ORDER BY w.id;

            IF @bodega_id IS NOT NULL
            BEGIN
                DECLARE @reintegros TABLE (producto_id BIGINT PRIMARY KEY,
                                           cantidad INT,
                                           old_quantity INT);

                INSERT INTO @reintegros (producto_id, cantidad, old_quantity)
                SELECT dd.producto_id,
                       SUM(dd.cantidad),
                       ISNULL(st.quantity, 0)
                FROM dbo.devolucion_detalle dd
                LEFT JOIN dbo.stock st
                       ON st.product_id = dd.producto_id
                      AND st.warehouse_id = @bodega_id
                WHERE dd.devolucion_id = @devolucion_id
                  AND NOT EXISTS (
                      SELECT 1
                      FROM dbo.audit_inventory ai
                      WHERE ai.order_id = @pedido_id
                        AND ai.product_id = dd.producto_id
                        AND ai.action = N'add'
                        AND ai.reason = N'return'
                  )
                GROUP BY dd.producto_id, st.quantity;

                IF EXISTS (SELECT 1 FROM @reintegros)
                BEGIN
                    UPDATE st
                    SET quantity = ISNULL(st.quantity, 0) + r.cantidad
                    FROM dbo.stock st
                    JOIN @reintegros r ON r.producto_id = st.product_id
                    WHERE st.warehouse_id = @bodega_id;

                    INSERT INTO dbo.audit_inventory (warehouse_id, product_id, action, reason,
                                                     old_quantity, new_quantity, changed_by,
                                                     created_at, order_id, quantity, nota)
                    SELECT @bodega_id, r.producto_id, N'add', N'return',
                           r.old_quantity, r.old_quantity + r.cantidad,
                           @usuario_id, SYSDATETIME(), @pedido_id, r.cantidad,
                           CONCAT('Devolución ', @devolucion_id, ' del pedido ', @pedido_id)
                    FROM @reintegros r;
                END
            END
        END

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

/* ---------------------------------------------------------------------
   5. Privilegios del rol de aplicación
   --------------------------------------------------------------------- */
GRANT EXECUTE ON OBJECT::dbo.sp_resenas_listar_todas TO [LudikardAppRole];
GRANT EXECUTE ON OBJECT::dbo.sp_resenas_obtener_moderacion TO [LudikardAppRole];
GRANT EXECUTE ON OBJECT::dbo.sp_AprobarResena TO [LudikardAppRole];
GRANT EXECUTE ON OBJECT::dbo.sp_Resenas_DescartarSpam TO [LudikardAppRole];
GRANT EXECUTE ON OBJECT::dbo.sp_devoluciones_solicitar TO [LudikardAppRole];
GRANT EXECUTE ON OBJECT::dbo.sp_devoluciones_obtener_por_id TO [LudikardAppRole];
GRANT EXECUTE ON OBJECT::dbo.sp_devoluciones_listar_propias TO [LudikardAppRole];
GRANT EXECUTE ON OBJECT::dbo.sp_devoluciones_listar_todas TO [LudikardAppRole];
GRANT EXECUTE ON OBJECT::dbo.sp_devoluciones_resolver TO [LudikardAppRole];
GO

PRINT 'Ludikard V8: devoluciones y moderación de reseñas listas.';
GO
