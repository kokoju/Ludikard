"""Pruebas del router de auditoría (bitácora de cambios).

La bitácora la escriben los triggers y `sp_auditoria_registrar`; aquí se
comprueba que el administrador la pueda consultar con filtros y que un
cliente no tenga acceso.
"""

from __future__ import annotations

from fastapi.testclient import TestClient

from tests.conftest import API, cabecera


def test_listar_auditoria_como_admin(http: TestClient, token_admin: str) -> None:
    """Camino feliz: el administrador consulta la bitácora."""
    respuesta = http.get(f"{API}/auditoria", headers=cabecera(token_admin))

    assert respuesta.status_code == 200, respuesta.text
    assert isinstance(respuesta.json(), list)


def test_listar_auditoria_con_filtros(
    http: TestClient, token_admin: str
) -> None:
    """Camino feliz: los filtros de entidad, id y fechas se aplican en SQL."""
    respuesta = http.get(
        f"{API}/auditoria",
        params={
            "entidad": "reviews",
            "desde": "2020-01-01",
            "hasta": "2030-12-31",
            "offset": 0,
            "limit": 10,
        },
        headers=cabecera(token_admin),
    )

    assert respuesta.status_code == 200, respuesta.text
    for fila in respuesta.json():
        assert fila["entity_name"] == "reviews"


def test_listar_auditoria_exige_admin(
    http: TestClient, token_cliente: str
) -> None:
    """Error: un cliente no puede consultar la bitácora (403)."""
    respuesta = http.get(f"{API}/auditoria", headers=cabecera(token_cliente))

    assert respuesta.status_code == 403
    assert respuesta.json()["code"] == "permisos_insuficientes"


def test_listar_auditoria_sin_token(http: TestClient) -> None:
    """Error: sin token no hay auditoría (401)."""
    respuesta = http.get(f"{API}/auditoria")

    assert respuesta.status_code == 401


def test_listar_auditoria_con_limite_invalido(
    http: TestClient, token_admin: str
) -> None:
    """Error: el SP rechaza un límite fuera de 1..500 (50006 → 422)."""
    respuesta = http.get(
        f"{API}/auditoria", params={"limit": 0}, headers=cabecera(token_admin)
    )

    assert respuesta.status_code == 422
    assert respuesta.json()["code"] == "parametro_invalido"
