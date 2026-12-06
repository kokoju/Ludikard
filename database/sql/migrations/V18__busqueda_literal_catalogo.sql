CREATE OR ALTER PROCEDURE dbo.sp_productos_catalogo
    @busqueda    NVARCHAR(100) = NULL,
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
    SET @busqueda = NULLIF(TRIM(@busqueda), N'');
    IF @busqueda IS NOT NULL
        SET @patron = N'%' + REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
            @busqueda, N'~', N'~~'), N'%', N'~%'), N'_', N'~_'), N'[', N'~['), N']', N'~]') + N'%';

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
GRANT EXECUTE ON OBJECT::dbo.sp_productos_catalogo TO LudikardAppRole;
GO
