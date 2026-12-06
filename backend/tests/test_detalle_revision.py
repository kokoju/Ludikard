"""Contrato del detalle de producto y publicación de reseñas verificadas."""
import pytest
from fastapi.testclient import TestClient

from tests.conftest import API, CLIENTE_PASSWORD, cabecera


def encontrar_producto(http: TestClient, nombre: str) -> dict:
    respuesta = http.get(f"{API}/productos", params={"busqueda": nombre})
    return next(producto for producto in respuesta.json() if producto["name"] == nombre)


def test_detalle_lista_expansiones_del_juego_base(http: TestClient) -> None:
    catan = encontrar_producto(http, "Catan: El juego")
    expansion = encontrar_producto(http, "Catan: Ciudades y Colonias")
    base = http.get(f"{API}/productos/{catan['id']}").json()
    detalle = http.get(f"{API}/productos/{expansion['id']}").json()
    assert expansion["id"] in base["expansion_ids"]
    assert detalle["base_game_id"] == catan["id"]
    assert 0 < detalle["precio_vigente"] < detalle["price"]
    assert detalle["image_urls"]


def test_permiso_para_resenar_compra_y_resena_publicada(http: TestClient) -> None:
    producto = encontrar_producto(http, "7 Wonders Duel")
    base = f"{API}/resenas/producto/{producto['id']}"
    login = http.post(f"{API}/usuarios/login", json={
        "email": "cliente02@correo.cr", "password": CLIENTE_PASSWORD,
    })
    headers = cabecera(login.json()["access_token"])
    assert http.get(base + "/permiso").status_code == 401
    assert http.get(base + "/permiso", headers=headers).json() == {
        "ya_reseno": False, "puede_resenar": True,
    }
    resena = http.post(f"{API}/resenas", headers=headers, json={
        "product_id": producto["id"], "score": 5, "content": "Reseña verificada",
    })
    assert resena.status_code == 201, resena.text
    publicadas = http.get(base).json()
    creada = next(fila for fila in publicadas if fila["id"] == resena.json()["id"])
    assert creada["compra_verificada"] is True
    assert http.get(base + "/permiso", headers=headers).json() == {
        "ya_reseno": True, "puede_resenar": False,
    }


def test_edicion_y_borrado_logico_de_resena_propia(
    http: TestClient, token_admin: str,
) -> None:
    producto = encontrar_producto(http, "7 Wonders Duel")
    login = http.post(f"{API}/usuarios/login", json={
        "email": "cliente02@correo.cr", "password": CLIENTE_PASSWORD,
    })
    propietario = cabecera(login.json()["access_token"])
    creada = http.post(f"{API}/resenas", headers=propietario, json={
        "product_id": producto["id"], "score": 5, "content": "Reseña original",
    })
    assert creada.status_code == 201, creada.text
    anterior = creada.json()
    ruta = f"{API}/resenas/{anterior['id']}"
    cambios = {"score": 2, "content": "<b>Texto literal</b>"}
    assert http.put(ruta, headers=propietario, json={**cambios, "score": 6}).status_code == 422
    assert http.put(ruta, headers=propietario, json={**cambios, "content": "x" * 501}).status_code == 422

    respuesta = http.put(ruta, headers=propietario, json=cambios)
    assert respuesta.status_code == 200, respuesta.text
    editada = respuesta.json()
    assert editada["created_at"] == anterior["created_at"]
    assert editada["updated_at"] > anterior["updated_at"]
    assert {campo: editada[campo] for campo in cambios} == cambios
    detalle = f"{API}/productos/{producto['id']}"
    assert any(r["id"] == editada["id"] and r["score"] == 2 for r in http.get(detalle).json()["resenas"])

    assert http.delete(ruta, headers=propietario).status_code == 204
    assert all(r["id"] != editada["id"] for r in http.get(detalle).json()["resenas"])
    moderacion = http.get(f"{API}/resenas/admin/listar", headers=cabecera(token_admin), params={
        "producto_id": producto["id"], "estado": "descartada",
    })
    eliminada = next(r for r in moderacion.json() if r["id"] == editada["id"])
    assert eliminada["is_active"] is False
    assert eliminada["updated_at"] > editada["updated_at"]
    assert http.put(ruta, headers=propietario, json=cambios).status_code == 404


@pytest.mark.parametrize(("metodo", "esperado"), [("PUT", 404), ("DELETE", 403)])
def test_solo_el_dueno_puede_cambiar_una_resena(
    http: TestClient, token_cliente: str, token_admin: str, metodo: str, esperado: int,
) -> None:
    headers = cabecera(token_cliente)
    perfil = http.get(f"{API}/usuarios/perfil", headers=headers).json()
    publicadas = http.get(f"{API}/resenas/admin/listar", headers=cabecera(token_admin),
                          params={"estado": "aprobada"}).json()
    ajena = next(resena for resena in publicadas if resena["user_id"] != perfil["id"])
    cuerpo = {"score": 1, "content": "Cambio ajeno"} if metodo == "PUT" else None
    resultado = http.request(metodo, f"{API}/resenas/{ajena['id']}", headers=headers, json=cuerpo)
    assert resultado.status_code == esperado, resultado.text


def test_mis_resenas_son_propias_activas_y_paginadas(http: TestClient, token_cliente: str) -> None:
    ruta = f"{API}/resenas/mias"
    headers = cabecera(token_cliente)
    usuario = http.get(f"{API}/usuarios/perfil", headers=headers).json()
    assert http.get(ruta).status_code == 401
    listado = http.get(ruta, headers=headers).json()
    assert listado and all(r["user_id"] == usuario["id"] for r in listado)
    assert all(r["product_name"] for r in listado)
    assert any(r["image_url"] for r in listado)
    assert http.get(ruta, params={"limit": 1}, headers=headers).json() == listado[:1]
    assert http.get(ruta, params={"limit": 1, "offset": 1}, headers=headers).json() == listado[1:2]
    assert http.get(ruta, params={"offset": -1}, headers=headers).status_code == 422
    assert http.delete(f"{API}/resenas/{listado[0]['id']}", headers=headers).status_code == 204
    assert all(r["id"] != listado[0]["id"] for r in http.get(ruta, headers=headers).json())
