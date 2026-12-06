-- Cálculo de envío.

/* ---------------------------------------------------------------------
   2. Autoridad del cálculo.
   --------------------------------------------------------------------- */
CREATE FUNCTION dbo.fn_envio_costo (@subtotal BIGINT)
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

-- Vistas de consulta.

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

/* ---------------------------------------------------------------------
   7. Matriz cliente × categoría (estructura matricial con PIVOT)
   --------------------------------------------------------------------- */
CREATE VIEW dbo.vw_matriz_cliente_categoria
AS
SELECT cliente_id,
       cliente_nombre,
       [Estrategia],
       [Cooperativo],
       [Party],
       [Cartas],
       [Familiar],
       [Puzzles],
       [Rol],
       [Accesorios],
       [Preventa],
       [Coleccionables]
FROM (
    SELECT o.user_id                                       AS cliente_id,
           u.first_name + N' ' + u.last_name               AS cliente_nombre,
           c.name                                          AS categoria,
           SUM(od.amount_total)                            AS total_comprado
    FROM dbo.[order] o
    JOIN dbo.users u         ON u.id = o.user_id
    JOIN dbo.order_details od ON od.order_id = o.id
    JOIN dbo.products p       ON p.id = od.product_id
    JOIN dbo.product_categories pc ON pc.product_id = p.id
    JOIN dbo.categories c     ON c.id = pc.category_id
    WHERE o.status NOT IN (N'cancelled', N'refunded')
    GROUP BY o.user_id, u.first_name, u.last_name, c.name
) src
PIVOT (
    SUM(total_comprado)
    FOR categoria IN ([Estrategia], [Cooperativo], [Party], [Cartas], [Familiar],
                      [Puzzles], [Rol], [Accesorios], [Preventa], [Coleccionables])
) piv;
GO

/* ---------------------------------------------------------------------
   6. Productos más vendidos (función de ventana para el ranking)
   --------------------------------------------------------------------- */
CREATE VIEW dbo.vw_productos_mas_vendidos
AS
SELECT od.product_id,
       p.name        AS producto_nombre,
       b.name        AS marca,
       cat.categoria AS categoria,
       SUM(od.quantity) AS unidades_vendidas,
       SUM(od.amount_total) AS ingresos,
       RANK() OVER (ORDER BY SUM(od.quantity) DESC)    AS puesto_unidades,
       RANK() OVER (ORDER BY SUM(od.amount_total) DESC) AS puesto_ingresos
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
GROUP BY od.product_id, p.name, b.name, cat.categoria;
GO

/* ---------------------------------------------------------------------
   5. Rentabilidad (usa el costo histórico del detalle, no el del catálogo)
   --------------------------------------------------------------------- */
CREATE VIEW dbo.vw_rentabilidad
AS
SELECT od.product_id,
       p.name            AS producto_nombre,
       b.name            AS marca,
       cat.categoria     AS categoria,
       SUM(od.amount_total)   AS ingresos,
       SUM(od.unit_cost * od.quantity) AS costo_historico,
       SUM(od.amount_total) - SUM(od.unit_cost * od.quantity) AS utilidad_bruta,
       SUM(od.quantity)       AS unidades_vendidas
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
GROUP BY od.product_id, p.name, b.name, cat.categoria;
GO

/* ---------------------------------------------------------------------
   3. Resumen comercial (un renglón por pedido)
   --------------------------------------------------------------------- */
CREATE VIEW dbo.vw_resumen_comercial
AS
SELECT o.id                AS pedido_id,
       o.user_id           AS cliente_id,
       u.username         AS cliente,
       u.first_name + N' ' + u.last_name AS cliente_nombre,
       o.status            AS estado,
       o.created_at        AS fecha,
       ISNULL(lg.numero_lineas, 0) AS numero_lineas,
       ISNULL(lg.unidades, 0)       AS unidades,
       o.subtotal,
       o.discount_amount,
       o.shipping_cost,
       o.total_price       AS total
FROM dbo.[order] o
JOIN dbo.users u ON u.id = o.user_id
OUTER APPLY (
    SELECT COUNT(*)          AS numero_lineas,
           SUM(od.quantity)   AS unidades
    FROM dbo.order_details od
    WHERE od.order_id = o.id
) lg;
GO

/* ---------------------------------------------------------------------
   4. Ventas mensuales (incluye los meses sin ventas)
   --------------------------------------------------------------------- */
CREATE VIEW dbo.vw_ventas_mensuales
AS
SELECT Y.anio,
       M.mes,
       ISNULL(v.total_vendido, 0)   AS total_vendido,
       ISNULL(v.cantidad_pedidos, 0) AS cantidad_pedidos,
       CASE WHEN ISNULL(v.cantidad_pedidos, 0) = 0
            THEN 0
            ELSE CAST(ROUND(ISNULL(v.total_vendido, 0) * 1.0 / v.cantidad_pedidos, 0) AS BIGINT)
       END AS ticket_promedio
FROM (
    SELECT DISTINCT YEAR(o.created_at) AS anio
    FROM dbo.[order] o
    WHERE o.status NOT IN (N'cancelled', N'refunded')
) Y
CROSS JOIN (
    SELECT v.n AS mes
    FROM (VALUES (1),(2),(3),(4),(5),(6),(7),(8),(9),(10),(11),(12)) AS v(n)
) M
OUTER APPLY (
    SELECT SUM(od.amount_total) AS total_vendido,
           COUNT(DISTINCT o.id) AS cantidad_pedidos
    FROM dbo.[order] o
    JOIN dbo.order_details od ON od.order_id = o.id
    WHERE o.status NOT IN (N'cancelled', N'refunded')
      AND YEAR(o.created_at) = Y.anio
      AND MONTH(o.created_at) = M.mes
) v;
GO

-- Triggers de auditoría y borrado.

/* ---------------------------------------------------------------------
   4. Borrado de direcciones: se traduce en desactivación lógica
   --------------------------------------------------------------------- */
CREATE TRIGGER dbo.trg_address_delete_logico
ON dbo.address
INSTEAD OF DELETE
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    UPDATE a
    SET a.is_active  = 0,
        a.updated_at = SYSDATETIME()
    FROM dbo.address a
    JOIN deleted d ON d.id = a.id;
END
GO

/* ---------------------------------------------------------------------
   2. Auditoría multi-fila de cambios de estado del pedido
   --------------------------------------------------------------------- */
CREATE TRIGGER dbo.trg_order_auditoria_estado
ON dbo.[order]
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF NOT EXISTS (SELECT 1 FROM inserted) RETURN;

    INSERT INTO dbo.audit_log (entity_name, entity_id, field_name, old_value, new_value,
                                changed_by, changed_at, changed_by_name)
    SELECT N'order',
           i.id,
           N'status',
           d.status,
           i.status,
           TRY_CONVERT(BIGINT, SESSION_CONTEXT(N'ludikard_usuario_pedido')),
           SYSDATETIME(),
           SUSER_SNAME()
    FROM inserted i
    JOIN deleted d ON d.id = i.id
    WHERE i.status <> d.status;
END
GO

/* ---------------------------------------------------------------------
   3. Borrado físico de pedidos: prohibido (tienen historial)
   --------------------------------------------------------------------- */
CREATE TRIGGER dbo.trg_order_preventir_delete
ON dbo.[order]
INSTEAD OF DELETE
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF EXISTS (SELECT 1 FROM deleted)
        THROW 50028, '[DELETE_FISICO_PROHIBIDO] El borrado físico de pedidos está prohibido: use la cancelación o la desactivación lógica.', 1;
END
GO

/* ---------------------------------------------------------------------
   1. Auditoría multi-fila de cambios de precio
   --------------------------------------------------------------------- */
CREATE TRIGGER dbo.trg_products_auditoria_precio
ON dbo.products
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF NOT EXISTS (SELECT 1 FROM inserted) RETURN;

    INSERT INTO dbo.audit_log (entity_name, entity_id, field_name, old_value, new_value,
                                changed_by, changed_at, changed_by_name)
    SELECT N'products',
           i.id,
           N'price',
           CAST(d.price AS VARCHAR(255)),
           CAST(i.price AS VARCHAR(255)),
           TRY_CONVERT(BIGINT, SESSION_CONTEXT(N'ludikard_usuario_producto')),
           SYSDATETIME(),
           SUSER_SNAME()
    FROM inserted i
    JOIN deleted d ON d.id = i.id
    WHERE i.price <> d.price;
END
GO
