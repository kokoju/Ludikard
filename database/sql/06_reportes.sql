-- ===== Vistas de estadísticas comerciales =====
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

-- ===== Procedimientos de auditoría y reportes =====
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

-- ===== Permisos de ejecución de reportes =====
GRANT EXECUTE ON OBJECT::dbo.sp_auditoria_listar TO [LudikardAppRole];
GRANT EXECUTE ON OBJECT::dbo.sp_envios_auditar_regla TO [LudikardAppRole];
GRANT EXECUTE ON OBJECT::dbo.sp_reporte_r1_top_clientes TO [LudikardAppRole];
GRANT EXECUTE ON OBJECT::dbo.sp_reporte_r10_resumen_pedidos TO [LudikardAppRole];
GRANT EXECUTE ON OBJECT::dbo.sp_reporte_r2_matriz_cliente_categoria TO [LudikardAppRole];
GRANT EXECUTE ON OBJECT::dbo.sp_reporte_r3_ventas_mensuales_marca TO [LudikardAppRole];
GRANT EXECUTE ON OBJECT::dbo.sp_reporte_r4_evolucion_mensual TO [LudikardAppRole];
GRANT EXECUTE ON OBJECT::dbo.sp_reporte_r5_productos_mas_vendidos TO [LudikardAppRole];
GRANT EXECUTE ON OBJECT::dbo.sp_reporte_r6_inventario_critico TO [LudikardAppRole];
GRANT EXECUTE ON OBJECT::dbo.sp_reporte_r7_rentabilidad TO [LudikardAppRole];
GRANT EXECUTE ON OBJECT::dbo.sp_reporte_r8_clientes_sin_compras TO [LudikardAppRole];
GRANT EXECUTE ON OBJECT::dbo.sp_reporte_r9_comparacion_temporal TO [LudikardAppRole];
GO
