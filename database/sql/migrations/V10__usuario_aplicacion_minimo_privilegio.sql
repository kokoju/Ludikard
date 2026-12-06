/* =====================================================================
   V10 · Usuario de aplicación con mínimo privilegio
   ---------------------------------------------------------------------
   Crea el LOGIN y USER `ludikard_app` y lo incorpora al rol de base de
   datos `LudikardAppRole`. La contraseña se recibe como placeholder de
   Flyway (`${appPassword}`) y se configura fuera del repositorio mediante
   `MSSQL_APP_PASSWORD`; nunca se escribe en el código.

   La API no recibe permisos directos sobre tablas: hereda del rol la
   posibilidad de ejecutar procedimientos y nada más. Los procedimientos son
   propiedad de `dbo`, por lo que el acceso interno a sus tablas funciona
   mediante *ownership chaining*.

   La migración también amplía `sp_inventario_listar_movimientos` con el
   filtro opcional por pedido y expone `order_id`. Esto permite que la
   suite verifique los reintegros sin ejecutar SELECT directos sobre
   `dbo.audit_inventory`, que están denegados al rol de aplicación.
   ===================================================================== */

SET NOCOUNT ON;
GO

DECLARE @password SYSNAME = N'${appPassword}';

IF @password IS NULL OR LEN(@password) < 12
    THROW 50006, '[PARAMETRO_INVALIDO] MSSQL_APP_PASSWORD debe tener al menos 12 caracteres.', 1;

DECLARE @login_sql NVARCHAR(MAX);

IF NOT EXISTS (
    SELECT 1
    FROM sys.server_principals
    WHERE name = N'ludikard_app' AND type = N'L'
)
BEGIN
    SET @login_sql =
        N'CREATE LOGIN [ludikard_app] WITH PASSWORD = '
        + QUOTENAME(@password, N'''')
        + N', CHECK_POLICY = ON, CHECK_EXPIRATION = OFF;';
END
ELSE
BEGIN
    -- Mantiene sincronizada la contraseña del login si la migración se
    -- vuelve a ejecutar durante una instalación nueva o una reparación.
    SET @login_sql =
        N'ALTER LOGIN [ludikard_app] WITH PASSWORD = '
        + QUOTENAME(@password, N'''')
        + N', CHECK_POLICY = ON, CHECK_EXPIRATION = OFF;';
END

EXEC sp_executesql @login_sql;
GO

IF NOT EXISTS (
    SELECT 1
    FROM sys.database_principals
    WHERE name = N'ludikard_app' AND type = N'U'
)
BEGIN
    CREATE USER [ludikard_app] FOR LOGIN [ludikard_app];
END
ELSE
BEGIN
    ALTER USER [ludikard_app] WITH LOGIN = [ludikard_app];
END
GO

-- El usuario no debe tener permisos directos: hereda todo del rol.
REVOKE SELECT, INSERT, UPDATE, DELETE, REFERENCES ON SCHEMA::dbo TO [ludikard_app];
GO

IF NOT EXISTS (
    SELECT 1
    FROM sys.database_role_members
    WHERE role_principal_id = DATABASE_PRINCIPAL_ID(N'LudikardAppRole')
      AND member_principal_id = DATABASE_PRINCIPAL_ID(N'ludikard_app')
)
BEGIN
    ALTER ROLE [LudikardAppRole] ADD MEMBER [ludikard_app];
END
GO

-- La prohibición explícita del rol sigue siendo la barrera principal.
DENY SELECT, INSERT, UPDATE, DELETE, REFERENCES ON SCHEMA::dbo TO [LudikardAppRole];
GO

-- Reafirma los permisos de ejecución para todos los procedimientos,
-- incluidos los creados o modificados por migraciones posteriores a V3.
DECLARE @statement NVARCHAR(MAX);

DECLARE procedure_cursor CURSOR LOCAL FAST_FORWARD FOR
    SELECT QUOTENAME(SCHEMA_NAME(p.schema_id)) + N'.' + QUOTENAME(p.name)
    FROM sys.procedures p
    WHERE p.schema_id = SCHEMA_ID(N'dbo')
      AND p.name LIKE N'sp[_]%';

DECLARE @object_name NVARCHAR(300);

OPEN procedure_cursor;
FETCH NEXT FROM procedure_cursor INTO @object_name;

WHILE @@FETCH_STATUS = 0
BEGIN
    SET @statement = N'GRANT EXECUTE ON OBJECT::' + @object_name + N' TO [LudikardAppRole];';
    EXEC sp_executesql @statement;
    FETCH NEXT FROM procedure_cursor INTO @object_name;
END

CLOSE procedure_cursor;
DEALLOCATE procedure_cursor;
GO

/* ---------------------------------------------------------------------
   Inventario: filtro por pedido y columna de trazabilidad.
   El cambio es aditivo; los parámetros existentes conservan su valor.
   --------------------------------------------------------------------- */
CREATE OR ALTER PROCEDURE dbo.sp_inventario_listar_movimientos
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

GRANT EXECUTE ON OBJECT::dbo.sp_inventario_listar_movimientos TO [LudikardAppRole];
GO

PRINT 'Ludikard V10: usuario de aplicación con mínimo privilegio creado.';
GO
