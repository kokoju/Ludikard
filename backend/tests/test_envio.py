"""Pruebas del router de envíos (zonas, regla de envío y estado del envío).

La regla de envío vive en la base de datos (`dbo.fn_envio_costo`): 8 % del
subtotal redondeado al colón entero. Estas pruebas comprueban que el backend
no replica esa fórmula, solo la consulta, y que los pedidos sembrados la
cumplen.
"""

from __future__ import annotations

import pyodbc
import pytest
from fastapi.testclient import TestClient

from app.database.session import call_procedure
from tests.conftest import API, cabecera


def envio_costo_esperado(subtotal: int) -> int:
    """Costo que devuelve la regla de la base de datos (8 %, redondeo al colón)."""
    return int(round(subtotal * 0.08))


@pytest.fixture()
def envio_id(conexion: pyodbc.Connection) -> int:
    """Id de un envío sembrado."""
    resultado = call_procedure(conexion, "sp_envios_zonas_listar")
    assert resultado.filas, "La semilla debe tener zonas de envío"
    return int(resultado.filas[0]["id"])


def test_listar_zonas_de_envio(http: TestClient, token_cliente: str) -> None:
    """Camino feliz: el cliente consulta las zonas con su cobertura."""
    respuesta = http.get(f"{API}/envios/zonas", headers=cabecera(token_cliente))

    assert respuesta.status_code == 200, respuesta.text
    cuerpo = respuesta.json()
    assert isinstance(cuerpo, list)
    assert cuerpo
    assert {"id", "name", "province", "city", "is_active"} <= set(cuerpo[0])
    # La tarifa ya no vive en la zona: el precio lo define la regla de envío.
    assert "cost" not in cuerpo[0]


def test_listar_zonas_sin_token(http: TestClient) -> None:
    """Error: sin token no hay zonas de envío (401)."""
    respuesta = http.get(f"{API}/envios/zonas")

    assert respuesta.status_code == 401


def test_regla_envio_es_publica(http: TestClient) -> None:
    """La regla de envío se consulta sin sesión (la página de tarifas es pública)."""
    respuesta = http.get(f"{API}/envios/regla")

    assert respuesta.status_code == 200, respuesta.text
    cuerpo = respuesta.json()
    assert cuerpo["tasa"] == pytest.approx(0.08)
    assert cuerpo["base"] == "subtotal"
    assert cuerpo["redondeo"] == "entero"
    assert cuerpo["ejemplos"], "la regla debe traer ejemplos numéricos"


def test_ejemplos_de_la_regla_cumplen_el_8_por_ciento(http: TestClient) -> None:
    """Los ejemplos de la regla los calcula la base de datos con la misma función."""
    cuerpo = http.get(f"{API}/envios/regla").json()

    for ejemplo in cuerpo["ejemplos"]:
        assert ejemplo["costo"] == envio_costo_esperado(ejemplo["subtotal"])


def test_calcular_costo_por_provincia(http: TestClient, token_cliente: str) -> None:
    """Camino feliz: el costo es el 8 % del subtotal, en colones enteros."""
    respuesta = http.get(
        f"{API}/envios/costo",
        params={"provincia": "San José", "ciudad": "Escazú", "subtotal": 39000},
        headers=cabecera(token_cliente),
    )

    assert respuesta.status_code == 200, respuesta.text
    cuerpo = respuesta.json()
    assert cuerpo["provincia"] == "San José"
    assert cuerpo["ciudad"] == "Escazú"
    assert cuerpo["subtotal"] == 39000
    assert cuerpo["costo"] == envio_costo_esperado(39000) == 3120


def test_calcular_costo_redondea_al_colon(http: TestClient, token_cliente: str) -> None:
    """El envío se redondea al colón entero (12 347 × 8 % = 987,76 → 988)."""
    respuesta = http.get(
        f"{API}/envios/costo",
        params={"provincia": "San José", "ciudad": "Escazú", "subtotal": 12347},
        headers=cabecera(token_cliente),
    )

    assert respuesta.status_code == 200, respuesta.text
    assert respuesta.json()["costo"] == 988


def test_calcular_costo_sin_zona_responde_409(
    http: TestClient, token_cliente: str
) -> None:
    """Error: destino sin cobertura responde 409 (código 50023)."""
    respuesta = http.get(
        f"{API}/envios/costo",
        params={"provincia": "Provincia Inventada", "subtotal": 10000},
        headers=cabecera(token_cliente),
    )

    assert respuesta.status_code == 409
    assert respuesta.json()["code"] == "envio_sin_zona"


def test_calcular_costo_exige_token(http: TestClient) -> None:
    """Error: el costo de envío requiere sesión (401)."""
    respuesta = http.get(f"{API}/envios/costo", params={"provincia": "San José"})

    assert respuesta.status_code == 401


def test_pedidos_sembrados_cumplen_la_regla(conexion: pyodbc.Connection) -> None:
    """Todos los pedidos de la semilla respetan la regla de envío del 8 %."""
    resultado = call_procedure(conexion, "sp_envios_auditar_regla")

    assert resultado.filas, "La auditoría debe devolver una fila"
    fila = resultado.filas[0]
    assert int(fila["pedidos_totales"]) == 32
    assert int(fila["regla_configurada"]) == 1
    assert int(fila["pedidos_envio_incorrecto"]) == 0
    assert int(fila["pedidos_total_incorrecto"]) == 0
    assert int(fila["envios_incorrectos"]) == 0
    assert int(fila["pagos_incorrectos"]) == 0


def test_actualizar_estado_de_envio(http: TestClient, token_admin: str, envio_id: int) -> None:
    """Camino feliz: el administrador cambia el estado del envío."""
    respuesta = http.put(
        f"{API}/envios/{envio_id}/estado",
        json={"status": "shipped"},
        headers=cabecera(token_admin),
    )

    assert respuesta.status_code == 200, respuesta.text
    assert respuesta.json() == {"id": envio_id, "status": "shipped"}


def test_actualizar_estado_de_envio_exige_admin(
    http: TestClient, token_cliente: str, envio_id: int
) -> None:
    """Error: un cliente no puede cambiar el estado de un envío (403)."""
    respuesta = http.put(
        f"{API}/envios/{envio_id}/estado",
        json={"status": "shipped"},
        headers=cabecera(token_cliente),
    )

    assert respuesta.status_code == 403
    assert respuesta.json()["code"] == "permisos_insuficientes"


def test_actualizar_estado_de_envio_inexistente_responde_404(
    http: TestClient, token_admin: str
) -> None:
    """Error: cambiar el estado de un envío inexistente responde 404 (50007)."""
    respuesta = http.put(
        f"{API}/envios/999999/estado",
        json={"status": "shipped"},
        headers=cabecera(token_admin),
    )

    assert respuesta.status_code == 404
    assert respuesta.json()["code"] == "no_encontrado"


def test_actualizar_estado_de_envio_invalido_responde_422(
    http: TestClient, token_admin: str, envio_id: int
) -> None:
    """Error: un estado fuera del catálogo se rechaza con 422."""
    respuesta = http.put(
        f"{API}/envios/{envio_id}/estado",
        json={"status": "inventado"},
        headers=cabecera(token_admin),
    )

    assert respuesta.status_code == 422
