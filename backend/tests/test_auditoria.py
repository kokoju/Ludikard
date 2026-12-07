"""Pruebas del router de auditoría (bitácora de cambios).

La bitácora la escriben los triggers y `sp_auditoria_registrar`; aquí se
comprueba que el administrador la pueda consultar con filtros y que un
cliente no tenga acceso.
"""

from __future__ import annotations

from fastapi.testclient import TestClient

from tests.conftest import API, cabecera


def test_listar_auditoria_como_admin(http: TestClient, token_admin: str) -> None:
    """Camino feliz: el administrador consulta la bitácora."""
    respuesta = http.get(f"{API}/auditoria", headers=cabecera(token_admin))

    assert respuesta.status_code == 200, respuesta.text
    assert isinstance(respuesta.json(), list)


def test_listar_auditoria_con_filtros(
    http: TestClient, token_admin: str
) -> None:
    """Camino feliz: los filtros de entidad, id y fechas se aplican en SQL."""
    respuesta = http.get(
        f"{API}/auditoria",
        params={
            "entidad": "reviews",
            "desde": "2020-01-01",
            "hasta": "2030-12-31",
            "offset": 0,
            "limit": 10,
        },
        headers=cabecera(token_admin),
    )

    assert respuesta.status_code == 200, respuesta.text
    for fila in respuesta.json():
        assert fila["entity_name"] == "reviews"


def test_listar_auditoria_exige_admin(
    http: TestClient, token_cliente: str
) -> None:
    """Error: un cliente no puede consultar la bitácora (403)."""
    respuesta = http.get(f"{API}/auditoria", headers=cabecera(token_cliente))

    assert respuesta.status_code == 403
    assert respuesta.json()["code"] == "permisos_insuficientes"


def test_listar_auditoria_sin_token(http: TestClient) -> None:
    """Error: sin token no hay auditoría (401)."""
    respuesta = http.get(f"{API}/auditoria")

    assert respuesta.status_code == 401


def test_listar_auditoria_con_limite_invalido(
    http: TestClient, token_admin: str
) -> None:
    """Error: el SP rechaza un límite fuera de 1..500 (50006 → 422)."""
    respuesta = http.get(
        f"{API}/auditoria", params={"limit": 0}, headers=cabecera(token_admin)
    )

    assert respuesta.status_code == 422
    assert respuesta.json()["code"] == "parametro_invalido"


def test_audita_edicion_y_baja_de_resena_propia(
    http: TestClient, token_admin: str, token_cliente: str, token_cliente_sin_preventa: str,
) -> None:
    cliente = cabecera(token_cliente)
    propias = http.get(f"{API}/resenas/mias", headers=cliente)
    assert propias.status_code == 200, propias.text
    original = propias.json()[0]
    ruta = f"{API}/resenas/{original['id']}"
    filtros = {"entidad": "reviews", "entidad_id": original["id"]}

    def eventos():
        r = http.get(f"{API}/auditoria", params=filtros, headers=cabecera(token_admin))
        assert r.status_code == 200, r.text
        return r.json()

    anteriores = eventos()
    intento = http.put(ruta, headers=cabecera(token_cliente_sin_preventa), json={"score": 2})
    assert intento.status_code in (403, 404), intento.text
    assert eventos() == anteriores

    score = 1 if original["score"] != 1 else 5
    texto = 'Comentario editado. ' * 20
    cambio = http.put(ruta, headers=cliente, json={"score": score, "content": texto})
    assert cambio.status_code == 200, cambio.text
    edicion = {e["field_name"]: e for e in eventos() if e["action"] == "editar_resena"}
    assert edicion["score"]["old_value"] == str(original["score"])
    assert edicion["score"]["new_value"] == str(score)
    assert edicion["content"]["old_value"] == original["content"]
    assert edicion["content"]["new_value"] == texto
    assert all(e["product_id"] == original["product_id"] and e["changed_by"] == original["user_id"]
               and e["changed_at"] for e in edicion.values())

    assert http.delete(ruta, headers=cliente).status_code == 204
    baja = next(e for e in eventos() if e["action"] == "eliminar_resena")
    assert (baja["field_name"], baja["old_value"], baja["new_value"]) == ("is_active", "1", "0")
    assert baja["product_id"] == original["product_id"] and baja["changed_by"] == original["user_id"]
