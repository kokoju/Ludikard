-- Usuarios y clientes.

CREATE PROCEDURE dbo.sp_clientes_activar_desactivar
    @cliente_id BIGINT,
    @is_active  BIT,
    @motivo     NVARCHAR(500) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    BEGIN TRY
        BEGIN TRANSACTION;

        IF NOT EXISTS (SELECT 1 FROM dbo.users WHERE id = @cliente_id AND role = N'client')
            THROW 50007, '[NO_ENCONTRADO] El cliente no existe.', 1;

        UPDATE dbo.users
        SET is_active         = @is_active,
            suspended_at      = CASE WHEN @is_active = 1 THEN NULL ELSE SYSDATETIME() END,
            suspension_reason = CASE WHEN @is_active = 1 THEN NULL ELSE @motivo END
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
   Procedimiento canónico de actualización de clientes.

   Nota: aquí NO existe un alias "sp_Clientes_Actualizar". La base usa la
   collation "SQL_Latin1_General_CP1_CI_AS", que no distingue mayúsculas de
   minúsculas, así que ese alias y este procedimiento canónico serían el
   MISMO objeto: el alias lo reemplazaba y su cuerpo ("EXEC
   dbo.sp_clientes_actualizar") terminaba llamándose a sí mismo, provocando
   el error 217 y un 500 en "PUT /clientes/{id}". Por eso el alias se
   eliminó y este procedimiento es el único que existe.
   --------------------------------------------------------------------- */
CREATE PROCEDURE dbo.sp_clientes_actualizar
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

/* =====================================================================
   2. CLIENTES
   ===================================================================== */

CREATE PROCEDURE dbo.sp_clientes_listar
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

    SELECT u.id                AS cliente_id,
           u.id,
           u.username,
           u.first_name,
           u.last_name,
           u.email,
           u.phone_number,
           u.is_active,
           u.joined_at,
           u.last_login,
           ISNULL(ped.total_pedidos, 0)  AS total_pedidos,
           ISNULL(ped.total_comprado, 0) AS total_comprado
    FROM dbo.users u
    OUTER APPLY (
        SELECT COUNT(*)                 AS total_pedidos,
               SUM(o.total_price)       AS total_comprado
        FROM dbo.[order] o
        WHERE o.user_id = u.id
          AND o.status <> N'cancelled'
          AND o.status <> N'refunded'
    ) ped
    WHERE u.role = N'client'
      AND (@busqueda IS NULL
           OR u.username  LIKE N'%' + @busqueda + N'%'
           OR u.first_name LIKE N'%' + @busqueda + N'%'
           OR u.last_name  LIKE N'%' + @busqueda + N'%'
           OR u.email      LIKE N'%' + @busqueda + N'%')
      AND (@is_active IS NULL OR u.is_active = @is_active)
    ORDER BY u.id
    OFFSET ISNULL(@offset, 0) ROWS FETCH NEXT @limit ROWS ONLY;
END
GO

CREATE PROCEDURE dbo.sp_clientes_obtener_por_id
    @cliente_id BIGINT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    SELECT u.id                AS cliente_id,
           u.id,
           u.username,
           u.first_name,
           u.last_name,
           u.email,
           u.phone_number,
           u.is_active,
           u.joined_at,
           u.last_login,
           ISNULL(ped.total_pedidos, 0)  AS total_pedidos,
           ISNULL(ped.total_comprado, 0) AS total_comprado
    FROM dbo.users u
    OUTER APPLY (
        SELECT COUNT(*)           AS total_pedidos,
               SUM(o.total_price) AS total_comprado
        FROM dbo.[order] o
        WHERE o.user_id = u.id
          AND o.status NOT IN (N'cancelled', N'refunded')
    ) ped
    WHERE u.id = @cliente_id
      AND u.role = N'client';
END
GO

CREATE PROCEDURE dbo.sp_usuarios_activar_desactivar
    @usuario_id BIGINT,
    @is_active BIT,
    @motivo    NVARCHAR(500) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    BEGIN TRY
        BEGIN TRANSACTION;

        IF NOT EXISTS (SELECT 1 FROM dbo.users WHERE id = @usuario_id)
            THROW 50017, '[USUARIO_NO_ENCONTRADO] El usuario no existe.', 1;

        IF @is_active = 1
        BEGIN
            UPDATE dbo.users
            SET is_active        = 1,
                suspended_at     = NULL,
                suspended_by     = NULL,
                suspension_reason = NULL
            WHERE id = @usuario_id;
        END
        ELSE
        BEGIN
            UPDATE dbo.users
            SET is_active         = 0,
                suspended_at      = SYSDATETIME(),
                suspension_reason = @motivo
            WHERE id = @usuario_id;
        END

        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END
GO

CREATE PROCEDURE dbo.sp_usuarios_cambiar_rol
    @usuario_id BIGINT,
    @role       NVARCHAR(10)
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    BEGIN TRY
        BEGIN TRANSACTION;

        IF @role NOT IN (N'client', N'admin')
            THROW 50006, '[PARAMETRO_INVALIDO] El rol debe ser "client" o "admin".', 1;

        IF NOT EXISTS (SELECT 1 FROM dbo.users WHERE id = @usuario_id)
            THROW 50017, '[USUARIO_NO_ENCONTRADO] El usuario no existe.', 1;

        UPDATE dbo.users SET role = @role WHERE id = @usuario_id;

        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END
GO

CREATE PROCEDURE dbo.sp_usuarios_listar
    @busqueda   NVARCHAR(100) = NULL,
    @role       NVARCHAR(10)  = NULL,
    @is_active  BIT           = NULL,
    @offset     INT           = 0,
    @limit      INT           = 50
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF @limit IS NULL OR @limit <= 0 OR @limit > 500
        THROW 50006, '[PARAMETRO_INVALIDO] El límite debe estar entre 1 y 500.', 1;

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
           u.last_login
    FROM dbo.users u
    LEFT JOIN dbo.avatars a ON a.id = u.avatar_id AND a.is_active = 1
    LEFT JOIN dbo.files   f ON f.id = a.file_id
    WHERE (@busqueda IS NULL
           OR u.username  LIKE N'%' + @busqueda + N'%'
           OR u.first_name LIKE N'%' + @busqueda + N'%'
           OR u.last_name  LIKE N'%' + @busqueda + N'%'
           OR u.email      LIKE N'%' + @busqueda + N'%')
      AND (@role      IS NULL OR u.role      = @role)
      AND (@is_active IS NULL OR u.is_active = @is_active)
    ORDER BY u.id
    OFFSET ISNULL(@offset, 0) ROWS FETCH NEXT @limit ROWS ONLY;
END
GO

CREATE PROCEDURE dbo.sp_usuarios_roles
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    SELECT DISTINCT u.role
    FROM dbo.users u
    ORDER BY u.role;
END
GO

-- Mantenimiento de marcas, categorías, productos y promociones.

CREATE PROCEDURE dbo.sp_categorias_activar_desactivar
    @categoria_id BIGINT,
    @is_active    BIT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    BEGIN TRY
        BEGIN TRANSACTION;

        IF NOT EXISTS (SELECT 1 FROM dbo.categories WHERE id = @categoria_id)
            THROW 50007, '[NO_ENCONTRADO] La categoría no existe.', 1;

        UPDATE dbo.categories SET is_active = @is_active, updated_at = SYSDATETIME() WHERE id = @categoria_id;

        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END
GO

CREATE PROCEDURE dbo.sp_categorias_actualizar
    @categoria_id BIGINT,
    @name         NVARCHAR(100) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    BEGIN TRY
        BEGIN TRANSACTION;

        IF NOT EXISTS (SELECT 1 FROM dbo.categories WHERE id = @categoria_id)
            THROW 50007, '[NO_ENCONTRADO] La categoría no existe.', 1;

        IF @name IS NOT NULL AND EXISTS (SELECT 1 FROM dbo.categories WHERE name = @name AND id <> @categoria_id)
            THROW 50008, '[DUPLICADO] Ya existe una categoría con ese nombre.', 1;

        UPDATE dbo.categories
        SET name       = COALESCE(@name, name),
            updated_at = SYSDATETIME()
        WHERE id = @categoria_id;

        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END
GO

/* =====================================================================
   4. CATEGORÍAS
   ===================================================================== */

CREATE PROCEDURE dbo.sp_categorias_crear
    @name        NVARCHAR(100),
    @categoria_id BIGINT OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    BEGIN TRY
        BEGIN TRANSACTION;

        IF @name IS NULL OR LEN(LTRIM(RTRIM(@name))) < 2
            THROW 50006, '[PARAMETRO_INVALIDO] El nombre de la categoría es obligatorio.', 1;

        IF EXISTS (SELECT 1 FROM dbo.categories WHERE name = @name)
            THROW 50008, '[DUPLICADO] Ya existe una categoría con ese nombre.', 1;

        INSERT INTO dbo.categories (name, created_at, updated_at, is_active)
        VALUES (@name, SYSDATETIME(), SYSDATETIME(), 1);

        SET @categoria_id = CAST(SCOPE_IDENTITY() AS BIGINT);

        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END
GO

CREATE PROCEDURE dbo.sp_cupones_crear
    @codigo      NVARCHAR(50),
    @descuento   NUMERIC(3, 2),
    @vigente_hasta DATETIME2,
    @cupon_id    BIGINT OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    BEGIN TRY
        BEGIN TRANSACTION;

        IF @descuento IS NULL OR @descuento < 0 OR @descuento > 1
            THROW 50006, '[PARAMETRO_INVALIDO] El descuento del cupón debe estar entre 0 y 1.', 1;

        IF @codigo IS NULL OR LEN(LTRIM(RTRIM(@codigo))) < 3
            THROW 50031, '[CAMPOS_OBLIGATORIOS] El código del cupón es obligatorio.', 1;

        IF EXISTS (SELECT 1 FROM dbo.coupons WHERE code = @codigo)
            THROW 50008, '[DUPLICADO] Ya existe un cupón con ese código.', 1;

        INSERT INTO dbo.coupons (code, discount, valid_until, created_at, updated_at, is_active)
        VALUES (@codigo, @descuento, @vigente_hasta, SYSDATETIME(), SYSDATETIME(), 1);

        SET @cupon_id = CAST(SCOPE_IDENTITY() AS BIGINT);

        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END
GO

CREATE PROCEDURE dbo.sp_cupones_listar
    @solo_vigentes BIT = 0
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    SELECT c.id,
           c.code,
           c.discount,
           c.valid_until,
           c.created_at,
           c.updated_at
    FROM dbo.coupons c
    WHERE @solo_vigentes = 0
       OR (c.is_active = 1 AND c.valid_until >= SYSDATETIME())
    ORDER BY c.code;
END
GO

CREATE PROCEDURE dbo.sp_marcas_activar_desactivar
    @marca_id  BIGINT,
    @is_active BIT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    BEGIN TRY
        BEGIN TRANSACTION;

        IF NOT EXISTS (SELECT 1 FROM dbo.brands WHERE id = @marca_id)
            THROW 50007, '[NO_ENCONTRADO] La marca no existe.', 1;

        UPDATE dbo.brands SET is_active = @is_active, updated_at = SYSDATETIME() WHERE id = @marca_id;

        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END
GO

CREATE PROCEDURE dbo.sp_marcas_actualizar
    @marca_id    BIGINT,
    @name        NVARCHAR(100) = NULL,
    @slug        NVARCHAR(100) = NULL,
    @web_url     NVARCHAR(500) = NULL,
    @logo_url    NVARCHAR(500) = NULL,
    @description NVARCHAR(500) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    BEGIN TRY
        BEGIN TRANSACTION;

        IF NOT EXISTS (SELECT 1 FROM dbo.brands WHERE id = @marca_id)
            THROW 50007, '[NO_ENCONTRADO] La marca no existe.', 1;

        IF @name IS NOT NULL AND EXISTS (SELECT 1 FROM dbo.brands WHERE name = @name AND id <> @marca_id)
            THROW 50008, '[DUPLICADO] Ya existe una marca con ese nombre.', 1;

        IF @slug IS NOT NULL AND EXISTS (SELECT 1 FROM dbo.brands WHERE slug = @slug AND id <> @marca_id)
            THROW 50008, '[DUPLICADO] Ya existe una marca con ese slug.', 1;

        UPDATE dbo.brands
        SET name        = COALESCE(@name, name),
            slug        = COALESCE(@slug, slug),
            web_url     = CASE WHEN @web_url     IS NULL THEN web_url     ELSE @web_url     END,
            logo_url    = CASE WHEN @logo_url    IS NULL THEN logo_url    ELSE @logo_url    END,
            description = CASE WHEN @description IS NULL THEN description ELSE @description END,
            updated_at  = SYSDATETIME()
        WHERE id = @marca_id;

        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END
GO

/* =====================================================================
   3. MARCAS
   ===================================================================== */

CREATE PROCEDURE dbo.sp_marcas_crear
    @name        NVARCHAR(100),
    @slug        NVARCHAR(100),
    @web_url     NVARCHAR(500) = NULL,
    @logo_url    NVARCHAR(500) = NULL,
    @description NVARCHAR(500) = NULL,
    @marca_id    BIGINT        OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    BEGIN TRY
        BEGIN TRANSACTION;

        IF @name IS NULL OR LEN(LTRIM(RTRIM(@name))) < 2
            THROW 50006, '[PARAMETRO_INVALIDO] El nombre de la marca es obligatorio.', 1;

        IF @slug IS NULL OR LEN(LTRIM(RTRIM(@slug))) < 2
            THROW 50006, '[PARAMETRO_INVALIDO] El slug de la marca es obligatorio.', 1;

        IF EXISTS (SELECT 1 FROM dbo.brands WHERE name = @name)
            THROW 50008, '[DUPLICADO] Ya existe una marca con ese nombre.', 1;

        IF EXISTS (SELECT 1 FROM dbo.brands WHERE slug = @slug)
            THROW 50008, '[DUPLICADO] Ya existe una marca con ese slug.', 1;

        INSERT INTO dbo.brands (name, slug, web_url, logo_url, description, created_at, updated_at, is_active)
        VALUES (@name, @slug, @web_url, @logo_url, @description, SYSDATETIME(), SYSDATETIME(), 1);

        SET @marca_id = CAST(SCOPE_IDENTITY() AS BIGINT);

        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END
GO

CREATE PROCEDURE dbo.sp_productos_activar_desactivar
    @producto_id BIGINT,
    @is_active  BIT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    BEGIN TRY
        BEGIN TRANSACTION;

        IF NOT EXISTS (SELECT 1 FROM dbo.products WHERE id = @producto_id)
            THROW 50007, '[NO_ENCONTRADO] El producto no existe.', 1;

        UPDATE dbo.products SET is_active = @is_active, updated_at = SYSDATETIME() WHERE id = @producto_id;

        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END
GO

CREATE PROCEDURE dbo.sp_productos_actualizar
    @producto_id  BIGINT,
    @gtin         NVARCHAR(20)   = NULL,
    @name         NVARCHAR(255)  = NULL,
    @price        INT            = NULL,
    @discount     NUMERIC(3, 2)  = NULL,
    @description  NVARCHAR(500)  = NULL,
    @brand        BIGINT         = NULL,
    @is_expansion BIT            = NULL,
    @base_game_id BIGINT         = NULL,
    @is_preorder  BIT            = NULL,
    @release_date DATETIME2      = NULL,
    @usuario_id   BIGINT         = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    BEGIN TRY
        BEGIN TRY
            EXEC sys.sp_set_session_context @key = N'ludikard_usuario_producto', @value = @usuario_id;
        END TRY
        BEGIN CATCH
        END CATCH

        BEGIN TRANSACTION;

        IF NOT EXISTS (SELECT 1 FROM dbo.products WHERE id = @producto_id)
            THROW 50007, '[NO_ENCONTRADO] El producto no existe.', 1;

        IF @gtin IS NOT NULL AND EXISTS (SELECT 1 FROM dbo.products WHERE gtin = @gtin AND id <> @producto_id)
            THROW 50008, '[DUPLICADO] Ya existe un producto con ese GTIN.', 1;

        IF @price IS NOT NULL AND @price <= 0
            THROW 50006, '[PARAMETRO_INVALIDO] El precio del producto debe ser mayor que cero.', 1;

        IF @discount IS NOT NULL AND (@discount < 0 OR @discount > 1)
            THROW 50006, '[PARAMETRO_INVALIDO] El descuento debe estar entre 0 y 1.', 1;

        IF @brand IS NOT NULL AND NOT EXISTS (SELECT 1 FROM dbo.brands WHERE id = @brand)
            THROW 50007, '[NO_ENCONTRADO] La marca indicada no existe.', 1;

        IF @base_game_id IS NOT NULL
           AND NOT EXISTS (SELECT 1 FROM dbo.products WHERE id = @base_game_id AND id <> @producto_id)
            THROW 50007, '[NO_ENCONTRADO] El juego base indicado no existe.', 1;

        -- Coherencia con la restricción ck_products_expansion_logic.
        IF COALESCE(@is_expansion, (SELECT is_expansion FROM dbo.products WHERE id = @producto_id)) = 1
           AND COALESCE(@base_game_id, (SELECT base_game_id FROM dbo.products WHERE id = @producto_id)) IS NULL
            THROW 50006, '[PARAMETRO_INVALIDO] Una expansión debe indicar su juego base.', 1;

        UPDATE dbo.products
        SET gtin         = COALESCE(@gtin, gtin),
            name         = COALESCE(@name, name),
            price        = COALESCE(@price, price),
            discount     = COALESCE(@discount, discount),
            description  = CASE WHEN @description IS NULL THEN description ELSE @description END,
            brand        = COALESCE(@brand, brand),
            is_expansion = CASE WHEN @is_expansion IS NULL THEN is_expansion ELSE @is_expansion END,
            base_game_id = CASE WHEN @base_game_id IS NULL THEN base_game_id ELSE @base_game_id END,
            is_preorder  = CASE WHEN @is_preorder  IS NULL THEN is_preorder  ELSE @is_preorder  END,
            estado_lanzamiento = CASE
                WHEN @is_preorder IS NULL OR @is_preorder = is_preorder THEN estado_lanzamiento
                WHEN @is_preorder = 1 THEN 'preventas'
                ELSE 'lanzado'
            END,
            release_date = CASE WHEN @release_date IS NULL THEN release_date ELSE @release_date END,
            updated_at   = SYSDATETIME()
        WHERE id = @producto_id;

        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END
GO

CREATE PROCEDURE dbo.sp_productos_agregar_categoria
    @producto_id  BIGINT,
    @categoria_id BIGINT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    BEGIN TRY
        BEGIN TRANSACTION;

        IF NOT EXISTS (SELECT 1 FROM dbo.products WHERE id = @producto_id)
            THROW 50007, '[NO_ENCONTRADO] El producto no existe.', 1;

        IF NOT EXISTS (SELECT 1 FROM dbo.categories WHERE id = @categoria_id)
            THROW 50007, '[NO_ENCONTRADO] La categoría no existe.', 1;

        IF NOT EXISTS (SELECT 1 FROM dbo.product_categories WHERE product_id = @producto_id AND category_id = @categoria_id)
            INSERT INTO dbo.product_categories (product_id, category_id)
            VALUES (@producto_id, @categoria_id);

        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END
GO

CREATE PROCEDURE dbo.sp_productos_agregar_imagen
    @producto_id  BIGINT,
    @image_url    NVARCHAR(500),
    @number_image SMALLINT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    BEGIN TRY
        BEGIN TRANSACTION;

        IF NOT EXISTS (SELECT 1 FROM dbo.products WHERE id = @producto_id)
            THROW 50007, '[NO_ENCONTRADO] El producto no existe.', 1;

        IF @image_url IS NULL OR LEN(LTRIM(RTRIM(@image_url))) < 5
            THROW 50006, '[PARAMETRO_INVALIDO] La URL de la imagen es obligatoria.', 1;

        IF @number_image IS NULL OR @number_image <= 0
            THROW 50006, '[PARAMETRO_INVALIDO] El número de imagen debe ser mayor que cero.', 1;

        IF EXISTS (SELECT 1 FROM dbo.product_images WHERE product_id = @producto_id AND number_image = @number_image)
            THROW 50008, '[DUPLICADO] Ya existe una imagen con ese número para el producto.', 1;

        -- Ruta de la imagen sin cadena de consulta ni fragmento.
        DECLARE @ruta NVARCHAR(500) =
            CASE
                WHEN CHARINDEX(N'?', @image_url) > 0 THEN LEFT(@image_url, CHARINDEX(N'?', @image_url) - 1)
                WHEN CHARINDEX(N'#', @image_url) > 0 THEN LEFT(@image_url, CHARINDEX(N'#', @image_url) - 1)
                ELSE @image_url
            END;

        -- Extensión con el punto inicial (`.png`), como exige `dbo.filetypes`.
        DECLARE @ext VARCHAR(10) = N'.jpg';
        IF CHARINDEX(N'.', REVERSE(LTRIM(RTRIM(@ruta)))) > 1
            SET @ext = LOWER(RIGHT(LTRIM(RTRIM(@ruta)), CHARINDEX(N'.', REVERSE(LTRIM(RTRIM(@ruta))))));

        IF LEN(@ext) > 10
            SET @ext = N'.jpg';

        IF NOT EXISTS (SELECT 1 FROM dbo.filetypes WHERE extension = @ext)
            INSERT INTO dbo.filetypes (extension, description)
            VALUES (@ext, CONCAT('Tipo de archivo ', @ext));

        DECLARE @file_id BIGINT;

        INSERT INTO dbo.files (file_name, file_url, file_size, file_type_id, uploaded_at)
        SELECT @image_url, @image_url, 0, (SELECT TOP (1) id FROM dbo.filetypes WHERE extension = @ext), SYSDATETIME();

        SET @file_id = CAST(SCOPE_IDENTITY() AS BIGINT);

        INSERT INTO dbo.product_images (product_id, image_id, number_image, created_at, updated_at)
        VALUES (@producto_id, @file_id, @number_image, SYSDATETIME(), SYSDATETIME());

        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END
GO

/* =====================================================================
   V9 · Extensión de los archivos de producto
   ---------------------------------------------------------------------
   Migración ADITIVA: no altera ninguna tabla ni crea objetos nuevos.
   Redefine (CREATE OR ALTER) dos procedimientos de V3 para corregir el
   cálculo de la extensión del archivo:

      · `sp_productos_crear`           (imágenes por URL al crear);
      · `sp_productos_agregar_imagen`  (imágenes por URL al editar).

   El error: ambos procedimientos tomaban la extensión **sin el punto**
   (`RIGHT(url, CHARINDEX('.', REVERSE(url)) - 1)` → `png`), mientras que
   `dbo.filetypes.extension` exige el punto (`ck_filetypes_valid_extension`
   comprueba `LIKE '.%[a-zA-Z0-9]%'` y la semilla guarda `.jpg`, `.png`,
   `.webp`). El `INSERT` del tipo de archivo violaba el CHECK y la llamada
   terminaba en un 500 «Error de SQL Server» que el backend no traducía.

   La corrección conserva el punto (`RIGHT(url, CHARINDEX('.', REVERSE(url)))`
   → `.png`), de modo que la extensión coincide con la almacenada y el
   `INSERT` solo ocurre cuando el tipo de archivo es realmente nuevo. De
   paso se ignoran la cadena de consulta (`?…`) y el fragmento (`#…`) de la
   URL, y una extensión demasiado larga se normaliza a `.jpg` (la columna es
   `VARCHAR(10)`).
   ===================================================================== */

CREATE PROCEDURE dbo.sp_productos_crear
    @gtin         NVARCHAR(20),
    @name         NVARCHAR(255),
    @price        INT,
    @discount     NUMERIC(3, 2)   = 0,
    @brand        BIGINT,
    @description  NVARCHAR(500)   = NULL,
    @category_ids NVARCHAR(1000)  = NULL,
    @is_expansion BIT             = 0,
    @base_game_id BIGINT          = NULL,
    @is_preorder  BIT             = 0,
    @release_date DATETIME2       = NULL,
    @image_urls   NVARCHAR(MAX)   = NULL,
    @producto_id  BIGINT          OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    BEGIN TRY
        BEGIN TRANSACTION;

        IF @name IS NULL OR LEN(LTRIM(RTRIM(@name))) < 2
            THROW 50006, '[PARAMETRO_INVALIDO] El nombre del producto es obligatorio.', 1;

        IF @gtin IS NULL OR LEN(LTRIM(RTRIM(@gtin))) < 3
            THROW 50006, '[PARAMETRO_INVALIDO] El SKU (GTIN) del producto es obligatorio.', 1;

        IF @price IS NULL OR @price <= 0
            THROW 50006, '[PARAMETRO_INVALIDO] El precio del producto debe ser mayor que cero.', 1;

        IF @discount IS NULL OR @discount < 0 OR @discount > 1
            THROW 50006, '[PARAMETRO_INVALIDO] El descuento debe estar entre 0 y 1.', 1;

        IF NOT EXISTS (SELECT 1 FROM dbo.brands WHERE id = @brand)
            THROW 50007, '[NO_ENCONTRADO] La marca indicada no existe.', 1;

        IF EXISTS (SELECT 1 FROM dbo.products WHERE gtin = @gtin)
            THROW 50008, '[DUPLICADO] Ya existe un producto con ese GTIN.', 1;

        IF @is_expansion = 1 AND @base_game_id IS NULL
            THROW 50006, '[PARAMETRO_INVALIDO] Una expansión debe indicar su juego base.', 1;

        IF @base_game_id IS NOT NULL
           AND NOT EXISTS (SELECT 1 FROM dbo.products WHERE id = @base_game_id)
            THROW 50007, '[NO_ENCONTRADO] El juego base indicado no existe.', 1;

        INSERT INTO dbo.products (gtin, name, price, discount, description, brand, base_game_id,
                                  is_active, is_expansion, is_preorder, release_date,
                                  created_at, updated_at, cost, is_featured, estado_lanzamiento)
        VALUES (@gtin, @name, @price, @discount, @description, @brand, @base_game_id,
                1, @is_expansion, @is_preorder, @release_date,
                SYSDATETIME(), SYSDATETIME(), 0, 0,
                CASE WHEN @is_preorder = 1 THEN N'preventas' ELSE N'lanzado' END);

        SET @producto_id = CAST(SCOPE_IDENTITY() AS BIGINT);

        -- Categorías (texto CSV -> tabla puente).
        IF @category_ids IS NOT NULL AND LEN(LTRIM(RTRIM(@category_ids))) > 0
        BEGIN
            INSERT INTO dbo.product_categories (product_id, category_id)
            SELECT @producto_id, CAST(LTRIM(RTRIM(v.value)) AS BIGINT)
            FROM STRING_SPLIT(@category_ids, N',') v
            WHERE LTRIM(RTRIM(v.value)) <> N''
              AND EXISTS (SELECT 1 FROM dbo.categories c WHERE c.id = CAST(LTRIM(RTRIM(v.value)) AS BIGINT));
        END

        -- Imágenes (URL -> files + product_images).
        IF @image_urls IS NOT NULL AND LEN(LTRIM(RTRIM(@image_urls))) > 0
        BEGIN
            DECLARE @urls TABLE (pos INT IDENTITY(1,1) PRIMARY KEY,
                                 url NVARCHAR(500),
                                 ext VARCHAR(10),
                                 file_id BIGINT NULL);

            INSERT INTO @urls (url)
            SELECT LTRIM(RTRIM(v.value))
            FROM STRING_SPLIT(@image_urls, N',') v
            WHERE LTRIM(RTRIM(v.value)) <> N'';

            -- Extensión del archivo: se ignoran la consulta (`?…`) y el
            -- fragmento (`#…`) de la URL y se conserva el punto inicial
            -- (`.png`), como exige `dbo.filetypes.extension`.
            UPDATE u
            SET ext = CASE
                         WHEN CHARINDEX(N'.', REVERSE(x.ruta)) > 1
                             THEN LOWER(RIGHT(x.ruta, CHARINDEX(N'.', REVERSE(x.ruta))))
                         ELSE N'.jpg'
                     END
            FROM @urls AS u
            CROSS APPLY (
                SELECT LTRIM(RTRIM(
                    CASE
                        WHEN CHARINDEX(N'?', u.url) > 0 THEN LEFT(u.url, CHARINDEX(N'?', u.url) - 1)
                        WHEN CHARINDEX(N'#', u.url) > 0 THEN LEFT(u.url, CHARINDEX(N'#', u.url) - 1)
                        ELSE u.url
                    END)) AS ruta
            ) AS x;

            UPDATE @urls
            SET ext = N'.jpg'
            WHERE LEN(ext) > 10;

            INSERT INTO dbo.filetypes (extension, description)
            SELECT DISTINCT u.ext, CONCAT('Tipo de archivo ', u.ext)
            FROM @urls u
            WHERE NOT EXISTS (SELECT 1 FROM dbo.filetypes ft WHERE ft.extension = u.ext);

            DECLARE @pos INT, @url NVARCHAR(500), @ext VARCHAR(10), @fid BIGINT;

            WHILE EXISTS (SELECT 1 FROM @urls WHERE file_id IS NULL)
            BEGIN
                SELECT TOP (1) @pos = pos, @url = url, @ext = ext
                FROM @urls WHERE file_id IS NULL ORDER BY pos;

                INSERT INTO dbo.files (file_name, file_url, file_size, file_type_id, uploaded_at)
                SELECT @url, @url, 0, (SELECT TOP (1) id FROM dbo.filetypes WHERE extension = @ext), SYSDATETIME();

                SET @fid = CAST(SCOPE_IDENTITY() AS BIGINT);

                UPDATE @urls SET file_id = @fid WHERE pos = @pos;
            END

            INSERT INTO dbo.product_images (product_id, image_id, number_image, created_at, updated_at)
            SELECT @producto_id, u.file_id, u.pos, SYSDATETIME(), SYSDATETIME()
            FROM @urls u;
        END

        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END
GO

CREATE PROCEDURE dbo.sp_productos_listar
    @busqueda    NVARCHAR(100) = NULL,
    @marca_id    BIGINT        = NULL,
    @categoria_id BIGINT       = NULL,
    @precio_min  INT           = NULL,
    @precio_max  INT           = NULL,
    @is_active   BIT           = NULL,
    @orden       NVARCHAR(20)  = N'nombre_asc',
    @offset      INT           = 0,
    @limit       INT           = 50
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF @orden IS NULL
       OR @orden NOT IN (N'precio_asc', N'precio_desc', N'nombre_asc', N'nombre_desc')
        THROW 50024, '[ORDEN_ESTADO_INVALIDO] El criterio de ordenamiento no es válido.', 1;

    IF @limit IS NULL OR @limit <= 0 OR @limit > 500
        THROW 50006, '[PARAMETRO_INVALIDO] El límite debe estar entre 1 y 500.', 1;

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
           p.release_date,
           ISNULL(stk.stock_total, 0)    AS stock_total,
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
    WHERE (@busqueda IS NULL
           OR p.name LIKE N'%' + @busqueda + N'%'
           OR p.description LIKE N'%' + @busqueda + N'%'
           OR p.gtin LIKE N'%' + @busqueda + N'%')
      AND (@marca_id     IS NULL OR p.brand = @marca_id)
      AND (@categoria_id IS NULL OR EXISTS (SELECT 1 FROM dbo.product_categories pc
                                             WHERE pc.product_id = p.id AND pc.category_id = @categoria_id))
      AND (@precio_min IS NULL OR p.price >= @precio_min)
      AND (@precio_max IS NULL OR p.price <= @precio_max)
      AND (@is_active IS NULL OR p.is_active = @is_active)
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
END
GO

CREATE PROCEDURE dbo.sp_productos_quitar_categoria
    @producto_id  BIGINT,
    @categoria_id BIGINT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    BEGIN TRY
        BEGIN TRANSACTION;

        IF NOT EXISTS (SELECT 1 FROM dbo.products WHERE id = @producto_id)
            THROW 50007, '[NO_ENCONTRADO] El producto no existe.', 1;

        DELETE FROM dbo.product_categories
        WHERE product_id = @producto_id AND category_id = @categoria_id;

        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END
GO

CREATE PROCEDURE dbo.sp_promociones_actualizar
    @promocion_id BIGINT,
    @categoria_id BIGINT        = NULL,
    @nombre       NVARCHAR(100) = NULL,
    @descripcion  NVARCHAR(500) = NULL,
    @descuento    NUMERIC(3, 2) = NULL,
    @fecha_inicio DATETIME2     = NULL,
    @fecha_fin    DATETIME2     = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    BEGIN TRY
        BEGIN TRANSACTION;

        IF NOT EXISTS (SELECT 1 FROM dbo.promotions WHERE id = @promocion_id)
            THROW 50007, '[NO_ENCONTRADO] La promoción no existe.', 1;

        IF @descuento IS NOT NULL AND (@descuento < 0 OR @descuento > 1)
            THROW 50015, '[PROMOCION_INVALIDA] El descuento debe estar entre 0 y 1.', 1;

        IF @categoria_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM dbo.categories WHERE id = @categoria_id)
            THROW 50007, '[NO_ENCONTRADO] La categoría no existe.', 1;

        UPDATE dbo.promotions
        SET category_id  = COALESCE(@categoria_id, category_id),
            name         = COALESCE(@nombre, name),
            description  = CASE WHEN @descripcion IS NULL THEN description ELSE @descripcion END,
            discount     = COALESCE(@descuento, discount),
            start_date   = COALESCE(@fecha_inicio, start_date),
            end_date     = COALESCE(@fecha_fin, end_date),
            updated_at   = SYSDATETIME()
        WHERE id = @promocion_id;

        IF EXISTS (SELECT 1 FROM dbo.promotions WHERE id = @promocion_id AND end_date <= start_date)
            THROW 50015, '[PROMOCION_INVALIDA] El período de vigencia de la promoción no es válido.', 1;

        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END
GO

/* =====================================================================
   11. PROMOCIONES Y CUPONES
   ===================================================================== */

CREATE PROCEDURE dbo.sp_promociones_crear
    @categoria_id  BIGINT,
    @nombre        NVARCHAR(100),
    @descripcion   NVARCHAR(500) = NULL,
    @descuento     NUMERIC(3, 2),
    @fecha_inicio  DATETIME2,
    @fecha_fin     DATETIME2,
    @promocion_id  BIGINT        OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    BEGIN TRY
        BEGIN TRANSACTION;

        IF @descuento IS NULL OR @descuento < 0 OR @descuento > 1
            THROW 50015, '[PROMOCION_INVALIDA] El descuento debe estar entre 0 y 1.', 1;

        IF @fecha_inicio IS NULL OR @fecha_fin IS NULL OR @fecha_fin <= @fecha_inicio
            THROW 50015, '[PROMOCION_INVALIDA] El período de vigencia de la promoción no es válido.', 1;

        IF NOT EXISTS (SELECT 1 FROM dbo.categories WHERE id = @categoria_id)
            THROW 50007, '[NO_ENCONTRADO] La categoría no existe.', 1;

        INSERT INTO dbo.promotions (category_id, name, description, discount, start_date, end_date,
                                    created_at, updated_at, is_active)
        VALUES (@categoria_id, @nombre, @descripcion, @descuento, @fecha_inicio, @fecha_fin,
                SYSDATETIME(), SYSDATETIME(), 1);

        SET @promocion_id = CAST(SCOPE_IDENTITY() AS BIGINT);

        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END
GO

CREATE PROCEDURE dbo.sp_promociones_cambiar_estado
    @promocion_id BIGINT,
    @is_active BIT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    BEGIN TRY
        BEGIN TRANSACTION;

        DECLARE @fin DATETIME2;
        SELECT @fin = end_date FROM dbo.promotions WITH (UPDLOCK, HOLDLOCK) WHERE id = @promocion_id;
        IF @fin IS NULL
            THROW 50007, '[NO_ENCONTRADO] La promoción no existe.', 1;

        IF @is_active = 1 AND @fin < SYSDATETIME()
            THROW 50003, '[TRANSICION_INVALIDA] Amplía la fecha de fin antes de reactivar una campaña vencida.', 1;

        UPDATE dbo.promotions SET is_active = @is_active, updated_at = SYSDATETIME()
        WHERE id = @promocion_id AND is_active <> @is_active;

        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END
GO

CREATE PROCEDURE dbo.sp_promociones_listar
    @solo_vigentes BIT           = 0,
    @categoria_id  BIGINT        = NULL,
    @offset        INT           = 0,
    @limit         INT           = 50
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF @limit IS NULL OR @limit <= 0 OR @limit > 500
        THROW 50006, '[PARAMETRO_INVALIDO] El límite debe estar entre 1 y 500.', 1;

    SELECT pr.id,
           pr.category_id,
           c.name AS category_name,
           pr.name,
           pr.description,
           pr.discount,
           pr.start_date,
           pr.end_date,
           pr.is_active,
           pr.created_at,
           pr.updated_at
    FROM dbo.promotions pr
    JOIN dbo.categories c ON c.id = pr.category_id
    WHERE (@categoria_id IS NULL OR pr.category_id = @categoria_id)
      AND (@solo_vigentes = 0
           OR (pr.is_active = 1
               AND pr.start_date <= SYSDATETIME()
               AND pr.end_date   >= SYSDATETIME()))
    ORDER BY pr.start_date DESC, pr.id DESC
    OFFSET ISNULL(@offset, 0) ROWS FETCH NEXT @limit ROWS ONLY;
END
GO

CREATE PROCEDURE dbo.sp_promociones_obtener_por_id
    @promocion_id BIGINT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    SELECT pr.id,
           pr.category_id,
           c.name AS category_name,
           pr.name,
           pr.description,
           pr.discount,
           pr.start_date,
           pr.end_date,
           pr.is_active,
           pr.created_at,
           pr.updated_at
    FROM dbo.promotions pr
    JOIN dbo.categories c ON c.id = pr.category_id
    WHERE pr.id = @promocion_id;
END
GO

CREATE PROCEDURE dbo.sp_Admin_GuardarCategoria
    @nombre        NVARCHAR(100),
    @categoria_id  BIGINT = NULL,
    @resultado_categoria_id BIGINT OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF @categoria_id IS NULL
    BEGIN
        EXEC dbo.sp_categorias_crear @name = @nombre, @categoria_id = @resultado_categoria_id OUTPUT;
    END
    ELSE
    BEGIN
        EXEC dbo.sp_categorias_actualizar @categoria_id = @categoria_id, @name = @nombre;
        SET @resultado_categoria_id = @categoria_id;
    END
END
GO

CREATE PROCEDURE dbo.sp_Admin_InsertarOActualizarProducto
    @producto_id    BIGINT          = NULL,
    @gtin           NVARCHAR(20),
    @name           NVARCHAR(255),
    @price          INT,
    @discount       NUMERIC(3, 2)   = 0,
    @brand          BIGINT,
    @description    NVARCHAR(500)   = NULL,
    @categoria_ids  NVARCHAR(1000)  = NULL,
    @is_expansion   BIT             = 0,
    @base_game_id   BIGINT          = NULL,
    @is_preorder    BIT             = 0,
    @release_date   DATETIME2       = NULL,
    @resultado_producto_id BIGINT   OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF @producto_id IS NULL
    BEGIN
        EXEC dbo.sp_productos_crear
             @gtin = @gtin, @name = @name, @price = @price, @discount = @discount,
             @brand = @brand, @description = @description, @category_ids = @categoria_ids,
             @is_expansion = @is_expansion, @base_game_id = @base_game_id,
             @is_preorder = @is_preorder, @release_date = @release_date,
             @producto_id = @resultado_producto_id OUTPUT;
    END
    ELSE
    BEGIN
        EXEC dbo.sp_productos_actualizar
             @producto_id = @producto_id, @gtin = @gtin, @name = @name, @price = @price,
             @discount = @discount, @description = @description, @brand = @brand,
             @is_expansion = @is_expansion, @base_game_id = @base_game_id,
             @is_preorder = @is_preorder, @release_date = @release_date;
        SET @resultado_producto_id = @producto_id;
    END
END
GO

CREATE PROCEDURE dbo.sp_EliminarEditorial
    @marca_id BIGINT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    -- Borrado lógico: las marcas con historial no se eliminan físicamente.
    EXEC dbo.sp_marcas_activar_desactivar @marca_id = @marca_id, @is_active = 0;
END
GO

/* =====================================================================
   15. ALIAS CON EL NOMBRE QUE USA EL FRONTEND
   ---------------------------------------------------------------------
   Envoltorios thin que delegan en los procedimientos canónicos para que
   los nombres citados en el frontend existan en la base de datos.
   ===================================================================== */

CREATE PROCEDURE dbo.sp_GuardarEditorial
    @name        NVARCHAR(100),
    @slug        NVARCHAR(100),
    @web_url     NVARCHAR(500) = NULL,
    @logo_url    NVARCHAR(500) = NULL,
    @description NVARCHAR(500) = NULL,
    @marca_id    BIGINT        = NULL,
    @resultado_marca_id BIGINT OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF @marca_id IS NULL
    BEGIN
        EXEC dbo.sp_marcas_crear @name = @name, @slug = @slug, @web_url = @web_url,
                                 @logo_url = @logo_url, @description = @description,
                                 @marca_id = @resultado_marca_id OUTPUT;
    END
    ELSE
    BEGIN
        EXEC dbo.sp_marcas_actualizar @marca_id = @marca_id, @name = @name, @slug = @slug,
                                      @web_url = @web_url, @logo_url = @logo_url,
                                      @description = @description;
        SET @resultado_marca_id = @marca_id;
    END
END
GO

CREATE PROCEDURE dbo.sp_Promociones_CrearOModificar
    @promocion_id BIGINT          = NULL,
    @categoria_id BIGINT,
    @nombre       NVARCHAR(100),
    @descripcion  NVARCHAR(500)   = NULL,
    @descuento    NUMERIC(3, 2),
    @fecha_inicio DATETIME2,
    @fecha_fin    DATETIME2,
    @resultado_promocion_id BIGINT OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF @promocion_id IS NULL
    BEGIN
        EXEC dbo.sp_promociones_crear @categoria_id = @categoria_id, @nombre = @nombre,
                                      @descripcion = @descripcion, @descuento = @descuento,
                                      @fecha_inicio = @fecha_inicio, @fecha_fin = @fecha_fin,
                                      @promocion_id = @resultado_promocion_id OUTPUT;
    END
    ELSE
    BEGIN
        EXEC dbo.sp_promociones_actualizar @promocion_id = @promocion_id, @categoria_id = @categoria_id,
                                            @nombre = @nombre, @descripcion = @descripcion,
                                            @descuento = @descuento, @fecha_inicio = @fecha_inicio,
                                            @fecha_fin = @fecha_fin;
        SET @resultado_promocion_id = @promocion_id;
    END
END
GO

-- Inventario.

CREATE PROCEDURE dbo.sp_inventario_listar_bodegas
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    SELECT w.id,
           w.name,
           w.location
    FROM dbo.warehouses w
    WHERE w.is_active = 1
    ORDER BY w.id;
END
GO

/* ---------------------------------------------------------------------
   Inventario: filtro por pedido y columna de trazabilidad.
   El cambio es aditivo; los parámetros existentes conservan su valor.
   --------------------------------------------------------------------- */
CREATE PROCEDURE dbo.sp_inventario_listar_movimientos
    @producto_id BIGINT        = NULL,
    @bodega_id  BIGINT        = NULL,
    @pedido_id  BIGINT        = NULL,
    @desde      DATE          = NULL,
    @hasta      DATE          = NULL,
    @offset     INT           = 0,
    @limit      INT           = 50
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF @limit IS NULL OR @limit <= 0 OR @limit > 500
        THROW 50006, '[PARAMETRO_INVALIDO] El límite debe estar entre 1 y 500.', 1;

    SELECT ai.id,
           ai.warehouse_id,
           ai.product_id,
           p.name AS product_name,
           ai.order_id,
           ai.action,
           ai.reason,
           ai.old_quantity,
           ai.new_quantity,
           ai.changed_by,
           ai.created_at
    FROM dbo.audit_inventory ai
    JOIN dbo.products p ON p.id = ai.product_id
    WHERE (@producto_id IS NULL OR ai.product_id = @producto_id)
      AND (@bodega_id  IS NULL OR ai.warehouse_id = @bodega_id)
      AND (@pedido_id  IS NULL OR ai.order_id = @pedido_id)
      AND (@desde      IS NULL OR CAST(ai.created_at AS DATE) >= @desde)
      AND (@hasta      IS NULL OR CAST(ai.created_at AS DATE) <= @hasta)
    ORDER BY ai.created_at DESC, ai.id DESC
    OFFSET ISNULL(@offset, 0) ROWS FETCH NEXT @limit ROWS ONLY;
END
GO

CREATE PROCEDURE dbo.sp_inventario_listar_stock
    @busqueda    NVARCHAR(100) = NULL,
    @producto_id BIGINT        = NULL,
    @bodega_id   BIGINT        = NULL,
    @offset      INT           = 0,
    @limit       INT           = 50
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF @limit IS NULL OR @limit <= 0 OR @limit > 500
        THROW 50006, '[PARAMETRO_INVALIDO] El límite debe estar entre 1 y 500.', 1;

    SELECT st.id,
           st.warehouse_id,
           w.name AS warehouse_name,
           st.product_id,
           p.name AS product_name,
           st.quantity,
           st.min_stock
    FROM dbo.stock st
    JOIN dbo.products   p ON p.id = st.product_id
    JOIN dbo.warehouses w ON w.id = st.warehouse_id
    WHERE (@producto_id IS NULL OR st.product_id = @producto_id)
      AND (@bodega_id   IS NULL OR st.warehouse_id = @bodega_id)
      AND (@busqueda IS NULL OR p.name LIKE N'%' + @busqueda + N'%' OR w.name LIKE N'%' + @busqueda + N'%')
    ORDER BY p.name, st.warehouse_id
    OFFSET ISNULL(@offset, 0) ROWS FETCH NEXT @limit ROWS ONLY;
END
GO

CREATE PROCEDURE dbo.sp_inventario_obtener_stock
    @producto_id BIGINT,
    @bodega_id  BIGINT = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    SELECT st.id,
           st.warehouse_id,
           w.name AS warehouse_name,
           st.product_id,
           p.name AS product_name,
           st.quantity,
           st.min_stock
    FROM dbo.stock st
    JOIN dbo.products   p ON p.id = st.product_id
    JOIN dbo.warehouses w ON w.id = st.warehouse_id
    WHERE st.product_id = @producto_id
      AND (@bodega_id IS NULL OR st.warehouse_id = @bodega_id)
    ORDER BY st.warehouse_id;
END
GO

CREATE PROCEDURE dbo.sp_inventario_productos_bajo_minimo
    @bodega_id BIGINT = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    SELECT st.product_id,
           p.name AS product_name,
           st.warehouse_id,
           w.name AS warehouse_name,
           st.quantity AS current_quantity,
           st.min_stock,
           st.min_stock - st.quantity AS missing_units,
           (st.min_stock * 2) - st.quantity AS suggested_restock
    FROM dbo.stock st
    JOIN dbo.products   p ON p.id = st.product_id
    JOIN dbo.warehouses w ON w.id = st.warehouse_id
    WHERE st.quantity < st.min_stock
      AND p.is_active = 1
      AND (@bodega_id IS NULL OR st.warehouse_id = @bodega_id)
    ORDER BY (st.min_stock - st.quantity) DESC, p.name;
END
GO

/* =====================================================================
   10. INVENTARIO
   ===================================================================== */

CREATE PROCEDURE dbo.sp_inventario_registrar_movimiento
    @producto_id   BIGINT,
    @bodega_id    BIGINT,
    @cantidad     INT,
    @accion       NVARCHAR(20),
    @motivo       NVARCHAR(20),
    @usuario_id   BIGINT = NULL,
    @movimiento_id BIGINT OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @old_quantity INT, @new_quantity INT, @stock_id BIGINT;

    BEGIN TRY
        BEGIN TRANSACTION;

        IF @accion NOT IN (N'add', N'remove', N'update')
            THROW 50021, '[MOVIMIENTO_INVALIDO] El tipo de movimiento debe ser "add", "remove" o "update".', 1;

        IF @motivo NOT IN (N'restock', N'sale', N'return', N'damage', N'theft', N'other')
            THROW 50021, '[MOVIMIENTO_INVALIDO] El motivo del movimiento no es válido.', 1;

        IF @cantidad IS NULL OR @cantidad <= 0
            THROW 50006, '[PARAMETRO_INVALIDO] La cantidad del movimiento debe ser mayor que cero.', 1;

        IF NOT EXISTS (SELECT 1 FROM dbo.products WHERE id = @producto_id)
            THROW 50007, '[NO_ENCONTRADO] El producto no existe.', 1;

        IF NOT EXISTS (SELECT 1 FROM dbo.warehouses WHERE id = @bodega_id)
            THROW 50007, '[NO_ENCONTRADO] La bodega no existe.', 1;

        SELECT @stock_id = st.id, @old_quantity = st.quantity
        FROM dbo.stock st WITH (UPDLOCK, HOLDLOCK)
        WHERE st.product_id = @producto_id AND st.warehouse_id = @bodega_id;

        IF @stock_id IS NULL
        BEGIN
            IF @accion <> N'add'
                THROW 50026, '[STOCK_SIN_REGISTRO] El producto no tiene registro de existencias en esa bodega.', 1;

            INSERT INTO dbo.stock (warehouse_id, product_id, quantity, min_stock)
            VALUES (@bodega_id, @producto_id, 0, 0);

            SET @stock_id = CAST(SCOPE_IDENTITY() AS BIGINT);
            SET @old_quantity = 0;
        END

        IF @accion = N'add'
            SET @new_quantity = @old_quantity + @cantidad;
        ELSE IF @accion = N'remove'
            SET @new_quantity = @old_quantity - @cantidad;
        ELSE
            SET @new_quantity = @cantidad;

        IF @new_quantity < 0
        BEGIN
            IF @accion = N'remove'
                THROW 50001, '[STOCK_INSUFICIENTE] No hay existencias suficientes para registrar la salida.', 1;
            ELSE
                THROW 50022, '[EXISTENCIA_NEGATIVA] La existencia no puede quedar en negativo.', 1;
        END

        IF @accion = N'update' AND @new_quantity = @old_quantity
            THROW 50021, '[MOVIMIENTO_INVALIDO] El ajuste no modifica la existencia actual.', 1;

        UPDATE dbo.stock SET quantity = @new_quantity WHERE id = @stock_id;

        INSERT INTO dbo.audit_inventory (warehouse_id, product_id, action, reason, old_quantity, new_quantity,
                                         changed_by, created_at, quantity, nota)
        VALUES (@bodega_id, @producto_id, @accion, @motivo, @old_quantity, @new_quantity,
                @usuario_id, SYSDATETIME(), @cantidad, NULL);

        SET @movimiento_id = CAST(SCOPE_IDENTITY() AS BIGINT);

        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END
GO

CREATE PROCEDURE dbo.sp_Inventario_RegistrarMovimiento
    @producto_id   BIGINT,
    @bodega_id    BIGINT,
    @cantidad     INT,
    @accion       NVARCHAR(20),
    @motivo       NVARCHAR(20),
    @usuario_id   BIGINT = NULL,
    @movimiento_id BIGINT OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    EXEC dbo.sp_inventario_registrar_movimiento @producto_id = @producto_id, @bodega_id = @bodega_id,
                                                @cantidad = @cantidad, @accion = @accion,
                                                @motivo = @motivo, @usuario_id = @usuario_id,
                                                @movimiento_id = @movimiento_id OUTPUT;
END
GO

-- Gestión de pedidos, devoluciones y envíos.

CREATE PROCEDURE dbo.sp_devoluciones_listar_todas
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

CREATE PROCEDURE dbo.sp_devoluciones_resolver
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

CREATE PROCEDURE dbo.sp_envios_actualizar_estado
    @envio_id BIGINT,
    @estado  NVARCHAR(25)
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    BEGIN TRY
        BEGIN TRANSACTION;

        IF @estado NOT IN (N'pending', N'preparing', N'shipped', N'delivered', N'failed', N'returned')
            THROW 50006, '[PARAMETRO_INVALIDO] El estado del envío no es válido.', 1;

        IF NOT EXISTS (SELECT 1 FROM dbo.shipping WHERE id = @envio_id)
            THROW 50007, '[NO_ENCONTRADO] El envío no existe.', 1;

        UPDATE dbo.shipping SET status = @estado, updated_at = SYSDATETIME() WHERE id = @envio_id;

        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END
GO

CREATE PROCEDURE dbo.sp_pedidos_cambiar_estado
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

CREATE PROCEDURE dbo.sp_pedidos_listar_todos
    @estado     NVARCHAR(25) = NULL,
    @cliente_id BIGINT       = NULL,
    @desde      DATE         = NULL,
    @hasta      DATE         = NULL,
    @offset     INT          = 0,
    @limit      INT          = 100
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF @limit IS NULL OR @limit <= 0 OR @limit > 500
        THROW 50006, '[PARAMETRO_INVALIDO] El límite debe estar entre 1 y 500.', 1;

    SELECT o.id,
           o.user_id,
           u.username AS cliente_nombre,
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
    JOIN dbo.users u ON u.id = o.user_id
    OUTER APPLY (
        SELECT COUNT(*) AS numero_lineas
        FROM dbo.order_details od
        WHERE od.order_id = o.id
    ) lg
    WHERE (@estado     IS NULL OR o.status = @estado)
      AND (@cliente_id IS NULL OR o.user_id = @cliente_id)
      AND (@desde      IS NULL OR CAST(o.created_at AS DATE) >= @desde)
      AND (@hasta      IS NULL OR CAST(o.created_at AS DATE) <= @hasta)
    ORDER BY o.created_at DESC, o.id DESC
    OFFSET ISNULL(@offset, 0) ROWS FETCH NEXT @limit ROWS ONLY;
END
GO

CREATE PROCEDURE dbo.sp_Pedidos_ActualizarEstadoPedido
    @pedido_id  BIGINT,
    @estado    NVARCHAR(25),
    @usuario_id BIGINT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    EXEC dbo.sp_pedidos_cambiar_estado @pedido_id = @pedido_id, @estado = @estado, @usuario_id = @usuario_id;
END
GO

-- Registro de auditoría usado por la moderación de reseñas.

/* =====================================================================
   14. AUDITORÍA
   ===================================================================== */

CREATE PROCEDURE dbo.sp_auditoria_registrar
    @entidad       NVARCHAR(50),
    @entidad_id    BIGINT,
    @campo         NVARCHAR(50),
    @valor_anterior NVARCHAR(255) = NULL,
    @valor_nuevo   NVARCHAR(255) = NULL,
    @usuario_id    BIGINT         = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    BEGIN TRY
        BEGIN TRANSACTION;

        INSERT INTO dbo.audit_log (entity_name, entity_id, field_name, old_value, new_value, changed_by, changed_at)
        VALUES (@entidad, @entidad_id, @campo, @valor_anterior, @valor_nuevo, @usuario_id, SYSDATETIME());

        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END
GO

-- Moderación de reseñas y gestión de preventas.

CREATE PROCEDURE dbo.sp_preventas_listar_por_producto
    @producto_id BIGINT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    SELECT ps.id,
           ps.user_id,
           u.username AS usuario_nombre,
           u.email,
           ps.product_id,
           p.name AS producto_nombre,
           ps.canal_preferido,
           ps.correo,
           ps.telefono,
           ps.estado,
           ps.fecha_registro,
           ps.fecha_notificacion
    FROM dbo.preventa_suscripcion ps
    JOIN dbo.users    u ON u.id = ps.user_id
    JOIN dbo.products p ON p.id = ps.product_id
    WHERE ps.product_id = @producto_id
    ORDER BY ps.fecha_registro DESC, ps.id DESC;
END
GO

CREATE PROCEDURE dbo.sp_preventas_notificar
    @suscripcion_id BIGINT,
    @usuario_id     BIGINT = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    BEGIN TRY
        BEGIN TRANSACTION;

        IF NOT EXISTS (SELECT 1 FROM dbo.preventa_suscripcion WITH (UPDLOCK, HOLDLOCK) WHERE id = @suscripcion_id)
            THROW 50007, '[NO_ENCONTRADO] La suscripción de preventa no existe.', 1;

        IF EXISTS (SELECT 1 FROM dbo.preventa_suscripcion WHERE id = @suscripcion_id AND estado = N'notificado')
            THROW 50008, '[DUPLICADO] La suscripción ya fue notificada.', 1;

        IF EXISTS (SELECT 1 FROM dbo.preventa_suscripcion WHERE id = @suscripcion_id AND estado = N'cancelado')
            THROW 50008, '[DUPLICADO] La suscripción está cancelada.', 1;

        UPDATE dbo.preventa_suscripcion
        SET estado             = N'notificado',
            fecha_notificacion = SYSDATETIME()
        WHERE id = @suscripcion_id;

        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END
GO

CREATE PROCEDURE dbo.sp_preventas_pendientes
    @producto_id BIGINT = NULL,
    @offset     INT      = 0,
    @limit      INT      = 50
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF @limit IS NULL OR @limit <= 0 OR @limit > 500
        THROW 50006, '[PARAMETRO_INVALIDO] El límite debe estar entre 1 y 500.', 1;

    SELECT ps.id,
           ps.user_id,
           u.username AS usuario_nombre,
           u.email,
           ps.product_id,
           p.name AS producto_nombre,
           ps.canal_preferido,
           ps.correo,
           ps.telefono,
           ps.estado,
           ps.fecha_registro
    FROM dbo.preventa_suscripcion ps
    JOIN dbo.users    u ON u.id = ps.user_id
    JOIN dbo.products p ON p.id = ps.product_id
    WHERE ps.estado = N'pendiente'
      AND (@producto_id IS NULL OR ps.product_id = @producto_id)
    ORDER BY ps.fecha_registro, ps.id
    OFFSET ISNULL(@offset, 0) ROWS FETCH NEXT @limit ROWS ONLY;
END
GO

/* ---------------------------------------------------------------------
   3. Moderación de reseñas
   --------------------------------------------------------------------- */
CREATE PROCEDURE dbo.sp_resenas_listar_todas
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

CREATE PROCEDURE dbo.sp_resenas_obtener_moderacion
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

CREATE PROCEDURE dbo.sp_AprobarResena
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

CREATE PROCEDURE dbo.sp_Resenas_DescartarSpam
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

-- Auditoría y reportes.

CREATE PROCEDURE dbo.sp_auditoria_listar
    @entidad    NVARCHAR(50) = NULL,
    @entidad_id BIGINT        = NULL,
    @desde      DATE          = NULL,
    @hasta      DATE          = NULL,
    @offset     INT           = 0,
    @limit      INT           = 100
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF @limit IS NULL OR @limit <= 0 OR @limit > 500
        THROW 50006, '[PARAMETRO_INVALIDO] El límite debe estar entre 1 y 500.', 1;

    SELECT al.id,
           al.entity_name,
           al.entity_id,
           al.field_name,
           al.old_value,
           al.new_value,
           al.changed_by,
           al.changed_at,
           al.product_id,
           al.action
    FROM dbo.audit_log al
    WHERE (@entidad    IS NULL OR al.entity_name = @entidad)
      AND (@entidad_id IS NULL OR al.entity_id = @entidad_id)
      AND (@desde      IS NULL OR CAST(al.changed_at AS DATE) >= @desde)
      AND (@hasta      IS NULL OR CAST(al.changed_at AS DATE) <= @hasta)
    ORDER BY al.changed_at DESC, al.id DESC
    OFFSET ISNULL(@offset, 0) ROWS FETCH NEXT @limit ROWS ONLY;
END
GO

/* Auditoría de la regla: una fila con los conteos de inconsistencias. */
CREATE PROCEDURE dbo.sp_envios_auditar_regla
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
   R1 · Top 5 clientes por monto comprado
   --------------------------------------------------------------------- */
CREATE PROCEDURE dbo.sp_reporte_r1_top_clientes
    @desde DATE = NULL,
    @hasta DATE = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    SELECT TOP (5)
           u.id                                      AS cliente_id,
           u.first_name + N' ' + u.last_name        AS cliente_nombre,
           SUM(od.amount_total)                     AS monto_comprado,
           COUNT(DISTINCT o.id)                     AS cantidad_pedidos,
           COUNT(DISTINCT od.product_id)            AS productos_diferentes
    FROM dbo.[order] o
    JOIN dbo.users u          ON u.id = o.user_id
    JOIN dbo.order_details od ON od.order_id = o.id
    WHERE o.status NOT IN (N'cancelled', N'refunded')
      AND (@desde IS NULL OR CAST(o.created_at AS DATE) >= @desde)
      AND (@hasta IS NULL OR CAST(o.created_at AS DATE) <= @hasta)
    GROUP BY u.id, u.first_name, u.last_name
    HAVING SUM(od.amount_total) > 0
    ORDER BY monto_comprado DESC, cliente_id;
END
GO

/* ---------------------------------------------------------------------
   R10 · Resumen de pedidos con filtros parametrizados
   --------------------------------------------------------------------- */
CREATE PROCEDURE dbo.sp_reporte_r10_resumen_pedidos
    @desde      DATE         = NULL,
    @hasta      DATE         = NULL,
    @estado     NVARCHAR(25) = NULL,
    @cliente_id BIGINT       = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    SELECT o.id                                          AS pedido_id,
           o.user_id                                     AS cliente_id,
           u.first_name + N' ' + u.last_name             AS cliente_nombre,
           o.status                                      AS estado,
           ISNULL(lg.numero_lineas, 0)                  AS numero_lineas,
           o.total_price                                 AS total,
           CONVERT(VARCHAR(10), o.created_at, 23)        AS fecha
    FROM dbo.[order] o
    JOIN dbo.users u ON u.id = o.user_id
    OUTER APPLY (
        SELECT COUNT(*) AS numero_lineas
        FROM dbo.order_details od
        WHERE od.order_id = o.id
    ) lg
    WHERE (@desde      IS NULL OR CAST(o.created_at AS DATE) >= @desde)
      AND (@hasta      IS NULL OR CAST(o.created_at AS DATE) <= @hasta)
      AND (@estado     IS NULL OR o.status = @estado)
      AND (@cliente_id IS NULL OR o.user_id = @cliente_id)
    ORDER BY o.created_at DESC, o.id DESC;
END
GO

/* ---------------------------------------------------------------------
   R2 · Matriz cliente × categoría (total comprado por cada cliente y
        categoría). La forma matricial en columnas se expone además en
        la vista `dbo.vw_matriz_cliente_categoria`.
   --------------------------------------------------------------------- */
CREATE PROCEDURE dbo.sp_reporte_r2_matriz_cliente_categoria
    @desde DATE = NULL,
    @hasta DATE = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    SELECT o.user_id                                AS cliente_id,
           u.first_name + N' ' + u.last_name        AS cliente_nombre,
           c.id                                     AS categoria_id,
           c.name                                   AS categoria_nombre,
           SUM(od.amount_total)                     AS total_comprado
    FROM dbo.[order] o
    JOIN dbo.users u          ON u.id = o.user_id
    JOIN dbo.order_details od ON od.order_id = o.id
    JOIN dbo.products p       ON p.id = od.product_id
    JOIN dbo.product_categories pc ON pc.product_id = p.id
    JOIN dbo.categories c     ON c.id = pc.category_id
    WHERE o.status NOT IN (N'cancelled', N'refunded')
      AND (@desde IS NULL OR CAST(o.created_at AS DATE) >= @desde)
      AND (@hasta IS NULL OR CAST(o.created_at AS DATE) <= @hasta)
    GROUP BY o.user_id, u.first_name, u.last_name, c.id, c.name
    HAVING SUM(od.amount_total) > 0
    ORDER BY total_comprado DESC, cliente_id, categoria_nombre;
END
GO

/* ---------------------------------------------------------------------
   R3 · Ventas mensuales por marca (incluye los meses sin ventas)
   --------------------------------------------------------------------- */
CREATE PROCEDURE dbo.sp_reporte_r3_ventas_mensuales_marca
    @anio INT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF @anio IS NULL OR @anio < 2000 OR @anio > 2100
        THROW 50006, '[PARAMETRO_INVALIDO] El año debe estar entre 2000 y 2100.', 1;

    SELECT @anio                        AS anio,
           M.mes                        AS mes,
           b.id                         AS marca_id,
           b.name                       AS marca_nombre,
           ISNULL(v.total_vendido, 0)   AS total_vendido,
           ISNULL(v.cantidad_pedidos, 0) AS cantidad_pedidos
    FROM (SELECT 1 AS mes UNION ALL SELECT 2 UNION ALL SELECT 3 UNION ALL SELECT 4
          UNION ALL SELECT 5 UNION ALL SELECT 6 UNION ALL SELECT 7 UNION ALL SELECT 8
          UNION ALL SELECT 9 UNION ALL SELECT 10 UNION ALL SELECT 11 UNION ALL SELECT 12) M
    CROSS JOIN dbo.brands b
    OUTER APPLY (
        SELECT SUM(od.amount_total) AS total_vendido,
               COUNT(DISTINCT o.id) AS cantidad_pedidos
        FROM dbo.[order] o
        JOIN dbo.order_details od ON od.order_id = o.id
        JOIN dbo.products p       ON p.id = od.product_id
        WHERE p.brand = b.id
          AND o.status NOT IN (N'cancelled', N'refunded')
          AND YEAR(o.created_at) = @anio
          AND MONTH(o.created_at) = M.mes
    ) v
    ORDER BY M.mes, b.name;
END
GO

/* ---------------------------------------------------------------------
   R4 · Evolución mensual: ventas, pedidos y ticket promedio
   --------------------------------------------------------------------- */
CREATE PROCEDURE dbo.sp_reporte_r4_evolucion_mensual
    @anio INT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF @anio IS NULL OR @anio < 2000 OR @anio > 2100
        THROW 50006, '[PARAMETRO_INVALIDO] El año debe estar entre 2000 y 2100.', 1;

    SELECT @anio                        AS anio,
           M.mes                        AS mes,
           ISNULL(v.total_vendido, 0)   AS total_vendido,
           ISNULL(v.cantidad_pedidos, 0) AS cantidad_pedidos,
           CASE WHEN ISNULL(v.cantidad_pedidos, 0) = 0
                THEN 0
                ELSE CAST(ROUND(ISNULL(v.total_vendido, 0) * 1.0 / v.cantidad_pedidos, 0) AS BIGINT)
           END                          AS ticket_promedio
    FROM (SELECT 1 AS mes UNION ALL SELECT 2 UNION ALL SELECT 3 UNION ALL SELECT 4
          UNION ALL SELECT 5 UNION ALL SELECT 6 UNION ALL SELECT 7 UNION ALL SELECT 8
          UNION ALL SELECT 9 UNION ALL SELECT 10 UNION ALL SELECT 11 UNION ALL SELECT 12) M
    OUTER APPLY (
        SELECT SUM(od.amount_total) AS total_vendido,
               COUNT(DISTINCT o.id) AS cantidad_pedidos
        FROM dbo.[order] o
        JOIN dbo.order_details od ON od.order_id = o.id
        WHERE o.status NOT IN (N'cancelled', N'refunded')
          AND YEAR(o.created_at) = @anio
          AND MONTH(o.created_at) = M.mes
    ) v
    ORDER BY M.mes;
END
GO

/* ---------------------------------------------------------------------
   R5 · Productos más vendidos: top N por unidades y top N por ingresos
   --------------------------------------------------------------------- */
CREATE PROCEDURE dbo.sp_reporte_r5_productos_mas_vendidos
    @anio  INT,
    @top_n INT = 10
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF @anio IS NULL OR @anio < 2000 OR @anio > 2100
        THROW 50006, '[PARAMETRO_INVALIDO] El año debe estar entre 2000 y 2100.', 1;

    IF @top_n IS NULL OR @top_n <= 0 OR @top_n > 100
        THROW 50006, '[PARAMETRO_INVALIDO] El top N debe estar entre 1 y 100.', 1;

    WITH ventas AS (
        SELECT od.product_id     AS producto_id,
               p.name        AS producto_nombre,
               b.name        AS marca_nombre,
               cat.categoria AS categoria_nombre,
               SUM(od.quantity)     AS unidades_vendidas,
               SUM(od.amount_total) AS ingresos
        FROM dbo.order_details od
        JOIN dbo.[order] o   ON o.id = od.order_id
        JOIN dbo.products p   ON p.id = od.product_id
        JOIN dbo.brands b     ON b.id = p.brand
        OUTER APPLY (
            SELECT MIN(c.name) AS categoria
            FROM dbo.product_categories pc
            JOIN dbo.categories c ON c.id = pc.category_id
            WHERE pc.product_id = p.id
        ) cat
        WHERE o.status NOT IN (N'cancelled', N'refunded')
          AND YEAR(o.created_at) = @anio
        GROUP BY od.product_id, p.name, b.name, cat.categoria
    ),
    clasificado AS (
        SELECT producto_id,
               producto_nombre,
               categoria_nombre,
               marca_nombre,
               unidades_vendidas,
               ingresos,
               ROW_NUMBER() OVER (ORDER BY unidades_vendidas DESC, ingresos DESC, ventas.producto_id) AS rn_unidades,
               ROW_NUMBER() OVER (ORDER BY ingresos DESC, unidades_vendidas DESC, ventas.producto_id) AS rn_ingresos
        FROM ventas
    )
    SELECT producto_id,
           producto_nombre,
           categoria_nombre,
           marca_nombre,
           unidades_vendidas,
           ingresos,
           tipo_ranking
    FROM (
        SELECT producto_id,
               producto_nombre,
               categoria_nombre,
               marca_nombre,
               unidades_vendidas,
               ingresos,
               N'unidades' AS tipo_ranking
        FROM clasificado
        WHERE rn_unidades <= @top_n
        UNION ALL
        SELECT producto_id,
               producto_nombre,
               categoria_nombre,
               marca_nombre,
               unidades_vendidas,
               ingresos,
               N'ingresos' AS tipo_ranking
        FROM clasificado
        WHERE rn_ingresos <= @top_n
    ) r
    ORDER BY r.tipo_ranking,
             CASE WHEN r.tipo_ranking = N'unidades' THEN r.unidades_vendidas ELSE r.ingresos END DESC,
             r.producto_id;
END
GO

/* ---------------------------------------------------------------------
   R6 · Inventario crítico
   --------------------------------------------------------------------- */
CREATE PROCEDURE dbo.sp_reporte_r6_inventario_critico
    @bodega_id BIGINT = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    SELECT st.product_id,
           p.name       AS producto_nombre,
           w.name       AS bodega_nombre,
           st.quantity  AS existencia_actual,
           st.min_stock AS minimo_stock,
           st.min_stock - st.quantity AS unidades_faltantes,
           (st.min_stock * 2) - st.quantity AS estimacion_reposicion
    FROM dbo.stock st
    JOIN dbo.products   p ON p.id = st.product_id
    JOIN dbo.warehouses w ON w.id = st.warehouse_id
    WHERE st.quantity < st.min_stock
      AND p.is_active = 1
      AND w.is_active = 1
      AND (@bodega_id IS NULL OR st.warehouse_id = @bodega_id)
    ORDER BY unidades_faltantes DESC, p.name;
END
GO

/* ---------------------------------------------------------------------
   R7 · Rentabilidad: ingresos, costo histórico y utilidad bruta
   --------------------------------------------------------------------- */
CREATE PROCEDURE dbo.sp_reporte_r7_rentabilidad
    @anio       INT,
    @categoria_id BIGINT = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF @anio IS NULL OR @anio < 2000 OR @anio > 2100
        THROW 50006, '[PARAMETRO_INVALIDO] El año debe estar entre 2000 y 2100.', 1;

    SELECT od.product_id,
           p.name        AS producto_nombre,
           cat.categoria AS categoria_nombre,
           SUM(od.amount_total)                AS ingresos,
           SUM(od.unit_cost * od.quantity)     AS costo_historico,
           SUM(od.amount_total) - SUM(od.unit_cost * od.quantity) AS utilidad_bruta,
           SUM(od.quantity)                    AS unidades_vendidas
    FROM dbo.order_details od
    JOIN dbo.[order] o   ON o.id = od.order_id
    JOIN dbo.products p   ON p.id = od.product_id
    OUTER APPLY (
        SELECT MIN(c.name) AS categoria
        FROM dbo.product_categories pc
        JOIN dbo.categories c ON c.id = pc.category_id
        WHERE pc.product_id = p.id
    ) cat
    WHERE o.status NOT IN (N'cancelled', N'refunded')
      AND YEAR(o.created_at) = @anio
      AND (@categoria_id IS NULL OR EXISTS (SELECT 1
                                             FROM dbo.product_categories pc2
                                             WHERE pc2.product_id = p.id
                                               AND pc2.category_id = @categoria_id))
    GROUP BY od.product_id, p.name, cat.categoria
    ORDER BY utilidad_bruta DESC;
END
GO

/* ---------------------------------------------------------------------
   R8 · Clientes sin compras en el rango (o que nunca han comprado)
   --------------------------------------------------------------------- */
CREATE PROCEDURE dbo.sp_reporte_r8_clientes_sin_compras
    @desde DATE = NULL,
    @hasta DATE = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    SELECT u.id                               AS cliente_id,
           u.first_name + N' ' + u.last_name AS cliente_nombre,
           u.email,
           ISNULL(t.total_pedidos, 0)         AS total_pedidos
    FROM dbo.users u
    OUTER APPLY (
        SELECT COUNT(*) AS total_pedidos
        FROM dbo.[order] o
        WHERE o.user_id = u.id
          AND o.status NOT IN (N'cancelled', N'refunded')
          AND (@desde IS NULL OR CAST(o.created_at AS DATE) >= @desde)
          AND (@hasta IS NULL OR CAST(o.created_at AS DATE) <= @hasta)
    ) t
    WHERE u.role = N'client'
      AND u.is_active = 1
      AND NOT EXISTS (
            SELECT 1
            FROM dbo.[order] o
            WHERE o.user_id = u.id
              AND o.status NOT IN (N'cancelled', N'refunded')
              AND (@desde IS NULL OR CAST(o.created_at AS DATE) >= @desde)
              AND (@hasta IS NULL OR CAST(o.created_at AS DATE) <= @hasta)
      )
    ORDER BY u.id;
END
GO

/* ---------------------------------------------------------------------
   R9 · Comparación temporal: ventas del mes y variación con LAG
   --------------------------------------------------------------------- */
CREATE PROCEDURE dbo.sp_reporte_r9_comparacion_temporal
    @anio INT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF @anio IS NULL OR @anio < 2000 OR @anio > 2100
        THROW 50006, '[PARAMETRO_INVALIDO] El año debe estar entre 2000 y 2100.', 1;

    WITH base AS (
        SELECT @anio AS anio,
               M.mes,
               ISNULL(v.total_vendido, 0) AS ventas
        FROM (SELECT 1 AS mes UNION ALL SELECT 2 UNION ALL SELECT 3 UNION ALL SELECT 4
              UNION ALL SELECT 5 UNION ALL SELECT 6 UNION ALL SELECT 7 UNION ALL SELECT 8
              UNION ALL SELECT 9 UNION ALL SELECT 10 UNION ALL SELECT 11 UNION ALL SELECT 12) M
        OUTER APPLY (
            SELECT SUM(od.amount_total) AS total_vendido
            FROM dbo.[order] o
            JOIN dbo.order_details od ON od.order_id = o.id
            WHERE o.status NOT IN (N'cancelled', N'refunded')
              AND YEAR(o.created_at) = @anio
              AND MONTH(o.created_at) = M.mes
        ) v
    ),
    calc AS (
        SELECT anio, mes, ventas,
               LAG(ventas) OVER (ORDER BY mes) AS mes_anterior
        FROM base
    )
    SELECT anio,
           mes,
           ventas,
           CASE WHEN mes_anterior IS NULL THEN NULL ELSE ventas - mes_anterior END AS variacion_absoluta,
           CASE WHEN mes_anterior IS NULL OR mes_anterior = 0
                THEN NULL
                ELSE CAST(ROUND((ventas - mes_anterior) * 100.0 / mes_anterior, 2) AS DECIMAL(8,2))
           END AS variacion_porcentual
    FROM calc
    ORDER BY mes;
END
GO
