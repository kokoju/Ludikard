CREATE OR ALTER PROCEDURE dbo.sp_productos_obtener_detalle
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
GRANT EXECUTE ON OBJECT::dbo.sp_resenas_permiso TO LudikardAppRole;
GO

CREATE OR ALTER PROCEDURE dbo.sp_resenas_listar_por_producto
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
