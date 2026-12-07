"""Pruebas de la moderación de reseñas (administración).

`sp_AprobarResena` y `sp_Resenas_DescartarSpam` informan con un código de
negocio cuando la acción ya se aplicó; el backend lo traduce a HTTP 409.
"""

from __future__ import annotations

import pyodbc
import pytest
from fastapi.testclient import TestClient

from app.database.session import call_procedure
from tests.conftest import API, cabecera


@pytest.fixture()
def resena_id(conexion: pyodbc.Connection) -> int:
    """Id de una reseña sembrada y visible (aprobada)."""
    resultado = call_procedure(
        conexion,
        "sp_resenas_listar_todas",
        {"estado": "aprobada", "limit": 1},
    )
    assert resultado.filas, "La semilla debe tener reseñas"
    return int(resultado.filas[0]["id"])


def test_listar_resenas_para_moderacion(
    http: TestClient, token_admin: str
) -> None:
    """Camino feliz: el administrador lista todas las reseñas."""
    respuesta = http.get(f"{API}/resenas/admin/listar", headers=cabecera(token_admin))

    assert respuesta.status_code == 200, respuesta.text
    cuerpo = respuesta.json()
    assert isinstance(cuerpo, list)
    if cuerpo:
        assert {"id", "product_id", "product_name", "status", "is_active"} <= set(
            cuerpo[0]
        )


def test_listar_resenas_con_filtros(http: TestClient, token_admin: str) -> None:
    """Camino feliz: los filtros de estado, puntuación y producto se aplican."""
    respuesta = http.get(
        f"{API}/resenas/admin/listar",
        params={"estado": "aprobada", "puntuacion": 5, "limit": 5},
        headers=cabecera(token_admin),
    )

    assert respuesta.status_code == 200, respuesta.text
    for fila in respuesta.json():
        assert fila["status"] == "aprobada"
        assert fila["score"] == 5


def test_listar_resenas_exige_admin(
    http: TestClient, token_cliente: str
) -> None:
    """Error: un cliente no puede moderar reseñas (403)."""
    respuesta = http.get(f"{API}/resenas/admin/listar", headers=cabecera(token_cliente))

    assert respuesta.status_code == 403
    assert respuesta.json()["code"] == "permisos_insuficientes"


def test_descartar_y_aprobar_una_resena(
    http: TestClient, token_admin: str, resena_id: int
) -> None:
    """Camino feliz: descartar y volver a aprobar una reseña."""
    descartada = http.put(
        f"{API}/resenas/admin/{resena_id}/descartar", headers=cabecera(token_admin)
    )

    assert descartada.status_code == 200, descartada.text
    assert descartada.json()["status"] == "descartada"
    assert descartada.json()["is_active"] is False

    aprobada = http.put(
        f"{API}/resenas/admin/{resena_id}/aprobar", headers=cabecera(token_admin)
    )

    assert aprobada.status_code == 200, aprobada.text
    assert aprobada.json()["status"] == "aprobada"
    assert aprobada.json()["is_active"] is True


def test_descartar_dos_veces_responde_409(
    http: TestClient, token_admin: str, resena_id: int
) -> None:
    """Error: descartar una reseña ya descartada responde 409 (código 50033)."""
    primera = http.put(
        f"{API}/resenas/admin/{resena_id}/descartar", headers=cabecera(token_admin)
    )
    assert primera.status_code == 200, primera.text

    segunda = http.put(
        f"{API}/resenas/admin/{resena_id}/descartar", headers=cabecera(token_admin)
    )

    assert segunda.status_code == 409
    assert segunda.json()["code"] == "moderacion_invalida"


def test_aprobar_dos_veces_responde_409(
    http: TestClient, token_admin: str, resena_id: int
) -> None:
    """Error: aprobar una reseña ya aprobada responde 409 (código 50032)."""
    respuesta = http.put(
        f"{API}/resenas/admin/{resena_id}/aprobar", headers=cabecera(token_admin)
    )

    assert respuesta.status_code == 409
    assert respuesta.json()["code"] == "moderacion_invalida"


def test_aprobar_una_resena_inexistente_responde_404(
    http: TestClient, token_admin: str
) -> None:
    """Error: moderar una reseña inexistente responde 404 (código 50007)."""
    respuesta = http.put(
        f"{API}/resenas/admin/999999/aprobar", headers=cabecera(token_admin)
    )

    assert respuesta.status_code == 404
    assert respuesta.json()["code"] == "no_encontrado"


def test_moderar_una_resena_exige_admin(
    http: TestClient, token_cliente: str, resena_id: int
) -> None:
    """Error: un cliente no puede descartar una reseña (403)."""
    respuesta = http.put(
        f"{API}/resenas/admin/{resena_id}/descartar", headers=cabecera(token_cliente)
    )

    assert respuesta.status_code == 403
    assert respuesta.json()["code"] == "permisos_insuficientes"


def test_moderacion_queda_registrada_en_la_auditoria(
    http: TestClient, token_admin: str, resena_id: int
) -> None:
    """La moderación escribe un renglón en `dbo.audit_log`."""
    http.put(f"{API}/resenas/admin/{resena_id}/descartar", headers=cabecera(token_admin))

    respuesta = http.get(
        f"{API}/auditoria",
        params={"entidad": "reviews", "entidad_id": resena_id},
        headers=cabecera(token_admin),
    )

    assert respuesta.status_code == 200, respuesta.text
    renglones = respuesta.json()
    assert renglones, "La moderación debe quedar auditada"
    assert renglones[0]["field_name"] == "is_active"
    assert renglones[0]["new_value"] == "0"
