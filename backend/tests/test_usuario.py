"""Pruebas del router de usuarios y autenticación.

Cubre el hallazgo H1 de la auditoría: el hash vive en la columna
`password_hash` y el servicio debe leerla con ese nombre.
"""

from __future__ import annotations

from fastapi.testclient import TestClient

from tests.conftest import API, ADMIN_EMAIL, ADMIN_PASSWORD, cabecera


def test_login_devuelve_token(http: TestClient) -> None:
    """Camino feliz: credenciales correctas devuelven token y ficha."""
    respuesta = http.post(
        f"{API}/usuarios/login",
        json={"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD},
    )

    assert respuesta.status_code == 200, respuesta.text
    cuerpo = respuesta.json()
    assert cuerpo["token_type"] == "bearer"
    assert cuerpo["usuario"]["email"] == ADMIN_EMAIL
    assert "password_hash" not in cuerpo["usuario"]


def test_login_contrasena_incorrecta(http: TestClient) -> None:
    """Error: una contraseña incorrecta responde 401, no 500."""
    respuesta = http.post(
        f"{API}/usuarios/login",
        json={"email": ADMIN_EMAIL, "password": "contrasena-equivocada"},
    )

    assert respuesta.status_code == 401
    assert respuesta.json()["code"] == "credenciales_invalidas"


def test_login_correo_inexistente(http: TestClient) -> None:
    """Error: un correo que no existe responde 401."""
    respuesta = http.post(
        f"{API}/usuarios/login",
        json={"email": "nadie@correo.cr", "password": ADMIN_PASSWORD},
    )

    assert respuesta.status_code == 401


def test_cambiar_password_verifica_la_actual(http: TestClient, token_cliente: str) -> None:
    """Camino feliz: el cambio de contraseña valida la actual y la reemplaza."""
    respuesta = http.post(
        f"{API}/usuarios/perfil/password",
        json={
            "password_actual": "Ludikard2026!",
            "password_nuevo": "NuevaClave2026!",
        },
        headers=cabecera(token_cliente),
    )

    assert respuesta.status_code == 204, respuesta.text


def test_cambiar_password_actual_incorrecta(
    http: TestClient, token_cliente: str
) -> None:
    """Error: si la contraseña actual no es correcta responde 401."""
    respuesta = http.post(
        f"{API}/usuarios/perfil/password",
        json={
            "password_actual": "no-es-la-actual",
            "password_nuevo": "NuevaClave2026!",
        },
        headers=cabecera(token_cliente),
    )

    assert respuesta.status_code == 401
    assert respuesta.json()["code"] == "credenciales_invalidas"


def test_perfil_requiere_token(http: TestClient) -> None:
    """Error: sin token la API responde 401 antes de tocar la base."""
    respuesta = http.get(f"{API}/usuarios/perfil")

    assert respuesta.status_code == 401
