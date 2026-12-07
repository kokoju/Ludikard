"""Pruebas del router de reportes.

Los reportes se implementan como vistas/procedimientos en la base (`06_reportes.sql`), así
que la prueba verifica que el backend los expone y traduce sus errores.
"""

from __future__ import annotations

from fastapi.testclient import TestClient

from tests.conftest import API, cabecera


def test_r1_top_clientes(http: TestClient, token_admin: str) -> None:
    """Camino feliz: el reporte R1 responde 200 con su lista."""
    respuesta = http.get(f"{API}/reportes/r1/top-clientes", headers=cabecera(token_admin))

    assert respuesta.status_code == 200, respuesta.text
    assert isinstance(respuesta.json(), list)


def test_r6_inventario_critico(http: TestClient, token_admin: str) -> None:
    """Camino feliz: el reporte R6 responde 200 con su lista."""
    respuesta = http.get(
        f"{API}/reportes/r6/inventario-critico", headers=cabecera(token_admin)
    )

    assert respuesta.status_code == 200, respuesta.text
    assert isinstance(respuesta.json(), list)


def test_r3_ventas_mensuales_marca(http: TestClient, token_admin: str) -> None:
    """Camino feliz: el reporte R3 con año explícito responde 200."""
    respuesta = http.get(
        f"{API}/reportes/r3/ventas-mensuales-marca?anio=2026",
        headers=cabecera(token_admin),
    )

    assert respuesta.status_code == 200, respuesta.text
    assert isinstance(respuesta.json(), list)


def test_reporte_requiere_admin(http: TestClient, token_cliente: str) -> None:
    """Error: un cliente no puede consultar los reportes (403)."""
    respuesta = http.get(f"{API}/reportes/r1/top-clientes", headers=cabecera(token_cliente))

    assert respuesta.status_code == 403


def test_reporte_requiere_anio(http: TestClient, token_admin: str) -> None:
    """Error: sin `anio` la validación de la ruta responde 422."""
    respuesta = http.get(
        f"{API}/reportes/r3/ventas-mensuales-marca", headers=cabecera(token_admin)
    )

    assert respuesta.status_code == 422


def test_anio_fuera_de_rango(http: TestClient, token_admin: str) -> None:
    """Error: un año fuera del rango permitido responde 422."""
    respuesta = http.get(
        f"{API}/reportes/r3/ventas-mensuales-marca?anio=1999",
        headers=cabecera(token_admin),
    )

    assert respuesta.status_code == 422
