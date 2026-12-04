"""Consultas de inspección contra la base de Ludikard.

Uso: python tools/probe_sql.py [consulta]

Sin argumento imprime el resumen de estado (conteos y existencias) que sirve
para comprobar que la base quedó como estaba después de una prueba.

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

CONSULTAS = [
    ("devoluciones", "SELECT COUNT(*) FROM dbo.devolucion;"),
    ("devoluciones_detalle", "SELECT COUNT(*) FROM dbo.devolucion_detalle;"),
    ("reseñas inactivas", "SELECT COUNT(*) FROM dbo.reviews WHERE is_active = 0;"),
    ("reseñas totales", "SELECT COUNT(*) FROM dbo.reviews;"),
    ("auditoría de reseñas", "SELECT COUNT(*) FROM dbo.audit_log WHERE entity_name='reviews';"),
    ("stock producto 14", "SELECT quantity FROM dbo.stock WHERE product_id=14 AND warehouse_id=1;"),
    ("stock producto 21", "SELECT quantity FROM dbo.stock WHERE product_id=21 AND warehouse_id=1;"),
    ("envíos", "SELECT COUNT(*) FROM dbo.shipping;"),
    ("pedido 2", "SELECT status FROM dbo.[order] WHERE id=2;"),
    (
        "reintegros del pedido 2",
        "SELECT COUNT(*) FROM dbo.audit_inventory "
        "WHERE order_id=2 AND action='add' AND reason='return';",
    ),
]


def main() -> int:
    conexion = pyodbc.connect(get_settings().connection_string, autocommit=True)
    try:
        if len(sys.argv) > 1:
            cursor = conexion.execute(sys.argv[1])
            columnas = [d[0] for d in cursor.description]
            for fila in cursor.fetchall():
                print(dict(zip(columnas, fila)))
            return 0
        for nombre, sql in CONSULTAS:
            print(f"{nombre}: {conexion.execute(sql).fetchone()[0]}")
    finally:
        conexion.close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
