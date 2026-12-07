"""Pruebas del router de carrito.

Cubre el hallazgo H3 de la auditoría: la columna `items` del carrito regresa
como JSON serializado y el backend debe materializarla antes de validar.
"""

from __future__ import annotations

from fastapi.testclient import TestClient

from tests.conftest import API, cabecera


def test_agregar_item_al_carrito(http: TestClient, token_cliente: str) -> None:
    """Camino feliz: agregar un producto devuelve el carrito con sus líneas."""
    respuesta = http.post(
        f"{API}/carrito/items",
        json={"product_id": 1, "quantity": 2},
        headers=cabecera(token_cliente),
    )

    assert respuesta.status_code == 201, respuesta.text
    cuerpo = respuesta.json()
    assert isinstance(cuerpo["items"], list)
    assert cuerpo["items"], "el carrito debería tener al menos una línea"


def test_consultar_carrito(http: TestClient, token_cliente: str) -> None:
    """Camino feliz: el carrito del cliente responde 200 con `items` como lista."""
    respuesta = http.get(f"{API}/carrito", headers=cabecera(token_cliente))

    assert respuesta.status_code == 200, respuesta.text
    assert isinstance(respuesta.json()["items"], list)


def test_carrito_vacio_no_cobra_envio(http: TestClient, token_cliente: str) -> None:
    """Con el carrito vacío el envío y el total son ₡0."""
    cuerpo = http.get(f"{API}/carrito", headers=cabecera(token_cliente)).json()

    assert cuerpo["items"] == []
    assert cuerpo["subtotal"] == 0
    assert cuerpo["shipping_cost"] == 0
    assert cuerpo["total"] == 0


def test_carrito_cobra_el_8_por_ciento_del_subtotal(
    http: TestClient, token_cliente: str
) -> None:
    """El envío del carrito es el 8 % del subtotal bruto (regla de la base de datos)."""
    http.post(
        f"{API}/carrito/items",
        json={"product_id": 1, "quantity": 2},
        headers=cabecera(token_cliente),
    )

    cuerpo = http.get(f"{API}/carrito", headers=cabecera(token_cliente)).json()

    assert cuerpo["subtotal"] > 0
    assert cuerpo["shipping_cost"] == round(cuerpo["subtotal"] * 0.08)
    assert cuerpo["total"] == (
        cuerpo["subtotal"] - cuerpo["discount_amount"] + cuerpo["shipping_cost"]
    )


def test_el_cupon_no_cambia_el_envio(http: TestClient, token_cliente: str) -> None:
    """El cupón reduce el total, pero la base del envío sigue siendo el subtotal.

    Se usa un producto sin promoción de categoría (el cupón solo aplica a las
    líneas que no tienen promoción de categoría).
    """
    http.post(
        f"{API}/carrito/items",
        json={"product_id": 4, "quantity": 1},
        headers=cabecera(token_cliente),
    )
    antes = http.get(f"{API}/carrito", headers=cabecera(token_cliente)).json()

    http.post(
        f"{API}/carrito/cupon",
        json="BIENVENIDA10",
        headers=cabecera(token_cliente),
    )
    despues = http.get(f"{API}/carrito", headers=cabecera(token_cliente)).json()

    assert despues["discount_amount"] > antes["discount_amount"]
    assert despues["shipping_cost"] == antes["shipping_cost"]
    assert despues["shipping_cost"] == round(despues["subtotal"] * 0.08)


def test_aplicar_cupon_inexistente(http: TestClient, token_cliente: str) -> None:
    """Error: un cupón inexistente responde 400 (código 50013 → CouponInvalido)."""
    respuesta = http.post(
        f"{API}/carrito/cupon",
        json="NOEXISTE",
        headers=cabecera(token_cliente),
    )

    assert respuesta.status_code == 400
    assert respuesta.json()["code"] == "cupon_invalido"


def test_aplicar_cupon_vigente(http: TestClient, token_cliente: str) -> None:
    """Camino feliz: aplicar un cupón vigente deja el código en el carrito."""
    http.post(
        f"{API}/carrito/items",
        json={"product_id": 1, "quantity": 1},
        headers=cabecera(token_cliente),
    )

    respuesta = http.post(
        f"{API}/carrito/cupon",
        json="BIENVENIDA10",
        headers=cabecera(token_cliente),
    )

    assert respuesta.status_code == 200, respuesta.text
    cuerpo = respuesta.json()
    assert cuerpo["coupon_code"] == "BIENVENIDA10"
    assert cuerpo["discount_amount"] > 0


def test_quitar_cupon(http: TestClient, token_cliente: str) -> None:
    """Camino feliz: quitar el cupón elimina solo el descuento del cupón.

    El producto actual puede conservar su descuento propio o el de una
    promoción de categoría; por eso se compara contra el carrito anterior y
    no contra un cero absoluto.
    """
    http.post(
        f"{API}/carrito/items",
        json={"product_id": 1, "quantity": 1},
        headers=cabecera(token_cliente),
    )
    antes = http.get(f"{API}/carrito", headers=cabecera(token_cliente)).json()
    http.post(
        f"{API}/carrito/cupon",
        json="BIENVENIDA10",
        headers=cabecera(token_cliente),
    )

    respuesta = http.delete(f"{API}/carrito/cupon", headers=cabecera(token_cliente))

    assert respuesta.status_code == 200, respuesta.text
    cuerpo = respuesta.json()
    assert cuerpo["coupon_code"] is None
    assert cuerpo["discount_amount"] == antes["discount_amount"]


def test_agregar_item_con_cantidad_cero(http: TestClient, token_cliente: str) -> None:
    """Error: una cantidad no positiva se rechaza en el schema con 422."""
    respuesta = http.post(
        f"{API}/carrito/items",
        json={"product_id": 1, "quantity": 0},
        headers=cabecera(token_cliente),
    )

    assert respuesta.status_code == 422
