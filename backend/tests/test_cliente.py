"""Pruebas del router de clientes.

Cubre el hallazgo H2 de la auditoría: `sp_clientes_actualizar` estaba roto por
la colisión de nombres y la actualización respondía 500.
"""

from __future__ import annotations

from fastapi.testclient import TestClient

from tests.conftest import API, cabecera


def test_actualizar_cliente(http: TestClient, token_admin: str) -> None:
    """Camino feliz: la actualización del cliente responde 200 con la ficha."""
    respuesta = http.put(
        f"{API}/clientes/3",
        json={"first_name": "Cliente Actualizado", "phone_number": "+50688887777"},
        headers=cabecera(token_admin),
    )

    assert respuesta.status_code == 200, respuesta.text
    cuerpo = respuesta.json()
    assert cuerpo["id"] == 3
    assert cuerpo["first_name"] == "Cliente Actualizado"


def test_actualizar_cliente_inexistente(http: TestClient, token_admin: str) -> None:
    """Error: un cliente que no existe responde 404 (código 50007)."""
    respuesta = http.put(
        f"{API}/clientes/999999",
        json={"first_name": "No existe"},
        headers=cabecera(token_admin),
    )

    assert respuesta.status_code == 404
    assert respuesta.json()["code"] == "no_encontrado"


def test_listar_clientes(http: TestClient, token_admin: str) -> None:
    """Camino feliz: el listado devuelve los clientes con su total de compras."""
    respuesta = http.get(f"{API}/clientes", headers=cabecera(token_admin))

    assert respuesta.status_code == 200, respuesta.text
    assert isinstance(respuesta.json(), list)


def test_listar_clientes_requiere_admin(http: TestClient, token_cliente: str) -> None:
    """Error: un cliente no puede listar clientes (403)."""
    respuesta = http.get(f"{API}/clientes", headers=cabecera(token_cliente))

    assert respuesta.status_code == 403
