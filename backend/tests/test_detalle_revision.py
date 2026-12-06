"""Contrato del detalle de producto y publicación de reseñas verificadas."""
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
