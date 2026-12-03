/* =====================================================================
   Ludikard · V6 · Reportes analíticos R1 – R10
   ---------------------------------------------------------------------
   Todos los reportes:
     · son procedimientos almacenados parametrizados (no SQL en la app);
     · excluyen los pedidos cancelados y los devueltos;
     · usan el importe histórico almacenado en `order_details.amount_total`
       (no recalculan con el precio vigente del catálogo);
     · devuelven el mismo nombre de columna que espera el backend.

   R1  Top 5 clientes                         · HAVING + GROUP BY
   R2  Matriz cliente × categoría             · agregación multi-tabla
   R3  Ventas mensuales por marca             · meses sin ventas
   R4  Evolución mensual                       · ticket promedio
   R5  Productos más vendidos                 · dos rankings
   R6  Inventario crítico                     · reposición estimada
   R7  Rentabilidad                            · utilidad ≠ ventas
   R8  Clientes sin compras                    · NOT EXISTS
   R9  Comparación temporal                   · LAG
   R10 Resumen de pedidos                     · filtros parametrizados
   ===================================================================== */

SET NOCOUNT ON;
GO

/* ---------------------------------------------------------------------
   R1 · Top 5 clientes por monto comprado
   --------------------------------------------------------------------- */
CREATE OR ALTER PROCEDURE dbo.sp_reporte_r1_top_clientes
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
   R2 · Matriz cliente × categoría (total comprado por cada cliente y
        categoría). La forma matricial en columnas se expone además en
        la vista `dbo.vw_matriz_cliente_categoria`.
   --------------------------------------------------------------------- */
CREATE OR ALTER PROCEDURE dbo.sp_reporte_r2_matriz_cliente_categoria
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
CREATE OR ALTER PROCEDURE dbo.sp_reporte_r3_ventas_mensuales_marca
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
CREATE OR ALTER PROCEDURE dbo.sp_reporte_r4_evolucion_mensual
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
CREATE OR ALTER PROCEDURE dbo.sp_reporte_r5_productos_mas_vendidos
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
CREATE OR ALTER PROCEDURE dbo.sp_reporte_r6_inventario_critico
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
CREATE OR ALTER PROCEDURE dbo.sp_reporte_r7_rentabilidad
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
CREATE OR ALTER PROCEDURE dbo.sp_reporte_r8_clientes_sin_compras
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
CREATE OR ALTER PROCEDURE dbo.sp_reporte_r9_comparacion_temporal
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

/* ---------------------------------------------------------------------
   R10 · Resumen de pedidos con filtros parametrizados
   --------------------------------------------------------------------- */
CREATE OR ALTER PROCEDURE dbo.sp_reporte_r10_resumen_pedidos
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
   El rol de aplicación también puede ejecutar los reportes analíticos
   (los procedimientos de V3 ya tienen EXECUTE concedido).
   --------------------------------------------------------------------- */
IF EXISTS (SELECT 1 FROM sys.database_principals WHERE name = N'LudikardAppRole' AND type = N'R')
BEGIN
    DECLARE @stmt NVARCHAR(MAX);

    DECLARE proc_cur CURSOR LOCAL FAST_FORWARD FOR
        SELECT QUOTENAME(SCHEMA_NAME(p.schema_id)) + N'.' + QUOTENAME(p.name)
        FROM sys.procedures p
        WHERE p.schema_id = SCHEMA_ID(N'dbo')
          AND p.name LIKE N'sp[_]reporte[_]%';

    DECLARE @objname NVARCHAR(300);

    OPEN proc_cur;
    FETCH NEXT FROM proc_cur INTO @objname;

    WHILE @@FETCH_STATUS = 0
    BEGIN
        SET @stmt = N'GRANT EXECUTE ON OBJECT::' + @objname + N' TO [LudikardAppRole];';
        EXEC sp_executesql @stmt;
        FETCH NEXT FROM proc_cur INTO @objname;
    END

    CLOSE proc_cur;
    DEALLOCATE proc_cur;
END
GO

PRINT 'Ludikard V6: reportes R1 a R10 creados.';
GO
