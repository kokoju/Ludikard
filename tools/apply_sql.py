"""Aplica un archivo .sql por lotes (separados por GO) con pyodbc.

Uso: python tools/apply_sql.py database/sql/migrations/V8__....sql

Los lotes se ejecutan uno por uno porque SQL Server no acepta que un lote
contenga CREATE PROCEDURE seguido de otra sentencia.

Las credenciales salen de la configuración del backend (`.env` de la raíz);
no hay secretos en el código.
"""

from __future__ import annotations

import os
import re
import sys
from pathlib import Path

import pyodbc

RAIZ = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(RAIZ / "backend"))
os.environ.setdefault("MSSQL_HOST", "127.0.0.1")

from app.core.config import get_settings  # noqa: E402


def lotes(texto: str) -> list[str]:
    """Divide el script en lotes por las líneas que solo contienen GO."""
    salida: list[str] = []
    actual: list[str] = []
    for linea in texto.splitlines():
        if re.fullmatch(r"\s*GO\s*(--.*)?", linea, flags=re.IGNORECASE):
            bloque = "\n".join(actual).strip()
            if bloque:
                salida.append(bloque)
            actual = []
            continue
        actual.append(linea)
    bloque = "\n".join(actual).strip()
    if bloque:
        salida.append(bloque)
    return salida


def main() -> int:
    ruta = Path(sys.argv[1])
    texto = ruta.read_text(encoding="utf-8")
    conexion = pyodbc.connect(get_settings().connection_string, autocommit=True)
    try:
        for numero, lote in enumerate(lotes(texto), start=1):
            try:
                conexion.execute(lote)
            except pyodbc.Error as exc:
                print(f"[LOTE {numero}] ERROR: {exc}")
                print("---- inicio del lote ----")
                print(lote[:2000])
                return 1
            print(f"[LOTE {numero}] OK")
    finally:
        conexion.close()
    print("Aplicado sin errores.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
