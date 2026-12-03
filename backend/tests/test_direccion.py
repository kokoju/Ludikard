"""Pruebas del router de direcciones."""

from __future__ import annotations

from fastapi.testclient import TestClient

from tests.conftest import API, cabecera

DIRECCION = {
    "province": "San José",
    "city": "San José",
    "zip_code": "10101",
    "line_1": "Calle 1, Av. Central",
    "line_2": "Casa 2",
    "latitude": "9.928100",
    "longitude": "-84.090700",
}


def test_crear_direccion(http: TestClient, token_cliente: str) -> None:
    """Camino feliz: el cliente registra una dirección y recibe la ficha."""
    respuesta = http.post(
        f"{API}/direcciones", json=DIRECCION, headers=cabecera(token_cliente)
    )

    assert respuesta.status_code == 201, respuesta.text
    cuerpo = respuesta.json()
    assert cuerpo["province"] == "San José"
    assert cuerpo["user_id"] == 2


def test_obtener_direccion_ajena(http: TestClient, token_cliente: str) -> None:
    """Error: una dirección de otro usuario responde 404 (código 50007)."""
    respuesta = http.get(f"{API}/direcciones/999999", headers=cabecera(token_cliente))

    assert respuesta.status_code == 404
    assert respuesta.json()["code"] == "no_encontrado"


def test_crear_direccion_sin_campos_obligatorios(
    http: TestClient, token_cliente: str
) -> None:
    """Error: sin provincia el schema rechaza la petición con 422."""
    respuesta = http.post(
        f"{API}/direcciones",
        json={**DIRECCION, "province": ""},
        headers=cabecera(token_cliente),
    )

    assert respuesta.status_code == 422
