"""El checkout persiste un pedido tanto con cupón como sin cupón."""
import pytest
from fastapi.testclient import TestClient

from tests.conftest import API, cabecera


@pytest.mark.parametrize("cupon", [None, "BIENVENIDA10"])
def test_checkout_registra_pedido(http: TestClient, token_cliente: str, cupon: str | None) -> None:
    headers = cabecera(token_cliente)
    productos = http.get(f"{API}/productos", params={"busqueda": "Polilla tramposa"}).json()
    producto = next(fila for fila in productos if fila["name"] == "Polilla tramposa")
    agregado = http.post(f"{API}/carrito/items", headers=headers, json={"product_id": producto["id"], "quantity": 1})
    assert agregado.status_code == 201, agregado.text
    if cupon:
        aplicado = http.post(f"{API}/carrito/cupon", headers=headers, json=cupon)
        assert aplicado.status_code == 200, aplicado.text

    carrito = http.get(f"{API}/carrito", headers=headers).json()
    direcciones = http.get(f"{API}/direcciones", headers=headers).json()
    pedido = http.post(f"{API}/pedidos/confirmar", headers=headers, json={
        "address_id": direcciones[0]["id"], "method": "cash_on_delivery",
        "reference": "REVISION-CHECKOUT", "coupon_code": carrito["coupon_code"],
    })
    assert pedido.status_code == 201, pedido.text
    datos = pedido.json()
    assert datos["status"] == "confirmed"
    assert datos["discount_amount"] == carrito["discount_amount"]
    assert (datos["discount_amount"] > 0) == bool(cupon)
    assert datos["total_price"] == carrito["total"]
    assert http.get(f"{API}/pedidos/{datos['id']}", headers=headers).status_code == 200
    assert http.get(f"{API}/carrito", headers=headers).json()["items"] == []
