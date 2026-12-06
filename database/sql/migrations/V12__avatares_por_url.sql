INSERT INTO dbo.filetypes (extension, description)
SELECT tipos.extension, tipos.description
FROM (VALUES ('.jpeg', 'Imagen JPEG'), ('.gif', 'Imagen GIF')) tipos(extension, description)
WHERE NOT EXISTS (SELECT 1 FROM dbo.filetypes WHERE extension = tipos.extension);
GO

UPDATE a
SET is_active = 0
FROM dbo.avatars a
JOIN dbo.users u ON u.id = a.user_id
WHERE a.is_active = 1 AND (u.avatar_id IS NULL OR u.avatar_id <> a.id);
GO

CREATE UNIQUE INDEX ux_avatars_usuario_activo ON dbo.avatars(user_id) WHERE is_active = 1;
GO

CREATE PROCEDURE dbo.sp_usuarios_activar_avatar
    @usuario_id BIGINT,
    @avatar_url NVARCHAR(500),
    @avatar_nombre NVARCHAR(255),
    @avatar_extension VARCHAR(10),
    @avatar_tamano BIGINT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    BEGIN TRY
        BEGIN TRANSACTION;

        DECLARE @actual BIGINT, @file_id BIGINT, @avatar_id BIGINT;
        SELECT @actual = avatar_id FROM dbo.users WITH (UPDLOCK, HOLDLOCK) WHERE id = @usuario_id;
        IF @@ROWCOUNT = 0
            THROW 50017, '[USUARIO_NO_ENCONTRADO] El usuario no existe.', 1;

        IF NOT EXISTS (
            SELECT 1 FROM dbo.avatars a JOIN dbo.files f ON f.id = a.file_id
            WHERE a.id = @actual AND a.is_active = 1
              AND f.file_url COLLATE Latin1_General_100_BIN2 = @avatar_url COLLATE Latin1_General_100_BIN2
        )
        BEGIN
            DECLARE @tipo BIGINT = (SELECT id FROM dbo.filetypes WHERE extension = @avatar_extension);
            IF @tipo IS NULL OR @avatar_nombre IS NULL OR @avatar_tamano IS NULL OR @avatar_tamano < 0
                THROW 50006, '[PARAMETRO_INVALIDO] Los datos del avatar no son válidos.', 1;

            INSERT INTO dbo.files (file_name, file_url, file_size, file_type_id)
            VALUES (@avatar_nombre, @avatar_url, @avatar_tamano, @tipo);
            SET @file_id = SCOPE_IDENTITY();

            UPDATE dbo.avatars SET is_active = 0 WHERE user_id = @usuario_id AND is_active = 1;
            INSERT INTO dbo.avatars (user_id, file_id, is_active) VALUES (@usuario_id, @file_id, 1);
            SET @avatar_id = SCOPE_IDENTITY();

            UPDATE dbo.users SET avatar_id = @avatar_id WHERE id = @usuario_id;
        END;

        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END;
GO
GRANT EXECUTE ON OBJECT::dbo.sp_usuarios_activar_avatar TO LudikardAppRole;
GO

CREATE OR ALTER PROCEDURE dbo.sp_usuarios_actualizar
    @usuario_id   BIGINT,
    @first_name   NVARCHAR(100) = NULL,
    @last_name    NVARCHAR(100) = NULL,
    @email        NVARCHAR(255) = NULL,
    @phone_number NVARCHAR(20)  = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    BEGIN TRY
        BEGIN TRANSACTION;

        IF NOT EXISTS (SELECT 1 FROM dbo.users WHERE id = @usuario_id)
            THROW 50017, '[USUARIO_NO_ENCONTRADO] El usuario no existe.', 1;

        IF @email IS NOT NULL AND EXISTS (SELECT 1 FROM dbo.users WHERE email = @email AND id <> @usuario_id)
            THROW 50008, '[DUPLICADO] Ya existe un usuario registrado con ese correo.', 1;

        UPDATE dbo.users
        SET first_name   = COALESCE(@first_name, first_name),
            last_name    = COALESCE(@last_name, last_name),
            email        = COALESCE(@email, email),
            phone_number = CASE WHEN @phone_number IS NULL THEN phone_number ELSE @phone_number END
        WHERE id = @usuario_id;

        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END
GO
