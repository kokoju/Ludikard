"""Pruebas del router de marcas."""

from __future__ import annotations

from fastapi.testclient import TestClient


def test_listar_marcas(http: TestClient) -> None:
    """Camino feliz: el listado público de marcas responde 200."""
    respuesta = http.get("/api/v1/marcas")

    assert respuesta.status_code == 200, respuesta.text
    marcas = respuesta.json()
    assert isinstance(marcas, list)
    assert {"id", "name", "slug", "is_active"} <= set(marcas[0])


def test_obtener_marca_inexistente(http: TestClient) -> None:
    """Error: una marca que no existe responde 404 (código 50007)."""
    respuesta = http.get("/api/v1/marcas/999999")

    assert respuesta.status_code == 404
    assert respuesta.json()["code"] == "no_encontrado"
