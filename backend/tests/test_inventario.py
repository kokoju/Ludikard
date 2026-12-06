"""Pruebas del router de inventario.

La validación de existencias (no negativo, tipo de movimiento, motivo) vive en
`sp_inventario_registrar_movimiento`: el backend solo traduce el código de
error a la respuesta HTTP correspondiente.
"""

from __future__ import annotations

import pyodbc
from fastapi.testclient import TestClient

from app.database.session import call_procedure
from tests.conftest import API, cabecera


def test_listar_stock(http: TestClient, token_admin: str) -> None:
    """Camino feliz: el listado de existencias responde 200."""
    respuesta = http.get(f"{API}/inventario/stock", headers=cabecera(token_admin))

    assert respuesta.status_code == 200, respuesta.text
    assert isinstance(respuesta.json(), list)


def test_listar_bodegas(http: TestClient, token_admin: str) -> None:
    """Camino feliz: las bodegas registradas responden 200."""
    respuesta = http.get(f"{API}/inventario/bodegas", headers=cabecera(token_admin))

    assert respuesta.status_code == 200, respuesta.text
    assert respuesta.json()


def test_registrar_movimiento(http: TestClient, token_admin: str) -> None:
    """Camino feliz: registrar una entrada actualiza la existencia."""
    respuesta = http.post(
        f"{API}/inventario/movimientos",
        json={
            "product_id": 1,
            "warehouse_id": 1,
            "quantity": 5,
            "action": "add",
            "reason": "restock",
        },
        headers=cabecera(token_admin),
    )

    assert respuesta.status_code == 201, respuesta.text
    cuerpo = respuesta.json()
    assert cuerpo["action"] == "add"
    assert cuerpo["reason"] == "restock"


def test_registrar_movimiento_producto_inexistente(
    http: TestClient, token_admin: str
) -> None:
    """Error: un producto inexistente responde 404 (código 50007)."""
    respuesta = http.post(
        f"{API}/inventario/movimientos",
        json={
            "product_id": 999999,
            "warehouse_id": 1,
            "quantity": 5,
            "action": "add",
            "reason": "restock",
        },
        headers=cabecera(token_admin),
    )

    assert respuesta.status_code == 404
    assert respuesta.json()["code"] == "no_encontrado"


def test_registrar_salida_sin_existencias(
    http: TestClient, token_admin: str, conexion: pyodbc.Connection
) -> None:
    """Error: una salida mayor que la existencia responde 409 (código 50001)."""
    resultado = call_procedure(
        conexion,
        "sp_inventario_obtener_stock",
        {"producto_id": 1, "bodega_id": 1},
    )
    stock = int(resultado.filas[0]["quantity"]) if resultado.filas else 0

    respuesta = http.post(
        f"{API}/inventario/movimientos",
        json={
            "product_id": 1,
            "warehouse_id": 1,
            "quantity": stock + 1000,
            "action": "remove",
            "reason": "sale",
        },
        headers=cabecera(token_admin),
    )

    assert respuesta.status_code == 409
    assert respuesta.json()["code"] == "stock_insuficiente"


def test_inventario_requiere_admin(http: TestClient, token_cliente: str) -> None:
    """Error: un cliente no puede consultar el inventario (403)."""
    respuesta = http.get(f"{API}/inventario/stock", headers=cabecera(token_cliente))

    assert respuesta.status_code == 403
