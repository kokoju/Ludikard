"""Recuento de rutas, llamadas a la BD y objetos de la base para el informe."""

from __future__ import annotations

import ast
import os
import re
import sys
from pathlib import Path

import pyodbc

RAIZ = Path(__file__).resolve().parents[1]
BACKEND = RAIZ / "backend"

# --- rutas HTTP ------------------------------------------------------------
sys.path.insert(0, str(BACKEND))
os.environ.setdefault("MSSQL_HOST", "127.0.0.1")

from app.core.config import get_settings  # noqa: E402
from app.main import app  # noqa: E402

esquema = app.openapi()
rutas = [
    (metodo.upper(), ruta)
    for ruta, operaciones in esquema["paths"].items()
    for metodo in operaciones
    if metodo in {"get", "post", "put", "delete", "patch"}
]
print(f"Rutas HTTP (operaciones): {len(rutas)}")
print(f"Paths OpenAPI: {len(esquema['paths'])}")
nuevas = [r for r in rutas if any(k in r[1] for k in ("auditoria", "envios", "devoluciones", "resenas/admin"))]
print(f"Rutas nuevas: {len(nuevas)} -> {nuevas}")

# --- llamadas a la BD ------------------------------------------------------
patron = re.compile(r"call_procedure\(\s*connection,\s*\"([A-Za-z0-9_]+)\"")
literales: list[str] = []
for archivo in sorted((BACKEND / "app" / "repositories").glob("*.py")):
    texto = archivo.read_text(encoding="utf-8")
    for nombre in patron.findall(texto):
        literales.append((nombre, archivo.name))
print(f"Llamadas call_procedure (literales): {len(literales)}")
distintos = sorted({nombre for nombre, _ in literales})
print(f"SP distintos invocados: {len(distintos)}")

# Los reportes invocan por nombre (variable).
print("\nDetalle por repositorio:")
for nombre in sorted({archivo for _, archivo in literales}):
    sps = [n for n, a in literales if a == nombre]
    print(f"  {nombre}: {len(sps)} -> {', '.join(sps)}")

# --- objetos de la base ----------------------------------------------------
conexion = pyodbc.connect(get_settings().connection_string, autocommit=True)
try:
    consultas = {
        "procedimientos": "SELECT COUNT(*) FROM sys.procedures WHERE schema_id=SCHEMA_ID('dbo');",
        "vistas": "SELECT COUNT(*) FROM sys.views WHERE schema_id=SCHEMA_ID('dbo');",
        "triggers": "SELECT COUNT(*) FROM sys.triggers WHERE parent_id>0;",
        "tablas": "SELECT COUNT(*) FROM sys.tables WHERE schema_id=SCHEMA_ID('dbo') AND type='U';",
        "codigos_error": "SELECT COUNT(*) FROM dbo.error_catalog;",
        "columnas": "SELECT COUNT(*) FROM sys.columns c JOIN sys.tables t ON t.object_id=c.object_id WHERE t.schema_id=SCHEMA_ID('dbo') AND t.type='U';",
        "constraints": "SELECT COUNT(*) FROM sys.objects WHERE schema_id=SCHEMA_ID('dbo') AND type IN ('C','F','PK','UQ','D');",
        "indices": "SELECT COUNT(*) FROM sys.indexes i JOIN sys.tables t ON t.object_id=i.object_id WHERE t.schema_id=SCHEMA_ID('dbo') AND i.index_id>0 AND i.type>0;",
    }
    for nombre, sql in consultas.items():
        print(f"{nombre}: {conexion.execute(sql).fetchone()[0]}")
finally:
    conexion.close()
