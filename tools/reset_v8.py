"""Limpia los objetos creados por V8 para poder re-aplicar la migración.

Uso: python tools/reset_v8.py

Las credenciales salen de la configuración del backend (`.env` de la raíz);
no hay secretos en el código.
"""

from __future__ import annotations

import os
import sys
from pathlib import Path

import pyodbc

RAIZ = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(RAIZ / "backend"))
os.environ.setdefault("MSSQL_HOST", "127.0.0.1")

from app.core.config import get_settings  # noqa: E402

SENTENCIAS = [
    "IF OBJECT_ID('dbo.devolucion_detalle', 'U') IS NOT NULL DROP TABLE dbo.devolucion_detalle;",
    "IF OBJECT_ID('dbo.devolucion', 'U') IS NOT NULL DROP TABLE dbo.devolucion;",
    "DELETE FROM dbo.error_catalog WHERE codigo BETWEEN 50032 AND 50038;",
    "IF OBJECT_ID('dbo.sp_devoluciones_resolver', 'P') IS NOT NULL DROP PROCEDURE dbo.sp_devoluciones_resolver;",
    "IF OBJECT_ID('dbo.sp_devoluciones_listar_todas', 'P') IS NOT NULL DROP PROCEDURE dbo.sp_devoluciones_listar_todas;",
    "IF OBJECT_ID('dbo.sp_devoluciones_listar_propias', 'P') IS NOT NULL DROP PROCEDURE dbo.sp_devoluciones_listar_propias;",
    "IF OBJECT_ID('dbo.sp_devoluciones_obtener_por_id', 'P') IS NOT NULL DROP PROCEDURE dbo.sp_devoluciones_obtener_por_id;",
    "IF OBJECT_ID('dbo.sp_devoluciones_solicitar', 'P') IS NOT NULL DROP PROCEDURE dbo.sp_devoluciones_solicitar;",
    "IF OBJECT_ID('dbo.sp_resenas_listar_todas', 'P') IS NOT NULL DROP PROCEDURE dbo.sp_resenas_listar_todas;",
    "DELETE FROM dbo.audit_log WHERE entity_name = 'reviews';",
]


def main() -> int:
    conexion = pyodbc.connect(get_settings().connection_string, autocommit=True)
    try:
        for sentencia in SENTENCIAS:
            conexion.execute(sentencia)
            print(f"OK {sentencia[:70]}")
    finally:
        conexion.close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
