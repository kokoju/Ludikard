"""Pruebas del router de salud."""

from __future__ import annotations

from fastapi.testclient import TestClient


def test_health_devuelve_ok(http: TestClient) -> None:
    """Camino feliz: el health check responde sin tocar la base de datos."""
    respuesta = http.get("/health_router/health")

    assert respuesta.status_code == 200
    assert respuesta.json() == {"status": "ok", "service": "ludikard-backend"}


def test_health_ruta_inexistente(http: TestClient) -> None:
    """Error: una ruta del router que no existe responde 404."""
    respuesta = http.get("/health_router/no-existe")

    assert respuesta.status_code == 404
