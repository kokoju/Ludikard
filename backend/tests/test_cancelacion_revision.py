"""Cancelación del pedido sembrado y transición terminal."""
from collections import Counter

import pytest
from fastapi.testclient import TestClient
from pyodbc import Connection

from app.database.session import call_procedure
from tests.conftest import API, CLIENTE_PASSWORD, cabecera


def test_cancelar_ldk_0018_reintegra_en_las_bodegas_de_venta(http: TestClient, conexion: Connection) -> None:
    datos = http.post(f"{API}/usuarios/login", json={
        "email": "cliente02@correo.cr", "password": CLIENTE_PASSWORD,
    }).json()
    assert datos["usuario"]["id"] == 3
    headers = cabecera(datos["access_token"])
    ruta = f"{API}/pedidos/18"

    pedido = http.get(ruta, headers=headers).json()
    assert sorted(linea["quantity"] for linea in pedido["details"]) == [2, 3]
    assert pedido["payment"]["status"] == "approved"
    assert pedido["shipping"]["status"] == "pending"

    def movimientos():
        return call_procedure(conexion, "sp_inventario_listar_movimientos", {"pedido_id": 18}).filas

    vendido = Counter()
    for mov in movimientos():
        if mov["action"] == "remove" and mov["reason"] == "sale":
            vendido[mov["product_id"], mov["warehouse_id"]] += mov["old_quantity"] - mov["new_quantity"]
    assert sorted(vendido.values()) == [2, 3]

    respuesta = http.put(ruta + "/cancelar", headers=headers, json={"motivo": "Prueba de cancelación"})
    assert respuesta.status_code == 200, respuesta.text
    assert respuesta.json()["status"] == "cancelled"
    assert respuesta.json()["payment"]["status"] == "refunded"
    assert http.get(ruta, headers=headers).json()["status"] == "cancelled"

    devuelto = Counter()
    for mov in movimientos():
        if mov["action"] == "add" and mov["reason"] == "return":
            devuelto[mov["product_id"], mov["warehouse_id"]] += mov["new_quantity"] - mov["old_quantity"]
    assert devuelto == vendido
    assert http.put(ruta + "/cancelar", headers=headers, json={}).status_code == 409


@pytest.mark.parametrize("estado", ["shipped", "delivered", "cancelled"])
def test_cancelacion_rechaza_pedidos_en_estado_terminal_o_enviados(
    http: TestClient, token_admin: str, estado: str,
) -> None:
    headers = cabecera(token_admin)
    resultado = http.get(f"{API}/pedidos/admin/listar", headers=headers, params={"estado": estado})
    assert resultado.status_code == 200, resultado.text
    pedido = resultado.json()[0]
    respuesta = http.put(f"{API}/pedidos/{pedido['id']}/cancelar", headers=headers, json={})
    assert respuesta.status_code == 409, respuesta.text


def test_cancelar_otro_pedido_pendiente_aparece_en_el_historial(http: TestClient, token_cliente: str) -> None:
    headers = cabecera(token_cliente)
    pedido = http.get(f"{API}/pedidos/17", headers=headers).json()
    assert pedido["status"] == "pending"
    respuesta = http.put(f"{API}/pedidos/17/cancelar", headers=headers, json={})
    assert respuesta.status_code == 200, respuesta.text
    assert respuesta.json()["status"] == "cancelled"
    historial = http.get(f"{API}/pedidos", headers=headers, params={"estado": "cancelled"})
    assert any(fila["id"] == 17 for fila in historial.json())
