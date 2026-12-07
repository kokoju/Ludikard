#!/usr/bin/env bash
set -euo pipefail

export SQLCMDPASSWORD="$MSSQL_SA_PASSWORD"
sqlcmd=(/opt/mssql-tools18/bin/sqlcmd -S LudikardDB -U sa -C -I -b -f 65001)

estado=$("${sqlcmd[@]}" -d master -h -1 -W -Q "
    SET NOCOUNT ON;
    IF DB_ID(N'LudikardDB') IS NULL
        SELECT N'nueva';
    ELSE
        EXEC LudikardDB.sys.sp_executesql N'
            SELECT CASE WHEN EXISTS (
                SELECT 1 FROM sys.extended_properties
                WHERE class = 0 AND name = N''LudikardInicializado''
            ) THEN N''lista'' ELSE N''incompleta'' END;';
")

case "$estado" in
    lista) exit 0 ;;
    nueva) ;;
    *)
        echo 'La base existente requiere reconstrucción con docker compose down -v.' >&2
        exit 1
        ;;
esac

# La sustitución de sqlcmd es textual. El hexadecimal evita que comillas o
# caracteres especiales de la contraseña se interpreten como sintaxis SQL.
app_password=$(printf '%s' "$MSSQL_APP_PASSWORD" | iconv -f UTF-8 -t UTF-16LE | od -An -v -tx1 | tr -d ' \n')
: "${app_password:?MSSQL_APP_PASSWORD debe contener la contraseña de aplicación}"

printf 'Ejecutando 01_esquema.sql\n'
"${sqlcmd[@]}" -d master -v "appPassword=$app_password" -i /sql/01_esquema.sql

for archivo in 02_datos.sql 03_procedimientos.sql 04_vistas.sql 05_triggers.sql 06_reportes.sql 07_pruebas.sql; do
    printf 'Ejecutando %s\n' "$archivo"
    "${sqlcmd[@]}" -d LudikardDB -i "/sql/$archivo"
done

"${sqlcmd[@]}" -d LudikardDB -Q "
    EXEC sys.sp_addextendedproperty @name=N'LudikardInicializado', @value=1;
"
