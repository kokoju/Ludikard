"""Pruebas del router de devoluciones.

Datos de la semilla que usa la suite:
- pedido 2: del cliente 3 (`cliente02@correo.cr`), estado `delivered`, con
  las líneas producto 14 (1 unidad, ₡23 000) y producto 21 (2 unidades,
  ₡30 000);
- pedido 3: del cliente 4 (`cliente03@correo.cr`), estado `shipped` (no
  admite devoluciones);
- pedido 1: del cliente 2 (`cliente01@correo.cr`), no es del cliente 3.

El reintegro de existencias se comprueba contra `dbo.stock` y los
movimientos `add`/`return` de `dbo.audit_inventory`.
"""

from __future__ import annotations

import pyodbc
from fastapi.testclient import TestClient

from app.database.session import call_procedure
from tests.conftest import API, cabecera

PASSWORD = "Ludikard2026!"
CLIENTE_DUENIO = "cliente02@correo.cr"
CLIENTE_OTRO = "cliente03@correo.cr"
CLIENTE_AJENO = "cliente01@correo.cr"

PEDIDO_ENTREGADO = 2
PEDIDO_EN_TRANSITO = 3
PEDIDO_AJENO = 1

PRODUCTO = 14
PRODUCTO_SEGUNDO = 21
PRODUCTO_NO_COMPRADO = 3

PRECIO_UNITARIO = 23000
MONTO_LINEA = 20700
STOCK_INICIAL = 40


def _token(http: TestClient, email: str) -> str:
    """Inicia sesión y devuelve el token de acceso."""
    respuesta = http.post(
        f"{API}/usuarios/login", json={"email": email, "password": PASSWORD}
    )
    assert respuesta.status_code == 200, respuesta.text
    return respuesta.json()["access_token"]


def _stock(conexion: pyodbc.Connection, producto_id: int) -> int:
    """Existencias del producto en la bodega central."""
    resultado = call_procedure(
        conexion,
        "sp_inventario_obtener_stock",
        {"producto_id": producto_id, "bodega_id": 1},
    )
    assert resultado.filas
    return int(resultado.filas[0]["quantity"])


def _reintegros(conexion: pyodbc.Connection, pedido_id: int) -> int:
    """Movimientos `add`/`return` del pedido (reintegros de inventario)."""
    resultado = call_procedure(
        conexion,
        "sp_inventario_listar_movimientos",
        {"pedido_id": pedido_id, "limit": 500},
    )
    return sum(
        1
        for movimiento in resultado.filas
        if movimiento["action"] == "add" and movimiento["reason"] == "return"
    )


def _solicitar(http: TestClient, token: str, **cuerpo) -> dict:
    """Solicita una devolución y devuelve el cuerpo de la respuesta."""
    respuesta = http.post(
        f"{API}/devoluciones", json=cuerpo, headers=cabecera(token)
    )
    assert respuesta.status_code == 201, respuesta.text
    return respuesta.json()


def test_solicitar_devolucion(http: TestClient) -> None:
    """Camino feliz: el cliente pide la devolución de una línea de su pedido."""
    token = _token(http, CLIENTE_DUENIO)

    cuerpo = _solicitar(
        http,
        token,
        order_id=PEDIDO_ENTREGADO,
        reason="El producto llegó dañado",
        detail=[{"product_id": PRODUCTO, "quantity": 1}],
    )

    assert cuerpo["order_id"] == PEDIDO_ENTREGADO
    assert cuerpo["user_id"] == 3
    assert cuerpo["status"] == "solicitada"
    assert cuerpo["total_amount"] == MONTO_LINEA
    assert cuerpo["resolved_at"] is None
    assert len(cuerpo["detail"]) == 1
    linea = cuerpo["detail"][0]
    assert linea["product_id"] == PRODUCTO
    assert linea["quantity"] == 1
    assert linea["unit_price"] == PRECIO_UNITARIO
    assert linea["amount"] == MONTO_LINEA


def test_solicitar_devolucion_de_varias_lineas(http: TestClient) -> None:
    """Camino feliz: se pueden devolver varias líneas del mismo pedido."""
    token = _token(http, CLIENTE_DUENIO)

    cuerpo = _solicitar(
        http,
        token,
        order_id=PEDIDO_ENTREGADO,
        reason="Devuelvo el pedido completo",
        detail=[
            {"product_id": PRODUCTO, "quantity": 1},
            {"product_id": PRODUCTO_SEGUNDO, "quantity": 2},
        ],
    )

    assert cuerpo["status"] == "solicitada"
    assert len(cuerpo["detail"]) == 2
    assert cuerpo["total_amount"] == MONTO_LINEA + 51000


def test_listar_mis_devoluciones(http: TestClient) -> None:
    """Camino feliz: el cliente lista sus devoluciones."""
    token = _token(http, CLIENTE_DUENIO)

    respuesta = http.get(f"{API}/devoluciones", headers=cabecera(token))

    assert respuesta.status_code == 200, respuesta.text
    assert isinstance(respuesta.json(), list)


def test_consultar_mi_devolucion(http: TestClient) -> None:
    """Camino feliz: el cliente consulta la devolución que acaba de crear."""
    token = _token(http, CLIENTE_DUENIO)
    creada = _solicitar(
        http,
        token,
        order_id=PEDIDO_ENTREGADO,
        reason="Consulta de mi devolución",
        detail=[{"product_id": PRODUCTO, "quantity": 1}],
    )

    respuesta = http.get(
        f"{API}/devoluciones/{creada['id']}", headers=cabecera(token)
    )

    assert respuesta.status_code == 200, respuesta.text
    assert respuesta.json()["id"] == creada["id"]


def test_consultar_devolucion_ajena_responde_404(http: TestClient) -> None:
    """Error: un cliente no ve las devoluciones de otro (404)."""
    token_duenio = _token(http, CLIENTE_DUENIO)
    creada = _solicitar(
        http,
        token_duenio,
        order_id=PEDIDO_ENTREGADO,
        reason="No es del otro cliente",
        detail=[{"product_id": PRODUCTO, "quantity": 1}],
    )
    token_ajeno = _token(http, CLIENTE_AJENO)

    respuesta = http.get(
        f"{API}/devoluciones/{creada['id']}", headers=cabecera(token_ajeno)
    )

    assert respuesta.status_code == 404
    assert respuesta.json()["code"] == "no_encontrado"


def test_listar_devoluciones_admin_exige_admin(
    http: TestClient, token_cliente: str
) -> None:
    """Error: un cliente no lista todas las devoluciones (403)."""
    respuesta = http.get(f"{API}/devoluciones/admin/listar", headers=cabecera(token_cliente))

    assert respuesta.status_code == 403
    assert respuesta.json()["code"] == "permisos_insuficientes"


def test_listar_devoluciones_como_admin(http: TestClient, token_admin: str) -> None:
    """Camino feliz: el administrador lista todas las devoluciones."""
    token_duenio = _token(http, CLIENTE_DUENIO)
    _solicitar(
        http,
        token_duenio,
        order_id=PEDIDO_ENTREGADO,
        reason="Listado administrativo",
        detail=[{"product_id": PRODUCTO, "quantity": 1}],
    )

    respuesta = http.get(f"{API}/devoluciones/admin/listar", headers=cabecera(token_admin))

    assert respuesta.status_code == 200, respuesta.text
    assert isinstance(respuesta.json(), list)


def test_solicitar_devolucion_con_cantidad_excedida(http: TestClient) -> None:
    """Error: devolver más de lo comprado responde 409 (código 50036)."""
    token = _token(http, CLIENTE_DUENIO)

    respuesta = http.post(
        f"{API}/devoluciones",
        json={
            "order_id": PEDIDO_ENTREGADO,
            "reason": "Quiero devolver de más",
            "detail": [{"product_id": PRODUCTO, "quantity": 5}],
        },
        headers=cabecera(token),
    )

    assert respuesta.status_code == 409
    assert respuesta.json()["code"] == "devolucion_cantidad_invalida"


def test_solicitar_devolucion_de_producto_no_comprado(http: TestClient) -> None:
    """Error: un producto que no está en el pedido responde 422 (50035)."""
    token = _token(http, CLIENTE_DUENIO)

    respuesta = http.post(
        f"{API}/devoluciones",
        json={
            "order_id": PEDIDO_ENTREGADO,
            "reason": "Producto que no compré",
            "detail": [{"product_id": PRODUCTO_NO_COMPRADO, "quantity": 1}],
        },
        headers=cabecera(token),
    )

    assert respuesta.status_code == 422
    assert respuesta.json()["code"] == "devolucion_linea_invalida"


def test_solicitar_devolucion_de_pedido_no_entregado(http: TestClient) -> None:
    """Error: un pedido en tránsito no admite devoluciones (50034 → 409)."""
    token = _token(http, CLIENTE_OTRO)

    respuesta = http.post(
        f"{API}/devoluciones",
        json={
            "order_id": PEDIDO_EN_TRANSITO,
            "reason": "Aún no me lo entregan",
            "detail": [{"product_id": 17, "quantity": 1}],
        },
        headers=cabecera(token),
    )

    assert respuesta.status_code == 409
    assert respuesta.json()["code"] == "devolucion_invalida"


def test_solicitar_devolucion_de_pedido_ajeno(http: TestClient) -> None:
    """Error: devolver el pedido de otro cliente responde 403 (50027)."""
    token = _token(http, CLIENTE_DUENIO)

    respuesta = http.post(
        f"{API}/devoluciones",
        json={
            "order_id": PEDIDO_AJENO,
            "reason": "Pedido de otro cliente",
            "detail": [{"product_id": 11, "quantity": 1}],
        },
        headers=cabecera(token),
    )

    assert respuesta.status_code == 403
    assert respuesta.json()["code"] == "permisos_insuficientes"


def test_aprobar_devolucion_reintegra_una_sola_vez(
    http: TestClient, token_admin: str, conexion: pyodbc.Connection
) -> None:
    """El administrador aprueba y el inventario vuelve **una sola vez**."""
    token = _token(http, CLIENTE_DUENIO)
    creada = _solicitar(
        http,
        token,
        order_id=PEDIDO_ENTREGADO,
        reason="Producto defectuoso",
        detail=[{"product_id": PRODUCTO, "quantity": 1}],
    )
    antes = _stock(conexion, PRODUCTO)

    respuesta = http.put(
        f"{API}/devoluciones/admin/{creada['id']}/resolver",
        json={"status": "aprobada"},
        headers=cabecera(token_admin),
    )

    assert respuesta.status_code == 200, respuesta.text
    cuerpo = respuesta.json()
    assert cuerpo["status"] == "aprobada"
    assert cuerpo["resolved_by"] == 1
    assert cuerpo["resolved_at"] is not None

    assert _stock(conexion, PRODUCTO) == antes + 1
    assert _reintegros(conexion, PEDIDO_ENTREGADO) == 1


def test_resolver_dos_veces_responde_409(
    http: TestClient, token_admin: str, conexion: pyodbc.Connection
) -> None:
    """Error: resolver una devolución ya resuelta responde 409 (50037)."""
    token = _token(http, CLIENTE_DUENIO)
    creada = _solicitar(
        http,
        token,
        order_id=PEDIDO_ENTREGADO,
        reason="Doble resolución",
        detail=[{"product_id": PRODUCTO, "quantity": 1}],
    )
    antes = _stock(conexion, PRODUCTO)

    primera = http.put(
        f"{API}/devoluciones/admin/{creada['id']}/resolver",
        json={"status": "aprobada"},
        headers=cabecera(token_admin),
    )
    assert primera.status_code == 200, primera.text

    segunda = http.put(
        f"{API}/devoluciones/admin/{creada['id']}/resolver",
        json={"status": "aprobada"},
        headers=cabecera(token_admin),
    )

    assert segunda.status_code == 409
    assert segunda.json()["code"] == "devolucion_ya_resuelta"


def test_rechazar_devolucion_no_mueve_el_stock(
    http: TestClient, token_admin: str, conexion: pyodbc.Connection
) -> None:
    """Rechazar una devolución no reintegra existencias."""
    token = _token(http, CLIENTE_DUENIO)
    creada = _solicitar(
        http,
        token,
        order_id=PEDIDO_ENTREGADO,
        reason="Motivo insuficiente",
        detail=[{"product_id": PRODUCTO, "quantity": 1}],
    )
    antes = _stock(conexion, PRODUCTO)

    respuesta = http.put(
        f"{API}/devoluciones/admin/{creada['id']}/resolver",
        json={"status": "rechazada"},
        headers=cabecera(token_admin),
    )

    assert respuesta.status_code == 200, respuesta.text
    assert respuesta.json()["status"] == "rechazada"
    assert _stock(conexion, PRODUCTO) == antes
    assert _reintegros(conexion, PEDIDO_ENTREGADO) == 0


def test_resolver_devolucion_exige_admin(
    http: TestClient, token_cliente: str
) -> None:
    """Error: un cliente no resuelve devoluciones (403)."""
    token = _token(http, CLIENTE_DUENIO)
    creada = _solicitar(
        http,
        token,
        order_id=PEDIDO_ENTREGADO,
        reason="Quiero aprobarla yo mismo",
        detail=[{"product_id": PRODUCTO, "quantity": 1}],
    )

    respuesta = http.put(
        f"{API}/devoluciones/admin/{creada['id']}/resolver",
        json={"status": "aprobada"},
        headers=cabecera(token),
    )

    assert respuesta.status_code == 403
    assert respuesta.json()["code"] == "permisos_insuficientes"
