"""Pruebas del router de promociones y cupones.

Las reglas de vigencia y descuento las valida
`sp_promociones_crear`; el backend traduce el código 50015 a HTTP 409.
"""

from __future__ import annotations

from fastapi.testclient import TestClient

from tests.conftest import API, cabecera

PROMOCION = {
    "category_id": 1,
    "name": "Promoción de prueba",
    "description": "Promoción creada por la suite de pruebas",
    "discount": "0.10",
    "start_date": "2026-01-01T00:00:00",
    "end_date": "2026-12-31T00:00:00",
}


def test_listar_promociones(http: TestClient) -> None:
    """Camino feliz: el listado público de promociones responde 200."""
    respuesta = http.get(f"{API}/promociones")

    assert respuesta.status_code == 200, respuesta.text
    assert isinstance(respuesta.json(), list)


def test_crear_promocion(http: TestClient, token_admin: str) -> None:
    """Camino feliz: crear una promoción devuelve la ficha completa."""
    respuesta = http.post(
        f"{API}/promociones", json=PROMOCION, headers=cabecera(token_admin)
    )

    assert respuesta.status_code == 201, respuesta.text
    cuerpo = respuesta.json()
    assert cuerpo["name"] == "Promoción de prueba"
    assert cuerpo["is_active"] is True


def test_crear_promocion_periodo_invalido(
    http: TestClient, token_admin: str
) -> None:
    """Error: un período inválido responde 409 (código 50015)."""
    respuesta = http.post(
        f"{API}/promociones",
        json={**PROMOCION, "start_date": "2026-12-31T00:00:00", "end_date": "2026-01-01T00:00:00"},
        headers=cabecera(token_admin),
    )

    assert respuesta.status_code == 409
    assert respuesta.json()["code"] == "promocion_invalida"


def test_crear_promocion_categoria_inexistente(
    http: TestClient, token_admin: str
) -> None:
    """Error: una categoría inexistente responde 404 (código 50007)."""
    respuesta = http.post(
        f"{API}/promociones",
        json={**PROMOCION, "category_id": 999999},
        headers=cabecera(token_admin),
    )

    assert respuesta.status_code == 404
    assert respuesta.json()["code"] == "no_encontrado"


def test_obtener_promocion_inexistente(http: TestClient) -> None:
    """Error: una promoción inexistente responde 404."""
    respuesta = http.get(f"{API}/promociones/999999")

    assert respuesta.status_code == 404
    assert respuesta.json()["code"] == "no_encontrado"


def test_listar_cupones(http: TestClient) -> None:
    """Camino feliz: el listado de cupones responde 200."""
    respuesta = http.get(f"{API}/promociones/cupones/listar")

    assert respuesta.status_code == 200, respuesta.text
    assert isinstance(respuesta.json(), list)
