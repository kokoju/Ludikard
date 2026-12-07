-- Autenticación y perfil.

CREATE PROCEDURE dbo.sp_usuarios_activar_avatar
    @usuario_id BIGINT,
    @avatar_url NVARCHAR(500),
    @avatar_nombre NVARCHAR(255),
    @avatar_extension VARCHAR(10),
    @avatar_tamano BIGINT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    BEGIN TRY
        BEGIN TRANSACTION;

        DECLARE @actual BIGINT, @file_id BIGINT, @avatar_id BIGINT;
        SELECT @actual = avatar_id FROM dbo.users WITH (UPDLOCK, HOLDLOCK) WHERE id = @usuario_id;
        IF @@ROWCOUNT = 0
            THROW 50017, '[USUARIO_NO_ENCONTRADO] El usuario no existe.', 1;

        IF NOT EXISTS (
            SELECT 1 FROM dbo.avatars a JOIN dbo.files f ON f.id = a.file_id
            WHERE a.id = @actual AND a.is_active = 1
              AND f.file_url COLLATE Latin1_General_100_BIN2 = @avatar_url COLLATE Latin1_General_100_BIN2
        )
        BEGIN
            DECLARE @tipo BIGINT = (SELECT id FROM dbo.filetypes WHERE extension = @avatar_extension);
            IF @tipo IS NULL OR @avatar_nombre IS NULL OR @avatar_tamano IS NULL OR @avatar_tamano < 0
                THROW 50006, '[PARAMETRO_INVALIDO] Los datos del avatar no son válidos.', 1;

            INSERT INTO dbo.files (file_name, file_url, file_size, file_type_id)
            VALUES (@avatar_nombre, @avatar_url, @avatar_tamano, @tipo);
            SET @file_id = SCOPE_IDENTITY();

            UPDATE dbo.avatars SET is_active = 0 WHERE user_id = @usuario_id AND is_active = 1;
            INSERT INTO dbo.avatars (user_id, file_id, is_active) VALUES (@usuario_id, @file_id, 1);
            SET @avatar_id = SCOPE_IDENTITY();

            UPDATE dbo.users SET avatar_id = @avatar_id WHERE id = @usuario_id;
        END;

        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END;
GO

CREATE PROCEDURE dbo.sp_usuarios_actualizar
    @usuario_id   BIGINT,
    @first_name   NVARCHAR(100) = NULL,
    @last_name    NVARCHAR(100) = NULL,
    @email        NVARCHAR(255) = NULL,
    @phone_number NVARCHAR(20)  = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    BEGIN TRY
        BEGIN TRANSACTION;

        IF NOT EXISTS (SELECT 1 FROM dbo.users WHERE id = @usuario_id)
            THROW 50017, '[USUARIO_NO_ENCONTRADO] El usuario no existe.', 1;

        IF @email IS NOT NULL AND EXISTS (SELECT 1 FROM dbo.users WHERE email = @email AND id <> @usuario_id)
            THROW 50008, '[DUPLICADO] Ya existe un usuario registrado con ese correo.', 1;

        UPDATE dbo.users
        SET first_name   = COALESCE(@first_name, first_name),
            last_name    = COALESCE(@last_name, last_name),
            email        = COALESCE(@email, email),
            phone_number = CASE WHEN @phone_number IS NULL THEN phone_number ELSE @phone_number END
        WHERE id = @usuario_id;

        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END
GO

CREATE PROCEDURE dbo.sp_usuarios_cambiar_password
    @usuario_id    BIGINT,
    @password_hash NVARCHAR(100)
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    BEGIN TRY
        BEGIN TRANSACTION;

        IF @password_hash IS NULL
           OR LEN(@password_hash) < 20
           OR LEFT(@password_hash, 4) NOT IN (N'$2a$', N'$2b$', N'$2y$')
            THROW 50006, '[PARAMETRO_INVALIDO] La contraseña debe enviarse como hash bcrypt.', 1;

        IF NOT EXISTS (SELECT 1 FROM dbo.users WHERE id = @usuario_id)
            THROW 50017, '[USUARIO_NO_ENCONTRADO] El usuario no existe.', 1;

        UPDATE dbo.users
        SET password_hash         = @password_hash,
            last_password_change  = SYSDATETIME()
        WHERE id = @usuario_id;

        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END
GO

CREATE PROCEDURE dbo.sp_usuarios_listar_avatares
    @usuario_id BIGINT
AS
BEGIN
    SET NOCOUNT ON;

    SELECT a.id, f.file_url AS avatar_url, f.uploaded_at,
           CONVERT(BIT, CASE WHEN a.is_active = 1 AND a.id = u.avatar_id THEN 1 ELSE 0 END) AS is_active
    FROM dbo.avatars a
    JOIN dbo.users u ON u.id = a.user_id
    JOIN dbo.files f ON f.id = a.file_id
    WHERE a.user_id = @usuario_id
    ORDER BY is_active DESC, f.uploaded_at DESC, a.id DESC;
END
GO

CREATE PROCEDURE dbo.sp_usuarios_obtener_por_email
    @email NVARCHAR(255)
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    SELECT u.id,
           u.username,
           u.first_name,
           u.last_name,
           u.email,
           u.phone_number,
           u.password_hash,
           f.file_url AS avatar_url,
           u.role,
           u.is_active,
           u.joined_at,
           u.last_login,
           u.last_password_change
    FROM dbo.users u
    LEFT JOIN dbo.avatars a ON a.id = u.avatar_id AND a.is_active = 1
    LEFT JOIN dbo.files   f ON f.id = a.file_id
    WHERE u.email = @email;
END
GO

CREATE PROCEDURE dbo.sp_usuarios_obtener_por_id
    @usuario_id BIGINT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    SELECT u.id,
           u.username,
           u.first_name,
           u.last_name,
           u.email,
           u.phone_number,
           f.file_url AS avatar_url,
           u.role,
           u.is_active,
           u.joined_at,
           u.last_login,
           u.last_password_change
    FROM dbo.users u
    LEFT JOIN dbo.avatars a ON a.id = u.avatar_id AND a.is_active = 1
    LEFT JOIN dbo.files   f ON f.id = a.file_id
    WHERE u.id = @usuario_id;
END
GO

/* =====================================================================
   1. USUARIOS
   ===================================================================== */

CREATE PROCEDURE dbo.sp_usuarios_registrar
    @username      NVARCHAR(30),
    @first_name    NVARCHAR(100),
    @last_name     NVARCHAR(100),
    @email         NVARCHAR(255),
    @phone_number  NVARCHAR(20)  = NULL,
    @password_hash NVARCHAR(100),
    @role          NVARCHAR(10)  = N'client',
    @usuario_id    BIGINT        OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    BEGIN TRY
        BEGIN TRANSACTION;

        IF @username IS NULL OR LEN(LTRIM(RTRIM(@username))) < 3
            THROW 50006, '[PARAMETRO_INVALIDO] El nombre de usuario debe tener al menos 3 caracteres.', 1;

        IF @email IS NULL OR LEN(LTRIM(RTRIM(@email))) < 5
            THROW 50006, '[PARAMETRO_INVALIDO] El correo es obligatorio y debe ser válido.', 1;

        IF @role NOT IN (N'client', N'admin')
            THROW 50006, '[PARAMETRO_INVALIDO] El rol debe ser "client" o "admin".', 1;

        IF @password_hash IS NULL
           OR LEN(@password_hash) < 20
           OR LEFT(@password_hash, 4) NOT IN (N'$2a$', N'$2b$', N'$2y$')
            THROW 50006, '[PARAMETRO_INVALIDO] La contraseña debe enviarse como hash bcrypt.', 1;

        IF EXISTS (SELECT 1 FROM dbo.users WHERE email = @email)
            THROW 50008, '[DUPLICADO] Ya existe un usuario registrado con ese correo.', 1;

        IF EXISTS (SELECT 1 FROM dbo.users WHERE username = @username)
            THROW 50008, '[DUPLICADO] Ya existe un usuario registrado con ese nombre de usuario.', 1;

        INSERT INTO dbo.users (username, first_name, last_name, email, phone_number,
                               password_hash, role, joined_at, is_active)
        VALUES (@username, @first_name, @last_name, @email, @phone_number,
                @password_hash, @role, SYSDATETIME(), 1);

        SET @usuario_id = CAST(SCOPE_IDENTITY() AS BIGINT);

        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END
GO

CREATE PROCEDURE dbo.sp_usuarios_registrar_ultimo_acceso
    @usuario_id BIGINT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    BEGIN TRY
        BEGIN TRANSACTION;

        UPDATE dbo.users SET last_login = SYSDATETIME() WHERE id = @usuario_id;

        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END
GO

CREATE PROCEDURE dbo.sp_ValidarCredencialesUsuario
    @email         NVARCHAR(255),
    @password_hash NVARCHAR(100) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @hash VARCHAR(100), @usuario_id BIGINT, @rol VARCHAR(10), @activo BIT;

    SELECT @hash = u.password_hash, @usuario_id = u.id, @rol = u.role, @activo = u.is_active
    FROM dbo.users u
    WHERE u.email = @email;

    IF @usuario_id IS NULL
        THROW 50007, '[NO_ENCONTRADO] No existe un usuario registrado con ese correo.', 1;

    IF @activo = 0
        THROW 50018, '[USUARIO_INACTIVO] El usuario está inactivo.', 1;

    IF @password_hash IS NOT NULL AND @password_hash <> @hash
        THROW 50007, '[NO_ENCONTRADO] Las credenciales no coinciden.', 1;

    SELECT @usuario_id AS usuario_id,
           @rol       AS role,
           @activo    AS is_active,
           @hash      AS password_hash;
END
GO

-- Catálogo público.

CREATE PROCEDURE dbo.sp_categorias_listar
    @busqueda  NVARCHAR(100) = NULL,
    @is_active BIT           = NULL,
    @offset    INT           = 0,
    @limit     INT           = 50
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF @limit IS NULL OR @limit <= 0 OR @limit > 500
        THROW 50006, '[PARAMETRO_INVALIDO] El límite debe estar entre 1 y 500.', 1;

    SELECT c.id,
           c.name,
           c.is_active,
           c.created_at,
           c.updated_at
    FROM dbo.categories c
    WHERE (@busqueda IS NULL OR c.name LIKE N'%' + @busqueda + N'%')
      AND (@is_active IS NULL OR c.is_active = @is_active)
    ORDER BY c.name
    OFFSET ISNULL(@offset, 0) ROWS FETCH NEXT @limit ROWS ONLY;
END
GO

CREATE PROCEDURE dbo.sp_categorias_obtener_por_id
    @categoria_id BIGINT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    SELECT c.id,
           c.name,
           c.is_active,
           c.created_at,
           c.updated_at
    FROM dbo.categories c
    WHERE c.id = @categoria_id;
END
GO

CREATE PROCEDURE dbo.sp_marcas_listar
    @busqueda  NVARCHAR(100) = NULL,
    @is_active BIT           = NULL,
    @offset    INT           = 0,
    @limit     INT           = 50
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF @limit IS NULL OR @limit <= 0 OR @limit > 500
        THROW 50006, '[PARAMETRO_INVALIDO] El límite debe estar entre 1 y 500.', 1;

    SELECT b.id,
           b.name,
           b.slug,
           b.web_url,
           b.logo_url,
           b.description,
           b.is_active,
           b.created_at,
           b.updated_at
    FROM dbo.brands b
    WHERE (@busqueda IS NULL OR b.name LIKE N'%' + @busqueda + N'%' OR b.slug LIKE N'%' + @busqueda + N'%')
      AND (@is_active IS NULL OR b.is_active = @is_active)
    ORDER BY b.name
    OFFSET ISNULL(@offset, 0) ROWS FETCH NEXT @limit ROWS ONLY;
END
GO

CREATE PROCEDURE dbo.sp_marcas_obtener_por_id
    @marca_id BIGINT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    SELECT b.id,
           b.name,
           b.slug,
           b.web_url,
           b.logo_url,
           b.description,
           b.is_active,
           b.created_at,
           b.updated_at
    FROM dbo.brands b
    WHERE b.id = @marca_id;
END
GO

CREATE PROCEDURE dbo.sp_productos_catalogo
    @q    NVARCHAR(100) = NULL,
    @marca_id    BIGINT        = NULL,
    @categoria_id BIGINT       = NULL,
    @precio_min  INT           = NULL,
    @precio_max  INT           = NULL,
    @orden       NVARCHAR(20)  = N'nombre_asc',
    @offset      INT           = 0,
    @limit       INT           = 50,
    @tipo        VARCHAR(12)   = NULL,
    @pagina      INT           = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF @orden IS NULL
       OR @orden NOT IN (N'precio_asc', N'precio_desc', N'nombre_asc', N'nombre_desc')
        THROW 50024, '[ORDEN_ESTADO_INVALIDO] El criterio de ordenamiento no es válido.', 1;

    IF @limit IS NULL OR @limit <= 0 OR @limit > 500
        THROW 50006, '[PARAMETRO_INVALIDO] El límite debe estar entre 1 y 500.', 1;

    IF @tipo IS NOT NULL AND @tipo NOT IN ('preventas', 'expansiones')
        THROW 50006, '[PARAMETRO_INVALIDO] El tipo de producto no es válido.', 1;

    DECLARE @patron NVARCHAR(202);
    SET @q = NULLIF(TRIM(@q), N'');
    IF @q IS NOT NULL
        SET @patron = N'%' + REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
            @q, N'~', N'~~'), N'%', N'~%'), N'_', N'~_'), N'[', N'~['), N']', N'~]') + N'%';

    SELECT p.id INTO #catalogo_filtrado
    FROM dbo.products p
    JOIN dbo.brands marca ON marca.id = p.brand
    WHERE p.is_active = 1
      AND (@tipo IS NULL
           OR (@tipo = 'preventas' AND (p.is_preorder = 1 OR p.estado_lanzamiento IN ('preventas', 'anunciado')))
           OR (@tipo = 'expansiones' AND p.is_expansion = 1))
      AND (@patron IS NULL
           OR p.name COLLATE Latin1_General_100_CI_AI_SC LIKE @patron ESCAPE N'~'
           OR p.description COLLATE Latin1_General_100_CI_AI_SC LIKE @patron ESCAPE N'~'
           OR p.gtin COLLATE Latin1_General_100_CI_AI_SC LIKE @patron ESCAPE N'~'
           OR marca.name COLLATE Latin1_General_100_CI_AI_SC LIKE @patron ESCAPE N'~')
      AND (@marca_id     IS NULL OR p.brand = @marca_id)
      AND (@categoria_id IS NULL OR EXISTS (SELECT 1 FROM dbo.product_categories pc
                                             WHERE pc.product_id = p.id AND pc.category_id = @categoria_id))
      AND (@precio_min IS NULL OR p.price >= @precio_min)
      AND (@precio_max IS NULL OR p.price <= @precio_max)

    DECLARE @total INT, @total_paginas INT;
    IF @pagina IS NOT NULL
    BEGIN
        SELECT @total = COUNT(*) FROM #catalogo_filtrado;
        SET @total_paginas = @total / @limit + CASE WHEN @total % @limit > 0 THEN 1 ELSE 0 END;
        SET @pagina = CASE
            WHEN @total_paginas = 0 OR @pagina < 1 THEN 1
            WHEN @pagina > @total_paginas THEN @total_paginas
            ELSE @pagina
        END;
        SET @offset = (@pagina - 1) * @limit;
    END;

    SELECT p.id,
           p.gtin,
           p.name,
           p.price,
           p.discount,
           p.description,
           p.brand,
           b.name       AS brand_name,
           ISNULL((SELECT '[' + STRING_AGG(CAST(pc.category_id AS VARCHAR(20)), ',') WITHIN GROUP (ORDER BY pc.category_id) + ']'
                   FROM dbo.product_categories pc WHERE pc.product_id = p.id), '[]') AS category_ids,
           ISNULL((SELECT '[' + STRING_AGG(N'"' + REPLACE(REPLACE(c.name, '\', '\\'), '"', '\"') + N'"', ',') WITHIN GROUP (ORDER BY c.name) + ']'
                   FROM dbo.product_categories pc JOIN dbo.categories c ON c.id = pc.category_id
                   WHERE pc.product_id = p.id), '[]') AS category_names,
           ISNULL((SELECT '[' + STRING_AGG(N'"' + REPLACE(REPLACE(f.file_url, '\', '\\'), '"', '\"') + N'"', ',') WITHIN GROUP (ORDER BY pi.number_image) + ']'
                   FROM dbo.product_images pi JOIN dbo.files f ON f.id = pi.image_id
                   WHERE pi.product_id = p.id), '[]') AS image_urls,
           p.is_active,
           p.is_expansion,
           p.base_game_id,
           p.is_preorder,
           p.estado_lanzamiento,
           p.release_date,
           ISNULL(stk.stock_total, 0)    AS stock_total,
           rev.calificacion_promedio,
           rev.resenas_count,
           p.created_at,
           p.updated_at
    FROM dbo.products p
    JOIN #catalogo_filtrado f ON f.id = p.id
    JOIN dbo.brands b ON b.id = p.brand
    OUTER APPLY (
        SELECT SUM(s.quantity) AS stock_total
        FROM dbo.stock s JOIN dbo.warehouses w ON w.id = s.warehouse_id AND w.is_active = 1
        WHERE s.product_id = p.id
    ) stk
    OUTER APPLY (
        SELECT CAST(AVG(r.score) AS NUMERIC(3,2)) AS calificacion_promedio,
               COUNT(*)                         AS resenas_count
        FROM dbo.reviews r
        WHERE r.product_id = p.id AND r.is_active = 1
    ) rev
    ORDER BY CASE @orden
                 WHEN N'precio_asc'  THEN p.price END ASC,
             CASE @orden
                 WHEN N'precio_desc' THEN p.price END DESC,
             CASE @orden
                 WHEN N'nombre_asc'  THEN p.name END ASC,
             CASE @orden
                 WHEN N'nombre_desc' THEN p.name END DESC,
             p.id
    OFFSET ISNULL(@offset, 0) ROWS FETCH NEXT @limit ROWS ONLY;

    IF @pagina IS NOT NULL
        SELECT @total AS total, @total_paginas AS total_paginas, @pagina AS pagina;
END
GO

CREATE PROCEDURE dbo.sp_productos_destacados
    @cantidad INT = 8
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF @cantidad IS NULL OR @cantidad <= 0 OR @cantidad > 100
        THROW 50006, '[PARAMETRO_INVALIDO] La cantidad debe estar entre 1 y 100.', 1;

    SELECT TOP (@cantidad)
           p.id,
           p.gtin,
           p.name,
           p.price,
           p.discount,
           p.description,
           p.brand,
           b.name       AS brand_name,
           ISNULL((SELECT '[' + STRING_AGG(CAST(pc.category_id AS VARCHAR(20)), ',') WITHIN GROUP (ORDER BY pc.category_id) + ']'
                   FROM dbo.product_categories pc WHERE pc.product_id = p.id), '[]') AS category_ids,
           ISNULL((SELECT '[' + STRING_AGG(N'"' + REPLACE(REPLACE(c.name, '\', '\\'), '"', '\"') + N'"', ',') WITHIN GROUP (ORDER BY c.name) + ']'
                   FROM dbo.product_categories pc JOIN dbo.categories c ON c.id = pc.category_id
                   WHERE pc.product_id = p.id), '[]') AS category_names,
           ISNULL((SELECT '[' + STRING_AGG(N'"' + REPLACE(REPLACE(f.file_url, '\', '\\'), '"', '\"') + N'"', ',') WITHIN GROUP (ORDER BY pi.number_image) + ']'
                   FROM dbo.product_images pi JOIN dbo.files f ON f.id = pi.image_id
                   WHERE pi.product_id = p.id), '[]') AS image_urls,
           p.is_active,
           p.is_expansion,
           p.base_game_id,
           p.is_preorder,
           p.release_date,
           ISNULL(stk.stock_total, 0) AS stock_total,
           rev.calificacion_promedio,
           rev.resenas_count,
           p.created_at,
           p.updated_at
    FROM dbo.products p
    JOIN dbo.brands b ON b.id = p.brand
    OUTER APPLY (
        SELECT SUM(s.quantity) AS stock_total
        FROM dbo.stock s JOIN dbo.warehouses w ON w.id = s.warehouse_id AND w.is_active = 1
        WHERE s.product_id = p.id
    ) stk
    OUTER APPLY (
        SELECT CAST(AVG(r.score) AS NUMERIC(3,2)) AS calificacion_promedio,
               COUNT(*)                         AS resenas_count
        FROM dbo.reviews r
        WHERE r.product_id = p.id AND r.is_active = 1
    ) rev
    WHERE p.is_active = 1 AND p.is_featured = 1
    ORDER BY p.name
    ;
END
GO

CREATE PROCEDURE dbo.sp_productos_obtener_detalle
    @producto_id BIGINT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    SELECT p.id,
           p.gtin,
           p.name,
           p.price,
           p.discount,
           descuento.fraccion AS descuento_vigente,
           p.price - CAST(ROUND(p.price * descuento.fraccion, 0) AS BIGINT) AS precio_vigente,
           ISNULL((SELECT '[' + STRING_AGG(CONVERT(VARCHAR(MAX), e.id), ',')
                       WITHIN GROUP (ORDER BY e.id) + ']'
                   FROM dbo.products e WHERE e.base_game_id = p.id AND e.is_active = 1), '[]') AS expansion_ids,
           p.description,
           p.brand,
           b.name       AS brand_name,
           ISNULL((SELECT '[' + STRING_AGG(CAST(pc.category_id AS VARCHAR(20)), ',') WITHIN GROUP (ORDER BY pc.category_id) + ']'
                   FROM dbo.product_categories pc WHERE pc.product_id = p.id), '[]') AS category_ids,
           ISNULL((SELECT '[' + STRING_AGG(N'"' + REPLACE(REPLACE(c.name, '\', '\\'), '"', '\"') + N'"', ',') WITHIN GROUP (ORDER BY c.name) + ']'
                   FROM dbo.product_categories pc JOIN dbo.categories c ON c.id = pc.category_id
                   WHERE pc.product_id = p.id), '[]') AS category_names,
           ISNULL((SELECT '[' + STRING_AGG(N'"' + REPLACE(REPLACE(f.file_url, '\', '\\'), '"', '\"') + N'"', ',') WITHIN GROUP (ORDER BY pi.number_image) + ']'
                   FROM dbo.product_images pi JOIN dbo.files f ON f.id = pi.image_id
                   WHERE pi.product_id = p.id), '[]') AS image_urls,
           p.is_active,
           p.is_expansion,
           p.base_game_id,
           p.is_preorder,
           p.release_date,
           p.cost,
           p.is_featured,
           p.estado_lanzamiento,
           ISNULL(stk.stock_total, 0)     AS stock_total,
           ISNULL(stk.disponibilidad, 0)  AS disponibilidad,
           rev.calificacion_promedio,
           rev.resenas_count,
           p.created_at,
           p.updated_at
    FROM dbo.products p
    JOIN dbo.brands b ON b.id = p.brand
    OUTER APPLY (
        SELECT ISNULL(MAX(pr.discount), 0) AS fraccion
        FROM dbo.product_categories pc
        JOIN dbo.promotions pr ON pr.category_id = pc.category_id AND pr.is_active = 1
        WHERE pc.product_id = p.id AND SYSDATETIME() BETWEEN pr.start_date AND pr.end_date
    ) promo
    CROSS APPLY (VALUES (CASE WHEN promo.fraccion > p.discount THEN promo.fraccion ELSE p.discount END)) descuento(fraccion)
    OUTER APPLY (
        SELECT SUM(s.quantity)        AS stock_total,
               SUM(CASE WHEN w.is_active = 1 THEN s.quantity ELSE 0 END) AS disponibilidad
        FROM dbo.stock s JOIN dbo.warehouses w ON w.id = s.warehouse_id
        WHERE s.product_id = p.id
    ) stk
    OUTER APPLY (
        SELECT CAST(AVG(CONVERT(DECIMAL(5,2), r.score)) AS NUMERIC(3,2)) AS calificacion_promedio,
               COUNT(*)                         AS resenas_count
        FROM dbo.reviews r
        WHERE r.product_id = p.id AND r.is_active = 1
    ) rev
    WHERE p.id = @producto_id;
END
GO

CREATE PROCEDURE dbo.sp_productos_ofertas_vigentes
    @cantidad INT = 8
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF @cantidad IS NULL OR @cantidad <= 0 OR @cantidad > 100
        THROW 50006, '[PARAMETRO_INVALIDO] La cantidad debe estar entre 1 y 100.', 1;

    SELECT TOP (@cantidad)
           p.id,
           p.gtin,
           p.name,
           p.price,
           p.discount,
           p.description,
           p.brand,
           b.name       AS brand_name,
           ISNULL((SELECT '[' + STRING_AGG(CAST(pc.category_id AS VARCHAR(20)), ',') WITHIN GROUP (ORDER BY pc.category_id) + ']'
                   FROM dbo.product_categories pc WHERE pc.product_id = p.id), '[]') AS category_ids,
           ISNULL((SELECT '[' + STRING_AGG(N'"' + REPLACE(REPLACE(c.name, '\', '\\'), '"', '\"') + N'"', ',') WITHIN GROUP (ORDER BY c.name) + ']'
                   FROM dbo.product_categories pc JOIN dbo.categories c ON c.id = pc.category_id
                   WHERE pc.product_id = p.id), '[]') AS category_names,
           ISNULL((SELECT '[' + STRING_AGG(N'"' + REPLACE(REPLACE(f.file_url, '\', '\\'), '"', '\"') + N'"', ',') WITHIN GROUP (ORDER BY pi.number_image) + ']'
                   FROM dbo.product_images pi JOIN dbo.files f ON f.id = pi.image_id
                   WHERE pi.product_id = p.id), '[]') AS image_urls,
           p.is_active,
           p.is_expansion,
           p.base_game_id,
           p.is_preorder,
           p.release_date,
           ISNULL(stk.stock_total, 0) AS stock_total,
           rev.calificacion_promedio,
           rev.resenas_count,
           p.created_at,
           p.updated_at
    FROM dbo.products p
    JOIN dbo.brands b ON b.id = p.brand
    OUTER APPLY (
        SELECT SUM(s.quantity) AS stock_total
        FROM dbo.stock s JOIN dbo.warehouses w ON w.id = s.warehouse_id AND w.is_active = 1
        WHERE s.product_id = p.id
    ) stk
    OUTER APPLY (
        SELECT CAST(AVG(r.score) AS NUMERIC(3,2)) AS calificacion_promedio,
               COUNT(*)                         AS resenas_count
        FROM dbo.reviews r
        WHERE r.product_id = p.id AND r.is_active = 1
    ) rev
    WHERE p.is_active = 1
      AND (p.discount > 0
           OR EXISTS (SELECT 1
                      FROM dbo.product_categories pc
                      JOIN dbo.promotions pr ON pr.category_id = pc.category_id
                                           AND pr.is_active = 1
                                           AND pr.start_date <= SYSDATETIME()
                                           AND pr.end_date   >= SYSDATETIME()
                      WHERE pc.product_id = p.id))
    ORDER BY p.discount DESC, p.name;
END
GO

CREATE PROCEDURE dbo.sp_ConsultarCatalogoProductos
    @busqueda     NVARCHAR(100) = NULL,
    @marca_id     BIGINT        = NULL,
    @categoria_id BIGINT        = NULL,
    @precio_min   INT           = NULL,
    @precio_max   INT           = NULL,
    @orden        NVARCHAR(20)  = N'nombre_asc',
    @offset       INT           = 0,
    @limit        INT           = 50
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    EXEC dbo.sp_productos_catalogo @q = @busqueda, @marca_id = @marca_id,
                                   @categoria_id = @categoria_id, @precio_min = @precio_min,
                                   @precio_max = @precio_max, @orden = @orden,
                                   @offset = @offset, @limit = @limit;
END
GO

-- Direcciones y envíos.

CREATE PROCEDURE dbo.sp_direcciones_actualizar
    @direccion_id BIGINT,
    @usuario_id   BIGINT,
    @province     NVARCHAR(100) = NULL,
    @city         NVARCHAR(100) = NULL,
    @zip_code     NVARCHAR(20)  = NULL,
    @line_1       NVARCHAR(255) = NULL,
    @line_2       NVARCHAR(255) = NULL,
    @latitude     DECIMAL(9, 6) = NULL,
    @longitude    DECIMAL(9, 6) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    BEGIN TRY
        BEGIN TRANSACTION;

        IF NOT EXISTS (SELECT 1 FROM dbo.address WHERE id = @direccion_id AND user_id = @usuario_id AND is_active = 1)
            THROW 50011, '[DIRECCION_INVALIDA] La dirección no existe o no pertenece al usuario.', 1;

        UPDATE dbo.address
        SET province  = COALESCE(@province, province),
            city      = COALESCE(@city, city),
            zip_code  = COALESCE(@zip_code, zip_code),
            line_1    = COALESCE(@line_1, line_1),
            line_2    = CASE WHEN @line_2 IS NULL THEN line_2 ELSE @line_2 END,
            latitude  = COALESCE(@latitude, latitude),
            longitude = COALESCE(@longitude, longitude),
            updated_at = SYSDATETIME()
        WHERE id = @direccion_id;

        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END
GO

/* =====================================================================
   6. DIRECCIONES
   ===================================================================== */

CREATE PROCEDURE dbo.sp_direcciones_crear
    @usuario_id   BIGINT,
    @province     NVARCHAR(100),
    @city         NVARCHAR(100),
    @zip_code     NVARCHAR(20),
    @line_1       NVARCHAR(255),
    @line_2       NVARCHAR(255) = NULL,
    @latitude     DECIMAL(9, 6),
    @longitude    DECIMAL(9, 6),
    @direccion_id BIGINT        OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    BEGIN TRY
        BEGIN TRANSACTION;

        IF NOT EXISTS (SELECT 1 FROM dbo.users WHERE id = @usuario_id AND is_active = 1)
            THROW 50017, '[USUARIO_NO_ENCONTRADO] El usuario no existe o está inactivo.', 1;

        IF @province IS NULL OR @city IS NULL OR @zip_code IS NULL OR @line_1 IS NULL
            THROW 50031, '[CAMPOS_OBLIGATORIOS] Provincia, ciudad, código postal y línea principal son obligatorios.', 1;

        INSERT INTO dbo.address (user_id, province, city, zip_code, line_1, line_2,
                                 latitude, longitude, created_at, updated_at, is_active)
        VALUES (@usuario_id, @province, @city, @zip_code, @line_1, @line_2,
                @latitude, @longitude, SYSDATETIME(), SYSDATETIME(), 1);

        SET @direccion_id = CAST(SCOPE_IDENTITY() AS BIGINT);

        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END
GO

CREATE PROCEDURE dbo.sp_direcciones_eliminar
    @direccion_id BIGINT,
    @usuario_id   BIGINT = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    BEGIN TRY
        BEGIN TRANSACTION;

        IF NOT EXISTS (SELECT 1 FROM dbo.address WHERE id = @direccion_id AND is_active = 1)
            THROW 50007, '[NO_ENCONTRADO] La dirección no existe.', 1;

        IF @usuario_id IS NOT NULL
           AND NOT EXISTS (SELECT 1 FROM dbo.address WHERE id = @direccion_id AND user_id = @usuario_id)
            THROW 50011, '[DIRECCION_INVALIDA] La dirección no pertenece al usuario.', 1;

        UPDATE dbo.address SET is_active = 0, updated_at = SYSDATETIME() WHERE id = @direccion_id;

        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END
GO

CREATE PROCEDURE dbo.sp_direcciones_listar
    @usuario_id BIGINT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    SELECT a.id,
           a.user_id,
           a.province,
           a.city,
           a.zip_code,
           a.line_1,
           a.line_2,
           a.latitude,
           a.longitude,
           a.created_at,
           a.updated_at
    FROM dbo.address a
    WHERE a.user_id = @usuario_id
      AND a.is_active = 1
    ORDER BY a.id;
END
GO

CREATE PROCEDURE dbo.sp_direcciones_obtener_por_id
    @direccion_id BIGINT,
    @usuario_id   BIGINT = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    SELECT a.id,
           a.user_id,
           a.province,
           a.city,
           a.zip_code,
           a.line_1,
           a.line_2,
           a.latitude,
           a.longitude,
           a.created_at,
           a.updated_at
    FROM dbo.address a
    WHERE a.id = @direccion_id
      AND a.is_active = 1
      AND (@usuario_id IS NULL OR a.user_id = @usuario_id);
END
GO

/* ---------------------------------------------------------------------
   5. Envíos: cobertura, costo por subtotal y regla pública.
   --------------------------------------------------------------------- */
CREATE PROCEDURE dbo.sp_envios_calcular_costo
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

/* Regla de envío: la lee el frontend (página de tarifas) y la auditoría. */
CREATE PROCEDURE dbo.sp_envios_regla_obtener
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

CREATE PROCEDURE dbo.sp_envios_zonas_listar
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

-- Carrito y cupones de compra.

CREATE PROCEDURE dbo.sp_carrito_agregar
    @usuario_id  BIGINT,
    @producto_id BIGINT,
    @cantidad    INT,
    @carrito_id  BIGINT OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    BEGIN TRY
        BEGIN TRANSACTION;

        IF @cantidad IS NULL OR @cantidad < 1 OR @cantidad > 999
            THROW 50025, '[CARRITO_CANTIDAD_INVALIDA] La cantidad debe ser un entero entre 1 y 999.', 1;

        IF NOT EXISTS (SELECT 1 FROM dbo.users WHERE id = @usuario_id AND is_active = 1)
            THROW 50017, '[USUARIO_NO_ENCONTRADO] El usuario no existe o está inactivo.', 1;

        IF NOT EXISTS (SELECT 1 FROM dbo.products WHERE id = @producto_id AND is_active = 1)
            THROW 50010, '[PRODUCTO_INACTIVO] El producto no está disponible en el catálogo.', 1;

        SELECT @carrito_id = sc.id
        FROM dbo.shopping_cart sc WITH (UPDLOCK, HOLDLOCK)
        WHERE sc.user_id = @usuario_id;

        IF @carrito_id IS NULL
        BEGIN
            INSERT INTO dbo.shopping_cart (user_id, coupon_code, valid_until, created_at, updated_at)
            VALUES (@usuario_id, NULL, DATEADD(DAY, 30, SYSDATETIME()), SYSDATETIME(), SYSDATETIME());

            SET @carrito_id = CAST(SCOPE_IDENTITY() AS BIGINT);
        END

        IF EXISTS (SELECT 1 FROM dbo.shopping_cart_details
                   WHERE shopping_cart_id = @carrito_id AND product_id = @producto_id)
        BEGIN
            IF (SELECT quantity FROM dbo.shopping_cart_details
                WHERE shopping_cart_id = @carrito_id AND product_id = @producto_id) + @cantidad > 999
                THROW 50025, '[CARRITO_CANTIDAD_INVALIDA] La cantidad total de la línea supera el máximo de 999.', 1;

            UPDATE dbo.shopping_cart_details
            SET quantity     = quantity + @cantidad,
                updated_at   = SYSDATETIME()
            WHERE shopping_cart_id = @carrito_id AND product_id = @producto_id;
        END
        ELSE
        BEGIN
            INSERT INTO dbo.shopping_cart_details (shopping_cart_id, product_id, quantity, unit_price_at_add, created_at, updated_at)
            SELECT @carrito_id, @producto_id, @cantidad, p.price, SYSDATETIME(), SYSDATETIME()
            FROM dbo.products p
            WHERE p.id = @producto_id;
        END

        UPDATE dbo.shopping_cart SET updated_at = SYSDATETIME() WHERE id = @carrito_id;

        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END
GO

CREATE PROCEDURE dbo.sp_carrito_aplicar_cupon
    @usuario_id BIGINT,
    @codigo    NVARCHAR(50)
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    BEGIN TRY
        BEGIN TRANSACTION;

        IF @codigo IS NULL OR LEN(LTRIM(RTRIM(@codigo))) < 3
            THROW 50013, '[CUPON_INVALIDO] El código del cupón es obligatorio.', 1;

        IF NOT EXISTS (SELECT 1 FROM dbo.coupons WHERE code = @codigo AND is_active = 1)
            THROW 50013, '[CUPON_INVALIDO] El cupón no existe o no está activo.', 1;

        IF EXISTS (SELECT 1 FROM dbo.coupons WHERE code = @codigo AND valid_until < SYSDATETIME())
            THROW 50014, '[CUPON_VENCIDO] El cupón está vencido.', 1;

        IF NOT EXISTS (SELECT 1 FROM dbo.shopping_cart WHERE user_id = @usuario_id)
        BEGIN
            INSERT INTO dbo.shopping_cart (user_id, coupon_code, valid_until, created_at, updated_at)
            VALUES (@usuario_id, @codigo, DATEADD(DAY, 30, SYSDATETIME()), SYSDATETIME(), SYSDATETIME());
        END
        ELSE
        BEGIN
            UPDATE dbo.shopping_cart
            SET coupon_code = @codigo,
                updated_at  = SYSDATETIME()
            WHERE user_id = @usuario_id;
        END

        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END
GO

CREATE PROCEDURE dbo.sp_carrito_cambiar_cantidad
    @usuario_id  BIGINT,
    @producto_id BIGINT,
    @cantidad    INT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    BEGIN TRY
        BEGIN TRANSACTION;

        IF @cantidad IS NULL OR @cantidad < 1 OR @cantidad > 999
            THROW 50025, '[CARRITO_CANTIDAD_INVALIDA] La cantidad debe ser un entero entre 1 y 999.', 1;

        IF NOT EXISTS (SELECT 1 FROM dbo.shopping_cart_details scd
                       JOIN dbo.shopping_cart sc ON sc.id = scd.shopping_cart_id
                       WHERE sc.user_id = @usuario_id AND scd.product_id = @producto_id)
            THROW 50007, '[NO_ENCONTRADO] La línea no existe en el carrito.', 1;

        UPDATE scd
        SET scd.quantity   = @cantidad,
            scd.updated_at = SYSDATETIME()
        FROM dbo.shopping_cart_details scd
        JOIN dbo.shopping_cart sc ON sc.id = scd.shopping_cart_id
        WHERE sc.user_id = @usuario_id AND scd.product_id = @producto_id;

        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END
GO

CREATE PROCEDURE dbo.sp_carrito_eliminar_linea
    @usuario_id  BIGINT,
    @producto_id BIGINT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    BEGIN TRY
        BEGIN TRANSACTION;

        DELETE scd
        FROM dbo.shopping_cart_details scd
        JOIN dbo.shopping_cart sc ON sc.id = scd.shopping_cart_id
        WHERE sc.user_id = @usuario_id AND scd.product_id = @producto_id;

        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END
GO

/* ---------------------------------------------------------------------
   3. Carrito: el envio sale de la regla, no de la zona.
   --------------------------------------------------------------------- */
CREATE PROCEDURE dbo.sp_carrito_obtener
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

CREATE PROCEDURE dbo.sp_carrito_quitar_cupon
    @usuario_id BIGINT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    BEGIN TRY
        BEGIN TRANSACTION;

        UPDATE dbo.shopping_cart
        SET coupon_code = NULL,
            updated_at  = SYSDATETIME()
        WHERE user_id = @usuario_id;

        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END
GO

CREATE PROCEDURE dbo.sp_carrito_vaciar
    @usuario_id BIGINT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    BEGIN TRY
        BEGIN TRANSACTION;

        DELETE scd
        FROM dbo.shopping_cart_details scd
        JOIN dbo.shopping_cart sc ON sc.id = scd.shopping_cart_id
        WHERE sc.user_id = @usuario_id;

        UPDATE dbo.shopping_cart
        SET coupon_code = NULL,
            updated_at  = SYSDATETIME()
        WHERE user_id = @usuario_id;

        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END
GO

CREATE PROCEDURE dbo.sp_AgregarItemCarrito
    @usuario_id  BIGINT,
    @producto_id BIGINT,
    @cantidad    INT,
    @carrito_id  BIGINT OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    EXEC dbo.sp_carrito_agregar @usuario_id = @usuario_id, @producto_id = @producto_id,
                                @cantidad = @cantidad, @carrito_id = @carrito_id OUTPUT;
END
GO

CREATE PROCEDURE dbo.sp_CalcularCarritoDescuento
    @usuario_id BIGINT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    EXEC dbo.sp_carrito_obtener @usuario_id = @usuario_id;
END
GO

CREATE PROCEDURE dbo.sp_GestionarCarrito
    @usuario_id  BIGINT,
    @operacion   NVARCHAR(30),
    @producto_id BIGINT       = NULL,
    @cantidad    INT          = NULL,
    @codigo_cupon NVARCHAR(50) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @resultado BIGINT;

    IF @operacion NOT IN (N'obtener', N'agregar', N'cambiar_cantidad', N'eliminar',
                          N'vaciar', N'aplicar_cupon', N'quitar_cupon')
        THROW 50006, '[PARAMETRO_INVALIDO] La operación de carrito no es válida.', 1;

    IF @operacion = N'agregar'
        EXEC dbo.sp_carrito_agregar @usuario_id = @usuario_id, @producto_id = @producto_id,
                                    @cantidad = @cantidad, @carrito_id = @resultado OUTPUT;
    ELSE IF @operacion = N'cambiar_cantidad'
        EXEC dbo.sp_carrito_cambiar_cantidad @usuario_id = @usuario_id, @producto_id = @producto_id,
                                            @cantidad = @cantidad;
    ELSE IF @operacion = N'eliminar'
        EXEC dbo.sp_carrito_eliminar_linea @usuario_id = @usuario_id, @producto_id = @producto_id;
    ELSE IF @operacion = N'vaciar'
        EXEC dbo.sp_carrito_vaciar @usuario_id = @usuario_id;
    ELSE IF @operacion = N'aplicar_cupon'
        EXEC dbo.sp_carrito_aplicar_cupon @usuario_id = @usuario_id, @codigo = @codigo_cupon;
    ELSE IF @operacion = N'quitar_cupon'
        EXEC dbo.sp_carrito_quitar_cupon @usuario_id = @usuario_id;

    EXEC dbo.sp_carrito_obtener @usuario_id = @usuario_id;
END
GO

-- Pedidos y devoluciones del cliente.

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

CREATE PROCEDURE dbo.sp_devoluciones_listar_propias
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

CREATE PROCEDURE dbo.sp_devoluciones_obtener_por_id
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

/* ---------------------------------------------------------------------
   4. Devoluciones
   --------------------------------------------------------------------- */
CREATE PROCEDURE dbo.sp_devoluciones_solicitar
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

CREATE PROCEDURE dbo.sp_pedidos_cancelar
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

/* ---------------------------------------------------------------------
   4. Checkout: el envio es el 8 % del subtotal; la zona solo valida
      la cobertura del destino.
   --------------------------------------------------------------------- */
CREATE PROCEDURE dbo.sp_pedidos_confirmar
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

CREATE PROCEDURE dbo.sp_pedidos_historial_cliente
    @usuario_id BIGINT,
    @estado    NVARCHAR(25) = NULL,
    @desde     DATE          = NULL,
    @hasta     DATE          = NULL,
    @offset    INT           = 0,
    @limit     INT           = 50
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF @limit IS NULL OR @limit <= 0 OR @limit > 500
        THROW 50006, '[PARAMETRO_INVALIDO] El límite debe estar entre 1 y 500.', 1;

    SELECT o.id,
           o.user_id,
           o.status,
           o.total_price,
           o.discount,
           o.subtotal,
           o.discount_amount,
           o.shipping_cost,
           o.created_at,
           o.updated_at,
           ISNULL(lg.numero_lineas, 0) AS numero_lineas
    FROM dbo.[order] o
    OUTER APPLY (
        SELECT COUNT(*) AS numero_lineas
        FROM dbo.order_details od
        WHERE od.order_id = o.id
    ) lg
    WHERE o.user_id = @usuario_id
      AND (@estado IS NULL OR o.status = @estado)
      AND (@desde  IS NULL OR CAST(o.created_at AS DATE) >= @desde)
      AND (@hasta  IS NULL OR CAST(o.created_at AS DATE) <= @hasta)
    ORDER BY o.created_at DESC, o.id DESC
    OFFSET ISNULL(@offset, 0) ROWS FETCH NEXT @limit ROWS ONLY;
END
GO

CREATE PROCEDURE dbo.sp_pedidos_obtener_detalle
    @pedido_id  BIGINT,
    @usuario_id BIGINT = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    SELECT o.id,
           o.user_id,
           o.status,
           o.total_price,
           o.discount,
           o.subtotal,
           o.discount_amount,
           o.shipping_cost,
           o.created_at,
           o.updated_at,
           ISNULL((SELECT (SELECT od.id        AS id,
                                  od.product_id AS product_id,
                                  od.name       AS name,
                                  od.quantity   AS quantity,
                                  od.price      AS price,
                                  od.discount   AS discount
                           FROM dbo.order_details od
                           WHERE od.order_id = o.id
                           ORDER BY od.id
                           FOR JSON PATH, INCLUDE_NULL_VALUES)), '[]') AS details,
           (SELECT (SELECT TOP (1) sh.id         AS id,
                                    sh.address_id AS address_id,
                                    sh.province   AS province,
                                    sh.city       AS city,
                                    sh.zip_code   AS zip_code,
                                    sh.line_1     AS line_1,
                                    sh.line_2     AS line_2,
                                    sh.status     AS status,
                                    sh.shipping_cost AS shipping_cost
                             FROM dbo.shipping sh
                             WHERE sh.order_id = o.id
                             ORDER BY sh.id DESC
                             FOR JSON PATH, INCLUDE_NULL_VALUES, WITHOUT_ARRAY_WRAPPER)) AS shipping,
           (SELECT (SELECT TOP (1) pay.id         AS id,
                                    pay.method      AS method,
                                    pay.amount      AS amount,
                                    pay.reference   AS reference,
                                    pay.status      AS status,
                                    pay.created_at  AS created_at
                             FROM dbo.payment pay
                             WHERE pay.order_id = o.id
                             ORDER BY pay.id DESC
                             FOR JSON PATH, INCLUDE_NULL_VALUES, WITHOUT_ARRAY_WRAPPER)) AS payment,
           ISNULL((SELECT (SELECT h.id         AS id,
                                  h.status      AS status,
                                  h.date        AS date,
                                  h.changed_by  AS changed_by
                           FROM dbo.order_status_history h
                           WHERE h.order_id = o.id
                           ORDER BY h.date, h.id
                           FOR JSON PATH, INCLUDE_NULL_VALUES)), '[]') AS status_history
    FROM dbo.[order] o
    WHERE o.id = @pedido_id
      AND (@usuario_id IS NULL
           OR o.user_id = @usuario_id
           OR EXISTS (SELECT 1 FROM dbo.users u WHERE u.id = @usuario_id AND u.role = N'admin'));
END
GO

CREATE PROCEDURE dbo.sp_CancelarPedidoCliente
    @pedido_id  BIGINT,
    @usuario_id BIGINT,
    @motivo     NVARCHAR(500) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    EXEC dbo.sp_pedidos_cancelar @pedido_id = @pedido_id, @usuario_id = @usuario_id, @motivo = @motivo;
END
GO

CREATE PROCEDURE dbo.sp_RevertirReservaStock
    @pedido_id  BIGINT,
    @usuario_id BIGINT,
    @motivo     NVARCHAR(500) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    EXEC dbo.sp_pedidos_cancelar @pedido_id = @pedido_id, @usuario_id = @usuario_id, @motivo = @motivo;
END
GO

-- Reseñas.

CREATE PROCEDURE dbo.sp_resenas_actualizar
    @resena_id   BIGINT,
    @usuario_id  BIGINT,
    @puntaje     SMALLINT      = NULL,
    @comentario  NVARCHAR(500) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    BEGIN TRY
        BEGIN TRANSACTION;

        IF @puntaje IS NOT NULL AND (@puntaje < 1 OR @puntaje > 5)
            THROW 50006, '[PARAMETRO_INVALIDO] La calificación debe estar entre 1 y 5.', 1;

        DECLARE @cambio TABLE (
            product_id BIGINT, score_anterior SMALLINT, score_nuevo SMALLINT,
            texto_anterior NVARCHAR(500), texto_nuevo NVARCHAR(500)
        );

        UPDATE dbo.reviews
        SET score = COALESCE(@puntaje, score),
            content = COALESCE(@comentario, content),
            updated_at = SYSDATETIME()
        OUTPUT inserted.product_id, deleted.score, inserted.score, deleted.content, inserted.content INTO @cambio
        WHERE id = @resena_id AND user_id = @usuario_id AND is_active = 1;

        IF @@ROWCOUNT = 0
            THROW 50007, '[NO_ENCONTRADO] La reseña no existe.', 1;

        INSERT INTO dbo.audit_log (entity_name, entity_id, field_name, old_value, new_value, changed_by, product_id, action)
        SELECT N'reviews', @resena_id, campo.nombre, campo.anterior, campo.nuevo, @usuario_id, c.product_id, 'editar_resena'
        FROM @cambio c
        CROSS APPLY (VALUES
            ('score', CONVERT(NVARCHAR(500), c.score_anterior), CONVERT(NVARCHAR(500), c.score_nuevo)),
            ('content', c.texto_anterior, c.texto_nuevo)
        ) campo(nombre, anterior, nuevo)
        WHERE EXISTS (
            SELECT CONVERT(VARBINARY(1000), campo.anterior)
            EXCEPT SELECT CONVERT(VARBINARY(1000), campo.nuevo)
        );

        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END
GO

/* =====================================================================
   7. RESEÑAS
   ===================================================================== */

CREATE PROCEDURE dbo.sp_resenas_crear
    @producto_id BIGINT,
    @usuario_id  BIGINT,
    @puntaje     SMALLINT,
    @comentario  NVARCHAR(500) = NULL,
    @resena_id   BIGINT        OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    BEGIN TRY
        BEGIN TRANSACTION;

        IF @puntaje IS NULL OR @puntaje < 1 OR @puntaje > 5
            THROW 50006, '[PARAMETRO_INVALIDO] La calificación debe estar entre 1 y 5.', 1;

        IF NOT EXISTS (SELECT 1 FROM dbo.products WHERE id = @producto_id)
            THROW 50007, '[NO_ENCONTRADO] El producto no existe.', 1;

        IF NOT EXISTS (SELECT 1 FROM dbo.users WHERE id = @usuario_id AND role = N'client' AND is_active = 1)
            THROW 50017, '[USUARIO_NO_ENCONTRADO] El cliente no existe o está inactivo.', 1;

        IF NOT EXISTS (
            SELECT 1
            FROM dbo.[order] o
            JOIN dbo.order_details od ON od.order_id = o.id
            WHERE o.user_id = @usuario_id
              AND od.product_id = @producto_id
              AND o.status NOT IN (N'cancelled', N'refunded')
        )
            THROW 50020, '[RESENA_SIN_COMPRA] Solo los clientes que compraron el producto pueden reseñarlo.', 1;

        IF EXISTS (SELECT 1 FROM dbo.reviews WHERE product_id = @producto_id AND user_id = @usuario_id)
            THROW 50019, '[RESENA_DUPLICADA] El cliente ya publicó una reseña para ese producto.', 1;

        INSERT INTO dbo.reviews (product_id, user_id, score, content, created_at, updated_at, is_active)
        VALUES (@producto_id, @usuario_id, @puntaje, @comentario, SYSDATETIME(), SYSDATETIME(), 1);

        SET @resena_id = CAST(SCOPE_IDENTITY() AS BIGINT);

        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END
GO

CREATE PROCEDURE dbo.sp_resenas_eliminar
    @resena_id  BIGINT,
    @usuario_id BIGINT = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    BEGIN TRY
        BEGIN TRANSACTION;

        DECLARE @dueno BIGINT, @producto BIGINT;
        SELECT @dueno = user_id, @producto = product_id
        FROM dbo.reviews WITH (UPDLOCK, HOLDLOCK)
        WHERE id = @resena_id AND is_active = 1;

        IF @dueno IS NULL
            THROW 50007, '[NO_ENCONTRADO] La reseña no existe.', 1;

        IF @usuario_id IS NOT NULL AND @dueno <> @usuario_id
            THROW 50027, '[USUARIO_NO_AUTORIZADO] La reseña pertenece a otro cliente.', 1;

        UPDATE dbo.reviews SET is_active = 0, updated_at = SYSDATETIME() WHERE id = @resena_id;

        INSERT INTO dbo.audit_log (entity_name, entity_id, field_name, old_value, new_value, changed_by, product_id, action)
        VALUES (N'reviews', @resena_id, 'is_active', '1', '0', @usuario_id, @producto, 'eliminar_resena');

        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END
GO

CREATE PROCEDURE dbo.sp_resenas_listar_por_producto
    @producto_id BIGINT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    SELECT r.id,
           r.product_id,
           r.user_id,
           u.username AS user_name,
           r.score,
           r.content,
           r.created_at,
           r.updated_at,
           CONVERT(BIT, CASE WHEN EXISTS (
        SELECT 1 FROM dbo.[order] o
        JOIN dbo.order_details od ON od.order_id = o.id
        WHERE o.user_id = r.user_id AND od.product_id = r.product_id
          AND o.status NOT IN (N'cancelled', N'refunded')
    ) THEN 1 ELSE 0 END) AS compra_verificada
    FROM dbo.reviews r
    JOIN dbo.users u ON u.id = r.user_id
    WHERE r.product_id = @producto_id
      AND r.is_active = 1
    ORDER BY r.created_at DESC, r.id DESC;
END
GO

CREATE PROCEDURE dbo.sp_resenas_listar_por_usuario
    @usuario_id BIGINT,
    @offset INT = 0,
    @limit INT = 50
AS
BEGIN
    SET NOCOUNT ON;

    IF @offset IS NULL OR @offset < 0 OR @limit IS NULL OR @limit NOT BETWEEN 1 AND 50
        THROW 50006, '[PARAMETRO_INVALIDO] La paginación de reseñas no es válida.', 1;

    SELECT r.id, r.product_id, r.user_id, u.username AS user_name,
           r.score, r.content, r.created_at, r.updated_at,
           p.name AS product_name, p.is_active AS product_active, imagen.file_url AS image_url
    FROM dbo.reviews r
    JOIN dbo.users u ON u.id = r.user_id
    JOIN dbo.products p ON p.id = r.product_id
    OUTER APPLY (
        SELECT TOP (1) f.file_url
        FROM dbo.product_images pi JOIN dbo.files f ON f.id = pi.image_id
        WHERE pi.product_id = p.id
        ORDER BY pi.number_image, pi.image_id
    ) imagen
    WHERE r.user_id = @usuario_id AND r.is_active = 1
    ORDER BY COALESCE(r.updated_at, r.created_at) DESC, r.id DESC
    OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY;
END
GO

CREATE PROCEDURE dbo.sp_resenas_obtener_por_id
    @resena_id  BIGINT,
    @usuario_id BIGINT = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    SELECT r.id,
           r.product_id,
           r.user_id,
           u.username AS user_name,
           r.score,
           r.content,
           r.created_at,
           r.updated_at
    FROM dbo.reviews r
    JOIN dbo.users u ON u.id = r.user_id
    WHERE r.id = @resena_id
      AND r.is_active = 1
      AND (@usuario_id IS NULL OR r.user_id = @usuario_id);
END
GO

CREATE PROCEDURE dbo.sp_resenas_permiso
    @producto_id BIGINT,
    @usuario_id BIGINT
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @ya_reseno BIT = CASE WHEN EXISTS (
        SELECT 1 FROM dbo.reviews WHERE product_id = @producto_id AND user_id = @usuario_id
    ) THEN 1 ELSE 0 END;

    SELECT @ya_reseno AS ya_reseno,
           CONVERT(BIT, CASE WHEN @ya_reseno = 0 AND EXISTS (
        SELECT 1 FROM dbo.[order] o
        JOIN dbo.order_details od ON od.order_id = o.id
        WHERE o.user_id = @usuario_id AND od.product_id = @producto_id
          AND o.status NOT IN (N'cancelled', N'refunded')
    )
           THEN 1 ELSE 0 END) AS puede_resenar;
END;
GO

-- Lista de espera de preventas.

CREATE PROCEDURE dbo.sp_preventas_cancelar
    @suscripcion_id BIGINT,
    @usuario_id     BIGINT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    BEGIN TRY
        BEGIN TRANSACTION;

        DECLARE @propietario BIGINT, @estado VARCHAR(20);
        SELECT @propietario = user_id, @estado = estado
        FROM dbo.preventa_suscripcion WITH (UPDLOCK, HOLDLOCK)
        WHERE id = @suscripcion_id;

        IF @propietario IS NULL
            THROW 50007, '[NO_ENCONTRADO] La suscripción de preventa no existe.', 1;
        IF @usuario_id IS NULL OR @propietario <> @usuario_id
            THROW 50027, '[USUARIO_NO_AUTORIZADO] La suscripción pertenece a otro cliente.', 1;
        IF @estado = N'cancelado'
            THROW 50008, '[DUPLICADO] La suscripción ya estaba cancelada.', 1;

        UPDATE dbo.preventa_suscripcion SET estado = N'cancelado' WHERE id = @suscripcion_id;

        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END
GO

CREATE PROCEDURE dbo.sp_preventas_listar_por_usuario
    @usuario_id BIGINT,
    @solo_en_espera BIT = 0,
    @producto_id BIGINT = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    SELECT ps.id,
           ps.user_id,
           ps.product_id,
           p.name AS producto_nombre,
           p.estado_lanzamiento,
           p.release_date,
           p.price - CAST(ROUND(p.price * CASE WHEN promo.fraccion > p.discount
               THEN promo.fraccion ELSE p.discount END, 0) AS BIGINT) AS precio_vigente,
           imagen.file_url AS image_url,
           ps.canal_preferido,
           ps.correo,
           ps.telefono,
           ps.estado,
           ps.fecha_registro,
           ps.fecha_notificacion
    FROM dbo.preventa_suscripcion ps
    JOIN dbo.products p ON p.id = ps.product_id
    OUTER APPLY (
        SELECT TOP (1) f.file_url FROM dbo.product_images pi JOIN dbo.files f ON f.id = pi.image_id
        WHERE pi.product_id = p.id ORDER BY pi.number_image, pi.image_id
    ) imagen
    OUTER APPLY (
        SELECT MAX(pr.discount) AS fraccion
        FROM dbo.product_categories pc JOIN dbo.promotions pr ON pr.category_id = pc.category_id
        WHERE pc.product_id = p.id AND pr.is_active = 1
          AND SYSDATETIME() BETWEEN pr.start_date AND pr.end_date
    ) promo
    WHERE ps.user_id = @usuario_id
      AND (@producto_id IS NULL OR ps.product_id = @producto_id)
      AND (@solo_en_espera = 0 OR (ps.estado <> N'cancelado' AND p.estado_lanzamiento <> N'lanzado' AND p.is_active = 1))
    ORDER BY ps.fecha_registro DESC, ps.id DESC;
END
GO

CREATE PROCEDURE dbo.sp_preventas_suscribir
    @usuario_id      BIGINT,
    @producto_id     BIGINT,
    @canal_preferido NVARCHAR(20) = N'correo',
    @correo          NVARCHAR(255) = NULL,
    @telefono        NVARCHAR(20)  = NULL,
    @suscripcion_id  BIGINT        OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    BEGIN TRY
        BEGIN TRANSACTION;

        IF @canal_preferido NOT IN (N'correo', N'telefono', N'ambos')
            THROW 50030, '[CONTACTO_INVALIDO] El canal preferido debe ser "correo", "telefono" o "ambos".', 1;

        IF NOT EXISTS (SELECT 1 FROM dbo.users WHERE id = @usuario_id AND is_active = 1)
            THROW 50017, '[USUARIO_NO_ENCONTRADO] El usuario no existe o está inactivo.', 1;

        IF NOT EXISTS (SELECT 1 FROM dbo.products WITH (HOLDLOCK)
                       WHERE id = @producto_id AND is_active = 1 AND estado_lanzamiento <> N'lanzado')
            THROW 50029, '[PRODUCTO_NO_LANZADO] El producto ya está en el mercado o no admite preventas.', 1;

        IF @canal_preferido IN (N'correo', N'ambos')
           AND (@correo IS NULL OR LEN(LTRIM(RTRIM(@correo))) < 5)
            THROW 50030, '[CONTACTO_INVALIDO] Se requiere un correo válido para el canal seleccionado.', 1;

        IF @canal_preferido IN (N'telefono', N'ambos')
           AND (@telefono IS NULL OR LEN(LTRIM(RTRIM(@telefono))) < 8)
            THROW 50030, '[CONTACTO_INVALIDO] Se requiere un teléfono válido para el canal seleccionado.', 1;

        DECLARE @estado VARCHAR(20);
        SELECT @suscripcion_id = id, @estado = estado
        FROM dbo.preventa_suscripcion WITH (UPDLOCK, HOLDLOCK)
        WHERE user_id = @usuario_id AND product_id = @producto_id;

        IF @estado IN (N'pendiente', N'notificado')
        BEGIN
            COMMIT TRANSACTION;
            RETURN;
        END;

        SET @correo = CASE WHEN @canal_preferido IN (N'correo', N'ambos') THEN @correo ELSE NULL END;
        SET @telefono = CASE WHEN @canal_preferido IN (N'telefono', N'ambos') THEN @telefono ELSE NULL END;

        IF @estado = N'cancelado'
        BEGIN
            UPDATE dbo.preventa_suscripcion
            SET canal_preferido = @canal_preferido, correo = @correo, telefono = @telefono,
                estado = N'pendiente', fecha_registro = SYSDATETIME(), fecha_notificacion = NULL
            WHERE id = @suscripcion_id;
        END
        ELSE
        BEGIN
            INSERT INTO dbo.preventa_suscripcion (user_id, product_id, canal_preferido, correo, telefono, estado)
            VALUES (@usuario_id, @producto_id, @canal_preferido, @correo, @telefono, N'pendiente');
            SET @suscripcion_id = CAST(SCOPE_IDENTITY() AS BIGINT);
        END;

        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END
GO

CREATE PROCEDURE dbo.sp_RegistrarReservaPreventa
    @usuario_id      BIGINT,
    @producto_id     BIGINT,
    @canal_preferido NVARCHAR(20)  = N'correo',
    @correo          NVARCHAR(255) = NULL,
    @telefono        NVARCHAR(20)  = NULL,
    @suscripcion_id  BIGINT         OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    EXEC dbo.sp_preventas_suscribir @usuario_id = @usuario_id, @producto_id = @producto_id,
                                    @canal_preferido = @canal_preferido, @correo = @correo,
                                    @telefono = @telefono, @suscripcion_id = @suscripcion_id OUTPUT;
END
GO
