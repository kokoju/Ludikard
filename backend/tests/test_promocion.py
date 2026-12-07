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


def test_estado_de_campana_permite_desactivar_y_reactivar(http: TestClient, token_admin: str) -> None:
    headers = cabecera(token_admin)
    creada = http.post(f"{API}/promociones", headers=headers,
                       json={**PROMOCION, "end_date": "2099-12-31T00:00:00"})
    assert creada.status_code == 201, creada.text
    ruta = f"{API}/promociones/{creada.json()['id']}"
    baja = http.put(f"{ruta}/estado", headers=headers, json={"is_active": False})
    assert baja.status_code == 200 and baja.json()["is_active"] is False
    alta = http.put(f"{ruta}/estado", headers=headers, json={"is_active": True})
    assert alta.status_code == 200 and alta.json()["is_active"] is True
    assert http.get(ruta).json()["is_active"] is True


def test_reactivar_campana_vencida_es_rechazado(http: TestClient, token_admin: str) -> None:
    headers = cabecera(token_admin)
    creada = http.post(f"{API}/promociones", headers=headers, json={
        **PROMOCION, "start_date": "2000-01-01T00:00:00", "end_date": "2000-12-31T00:00:00",
    })
    assert creada.status_code == 201, creada.text
    ruta = f"{API}/promociones/{creada.json()['id']}"
    baja = http.put(f"{ruta}/estado", headers=headers, json={"is_active": False})
    assert baja.status_code == 200, baja.text
    alta = http.put(f"{ruta}/estado", headers=headers, json={"is_active": True})
    assert alta.status_code == 409 and alta.json()["code"] == "transicion_invalida"


def test_listar_cupones(http: TestClient, token_admin: str) -> None:
    """Camino feliz: el listado de cupones responde 200 para el administrador."""
    respuesta = http.get(f"{API}/promociones/cupones/listar", headers=cabecera(token_admin))

    assert respuesta.status_code == 200, respuesta.text
    assert isinstance(respuesta.json(), list)


def test_listar_cupones_exige_token(http: TestClient) -> None:
    """Error: sin token el listado de cupones responde 401."""
    respuesta = http.get(f"{API}/promociones/cupones/listar")

    assert respuesta.status_code == 401


def test_listar_cupones_exige_admin(http: TestClient, token_cliente: str) -> None:
    """Error: un cliente no puede listar el catálogo de cupones (403)."""
    respuesta = http.get(
        f"{API}/promociones/cupones/listar", headers=cabecera(token_cliente)
    )

    assert respuesta.status_code == 403
    assert respuesta.json()["code"] == "permisos_insuficientes"


def test_crear_cupon_exige_admin(http: TestClient, token_cliente: str) -> None:
    """Error: un cliente no puede crear cupones (403)."""
    respuesta = http.post(
        f"{API}/promociones/cupones",
        json={"code": "CLIENTE10", "discount": 0.1, "valid_until": "2027-12-31T00:00:00"},
        headers=cabecera(token_cliente),
    )

    assert respuesta.status_code == 403
    assert respuesta.json()["code"] == "permisos_insuficientes"
