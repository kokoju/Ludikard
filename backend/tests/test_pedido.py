"""Pruebas del router de pedidos.

Cubre el hallazgo H3 de la auditoría: las columnas `details`, `shipping`,
`payment` y `status_history` del detalle regresan como JSON serializado, y el
hallazgo H5: los estados `shipped` y `delivered` de la base deben poder fijarse
por la API.
"""

from __future__ import annotations

import pyodbc
from fastapi.testclient import TestClient

from tests.conftest import API, cabecera


def test_detalle_pedido(http: TestClient, token_admin: str) -> None:
    """Camino feliz: el detalle devuelve líneas, envío, pago e historial."""
    respuesta = http.get(f"{API}/pedidos/1", headers=cabecera(token_admin))

    assert respuesta.status_code == 200, respuesta.text
    cuerpo = respuesta.json()
    assert cuerpo["id"] == 1
    assert isinstance(cuerpo["details"], list)
    assert cuerpo["details"], "el pedido 1 debería tener al menos una línea"
    assert isinstance(cuerpo["status_history"], list)
    assert cuerpo["shipping"] is None or isinstance(cuerpo["shipping"], dict)
    assert cuerpo["payment"] is None or isinstance(cuerpo["payment"], dict)


def test_historial_pedidos(http: TestClient, token_cliente: str) -> None:
    """Camino feliz: el historial del cliente responde 200."""
    respuesta = http.get(f"{API}/pedidos", headers=cabecera(token_cliente))

    assert respuesta.status_code == 200, respuesta.text
    assert isinstance(respuesta.json(), list)


def test_pdf_pedido(http: TestClient, token_admin: str) -> None:
    """Camino feliz: el PDF se genera desde el mismo dict ya materializado."""
    respuesta = http.get(f"{API}/pedidos/1/pdf", headers=cabecera(token_admin))

    assert respuesta.status_code == 200, respuesta.text
    assert respuesta.headers["content-type"].startswith("application/pdf")
    assert respuesta.content.startswith(b"%PDF")


def test_obtener_pedido_inexistente(http: TestClient, token_admin: str) -> None:
    """Error: un pedido que no existe responde 404 (código 50007)."""
    respuesta = http.get(f"{API}/pedidos/999999", headers=cabecera(token_admin))

    assert respuesta.status_code == 404
    assert respuesta.json()["code"] == "no_encontrado"


def test_cambiar_estado_transicion_invalida(
    http: TestClient, token_admin: str
) -> None:
    """Error: una transición no permitida responde 409 (código 50003)."""
    respuesta = http.put(
        f"{API}/pedidos/1/estado",
        json={"status": "processing"},
        headers=cabecera(token_admin),
    )

    assert respuesta.status_code == 409
    assert respuesta.json()["code"] == "transicion_invalida"


def test_cambiar_estado_a_shipped(http: TestClient, token_admin: str) -> None:
    """Camino feliz: `shipped` es un estado válido de la base y ya es aceptable.

    El pedido 4 está en `processing`, así que la transición `processing →
    shipped` está permitida por `dbo.order_status_transitions`.
    """
    respuesta = http.put(
        f"{API}/pedidos/4/estado",
        json={"status": "shipped"},
        headers=cabecera(token_admin),
    )

    assert respuesta.status_code == 200, respuesta.text
    assert respuesta.json()["status"] == "shipped"


def test_devolucion_reintegra_el_stock(
    http: TestClient, token_admin: str, conexion: pyodbc.Connection
) -> None:
    """Camino feliz: la devolución reintegra existencias y deja rastro.

    Es la corrección del hallazgo H8, resuelta en la migración V9.
    """
    cursor = conexion.cursor()
    cursor.execute(
        "SELECT quantity FROM dbo.stock WHERE product_id = 11 AND warehouse_id = 1"
    )
    stock_inicial = cursor.fetchone()[0]

    respuesta = http.put(
        f"{API}/pedidos/1/estado",
        json={"status": "refunded"},
        headers=cabecera(token_admin),
    )
    assert respuesta.status_code == 200, respuesta.text
    assert respuesta.json()["status"] == "refunded"

    cursor.execute(
        "SELECT quantity FROM dbo.stock WHERE product_id = 11 AND warehouse_id = 1"
    )
    stock_final = cursor.fetchone()[0]
    assert stock_final == stock_inicial + 3

    cursor.execute(
        "SELECT action, reason FROM dbo.audit_inventory "
        "WHERE order_id = 1 AND product_id = 11 AND action = 'add' AND reason = 'return'"
    )
    assert cursor.fetchone() is not None, "debe quedar el movimiento de devolución"


def test_cambiar_estado_rechaza_estado_desconocido(
    http: TestClient, token_admin: str
) -> None:
    """Error: un estado fuera del enum de la base se rechaza con 422."""
    respuesta = http.put(
        f"{API}/pedidos/1/estado",
        json={"status": "inventado"},
        headers=cabecera(token_admin),
    )

    assert respuesta.status_code == 422
