Se necesita primero la conexion a la VM con ssh

## 1. Conectarse a SQL Server
 
Desde SSMS, Azure Data Studio, DBeaver o similar, con el túnel abierto:
 
| Campo | Valor |
|---|---|
| Servidor | `localhost,14330` (en DBeaver: host `localhost`, puerto `14330`) |
| Autenticación | SQL Server |
| Usuario | `sa` |
| Contraseña | `MSSQL_SA_PASSWORD` del `.env` |
| Base de datos | `LudikardDB` |
| Certificado | Activar **Trust server certificate** |
 
El certificado es autofirmado; sin esa opción la herramienta mostrará un error de confianza.