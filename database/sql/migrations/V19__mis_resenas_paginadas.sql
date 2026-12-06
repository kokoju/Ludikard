CREATE OR ALTER PROCEDURE dbo.sp_resenas_listar_por_usuario
    @usuario_id BIGINT,
    @offset INT = 0,
    @limit INT = 50
AS
BEGIN
    SET NOCOUNT ON;

    IF @offset IS NULL OR @offset < 0 OR @limit IS NULL OR @limit NOT BETWEEN 1 AND 50
        THROW 50006, '[PARAMETRO_INVALIDO] La paginación de reseñas no es válida.', 1;

    SELECT r.id, r.product_id, r.user_id, u.username AS user_name,
           r.score, r.content, r.created_at, r.updated_at,
           p.name AS product_name, p.is_active AS product_active, imagen.file_url AS image_url
    FROM dbo.reviews r
    JOIN dbo.users u ON u.id = r.user_id
    JOIN dbo.products p ON p.id = r.product_id
    OUTER APPLY (
        SELECT TOP (1) f.file_url
        FROM dbo.product_images pi JOIN dbo.files f ON f.id = pi.image_id
        WHERE pi.product_id = p.id
        ORDER BY pi.number_image, pi.image_id
    ) imagen
    WHERE r.user_id = @usuario_id AND r.is_active = 1
    ORDER BY COALESCE(r.updated_at, r.created_at) DESC, r.id DESC
    OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY;
END
GO
GRANT EXECUTE ON OBJECT::dbo.sp_resenas_listar_por_usuario TO LudikardAppRole;
GO
