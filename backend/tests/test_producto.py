"""Pruebas del router de productos.

Cubre el hallazgo H3 de la auditoría: las columnas `category_ids`,
`category_names` e `image_urls` regresan como JSON serializado y el backend
debe materializarlas antes de validar el schema.
"""

from __future__ import annotations

from fastapi.testclient import TestClient

from tests.conftest import API, cabecera


def test_listar_productos(http: TestClient) -> None:
    """Camino feliz: el catálogo responde 200 y las listas ya son listas."""
    respuesta = http.get(f"{API}/productos")

    assert respuesta.status_code == 200, respuesta.text
    productos = respuesta.json()
    assert isinstance(productos, list)
    producto = productos[0]
    assert isinstance(producto["category_ids"], list)
    assert isinstance(producto["category_names"], list)
    assert isinstance(producto["image_urls"], list)


def test_detalle_producto(http: TestClient) -> None:
    """Camino feliz: el detalle incluye disponibilidad y reseñas."""
    respuesta = http.get(f"{API}/productos/1")

    assert respuesta.status_code == 200, respuesta.text
    cuerpo = respuesta.json()
    assert cuerpo["id"] == 1
    assert "disponibilidad" in cuerpo
    assert isinstance(cuerpo["resenas"], list)


def test_obtener_producto_inexistente(http: TestClient) -> None:
    """Error: un producto que no existe responde 404."""
    respuesta = http.get(f"{API}/productos/999999")

    assert respuesta.status_code == 404
    assert respuesta.json()["code"] == "no_encontrado"


def test_actualizar_producto_rechaza_campo_no_soportado(
    http: TestClient, token_admin: str
) -> None:
    """Error: `category_ids` no lo acepta el SP, así que se rechaza con 422."""
    respuesta = http.put(
        f"{API}/productos/1",
        json={"category_ids": [1]},
        headers=cabecera(token_admin),
    )

    assert respuesta.status_code == 422
    assert respuesta.json()["code"] == "validacion"


def test_actualizar_producto_inexistente(http: TestClient, token_admin: str) -> None:
    """Error: actualizar un producto inexistente responde 404."""
    respuesta = http.put(
        f"{API}/productos/999999",
        json={"name": "No existe"},
        headers=cabecera(token_admin),
    )

    assert respuesta.status_code == 404
