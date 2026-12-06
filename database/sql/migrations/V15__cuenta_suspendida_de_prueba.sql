-- Usuario de la semilla con la misma clave que las demás cuentas de prueba.
INSERT INTO dbo.users (
    username, first_name, last_name, email, password_hash, role, is_active, suspension_reason
)
SELECT N'cliente_suspendido', N'Cliente', N'Suspendido', N'suspendido@correo.cr',
       password_hash, N'client', 0, N'Cuenta de prueba suspendida'
FROM dbo.users
WHERE email = N'cliente01@correo.cr'
  AND NOT EXISTS (SELECT 1 FROM dbo.users WHERE email = N'suspendido@correo.cr');
GO
