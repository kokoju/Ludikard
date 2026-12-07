"""Credenciales y revocación de acceso tras una suspensión."""
from fastapi.testclient import TestClient

from tests.conftest import API, CLIENTE_EMAIL, CLIENTE_PASSWORD, cabecera


SUSPENDIDO = "suspendido@correo.cr"
MENSAJE = {
    "code": "ACCOUNT_SUSPENDED",
    "message": "Tu cuenta está suspendida. Contacta a soporte si crees que es un error.",
}


def test_login_suspendido_verifica_credenciales_antes_del_estado(http: TestClient) -> None:
    ruta = f"{API}/usuarios/login"
    correcto = http.post(ruta, json={"email": SUSPENDIDO, "password": CLIENTE_PASSWORD})
    incorrecto = http.post(ruta, json={"email": SUSPENDIDO, "password": "incorrecto"})
    inexistente = http.post(ruta, json={"email": "inexistente@correo.cr", "password": "incorrecto"})
    assert correcto.status_code == 403
    assert correcto.json() == MENSAJE
    assert incorrecto.status_code == inexistente.status_code == 401
    assert incorrecto.json() == inexistente.json()
    assert http.post(ruta, json={"email": CLIENTE_EMAIL, "password": CLIENTE_PASSWORD}).status_code == 200


def test_una_suspension_revoca_el_acceso_con_un_token_vigente(
    http: TestClient, token_admin: str, token_cliente: str,
) -> None:
    headers = cabecera(token_cliente)
    ruta = f"{API}/usuarios/perfil"
    perfil = http.get(ruta, headers=headers)
    assert perfil.status_code == 200
    estado = http.put(f"{API}/usuarios/{perfil.json()['id']}/estado", headers=cabecera(token_admin), json={
        "is_active": False, "motivo": "Nota interna de la prueba",
    })
    assert estado.status_code == 200, estado.text
    assert "suspension_reason" not in estado.json()
    assert "suspended_by" not in estado.json()
    respuesta = http.get(ruta, headers=headers)
    assert respuesta.status_code == 403
    assert respuesta.json() == MENSAJE
