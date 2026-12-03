"""Pruebas del router de categorías."""

from __future__ import annotations

from fastapi.testclient import TestClient


def test_listar_categorias(http: TestClient) -> None:
    """Camino feliz: el listado público de categorías responde 200."""
    respuesta = http.get("/api/v1/categorias")

    assert respuesta.status_code == 200, respuesta.text
    categorias = respuesta.json()
    assert isinstance(categorias, list)
    assert {"id", "name", "is_active"} <= set(categorias[0])


def test_obtener_categoria_inexistente(http: TestClient) -> None:
    """Error: una categoría que no existe responde 404 (código 50007)."""
    respuesta = http.get("/api/v1/categorias/999999")

    assert respuesta.status_code == 404
    assert respuesta.json()["code"] == "no_encontrado"
