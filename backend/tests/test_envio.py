"""Pruebas del router de envíos (zonas, tarifa y estado del envío)."""

from __future__ import annotations

import pyodbc
import pytest
from fastapi.testclient import TestClient

from app.database.session import call_procedure
from tests.conftest import API, cabecera


@pytest.fixture()
def envio_id(conexion: pyodbc.Connection) -> int:
    """Id de un envío sembrado."""
    resultado = call_procedure(conexion, "sp_envios_zonas_listar")
    assert resultado.filas, "La semilla debe tener zonas de envío"
    return int(resultado.filas[0]["id"])


def test_listar_zonas_de_envio(http: TestClient, token_cliente: str) -> None:
    """Camino feliz: el cliente consulta las zonas y sus tarifas."""
    respuesta = http.get(f"{API}/envios/zonas", headers=cabecera(token_cliente))

    assert respuesta.status_code == 200, respuesta.text
    cuerpo = respuesta.json()
    assert isinstance(cuerpo, list)
    assert cuerpo
    assert {"id", "name", "province", "city", "cost", "is_active"} <= set(cuerpo[0])


def test_listar_zonas_sin_token(http: TestClient) -> None:
    """Error: sin token no hay zonas de envío (401)."""
    respuesta = http.get(f"{API}/envios/zonas")

    assert respuesta.status_code == 401


def test_calcular_costo_por_provincia(http: TestClient, token_cliente: str) -> None:
    """Camino feliz: el costo de una zona se devuelve en colones enteros."""
    respuesta = http.get(
        f"{API}/envios/costo",
        params={"provincia": "San José", "ciudad": "Escazú"},
        headers=cabecera(token_cliente),
    )

    assert respuesta.status_code == 200, respuesta.text
    cuerpo = respuesta.json()
    assert cuerpo["provincia"] == "San José"
    assert cuerpo["ciudad"] == "Escazú"
    assert cuerpo["costo"] == 1800


def test_calcular_costo_sin_zona_responde_409(
    http: TestClient, token_cliente: str
) -> None:
    """Error: destino sin zona responde 409 (código 50023)."""
    respuesta = http.get(
        f"{API}/envios/costo",
        params={"provincia": "Provincia Inventada"},
        headers=cabecera(token_cliente),
    )

    assert respuesta.status_code == 409
    assert respuesta.json()["code"] == "envio_sin_zona"


def test_actualizar_estado_de_envio(http: TestClient, token_admin: str, envio_id: int) -> None:
    """Camino feliz: el administrador cambia el estado del envío."""
    respuesta = http.put(
        f"{API}/envios/{envio_id}/estado",
        json={"status": "shipped"},
        headers=cabecera(token_admin),
    )

    assert respuesta.status_code == 200, respuesta.text
    assert respuesta.json() == {"id": envio_id, "status": "shipped"}


def test_actualizar_estado_de_envio_exige_admin(
    http: TestClient, token_cliente: str, envio_id: int
) -> None:
    """Error: un cliente no puede cambiar el estado de un envío (403)."""
    respuesta = http.put(
        f"{API}/envios/{envio_id}/estado",
        json={"status": "shipped"},
        headers=cabecera(token_cliente),
    )

    assert respuesta.status_code == 403
    assert respuesta.json()["code"] == "permisos_insuficientes"


def test_actualizar_estado_de_envio_inexistente_responde_404(
    http: TestClient, token_admin: str
) -> None:
    """Error: cambiar el estado de un envío inexistente responde 404 (50007)."""
    respuesta = http.put(
        f"{API}/envios/999999/estado",
        json={"status": "shipped"},
        headers=cabecera(token_admin),
    )

    assert respuesta.status_code == 404
    assert respuesta.json()["code"] == "no_encontrado"


def test_actualizar_estado_de_envio_invalido_responde_422(
    http: TestClient, token_admin: str, envio_id: int
) -> None:
    """Error: un estado fuera del catálogo se rechaza con 422."""
    respuesta = http.put(
        f"{API}/envios/{envio_id}/estado",
        json={"status": "inventado"},
        headers=cabecera(token_admin),
    )

    assert respuesta.status_code == 422
