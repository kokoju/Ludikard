CREATE OR ALTER PROCEDURE dbo.sp_preventas_suscribir
    @usuario_id      BIGINT,
    @producto_id     BIGINT,
    @canal_preferido NVARCHAR(20) = N'correo',
    @correo          NVARCHAR(255) = NULL,
    @telefono        NVARCHAR(20)  = NULL,
    @suscripcion_id  BIGINT        OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    BEGIN TRY
        BEGIN TRANSACTION;

        IF @canal_preferido NOT IN (N'correo', N'telefono', N'ambos')
            THROW 50030, '[CONTACTO_INVALIDO] El canal preferido debe ser "correo", "telefono" o "ambos".', 1;

        IF NOT EXISTS (SELECT 1 FROM dbo.users WHERE id = @usuario_id AND is_active = 1)
            THROW 50017, '[USUARIO_NO_ENCONTRADO] El usuario no existe o está inactivo.', 1;

        IF NOT EXISTS (SELECT 1 FROM dbo.products WITH (HOLDLOCK)
                       WHERE id = @producto_id AND is_active = 1 AND estado_lanzamiento <> N'lanzado')
            THROW 50029, '[PRODUCTO_NO_LANZADO] El producto ya está en el mercado o no admite preventas.', 1;

        IF @canal_preferido IN (N'correo', N'ambos')
           AND (@correo IS NULL OR LEN(LTRIM(RTRIM(@correo))) < 5)
            THROW 50030, '[CONTACTO_INVALIDO] Se requiere un correo válido para el canal seleccionado.', 1;

        IF @canal_preferido IN (N'telefono', N'ambos')
           AND (@telefono IS NULL OR LEN(LTRIM(RTRIM(@telefono))) < 8)
            THROW 50030, '[CONTACTO_INVALIDO] Se requiere un teléfono válido para el canal seleccionado.', 1;

        DECLARE @estado VARCHAR(20);
        SELECT @suscripcion_id = id, @estado = estado
        FROM dbo.preventa_suscripcion WITH (UPDLOCK, HOLDLOCK)
        WHERE user_id = @usuario_id AND product_id = @producto_id;

        IF @estado IS NOT NULL AND @estado <> N'cancelado'
            THROW 50008, '[DUPLICADO] El cliente ya está suscrito a la preventa de ese producto.', 1;

        SET @correo = CASE WHEN @canal_preferido IN (N'correo', N'ambos') THEN @correo ELSE NULL END;
        SET @telefono = CASE WHEN @canal_preferido IN (N'telefono', N'ambos') THEN @telefono ELSE NULL END;

        IF @estado = N'cancelado'
        BEGIN
            UPDATE dbo.preventa_suscripcion
            SET canal_preferido = @canal_preferido, correo = @correo, telefono = @telefono,
                estado = N'pendiente', fecha_registro = SYSDATETIME(), fecha_notificacion = NULL
            WHERE id = @suscripcion_id;
        END
        ELSE
        BEGIN
            INSERT INTO dbo.preventa_suscripcion (user_id, product_id, canal_preferido, correo, telefono, estado)
            VALUES (@usuario_id, @producto_id, @canal_preferido, @correo, @telefono, N'pendiente');
            SET @suscripcion_id = CAST(SCOPE_IDENTITY() AS BIGINT);
        END;

        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END
GO

CREATE OR ALTER PROCEDURE dbo.sp_preventas_listar_por_usuario
    @usuario_id BIGINT,
    @solo_en_espera BIT = 0
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    SELECT ps.id,
           ps.user_id,
           ps.product_id,
           p.name AS producto_nombre,
           p.estado_lanzamiento,
           p.release_date,
           p.price - CAST(ROUND(p.price * CASE WHEN promo.fraccion > p.discount
               THEN promo.fraccion ELSE p.discount END, 0) AS BIGINT) AS precio_vigente,
           imagen.file_url AS image_url,
           ps.canal_preferido,
           ps.correo,
           ps.telefono,
           ps.estado,
           ps.fecha_registro,
           ps.fecha_notificacion
    FROM dbo.preventa_suscripcion ps
    JOIN dbo.products p ON p.id = ps.product_id
    OUTER APPLY (
        SELECT TOP (1) f.file_url FROM dbo.product_images pi JOIN dbo.files f ON f.id = pi.image_id
        WHERE pi.product_id = p.id ORDER BY pi.number_image, pi.image_id
    ) imagen
    OUTER APPLY (
        SELECT MAX(pr.discount) AS fraccion
        FROM dbo.product_categories pc JOIN dbo.promotions pr ON pr.category_id = pc.category_id
        WHERE pc.product_id = p.id AND pr.is_active = 1
          AND SYSDATETIME() BETWEEN pr.start_date AND pr.end_date
    ) promo
    WHERE ps.user_id = @usuario_id
      AND (@solo_en_espera = 0 OR (ps.estado <> N'cancelado' AND p.estado_lanzamiento <> N'lanzado' AND p.is_active = 1))
    ORDER BY ps.fecha_registro DESC, ps.id DESC;
END
GO

CREATE OR ALTER PROCEDURE dbo.sp_preventas_cancelar
    @suscripcion_id BIGINT,
    @usuario_id     BIGINT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    BEGIN TRY
        BEGIN TRANSACTION;

        DECLARE @propietario BIGINT, @estado VARCHAR(20);
        SELECT @propietario = user_id, @estado = estado
        FROM dbo.preventa_suscripcion WITH (UPDLOCK, HOLDLOCK)
        WHERE id = @suscripcion_id;

        IF @propietario IS NULL
            THROW 50007, '[NO_ENCONTRADO] La suscripción de preventa no existe.', 1;
        IF @usuario_id IS NULL OR @propietario <> @usuario_id
            THROW 50027, '[USUARIO_NO_AUTORIZADO] La suscripción pertenece a otro cliente.', 1;
        IF @estado = N'cancelado'
            THROW 50008, '[DUPLICADO] La suscripción ya estaba cancelada.', 1;

        UPDATE dbo.preventa_suscripcion SET estado = N'cancelado' WHERE id = @suscripcion_id;

        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END
GO

CREATE OR ALTER PROCEDURE dbo.sp_preventas_notificar
    @suscripcion_id BIGINT,
    @usuario_id     BIGINT = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    BEGIN TRY
        BEGIN TRANSACTION;

        IF NOT EXISTS (SELECT 1 FROM dbo.preventa_suscripcion WITH (UPDLOCK, HOLDLOCK) WHERE id = @suscripcion_id)
            THROW 50007, '[NO_ENCONTRADO] La suscripción de preventa no existe.', 1;

        IF EXISTS (SELECT 1 FROM dbo.preventa_suscripcion WHERE id = @suscripcion_id AND estado = N'notificado')
            THROW 50008, '[DUPLICADO] La suscripción ya fue notificada.', 1;

        IF EXISTS (SELECT 1 FROM dbo.preventa_suscripcion WHERE id = @suscripcion_id AND estado = N'cancelado')
            THROW 50008, '[DUPLICADO] La suscripción está cancelada.', 1;

        UPDATE dbo.preventa_suscripcion
        SET estado             = N'notificado',
            fecha_notificacion = SYSDATETIME()
        WHERE id = @suscripcion_id;

        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END
GO

GRANT EXECUTE ON OBJECT::dbo.sp_preventas_suscribir TO LudikardAppRole;
GRANT EXECUTE ON OBJECT::dbo.sp_preventas_listar_por_usuario TO LudikardAppRole;
GRANT EXECUTE ON OBJECT::dbo.sp_preventas_cancelar TO LudikardAppRole;
GRANT EXECUTE ON OBJECT::dbo.sp_preventas_notificar TO LudikardAppRole;
GO
