"""Pruebas del router de pedidos.

Cubre el hallazgo H3 de la auditoría: las columnas `details`, `shipping`,
`payment` y `status_history` del detalle regresan como JSON serializado, y el
hallazgo H5: los estados `shipped` y `delivered` de la base deben poder fijarse
por la API.
"""

from __future__ import annotations

import pyodbc
from fastapi.testclient import TestClient

from app.database.session import call_procedure
from tests.conftest import API, cabecera

# Datos de la semilla usados por el checkout.
# - producto 1: «Exploding Kittens», ₡15 000;
# - dirección 1: del cliente 2 (cliente01@correo.cr), Heredia/Heredia.
PRODUCTO_CHECKOUT = 1
PRECIO_CHECKOUT = 15_000
DIRECCION_CHECKOUT = 1
CANTIDAD_CHECKOUT = 2


def _stock(conexion: pyodbc.Connection, producto_id: int) -> int:
    """Existencias del producto en la bodega central."""
    resultado = call_procedure(
        conexion,
        "sp_inventario_obtener_stock",
        {"producto_id": producto_id, "bodega_id": 1},
    )
    assert resultado.filas
    return int(resultado.filas[0]["quantity"])


def _pedidos_de(conexion: pyodbc.Connection, usuario_id: int) -> int:
    """Cantidad de pedidos del cliente (para comprobar que no se creó ninguno)."""
    resultado = call_procedure(
        conexion,
        "sp_pedidos_historial_cliente",
        {"usuario_id": usuario_id, "limit": 500},
    )
    return len(resultado.filas)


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

    Es la corrección del hallazgo H8, resuelta en `03_procedimientos.sql`.
    """
    resultado = call_procedure(
        conexion,
        "sp_inventario_obtener_stock",
        {"producto_id": 11, "bodega_id": 1},
    )
    assert resultado.filas
    stock_inicial = int(resultado.filas[0]["quantity"])

    respuesta = http.put(
        f"{API}/pedidos/1/estado",
        json={"status": "refunded"},
        headers=cabecera(token_admin),
    )
    assert respuesta.status_code == 200, respuesta.text
    assert respuesta.json()["status"] == "refunded"

    resultado = call_procedure(
        conexion,
        "sp_inventario_obtener_stock",
        {"producto_id": 11, "bodega_id": 1},
    )
    assert resultado.filas
    stock_final = int(resultado.filas[0]["quantity"])
    assert stock_final == stock_inicial + 3

    movimientos = call_procedure(
        conexion,
        "sp_inventario_listar_movimientos",
        {"pedido_id": 1, "producto_id": 11, "limit": 500},
    ).filas
    assert any(
        movimiento["action"] == "add" and movimiento["reason"] == "return"
        for movimiento in movimientos
    ), "debe quedar el movimiento de devolución"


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


def test_confirmar_pedido_camino_feliz(
    http: TestClient, token_cliente: str, conexion: pyodbc.Connection
) -> None:
    """Camino feliz: el checkout crea el pedido, descuenta stock y vacía el carrito."""
    agregado = http.post(
        f"{API}/carrito/items",
        json={"product_id": PRODUCTO_CHECKOUT, "quantity": CANTIDAD_CHECKOUT},
        headers=cabecera(token_cliente),
    )
    assert agregado.status_code == 201, agregado.text
    stock_antes = _stock(conexion, PRODUCTO_CHECKOUT)

    respuesta = http.post(
        f"{API}/pedidos/confirmar",
        json={
            "address_id": DIRECCION_CHECKOUT,
            "method": "cash_on_delivery",
            "reference": "REF-TEST-CHECKOUT",
        },
        headers=cabecera(token_cliente),
    )

    assert respuesta.status_code == 201, respuesta.text
    cuerpo = respuesta.json()
    assert cuerpo["user_id"] == 2
    assert cuerpo["status"] == "confirmed"
    assert cuerpo["total_price"] > 0
    assert cuerpo["subtotal"] == PRECIO_CHECKOUT * CANTIDAD_CHECKOUT
    assert cuerpo["shipping_cost"] > 0

    # El detalle trae la línea confirmada con el precio histórico.
    assert len(cuerpo["details"]) == 1
    linea = cuerpo["details"][0]
    assert linea["product_id"] == PRODUCTO_CHECKOUT
    assert linea["quantity"] == CANTIDAD_CHECKOUT
    assert linea["price"] == PRECIO_CHECKOUT

    # El pago y el envío se crean dentro de la misma transacción.
    assert cuerpo["payment"] is not None
    assert cuerpo["payment"]["reference"] == "REF-TEST-CHECKOUT"
    assert cuerpo["payment"]["status"] == "approved"
    assert cuerpo["shipping"] is not None
    assert cuerpo["shipping"]["address_id"] == DIRECCION_CHECKOUT

    # El historial deja los dos estados del checkout.
    estados = [entrada["status"] for entrada in cuerpo["status_history"]]
    assert estados == ["pending", "confirmed"]

    # Las existencias bajan y el carrito queda vacío.
    assert _stock(conexion, PRODUCTO_CHECKOUT) == stock_antes - CANTIDAD_CHECKOUT
    carrito = http.get(f"{API}/carrito", headers=cabecera(token_cliente))
    assert carrito.status_code == 200, carrito.text
    assert carrito.json()["items"] == []


def test_confirmar_pedido_sin_stock(
    http: TestClient, token_cliente: str, conexion: pyodbc.Connection
) -> None:
    """Error: sin existencias suficientes el checkout responde 409 y no crea nada."""
    agregado = http.post(
        f"{API}/carrito/items",
        json={"product_id": PRODUCTO_CHECKOUT, "quantity": 999},
        headers=cabecera(token_cliente),
    )
    assert agregado.status_code == 201, agregado.text
    stock_antes = _stock(conexion, PRODUCTO_CHECKOUT)
    pedidos_antes = _pedidos_de(conexion, 2)

    respuesta = http.post(
        f"{API}/pedidos/confirmar",
        json={
            "address_id": DIRECCION_CHECKOUT,
            "method": "cash_on_delivery",
            "reference": "REF-TEST-SIN-STOCK",
        },
        headers=cabecera(token_cliente),
    )

    assert respuesta.status_code == 409, respuesta.text
    assert respuesta.json()["code"] == "stock_insuficiente"

    # Ni pedido, ni descuento de existencias: la transacción se revierte.
    assert _pedidos_de(conexion, 2) == pedidos_antes
    assert _stock(conexion, PRODUCTO_CHECKOUT) == stock_antes


def test_confirmar_pedido_con_carrito_vacio(
    http: TestClient, token_cliente: str
) -> None:
    """Error: confirmar sin líneas en el carrito responde 409 (código 50026)."""
    http.delete(f"{API}/carrito", headers=cabecera(token_cliente))

    respuesta = http.post(
        f"{API}/pedidos/confirmar",
        json={
            "address_id": DIRECCION_CHECKOUT,
            "method": "cash_on_delivery",
            "reference": "REF-TEST-VACIO",
        },
        headers=cabecera(token_cliente),
    )

    assert respuesta.status_code == 409, respuesta.text
    assert respuesta.json()["code"] == "carrito_vacio"

