CREATE PROCEDURE dbo.sp_usuarios_listar_avatares
    @usuario_id BIGINT
AS
BEGIN
    SET NOCOUNT ON;

    SELECT a.id, f.file_url AS avatar_url, f.uploaded_at,
           CONVERT(BIT, CASE WHEN a.is_active = 1 AND a.id = u.avatar_id THEN 1 ELSE 0 END) AS is_active
    FROM dbo.avatars a
    JOIN dbo.users u ON u.id = a.user_id
    JOIN dbo.files f ON f.id = a.file_id
    WHERE a.user_id = @usuario_id
    ORDER BY is_active DESC, f.uploaded_at DESC, a.id DESC;
END
GO
GRANT EXECUTE ON OBJECT::dbo.sp_usuarios_listar_avatares TO LudikardAppRole;
GO
