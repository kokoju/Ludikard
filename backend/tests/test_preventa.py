"""Pruebas del router de preventas.

Los seis procedimientos `sp_preventas_*` ya existían en la base; lo que se
añadió fue el endpoint que los expone. Las reglas de contacto, lanzamiento y
duplicado las valida el procedimiento, no el backend.
"""

from __future__ import annotations

from fastapi.testclient import TestClient

from tests.conftest import API, cabecera

# Productos en estado `preventas` (no lanzados) según la semilla.
PRODUCTO_EN_PREVENTA = 28
PRODUCTO_LANZADO = 1


def test_listar_mis_preventas(http: TestClient, token_cliente_sin_preventa: str) -> None:
    """Camino feliz: el cliente sin preventas recibe una lista vacía."""
    respuesta = http.get(
        f"{API}/preventas/mias", headers=cabecera(token_cliente_sin_preventa)
    )

    assert respuesta.status_code == 200, respuesta.text
    assert respuesta.json() == []


def test_suscribir_preventa(http: TestClient, token_cliente_sin_preventa: str) -> None:
    """Camino feliz: suscribirse a la preventa de un producto no lanzado."""
    respuesta = http.post(
        f"{API}/preventas",
        json={
            "product_id": PRODUCTO_EN_PREVENTA,
            "canal_preferido": "correo",
            "correo": "cliente02@correo.cr",
        },
        headers=cabecera(token_cliente_sin_preventa),
    )

    assert respuesta.status_code == 201, respuesta.text
    cuerpo = respuesta.json()
    assert cuerpo["product_id"] == PRODUCTO_EN_PREVENTA
    assert cuerpo["estado"] == "pendiente"


def test_suscribir_preventa_duplicada(
    http: TestClient, token_cliente_sin_preventa: str
) -> None:
    """Error: suscribirse dos veces al mismo producto responde 409 (código 50008)."""
    primera = http.post(
        f"{API}/preventas",
        json={
            "product_id": PRODUCTO_EN_PREVENTA,
            "canal_preferido": "correo",
            "correo": "cliente02@correo.cr",
        },
        headers=cabecera(token_cliente_sin_preventa),
    )
    assert primera.status_code == 201, primera.text

    segunda = http.post(
        f"{API}/preventas",
        json={
            "product_id": PRODUCTO_EN_PREVENTA,
            "canal_preferido": "correo",
            "correo": "cliente02@correo.cr",
        },
        headers=cabecera(token_cliente_sin_preventa),
    )

    assert segunda.status_code == 409
    assert segunda.json()["code"] == "duplicado"


def test_suscribir_preventa_producto_lanzado(
    http: TestClient, token_cliente_sin_preventa: str
) -> None:
    """Error: un producto ya lanzado responde 409 (código 50029)."""
    respuesta = http.post(
        f"{API}/preventas",
        json={
            "product_id": PRODUCTO_LANZADO,
            "canal_preferido": "correo",
            "correo": "cliente02@correo.cr",
        },
        headers=cabecera(token_cliente_sin_preventa),
    )

    assert respuesta.status_code == 409
    assert respuesta.json()["code"] == "producto_no_lanzado"


def test_suscribir_preventa_contacto_invalido(
    http: TestClient, token_cliente_sin_preventa: str
) -> None:
    """Error: sin correo para el canal `correo` responde 422 (código 50030)."""
    respuesta = http.post(
        f"{API}/preventas",
        json={"product_id": PRODUCTO_EN_PREVENTA, "canal_preferido": "correo"},
        headers=cabecera(token_cliente_sin_preventa),
    )

    assert respuesta.status_code == 422
    assert respuesta.json()["code"] == "parametro_invalido"


def test_listar_preventas_de_producto(http: TestClient, token_admin: str) -> None:
    """Camino feliz: la administración lista las preventas de un producto."""
    respuesta = http.get(
        f"{API}/preventas/productos/{PRODUCTO_EN_PREVENTA}",
        headers=cabecera(token_admin),
    )

    assert respuesta.status_code == 200, respuesta.text
    assert isinstance(respuesta.json(), list)


def test_listar_preventas_pendientes(http: TestClient, token_admin: str) -> None:
    """Camino feliz: la administración lista las preventas pendientes."""
    respuesta = http.get(
        f"{API}/preventas/pendientes?limit=10", headers=cabecera(token_admin)
    )

    assert respuesta.status_code == 200, respuesta.text
    assert isinstance(respuesta.json(), list)


def test_listar_preventas_requiere_admin(
    http: TestClient, token_cliente_sin_preventa: str
) -> None:
    """Error: un cliente no puede listar las preventas de un producto (403)."""
    respuesta = http.get(
        f"{API}/preventas/productos/{PRODUCTO_EN_PREVENTA}",
        headers=cabecera(token_cliente_sin_preventa),
    )

    assert respuesta.status_code == 403


def test_notificar_preventa_inexistente(http: TestClient, token_admin: str) -> None:
    """Error: notificar una suscripción inexistente responde 404 (código 50007)."""
    respuesta = http.post(
        f"{API}/preventas/999999/notificar", headers=cabecera(token_admin)
    )

    assert respuesta.status_code == 404
    assert respuesta.json()["code"] == "no_encontrado"


def test_notificar_preventa_marca_el_estado(
    http: TestClient, token_admin: str, token_cliente_sin_preventa: str
) -> None:
    """Camino feliz: notificar deja la suscripción en estado `notificado`.

    La API solo **registra** la notificación: no envía correos ni SMS.
    """
    creada = http.post(
        f"{API}/preventas",
        json={
            "product_id": PRODUCTO_EN_PREVENTA,
            "canal_preferido": "correo",
            "correo": "cliente02@correo.cr",
        },
        headers=cabecera(token_cliente_sin_preventa),
    )
    assert creada.status_code == 201, creada.text
    suscripcion_id = creada.json()["id"]

    respuesta = http.post(
        f"{API}/preventas/{suscripcion_id}/notificar", headers=cabecera(token_admin)
    )

    assert respuesta.status_code == 204, respuesta.text
    listado = http.get(
        f"{API}/preventas/productos/{PRODUCTO_EN_PREVENTA}", headers=cabecera(token_admin)
    )
    assert listado.status_code == 200, listado.text
    suscripcion = next(
        item for item in listado.json() if item["id"] == suscripcion_id
    )
    assert suscripcion["estado"] == "notificado"
    assert suscripcion["fecha_notificacion"] is not None


def test_notificar_preventa_requiere_admin(
    http: TestClient, token_cliente_sin_preventa: str
) -> None:
    """Error: un cliente no puede marcar una preventa como notificada (403)."""
    creada = http.post(
        f"{API}/preventas",
        json={
            "product_id": PRODUCTO_EN_PREVENTA,
            "canal_preferido": "correo",
            "correo": "cliente02@correo.cr",
        },
        headers=cabecera(token_cliente_sin_preventa),
    )
    assert creada.status_code == 201, creada.text

    respuesta = http.post(
        f"{API}/preventas/{creada.json()['id']}/notificar",
        headers=cabecera(token_cliente_sin_preventa),
    )

    assert respuesta.status_code == 403

