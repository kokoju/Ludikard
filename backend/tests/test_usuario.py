"""Pruebas del router de usuarios y autenticación.

Cubre el hallazgo H1 de la auditoría: el hash vive en la columna
`password_hash` y el servicio debe leerla con ese nombre.
"""

from __future__ import annotations

import uuid

import pytest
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


def test_registro_crea_usuario_cliente(http: TestClient) -> None:
    """Camino feliz: el registro crea el usuario y permite iniciar sesión."""
    sufijo = uuid.uuid4().hex[:8]
    correo = f"registro_{sufijo}@correo.cr"

    respuesta = http.post(
        f"{API}/usuarios/registro",
        json={
            "username": f"registro_{sufijo}",
            "first_name": "Persona",
            "last_name": "Registrada",
            "email": correo,
            "phone_number": "+50688888888",
            "password": "ClaveNueva2026!",
        },
    )

    assert respuesta.status_code == 201, respuesta.text
    cuerpo = respuesta.json()
    assert cuerpo["email"] == correo
    assert cuerpo["role"] == "client"
    assert cuerpo["is_active"] is True
    assert "password_hash" not in cuerpo

    # Con las credenciales recién creadas se puede iniciar sesión.
    inicio = http.post(
        f"{API}/usuarios/login",
        json={"email": correo, "password": "ClaveNueva2026!"},
    )
    assert inicio.status_code == 200, inicio.text
    assert inicio.json()["usuario"]["email"] == correo


def test_registro_rechaza_role(http: TestClient) -> None:
    """El registro público no admite `role`: responde 422 y no crea la cuenta."""
    sufijo = uuid.uuid4().hex[:8]
    correo = f"escalada_{sufijo}@correo.cr"

    respuesta = http.post(
        f"{API}/usuarios/registro",
        json={
            "username": f"escalada_{sufijo}",
            "first_name": "Persona",
            "last_name": "Escalada",
            "email": correo,
            "password": "ClaveNueva2026!",
            "role": "admin",
        },
    )

    assert respuesta.status_code == 422, respuesta.text
    cuerpo = respuesta.json()
    assert cuerpo["code"] == "validacion"
    assert any("role" in error["campo"] for error in cuerpo["errors"])

    # La cuenta no se creó: el correo sigue libre.
    inicio = http.post(
        f"{API}/usuarios/login",
        json={"email": correo, "password": "ClaveNueva2026!"},
    )
    assert inicio.status_code == 401


def test_cambiar_rol_recibe_cuerpo_json_plano(
    http: TestClient, token_admin: str
) -> None:
    """El rol se manda como JSON plano (`"admin"`), no como `{"role": …}`."""
    sufijo = uuid.uuid4().hex[:8]
    registro = http.post(
        f"{API}/usuarios/registro",
        json={
            "username": f"promocion_{sufijo}",
            "first_name": "Persona",
            "last_name": "Promovida",
            "email": f"promocion_{sufijo}@correo.cr",
            "password": "ClaveNueva2026!",
        },
    )
    assert registro.status_code == 201, registro.text
    usuario_id = registro.json()["id"]
    assert registro.json()["role"] == "client"

    respuesta = http.put(
        f"{API}/usuarios/{usuario_id}/rol",
        json="admin",
        headers=cabecera(token_admin),
    )

    assert respuesta.status_code == 200, respuesta.text
    assert respuesta.json()["role"] == "admin"
    assert respuesta.json()["id"] == usuario_id


def test_cambiar_rol_rechaza_cuerpo_objeto(
    http: TestClient, token_admin: str
) -> None:
    """Error: `{"role": "admin"}` no es el cuerpo válido: responde 422."""
    sufijo = uuid.uuid4().hex[:8]
    registro = http.post(
        f"{API}/usuarios/registro",
        json={
            "username": f"objeto_{sufijo}",
            "first_name": "Persona",
            "last_name": "Objeto",
            "email": f"objeto_{sufijo}@correo.cr",
            "password": "ClaveNueva2026!",
        },
    )
    assert registro.status_code == 201, registro.text
    usuario_id = registro.json()["id"]

    respuesta = http.put(
        f"{API}/usuarios/{usuario_id}/rol",
        json={"role": "admin"},
        headers=cabecera(token_admin),
    )

    assert respuesta.status_code == 422, respuesta.text
    assert respuesta.json()["code"] == "validacion"


def test_cambiar_rol_exige_admin(http: TestClient, token_cliente: str) -> None:
    """Error: un cliente no puede cambiar roles (403)."""
    respuesta = http.put(
        f"{API}/usuarios/2/rol",
        json="admin",
        headers=cabecera(token_cliente),
    )

    assert respuesta.status_code == 403
    assert respuesta.json()["code"] == "permisos_insuficientes"


def test_registro_rechaza_correo_duplicado(http: TestClient) -> None:
    """Error: un correo ya registrado responde 409 (código 50008)."""
    respuesta = http.post(
        f"{API}/usuarios/registro",
        json={
            "username": "repetido",
            "first_name": "Persona",
            "last_name": "Repetida",
            "email": ADMIN_EMAIL,
            "password": "ClaveNueva2026!",
        },
    )

    assert respuesta.status_code == 409
    assert respuesta.json()["code"] == "duplicado"


def test_actualizar_perfil(http: TestClient, token_cliente: str) -> None:
    """Camino feliz: el cliente actualiza su perfil y recibe la ficha nueva."""
    respuesta = http.put(
        f"{API}/usuarios/perfil",
        json={
            "first_name": "Luis",
            "last_name": "Sánchez Editado",
            "phone_number": "+50650000999",
        },
        headers=cabecera(token_cliente),
    )

    assert respuesta.status_code == 200, respuesta.text
    cuerpo = respuesta.json()
    assert cuerpo["first_name"] == "Luis"
    assert cuerpo["last_name"] == "Sánchez Editado"
    assert cuerpo["phone_number"] == "+50650000999"
    assert cuerpo["email"] == "cliente01@correo.cr"


def test_actualizar_perfil_rechaza_correo_ajeno(
    http: TestClient, token_cliente: str
) -> None:
    """Error: cambiar el correo a uno ya usado responde 409 (código 50008)."""
    respuesta = http.put(
        f"{API}/usuarios/perfil",
        json={"email": ADMIN_EMAIL},
        headers=cabecera(token_cliente),
    )

    assert respuesta.status_code == 409
    assert respuesta.json()["code"] == "duplicado"



@pytest.mark.parametrize("url", ["https://example.org/foto.svg", "https:///foto.png"])
def test_avatar_rechaza_url_invalida(http: TestClient, token_cliente: str, url: str) -> None:
    respuesta = http.put(f"{API}/usuarios/perfil", headers=cabecera(token_cliente), json={"avatar_url": url})
    assert respuesta.status_code == 422
    assert any(error["campo"] == "body.avatar_url" for error in respuesta.json()["errors"])


def test_avatar_por_url_se_puede_reemplazar(
    http: TestClient, token_cliente: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    urls = ["https://example.org/foto.JPG?firma=123", "https://example.org/otra.gif"]
    consultadas = []

    def tamano(url: str) -> int:
        consultadas.append(url)
        return 640

    monkeypatch.setattr("app.services.usuario_service.tamano_avatar", tamano)
    ruta = f"{API}/usuarios/perfil"
    headers = cabecera(token_cliente)
    for url in urls:
        respuesta = http.put(ruta, headers=headers, json={"avatar_url": url})
        assert respuesta.status_code == 200, respuesta.text
        assert respuesta.json()["avatar_url"] == url
        assert http.get(ruta, headers=headers).json()["avatar_url"] == url
    assert consultadas == urls


def test_login_perfil_e_historial_reflejan_el_avatar_activo(
    http: TestClient, token_cliente: str, token_admin: str, monkeypatch: pytest.MonkeyPatch,
) -> None:
    from tests.conftest import CLIENTE_EMAIL, CLIENTE_PASSWORD

    monkeypatch.setattr("app.services.usuario_service.tamano_avatar", lambda _: 0)
    perfil = f"{API}/usuarios/perfil"
    headers = cabecera(token_cliente)
    anterior = "https://images.example/primero.jpg"
    actual = "https://images.example/actual.png"
    for url in (anterior, actual):
        assert http.put(perfil, headers=headers, json={"avatar_url": url}).status_code == 200

    assert http.get(perfil, headers=headers).json()["avatar_url"] == actual
    login = http.post(f"{API}/usuarios/login", json={"email": CLIENTE_EMAIL, "password": CLIENTE_PASSWORD})
    assert login.json()["usuario"]["avatar_url"] == actual

    historial = http.get(perfil + "/avatares", headers=headers).json()
    assert [(a["avatar_url"], a["is_active"]) for a in historial] == [(actual, True), (anterior, False)]
    de_admin = http.get(perfil + "/avatares", headers=cabecera(token_admin)).json()
    assert all(a["avatar_url"] not in (anterior, actual) for a in de_admin)
    assert http.get(perfil + "/avatares").status_code == 401
