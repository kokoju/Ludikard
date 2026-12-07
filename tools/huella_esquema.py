"""Genera la huella del esquema de `LudikardDB`.

La huella describe, para cada objeto de la base:
  · tipo y nombre;
  · hash SHA-256 de `OBJECT_DEFINITION` (para vistas, procedimientos,
    funciones y triggers);
  · columnas con tipo, nulabilidad, valor por defecto e identidad;
  · constraints (PK, UNIQUE, CHECK, FK y default) con su definición;
  · índices con sus columnas, included, filtro y unicidad;
  · triggers;
  · permisos y membresías del rol de aplicación;
  · conteo y SHA-256 de los datos semilla de cada tabla.

El texto es determinista: el mismo esquema produce siempre el mismo archivo,
de modo que dos huellas se comparan con `diff` sin ruido.

Uso:
    python tools/huella_esquema.py database/huella_antes.txt
"""
from __future__ import annotations

import hashlib
import json
import os
import re
import sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(RAIZ / "backend"))
os.environ.setdefault("MSSQL_HOST", "127.0.0.1")

import pyodbc  # noqa: E402
from dotenv import dotenv_values  # noqa: E402

from app.core.config import get_settings  # noqa: E402

# Tablas de bookkeeping de Flyway: su contenido cambia con el versionado y no
# forma parte del esquema de la aplicación.
TABLAS_FLYWAY = {"flyway_schema_history"}
MARCAS_RELOJ_SEMILLA = {
    "address": {"created_at", "updated_at"},
    "brands": {"created_at", "updated_at"},
    "categories": {"created_at", "updated_at"},
    "order": {"updated_at"},
    "payment": {"updated_at"},
    "product_images": {"created_at", "updated_at"},
    "shipping": {"updated_at"},
    "shipping_rule": {"created_at", "updated_at"},
}


def _consulta(cur: pyodbc.Cursor, sql: str) -> list[tuple]:
    cur.execute(sql)
    return [tuple(fila) for fila in cur.fetchall()]


def _tipo(cur: pyodbc.Cursor, sql: str) -> str:
    cur.execute(sql)
    return str(cur.fetchone()[0])


def _hash(texto: str | None) -> str:
    if texto is None:
        return "NULL"
    return hashlib.sha256(texto.encode("utf-8")).hexdigest()


def _hash_modulo(definicion: str | None) -> str:
    if definicion is None:
        return _hash(None)
    sql = definicion.replace("\r\n", "\n")
    inicio = re.search(r"(?im)^CREATE\s+(?:OR\s+ALTER\s+)?(?:FUNCTION|PROCEDURE|VIEW|TRIGGER)\b", sql)
    return _hash(sql[inicio.start():].strip() if inicio else sql.strip())


def construir(cur: pyodbc.Cursor) -> str:
    lineas: list[str] = []

    # ------------------------------------------------------------------
    # 1. Objetos del esquema
    # ------------------------------------------------------------------
    lineas.append("=== SECCION 1: OBJETOS (tipo | nombre | hash OBJECT_DEFINITION) ===")
    objetos = _consulta(
        cur,
        """
        SELECT o.type_desc, SCHEMA_NAME(o.schema_id) + '.' + o.name,
               OBJECT_DEFINITION(o.object_id)
        FROM sys.objects o
        WHERE o.is_ms_shipped = 0
          AND o.type IN ('U', 'V', 'P', 'FN', 'IF', 'TF', 'TR')
          AND o.name <> 'flyway_schema_history'
        ORDER BY o.type_desc, SCHEMA_NAME(o.schema_id), o.name
        """,
    )
    for tipo, nombre, definicion in objetos:
        lineas.append(f"{tipo}|{nombre}|{_hash_modulo(definicion)}")
    lineas.append(f"TOTAL OBJETOS: {len(objetos)}")
    lineas.append("")

    # ------------------------------------------------------------------
    # 2. Columnas
    # ------------------------------------------------------------------
    lineas.append("=== SECCION 2: COLUMNAS (tabla | pos.column | tipo | nullable | default | identity) ===")
    columnas = _consulta(
        cur,
        """
        SELECT OBJECT_NAME(c.object_id), c.column_id, c.name,
               TYPE_NAME(c.user_type_id),
               c.max_length, c.precision, c.scale,
               c.is_nullable, c.is_identity,
               dc.definition,
               c.is_computed, cc.definition
        FROM sys.columns c
        LEFT JOIN sys.default_constraints dc ON dc.parent_object_id = c.object_id AND dc.parent_column_id = c.column_id
        LEFT JOIN sys.computed_columns cc ON cc.object_id = c.object_id AND cc.column_id = c.column_id
        WHERE c.object_id IN (SELECT object_id FROM sys.objects WHERE is_ms_shipped = 0 AND type = 'U' AND name <> 'flyway_schema_history')
        ORDER BY OBJECT_NAME(c.object_id), c.column_id
        """,
    )
    for (tabla, _cid, nombre, tipo, maxlen, prec, esc, nullable, identity,
         default, computed, ccomp) in columnas:
        default_txt = "NULL" if default is None else default
        if computed:
            default_txt = f"COMPUTED:{ccomp}"
        lineas.append(
            f"{tabla}|{nombre}|{tipo}(max={maxlen},p={prec},s={esc})|"
            f"NULLABLE={nullable}|IDENTITY={identity}|DEFAULT={default_txt}"
        )
    lineas.append(f"TOTAL COLUMNAS: {len(columnas)}")
    lineas.append("")

    # ------------------------------------------------------------------
    # 3. Constraints
    # ------------------------------------------------------------------
    lineas.append("=== SECCION 3: CONSTRAINTS (tabla | nombre | tipo | definicion | referencia) ===")
    constraints = _consulta(
        cur,
        """
        SELECT OBJECT_NAME(kc.parent_object_id),
               CASE WHEN kc.is_system_named = 1 THEN '(automático)' ELSE kc.name END,
               CASE WHEN kc.type = 'PK' THEN 'PRIMARY KEY' ELSE 'UNIQUE' END,
               STUFF((SELECT ', ' + c.name
                      FROM sys.index_columns ic
                      JOIN sys.columns c ON c.object_id = ic.object_id AND c.column_id = ic.column_id
                      WHERE ic.object_id = kc.parent_object_id AND ic.index_id = kc.unique_index_id
                        AND ic.is_included_column = 0
                      ORDER BY ic.key_ordinal
                      FOR XML PATH('')), 1, 2, ''),
               NULL
        FROM sys.key_constraints kc
        WHERE OBJECT_NAME(kc.parent_object_id) <> 'flyway_schema_history'
        UNION ALL
        SELECT OBJECT_NAME(cc.parent_object_id), cc.name, 'CHECK', cc.definition, NULL
        FROM sys.check_constraints cc
        WHERE OBJECT_NAME(cc.parent_object_id) <> 'flyway_schema_history'
        UNION ALL
        SELECT OBJECT_NAME(fk.parent_object_id), fk.name, 'FOREIGN KEY',
               STUFF((SELECT ', ' + cp.name
                      FROM sys.foreign_key_columns fkc
                      JOIN sys.columns cp ON cp.object_id = fkc.parent_object_id
                                           AND cp.column_id = fkc.parent_column_id
                      WHERE fkc.constraint_object_id = fk.object_id
                      ORDER BY fkc.constraint_column_id
                      FOR XML PATH('')), 1, 2, ''),
               SCHEMA_NAME(rt.schema_id) + '.' + rt.name + '(' +
               STUFF((SELECT ', ' + cr.name
                      FROM sys.foreign_key_columns fkc
                      JOIN sys.columns cr ON cr.object_id = fkc.referenced_object_id
                                           AND cr.column_id = fkc.referenced_column_id
                      WHERE fkc.constraint_object_id = fk.object_id
                      ORDER BY fkc.constraint_column_id
                      FOR XML PATH('')), 1, 2, '') + ')'
        FROM sys.foreign_keys fk
        JOIN sys.tables rt ON rt.object_id = fk.referenced_object_id
        WHERE OBJECT_NAME(fk.parent_object_id) <> 'flyway_schema_history'
        UNION ALL
        SELECT OBJECT_NAME(dc.parent_object_id),
               CASE WHEN dc.is_system_named = 1 THEN COL_NAME(dc.parent_object_id, dc.parent_column_id) ELSE dc.name END,
               'DEFAULT', dc.definition, NULL
        FROM sys.default_constraints dc
        WHERE OBJECT_NAME(dc.parent_object_id) <> 'flyway_schema_history'
        ORDER BY 1, 2
        """,
    )
    for tabla, nombre, tipo, definicion, referencia in constraints:
        ref = referencia or ""
        lineas.append(f"{tabla}|{nombre}|{tipo}|{definicion}|{ref}")
    lineas.append(f"TOTAL CONSTRAINTS: {len(constraints)}")
    lineas.append("")

    # ------------------------------------------------------------------
    # 4. Índices
    # ------------------------------------------------------------------
    lineas.append("=== SECCION 4: INDICES (tabla | nombre | tipo | unique | primary | filtro | columnas | included) ===")
    indices = _consulta(
        cur,
        """
        SELECT OBJECT_NAME(i.object_id),
               CASE WHEN kc.is_system_named = 1 THEN '(automático)' ELSE i.name END,
               i.type_desc, i.is_unique, i.is_primary_key,
               i.filter_definition,
               STUFF((SELECT ', ' + c.name + CASE WHEN ic.is_descending_key = 1 THEN ' DESC' ELSE '' END
                      FROM sys.index_columns ic
                      JOIN sys.columns c ON c.object_id = ic.object_id AND c.column_id = ic.column_id
                      WHERE ic.object_id = i.object_id AND ic.index_id = i.index_id
                        AND ic.is_included_column = 0
                      ORDER BY ic.key_ordinal
                      FOR XML PATH('')), 1, 2, ''),
               STUFF((SELECT ', ' + c.name
                      FROM sys.index_columns ic
                      JOIN sys.columns c ON c.object_id = ic.object_id AND c.column_id = ic.column_id
                      WHERE ic.object_id = i.object_id AND ic.index_id = i.index_id
                        AND ic.is_included_column = 1
                      ORDER BY ic.index_column_id
                      FOR XML PATH('')), 1, 2, '')
        FROM sys.indexes i
        LEFT JOIN sys.key_constraints kc ON kc.parent_object_id = i.object_id AND kc.unique_index_id = i.index_id
        WHERE i.object_id IN (SELECT object_id FROM sys.objects WHERE is_ms_shipped = 0 AND type IN ('U', 'V'))
          AND i.type > 0 AND OBJECT_NAME(i.object_id) <> 'flyway_schema_history'
        ORDER BY 1, 2
        """,
    )
    for tabla, nombre, tipo, unico, pk, filtro, cols, incl in indices:
        lineas.append(
            f"{tabla}|{nombre}|{tipo}|UNIQUE={unico}|PK={pk}|FILTER={filtro or 'NONE'}|"
            f"COLS={cols}|INCLUDE={incl}"
        )
    lineas.append(f"TOTAL INDICES: {len(indices)}")
    lineas.append("")

    # ------------------------------------------------------------------
    # 5. Triggers
    # ------------------------------------------------------------------
    lineas.append("=== SECCION 5: TRIGGERS (tabla | nombre | tipo | disabled | noChequeo | hash) ===")
    triggers = _consulta(
        cur,
        """
        SELECT OBJECT_NAME(t.parent_id), t.name, t.type_desc, t.is_disabled, t.is_not_for_replication,
               OBJECT_DEFINITION(t.object_id)
        FROM sys.triggers t
        WHERE t.parent_class = 1
        ORDER BY OBJECT_NAME(t.parent_id), t.name
        """,
    )
    for tabla, nombre, tipo, disabled, nocheck, definicion in triggers:
        lineas.append(
            f"{tabla}|{nombre}|{tipo}|DISABLED={disabled}|NOT_FOR_REPLICATION={nocheck}|{_hash_modulo(definicion)}"
        )
    lineas.append(f"TOTAL TRIGGERS: {len(triggers)}")
    lineas.append("")

    # ------------------------------------------------------------------
    # 6. Conteo de filas por tabla
    # ------------------------------------------------------------------
    lineas.append("=== SECCION 6: CONTEO Y SHA-256 POR TABLA ===")
    tablas = [
        nombre
        for (nombre,) in _consulta(
            cur,
            """
            SELECT name FROM sys.tables WHERE is_ms_shipped = 0 ORDER BY name
            """,
        )
    ]
    total_filas = 0
    for tabla in tablas:
        if tabla in TABLAS_FLYWAY:
            continue
        nombre_sql = "[" + tabla.replace("]", "]]") + "]"
        cur.execute(f"SELECT * FROM dbo.{nombre_sql}")
        columnas_semilla = [columna[0] for columna in cur.description]
        marcas_reloj = MARCAS_RELOJ_SEMILLA.get(tabla, set())
        filas = []
        for fila in cur:
            valores = dict(zip(columnas_semilla, fila))
            for columna in marcas_reloj:
                del valores[columna]
            if tabla == "users" and valores["id"] == 23:
                # El usuario suspendido recibe esta fecha por DEFAULT.
                del valores["joined_at"]
            filas.append(json.dumps(valores, default=str, ensure_ascii=False))
        filas.sort()
        total_filas += len(filas)
        checksum = _hash("\n".join(filas))
        lineas.append(f"{tabla}|{len(filas)}|{checksum}")
    lineas.append(f"TOTAL FILAS (sin flyway_schema_history): {total_filas}")
    lineas.append("")

    lineas.append("=== PERMISOS Y MEMBRESÍAS DE APLICACIÓN ===")
    permisos = _consulta(cur, """
        SELECT p.state_desc, p.permission_name, p.class_desc,
               CASE p.class WHEN 1 THEN OBJECT_SCHEMA_NAME(p.major_id) + '.' + OBJECT_NAME(p.major_id)
                            WHEN 3 THEN SCHEMA_NAME(p.major_id) END,
               p.minor_id, USER_NAME(p.grantee_principal_id)
        FROM sys.database_permissions p
        WHERE USER_NAME(p.grantee_principal_id) IN ('LudikardAppRole', 'ludikard_app')
        ORDER BY 1, 2, 3, 4, 5, 6
    """)
    miembros = _consulta(cur, """
        SELECT USER_NAME(role_principal_id), USER_NAME(member_principal_id)
        FROM sys.database_role_members
        WHERE USER_NAME(member_principal_id) = 'ludikard_app'
        ORDER BY 1, 2
    """)
    for fila in permisos + miembros:
        lineas.append("|".join(map(str, fila)))
    lineas.append("")

    # ------------------------------------------------------------------
    # 7. Resumen
    # ------------------------------------------------------------------
    lineas.append("=== SECCION 7: RESUMEN ===")
    for etiqueta, sql in (
        ("TABLAS", "SELECT COUNT(*) FROM sys.tables WHERE is_ms_shipped = 0 AND name <> 'flyway_schema_history'"),
        ("VISTAS", "SELECT COUNT(*) FROM sys.views WHERE is_ms_shipped = 0"),
        ("PROCEDIMIENTOS", "SELECT COUNT(*) FROM sys.procedures WHERE is_ms_shipped = 0"),
        ("FUNCIONES", "SELECT COUNT(*) FROM sys.objects WHERE type IN ('FN','IF','TF') AND is_ms_shipped = 0"),
        ("TRIGGERS", "SELECT COUNT(*) FROM sys.triggers WHERE parent_class = 1"),
        ("OBJETOS_TOTAL", "SELECT COUNT(*) FROM sys.objects WHERE is_ms_shipped = 0 AND OBJECT_NAME(CASE WHEN parent_object_id = 0 THEN object_id ELSE parent_object_id END) <> 'flyway_schema_history'"),
    ):
        lineas.append(f"{etiqueta}|{_tipo(cur, sql)}")
    lineas.append("")

    return "\n".join(lineas)


def main() -> None:
    destino = Path(sys.argv[1]) if len(sys.argv) > 1 else Path("huella.txt")
    credencial = os.getenv("MSSQL_SA_PASSWORD") or dotenv_values(RAIZ / ".env").get("MSSQL_SA_PASSWORD")
    if not credencial:
        raise SystemExit("Define MSSQL_SA_PASSWORD para leer el esquema y los datos.")
    clave_odbc = "{" + credencial.replace("}", "}}") + "}"
    settings = get_settings().model_copy(update={"mssql_user": "sa", "mssql_app_password": clave_odbc})
    conn = pyodbc.connect(settings.connection_string, timeout=30)
    try:
        cur = conn.cursor()
        contenido = construir(cur)
    finally:
        conn.close()
    destino.write_text(contenido, encoding="utf-8", newline="\n")
    print(f"Huella escrita en {destino} ({len(contenido.splitlines())} lineas)")


if __name__ == "__main__":
    main()
