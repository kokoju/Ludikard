-- ===== Vistas operativas de catálogo e inventario =====
/* ---------------------------------------------------------------------
   1. Catálogo disponible
   --------------------------------------------------------------------- */
CREATE VIEW dbo.vw_catalogo_disponible
AS
SELECT p.id                    AS producto_id,
       p.gtin,
       p.name                  AS producto_nombre,
       b.id                    AS marca_id,
       b.name                  AS marca,
       p.price                 AS precio,
       p.discount              AS descuento,
       CAST(p.price * (1 - p.discount) AS BIGINT) AS precio_final,
       p.cost,
       p.description,
       p.is_featured,
       p.is_preorder,
       p.estado_lanzamiento,
       p.release_date,
       ISNULL(st.existencia, 0) AS existencia,
       ISNULL(st.minimo, 0)     AS minimo_stock,
       ISNULL(cat.categorias, N'') AS categorias,
       p.created_at,
       p.updated_at
FROM dbo.products p
JOIN dbo.brands b ON b.id = p.brand
OUTER APPLY (
    SELECT SUM(s.quantity) AS existencia,
           MIN(s.min_stock) AS minimo
    FROM dbo.stock s
    JOIN dbo.warehouses w ON w.id = s.warehouse_id AND w.is_active = 1
    WHERE s.product_id = p.id
) st
OUTER APPLY (
    SELECT STRING_AGG(c.name, ', ') WITHIN GROUP (ORDER BY c.name) AS categorias
    FROM dbo.product_categories pc
    JOIN dbo.categories c ON c.id = pc.category_id
    WHERE pc.product_id = p.id
) cat
WHERE p.is_active = 1;
GO

/* ---------------------------------------------------------------------
   2. Existencias bajas (alerta de reposición)
   --------------------------------------------------------------------- */
CREATE VIEW dbo.vw_existencias_bajas
AS
SELECT st.product_id,
       p.name          AS producto_nombre,
       p.gtin,
       st.warehouse_id,
       w.name          AS bodega,
       st.quantity     AS existencia_actual,
       st.min_stock    AS minimo_stock,
       st.min_stock - st.quantity AS unidades_faltantes,
       (st.min_stock * 2) - st.quantity AS estimacion_reposicion
FROM dbo.stock st
JOIN dbo.products   p ON p.id = st.product_id
JOIN dbo.warehouses w ON w.id = st.warehouse_id
WHERE st.quantity < st.min_stock
  AND p.is_active = 1
  AND w.is_active = 1;
GO
