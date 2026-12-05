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

CREATE OR ALTER PROCEDURE dbo.sp_productos_crear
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

CREATE OR ALTER PROCEDURE dbo.sp_productos_agregar_imagen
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
