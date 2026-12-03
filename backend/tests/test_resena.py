"""Pruebas del router de reseñas.

La regla «solo se puede reseñar un producto comprado» y la de «una reseña
por cliente y producto» las valida `sp_resenas_crear`; el backend traduce
sus códigos a HTTP 409.
"""

from __future__ import annotations

from fastapi.testclient import TestClient

from tests.conftest import API, cabecera

# El cliente `cliente02@correo.cr` (id = 3) compró el producto 14 en el
# pedido 2 y todavía no lo ha reseñado.
CLIENTE_CON_COMPRA = "cliente02@correo.cr"
PASSWORD = "Ludikard2026!"
PRODUCTO_COMPRADO = 14


def _token_cliente(http: TestClient) -> str:
    """Inicia sesión con el cliente que compró el producto de la prueba."""
    respuesta = http.post(
        f"{API}/usuarios/login",
        json={"email": CLIENTE_CON_COMPRA, "password": PASSWORD},
    )
    assert respuesta.status_code == 200, respuesta.text
    return respuesta.json()["access_token"]


def test_listar_resenas_de_producto(http: TestClient) -> None:
    """Camino feliz: las reseñas públicas de un producto responden 200."""
    respuesta = http.get(f"{API}/resenas/producto/{PRODUCTO_COMPRADO}")

    assert respuesta.status_code == 200, respuesta.text
    assert isinstance(respuesta.json(), list)


def test_crear_resena(http: TestClient) -> None:
    """Camino feliz: reseñar un producto comprado devuelve la ficha."""
    token = _token_cliente(http)

    respuesta = http.post(
        f"{API}/resenas",
        json={"product_id": PRODUCTO_COMPRADO, "score": 5, "content": "Excelente"},
        headers=cabecera(token),
    )

    assert respuesta.status_code == 201, respuesta.text
    cuerpo = respuesta.json()
    assert cuerpo["product_id"] == PRODUCTO_COMPRADO
    assert cuerpo["score"] == 5


def test_crear_resena_duplicada(http: TestClient) -> None:
    """Error: reseñar dos veces el mismo producto responde 409 (código 50019)."""
    token = _token_cliente(http)

    primera = http.post(
        f"{API}/resenas",
        json={"product_id": PRODUCTO_COMPRADO, "score": 5},
        headers=cabecera(token),
    )
    assert primera.status_code == 201, primera.text

    segunda = http.post(
        f"{API}/resenas",
        json={"product_id": PRODUCTO_COMPRADO, "score": 3},
        headers=cabecera(token),
    )

    assert segunda.status_code == 409
    assert segunda.json()["code"] == "duplicado"


def test_crear_resena_sin_compra(http: TestClient) -> None:
    """Error: reseñar un producto no comprado responde 409 (código 50020)."""
    token = _token_cliente(http)

    respuesta = http.post(
        f"{API}/resenas",
        json={"product_id": 3, "score": 4, "content": "No lo he comprado"},
        headers=cabecera(token),
    )

    assert respuesta.status_code == 409
    assert respuesta.json()["code"] == "resena_sin_compra"


def test_mis_resenas(http: TestClient, token_cliente: str) -> None:
    """Camino feliz: las reseñas propias del cliente responden 200."""
    respuesta = http.get(f"{API}/resenas/mias", headers=cabecera(token_cliente))

    assert respuesta.status_code == 200, respuesta.text
    assert isinstance(respuesta.json(), list)


def test_crear_resena_puntaje_invalido(http: TestClient, token_cliente: str) -> None:
    """Error: un puntaje fuera de 1..5 se rechaza en el schema con 422."""
    respuesta = http.post(
        f"{API}/resenas",
        json={"product_id": PRODUCTO_COMPRADO, "score": 9},
        headers=cabecera(token_cliente),
    )

    assert respuesta.status_code == 422
