"""Fixtures compartidos de la suite de pruebas.

Las pruebas corren contra la **base de datos real** (el contenedor
`LudikardDB`), no contra simulacros: el objeto de esta suite es verificar el
contrato entre el backend y los procedimientos almacenados.

La conexión usa el mismo usuario limitado de la API (`ludikard_app`). Por eso
las aserciones que necesitan consultar tablas usan procedimientos concedidos a
`LudikardAppRole`; nunca hacen `SELECT` directos sobre el esquema `dbo`.

Aislamiento: cada prueba abre una conexión con `autocommit=False` y la
revierte al terminar, de modo que la base queda exactamente como estaba. Los
procedimientos que abren su propia transacción interna anidan la del test, así
que el `ROLLBACK` final deshace también sus escrituras.

Variables de entorno: `MSSQL_HOST` se fija a `127.0.0.1` porque en esta
máquina `localhost` resuelve a IPv6 y la conexión falla.
"""

from __future__ import annotations

import os
import sys
from collections.abc import Iterator
from pathlib import Path

import pytest

RAIZ_BACKEND = Path(__file__).resolve().parents[1]
if str(RAIZ_BACKEND) not in sys.path:
    sys.path.insert(0, str(RAIZ_BACKEND))

os.environ.setdefault("MSSQL_HOST", "127.0.0.1")

import pyodbc  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.core.config import get_settings  # noqa: E402
from app.database.session import get_db  # noqa: E402
from app.main import app  # noqa: E402

# Credenciales de la semilla (`V2__datos.sql`).
ADMIN_EMAIL = "admin@ludikard.cr"
ADMIN_PASSWORD = "Ludikard2026!"
CLIENTE_EMAIL = "cliente01@correo.cr"
CLIENTE_PASSWORD = "Ludikard2026!"
CLIENTE_SIN_PREVENTA_EMAIL = "cliente02@correo.cr"

API = "/api/v1"


@pytest.fixture()
def conexion() -> Iterator[pyodbc.Connection]:
    """Conexión real a SQL Server que se revierte al terminar la prueba."""
    settings = get_settings()
    conn = pyodbc.connect(settings.connection_string, timeout=20, autocommit=False)
    try:
        yield conn
    finally:
        try:
            conn.rollback()
        except pyodbc.Error:
            # Un error dentro de un procedimiento puede haber revertido ya
            # toda la pila de transacciones (comportamiento de T-SQL).
            pass
        conn.close()


@pytest.fixture()
def http(conexion: pyodbc.Connection) -> Iterator[TestClient]:
    """Cliente HTTP con la conexión de la prueba inyectada en la app."""
    def _get_db() -> Iterator[pyodbc.Connection]:
        yield conexion

    app.dependency_overrides[get_db] = _get_db
    with TestClient(app, raise_server_exceptions=False) as cliente:
        yield cliente
    app.dependency_overrides.clear()


def _token(http: TestClient, email: str, password: str) -> str:
    """Inicia sesión y devuelve el token de acceso."""
    respuesta = http.post(
        f"{API}/usuarios/login", json={"email": email, "password": password}
    )
    assert respuesta.status_code == 200, respuesta.text
    return respuesta.json()["access_token"]


@pytest.fixture()
def token_admin(http: TestClient) -> str:
    """Token del administrador sembrado."""
    return _token(http, ADMIN_EMAIL, ADMIN_PASSWORD)


@pytest.fixture()
def token_cliente(http: TestClient) -> str:
    """Token de un cliente sembrado."""
    return _token(http, CLIENTE_EMAIL, CLIENTE_PASSWORD)


@pytest.fixture()
def token_cliente_sin_preventa(http: TestClient) -> str:
    """Token de un cliente que no tiene preventas registradas."""
    return _token(http, CLIENTE_SIN_PREVENTA_EMAIL, CLIENTE_PASSWORD)


def cabecera(token: str) -> dict[str, str]:
    """Cabecera `Authorization` con el token indicado."""
    return {"Authorization": f"Bearer {token}"}
