/* =====================================================================
   Ludikard · Verificación de privilegios del rol de aplicación
   ---------------------------------------------------------------------
   Comprueba que `LudikardAppRole`:
     · PUEDE ejecutar los procedimientos almacenados;
     · NO PUEDE leer ni escribir directamente las tablas;
     · NO PUEDE crear objetos en el esquema `dbo`.

   El script crea un login temporal con una contraseña aleatoria (no
   queda ninguna credencial escrita en el repositorio), lo usa para las
   comprobaciones y lo elimina al final.

   Uso:
     sqlcmd -S localhost -U sa -P <contraseña> -C -d LudikardDB ^
            -i database/sql/tests/verificar_privilegios_rol.sql
   ===================================================================== */

SET NOCOUNT ON;
GO

DECLARE @login NVARCHAR(128) = N'LudikardPruebaRol';
DECLARE @password NVARCHAR(128) = CONCAT(N'Tmp-', CONVERT(NVARCHAR(36), NEWID()), N'!aA1');
DECLARE @sql NVARCHAR(MAX);

IF EXISTS (SELECT 1 FROM sys.server_principals WHERE name = @login)
BEGIN
    SET @sql = N'DROP LOGIN ' + QUOTENAME(@login) + N';';
    EXEC (@sql);
END

SET @sql = N'CREATE LOGIN ' + QUOTENAME(@login) + N' WITH PASSWORD = ' + QUOTENAME(@password, N'''') + N';';
EXEC (@sql);

SET @sql = N'CREATE USER ' + QUOTENAME(@login) + N' FOR LOGIN ' + QUOTENAME(@login) + N';';
EXEC (@sql);

SET @sql = N'ALTER ROLE [LudikardAppRole] ADD MEMBER ' + QUOTENAME(@login) + N';';
EXEC (@sql);

PRINT N'[1/4] Login temporal creado con contraseña aleatoria y miembro del rol de aplicación.';
GO

/* ---------------------------------------------------------------------
   1. El rol de aplicación SÍ puede ejecutar un procedimiento.
   --------------------------------------------------------------------- */
DECLARE @ok_ejecucion BIT = 0;

BEGIN TRY
    EXECUTE AS LOGIN = 'LudikardPruebaRol';
    EXEC dbo.sp_usuarios_listar @limit = 1;
    REVERT;
    SET @ok_ejecucion = 1;
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
    REVERT;
    PRINT CONCAT(N'  ERROR inesperado al ejecutar: ', ERROR_MESSAGE());
END CATCH;

IF @ok_ejecucion = 1
    PRINT N'  PASS · El rol de aplicación ejecuta sp_usuarios_listar.';
ELSE
    PRINT N'  FAIL · El rol de aplicación NO pudo ejecutar el procedimiento.';
GO

/* ---------------------------------------------------------------------
   2. El rol de aplicación NO puede leer tablas directamente.
   --------------------------------------------------------------------- */
DECLARE @ok_lectura BIT = 1;

BEGIN TRY
    EXECUTE AS LOGIN = 'LudikardPruebaRol';
    SELECT COUNT(*) FROM dbo.users;
    REVERT;
    SET @ok_lectura = 0;
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
    REVERT;
END CATCH;

IF @ok_lectura = 0
    PRINT N'  FAIL · El rol de aplicación pudo leer dbo.users directamente.';
ELSE
    PRINT N'  PASS · La lectura directa de dbo.users está denegada.';
GO

/* ---------------------------------------------------------------------
   3. El rol de aplicación NO puede escribir directamente.
   --------------------------------------------------------------------- */
DECLARE @ok_escritura BIT = 1;

BEGIN TRY
    EXECUTE AS LOGIN = 'LudikardPruebaRol';
    UPDATE dbo.users SET first_name = first_name WHERE 1 = 0;
    REVERT;
    SET @ok_escritura = 0;
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
    REVERT;
END CATCH;

IF @ok_escritura = 0
    PRINT N'  FAIL · El rol de aplicación pudo actualizar dbo.users directamente.';
ELSE
    PRINT N'  PASS · La escritura directa sobre dbo.users está denegada.';
GO

/* ---------------------------------------------------------------------
   4. El rol de aplicación NO puede crear objetos en el esquema.
   --------------------------------------------------------------------- */
DECLARE @ok_ddl BIT = 1;
DECLARE @sql NVARCHAR(MAX);

BEGIN TRY
    EXECUTE AS LOGIN = 'LudikardPruebaRol';
    CREATE TABLE dbo.zz_no_permitido (id INT);
    REVERT;
    SET @ok_ddl = 0;
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
    REVERT;
END CATCH;

IF @ok_ddl = 0
BEGIN
    PRINT N'  FAIL · El rol de aplicación pudo crear objetos en dbo.';
    SET @sql = N'DROP TABLE IF EXISTS dbo.zz_no_permitido;';
    EXEC (@sql);
END
ELSE
    PRINT N'  PASS · La creación de objetos en dbo está denegada.';
GO

/* ---------------------------------------------------------------------
   Limpieza: se elimina el login temporal.
   --------------------------------------------------------------------- */
DECLARE @sql NVARCHAR(MAX);

IF EXISTS (SELECT 1 FROM sys.database_principals WHERE name = N'LudikardPruebaRol')
BEGIN
    SET @sql = N'DROP USER [LudikardPruebaRol];';
    EXEC (@sql);
END

IF EXISTS (SELECT 1 FROM sys.server_principals WHERE name = N'LudikardPruebaRol')
BEGIN
    SET @sql = N'DROP LOGIN [LudikardPruebaRol];';
    EXEC (@sql);
END

PRINT N'[4/4] Login temporal eliminado.';
GO
