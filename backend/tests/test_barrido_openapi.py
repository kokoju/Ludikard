"""Barrido automático de endpoints contra el `openapi.json` de la aplicación.

La idea es simple y cubre todo el contrato: para **cada** operación que
publica la especificación se arma un cuerpo válido a partir de su *schema* y
se llama al endpoint con el rol que corresponde (admin, cliente o cualquier
autenticado). La prueba falla solo si el backend responde **500**, es decir,
si hay un error interno sin traducir.

El barrido no pretende que todas las llamadas salgan con 2xx: hay endpoints
que legítimamente responden 400/404/409 porque el estado de la base no admite
la operación (por ejemplo, confirmar un pedido sin existencias). Lo que no
debe pasar nunca es un 500.

Los identificadores que se usan (producto 1, marca 1, categoría 1, pedido 17,
dirección 1, preventa 1, envío 1…) salen de la semilla `V2__datos.sql`, así que
el barrido es reproducible.
"""

from __future__ import annotations

import uuid
from typing import Any

import pytest
from fastapi.testclient import TestClient

from app.main import app
from tests.conftest import (
    ADMIN_EMAIL,
    ADMIN_PASSWORD,
    CLIENTE_EMAIL,
    CLIENTE_PASSWORD,
    cabecera,
)

ESPECIFICACION = app.openapi()
ESQUEMAS: dict[str, dict[str, Any]] = ESPECIFICACION.get("components", {}).get("schemas", {})

# ---------------------------------------------------------------------------
# Rol de cada operación: se deduce de las dependencias reales de FastAPI
# (`require_admin`, `require_cliente`, `get_current_user`) y no del openapi.
# ---------------------------------------------------------------------------


def _rol_de(ruta: Any) -> str:
    """Clasifica una ruta como admin, cliente, autenticado o público."""
    llamadas = []
    dependant = getattr(ruta, "dependant", None)
    if dependant is not None:
        for dep in dependant.dependencies:
            call = getattr(dep, "call", None)
            if call is not None:
                llamadas.append(getattr(call, "__name__", str(call)))
    if "require_admin" in llamadas:
        return "admin"
    if "require_cliente" in llamadas:
        return "cliente"
    if "get_current_user" in llamadas or "get_token_payload" in llamadas:
        return "autenticado"
    return "publico"


def _mapa_de_operaciones() -> dict[tuple[str, str], str]:
    """Devuelve `{(método, ruta): rol}` recorriendo los routers incluidos."""
    mapa: dict[tuple[str, str], str] = {}

    def recorrer(rutas: Any, prefijo: str = "") -> None:
        for ruta in rutas:
            original = getattr(ruta, "original_router", None)
            if original is not None:
                contexto = getattr(ruta, "include_context", None)
                extra = getattr(contexto, "prefix", "") or ""
                recorrer(original.routes, prefijo + extra)
                continue
            metodos = sorted(getattr(ruta, "methods", set()) - {"HEAD", "OPTIONS"})
            if not metodos:
                continue
            ruta_completa = prefijo + getattr(ruta, "path", "")
            for metodo in metodos:
                mapa[(metodo.upper(), ruta_completa)] = _rol_de(ruta)

    recorrer(app.routes)
    return mapa


ROLES = _mapa_de_operaciones()

# ---------------------------------------------------------------------------
# Generación del cuerpo válido a partir del schema
# ---------------------------------------------------------------------------


def _resolver(schema: dict[str, Any]) -> dict[str, Any]:
    """Resuelve una referencia `$ref` contra los schemas de la especificación."""
    ref = schema.get("$ref")
    if ref:
        return ESQUEMAS[ref.rsplit("/", 1)[-1]]
    return schema


def _texto(campo: str) -> str:
    """Texto de ejemplo según el nombre del campo."""
    if campo in {"password", "password_actual", "password_nuevo"}:
        return ADMIN_PASSWORD
    if campo == "email":
        return "barrido@example.cr"
    if campo == "correo":
        return CLIENTE_EMAIL
    if campo == "slug":
        return "marca-de-prueba"
    if campo == "gtin":
        return "LUD9999999"
    if campo == "name":
        return "Nombre de prueba"
    if campo == "motivo":
        return "Motivo de prueba"
    if campo == "reason":
        return "Motivo de prueba"
    if campo == "content":
        return "Contenido de prueba"
    if campo == "reference":
        return "REF-BARRIDO"
    if campo == "image_url":
        return "https://example.cr/imagen.png"
    if campo == "avatar_url":
        return "https://example.cr/avatar.png"
    if campo == "description":
        return "Descripción de prueba"
    if campo == "provincia":
        return "San José"
    if campo == "ciudad":
        return "San José"
    if campo == "line_1":
        return "Calle 1, Av. Central"
    if campo == "line_2":
        return "Casa 2"
    if campo == "zip_code":
        return "10101"
    if campo == "username":
        return "barrido"
    if campo == "codigo":
        return "r1"
    if campo == "method":
        return "cash_on_delivery"
    if campo == "action":
        return "add"
    if campo == "status":
        return "pending"
    return "prueba"


def _entero(campo: str) -> int:
    """Entero de ejemplo según el nombre del campo."""
    if campo in {"address_id"}:
        return 1
    if campo in {"product_id"}:
        return 1
    if campo in {"brand"}:
        return 1
    if campo in {"category_id", "categoria_id"}:
        return 1
    if campo in {"warehouse_id", "bodega_id"}:
        return 1
    if campo in {"order_id", "pedido_id"}:
        return 1
    if campo in {"quantity", "cantidad", "number_image"}:
        return 1
    if campo == "score":
        return 4
    if campo == "price":
        return 1000
    if campo == "anio":
        return 2026
    if campo == "top_n":
        return 5
    return 1


def _generar(schema: dict[str, Any], campo: str = "") -> Any:
    """Construye un valor válido (o casi válido) para el schema indicado."""
    schema = _resolver(schema)
    if "enum" in schema:
        return schema["enum"][0]
    if "default" in schema:
        return schema["default"]
    if "anyOf" in schema:
        opciones = [s for s in schema["anyOf"] if s.get("type") != "null"]
        if not opciones:
            return None
        return _generar(opciones[0], campo)
    tipo = schema.get("type")
    if tipo == "string":
        return _texto(campo)
    if tipo == "integer":
        return _entero(campo)
    if tipo == "number":
        return 0
    if tipo == "boolean":
        return True
    if tipo == "array":
        return []
    if tipo == "object":
        propiedades = schema.get("properties", {})
        return {clave: _generar(valor, clave) for clave, valor in propiedades.items()}
    return None


def _cuerpo_de_esquema(nombre: str) -> dict[str, Any]:
    """Genera el cuerpo completo de un schema (todas sus propiedades)."""
    schema = ESQUEMAS.get(nombre, {})
    propiedades = schema.get("properties", {})
    cuerpo: dict[str, Any] = {}
    for clave, valor in propiedades.items():
        cuerpo[clave] = _generar(valor, clave)
    return cuerpo


# ---------------------------------------------------------------------------
# Ajustes por schema: los valores genéricos no siempre son válidos para el
# negocio (patrones de enumeración, fechas, claves únicas, ids reales).
# ---------------------------------------------------------------------------

_SUFIJO = uuid.uuid4().hex[:8]

CUERPOS: dict[str, dict[str, Any]] = {
    "CambioPassword": {
        "password_actual": ADMIN_PASSWORD,
        "password_nuevo": "Ludikard2026!",
    },
    "CarritoItemActualizar": {"quantity": 2},
    "CarritoItemCrear": {"product_id": 1, "quantity": 1},
    "CategoriaActualizar": {"name": "Categoría de prueba"},
    "CategoriaCrear": {"name": "Categoría de prueba"},
    "CategoriaEstado": {"is_active": True},
    "ClienteActualizar": {
        "first_name": "Cliente",
        "last_name": "De Prueba",
        "phone_number": "+50688888888",
    },
    "ClienteEstado": {"is_active": True, "motivo": "Prueba de barrido"},
    "CuponCrear": {
        "code": "BARRIDO10",
        "discount": 0.1,
        "valid_until": "2027-12-31",
    },
    "DevolucionResolver": {"status": "aprobada"},
    "DevolucionSolicitar": {
        "order_id": 1,
        "reason": "Motivo de prueba",
        "detail": [{"product_id": 11, "quantity": 1}],
    },
    "DireccionActualizar": {
        "province": "Heredia",
        "city": "Heredia",
        "zip_code": "30101",
        "line_1": "Calle 2, Av. Central",
        "line_2": "Casa 3",
        "latitude": 9.9281,
        "longitude": -84.0907,
    },
    "DireccionCrear": {
        "province": "Heredia",
        "city": "Heredia",
        "zip_code": "30101",
        "line_1": "Calle 2, Av. Central",
        "line_2": "Casa 3",
        "latitude": 9.9281,
        "longitude": -84.0907,
    },
    "EnvioEstado": {"status": "preparing"},
    "MarcaActualizar": {
        "name": "Marca de prueba",
        "slug": "marca-de-prueba",
        "web_url": "https://example.cr",
        "logo_url": "https://example.cr/logo.png",
        "description": "Descripción de prueba",
    },
    "MarcaCrear": {
        "name": "Marca de prueba",
        "slug": "marca-de-prueba",
        "web_url": "https://example.cr",
        "logo_url": "https://example.cr/logo.png",
        "description": "Descripción de prueba",
    },
    "MarcaEstado": {"is_active": True},
    "MovimientoCrear": {
        "product_id": 1,
        "warehouse_id": 1,
        "quantity": 1,
        "action": "add",
        "reason": "restock",
    },
    "PedidoCancelar": {"motivo": "Cancelación de prueba"},
    "PedidoConfirmar": {
        "address_id": 1,
        "method": "cash_on_delivery",
        "reference": "REF-BARRIDO",
        "coupon_code": None,
    },
    "PedidoEstado": {"status": "confirmed"},
    "PreventaSuscripcionCrear": {
        "product_id": 33,
        "canal_preferido": "correo",
        "correo": CLIENTE_EMAIL,
        "telefono": "+50650000137",
    },
    "ProductoActualizar": {
        "gtin": "LUD9999999",
        "name": "Producto de prueba",
        "price": 1000,
        "discount": 0,
        "description": "Descripción de prueba",
        "brand": 1,
        "is_expansion": False,
        "base_game_id": None,
        "is_preorder": False,
        "release_date": None,
    },
    "ProductoCrear": {
        "gtin": "LUD9999999",
        "name": "Producto de prueba",
        "price": 1000,
        "description": "Descripción de prueba",
        "brand": 1,
        "category_ids": [1],
        "is_expansion": False,
        "base_game_id": None,
        "is_preorder": False,
        "release_date": None,
        "image_urls": ["https://example.cr/imagen.png"],
        "discount": 0,
    },
    "ProductoEstado": {"is_active": True},
    "ProductoImagen": {
        "image_url": "https://example.cr/imagen.png",
        "number_image": 1,
    },
    "PromocionActualizar": {
        "category_id": 1,
        "name": "Promoción de prueba",
        "description": "Descripción de prueba",
        "discount": 0.1,
        "start_date": "2026-01-01",
        "end_date": "2026-12-31",
    },
    "PromocionCrear": {
        "category_id": 1,
        "name": "Promoción de prueba",
        "description": "Descripción de prueba",
        "discount": 0.1,
        "start_date": "2026-01-01",
        "end_date": "2026-12-31",
    },
    "ResenaActualizar": {"score": 3, "content": "Contenido de prueba"},
    "ResenaCrear": {
        "score": 4,
        "product_id": 1,
        "content": "Contenido de prueba",
    },
    "UsuarioActualizar": {
        "first_name": "Usuario",
        "last_name": "De Prueba",
        "email": f"barrido_{_SUFIJO}@example.cr",
        "phone_number": "+50688888888",
        "avatar_url": "https://example.cr/avatar.png",
    },
    "UsuarioCrear": {
        "username": f"barrido_{_SUFIJO}",
        "first_name": "Usuario",
        "last_name": "De Prueba",
        "email": f"barrido_{_SUFIJO}@example.cr",
        "phone_number": "+50688888888",
        "password": "Ludikard2026!",
    },
    "UsuarioEstado": {"is_active": True, "motivo": "Prueba de barrido"},
    "UsuarioLogin": {"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD},
}

# Identificadores de path tomados de la semilla.
PARAMETROS_DE_PATH: dict[str, Any] = {
    "marca_id": 1,
    "categoria_id": 1,
    "producto_id": 1,
    "usuario_id": 2,
    "cliente_id": 2,
    "pedido_id": 17,
    "direccion_id": 1,
    "devolucion_id": 1,
    "resena_id": 11,
    "suscripcion_id": 1,
    "envio_id": 1,
    "promocion_id": 1,
    "codigo": "r1",
}

# Parámetros de query obligatorios que el barrido debe enviar.
QUERY: dict[str, dict[str, Any]] = {
    "/api/v1/reportes/r3/ventas-mensuales-marca": {"anio": 2026},
    "/api/v1/reportes/r4/evolucion-mensual": {"anio": 2026},
    "/api/v1/reportes/r5/productos-mas-vendidos": {"anio": 2026},
    "/api/v1/reportes/r7/rentabilidad": {"anio": 2026},
    "/api/v1/reportes/r9/comparacion-temporal": {"anio": 2026},
    "/api/v1/reportes/{codigo}/csv": {"codigo": "r1"},
    "/api/v1/reportes/{codigo}/excel": {"codigo": "r1"},
    "/api/v1/envios/costo": {
        "provincia": "San José",
        "ciudad": "Escazú",
        "subtotal": 39000,
    },
}

# Cuerpos que no son objetos sino escalares planos.
CUERPOS_PLANOS: dict[tuple[str, str], Any] = {
    ("POST", "/api/v1/carrito/cupon"): "BIENVENIDA10",
    ("PUT", "/api/v1/usuarios/{usuario_id}/rol"): "client",
}

# Operaciones que necesitan otro rol del disponible en la suite.
ROLES_ESPECIFICOS: dict[tuple[str, str], str] = {
    ("POST", "/api/v1/preventas"): "cliente2",
}


def _construir_operaciones() -> list[tuple[str, str, str]]:
    """Devuelve la lista `(método, ruta, rol)` de todo el contrato."""
    operaciones: list[tuple[str, str, str]] = []
    for metodo, ruta in ROLES:
        if not ruta.startswith("/api/v1/"):
            continue
        rol = ROLES_ESPECIFICOS.get((metodo, ruta), ROLES[(metodo, ruta)])
        operaciones.append((metodo, ruta, rol))
    return sorted(operaciones)


OPERACIONES = _construir_operaciones()


def _cuerpo_de_endpoint(metodo: str, ruta: str) -> Any:
    """Arma el cuerpo de la petición a partir del schema del openapi."""
    if (metodo, ruta) in CUERPOS_PLANOS:
        return CUERPOS_PLANOS[(metodo, ruta)]
    operacion = ESPECIFICACION["paths"][ruta][metodo.lower()]
    contenido = operacion.get("requestBody", {}).get("content", {})
    schema = contenido.get("application/json", {}).get("schema", {})
    if not schema:
        return None
    if "$ref" in schema:
        nombre = schema["$ref"].rsplit("/", 1)[-1]
        cuerpo = _cuerpo_de_esquema(nombre)
        cuerpo.update(CUERPOS.get(nombre, {}))
        return cuerpo
    return _generar(schema)


def _ruta_con_parametros(ruta: str) -> str:
    """Sustituye los `{parametro}` de la ruta por los ids de la semilla."""
    resultado = ruta
    for nombre, valor in PARAMETROS_DE_PATH.items():
        resultado = resultado.replace("{" + nombre + "}", str(valor))
    return resultado


@pytest.mark.parametrize(
    ("metodo", "ruta", "rol"),
    OPERACIONES,
    ids=[f"{metodo} {ruta}" for metodo, ruta, _ in OPERACIONES],
)
def test_ningun_endpoint_devuelve_500(
    http: TestClient,
    token_admin: str,
    token_cliente: str,
    token_cliente_sin_preventa: str,
    metodo: str,
    ruta: str,
    rol: str,
) -> None:
    """Cada operación del contrato responde algo distinto de 500."""
    cabeceras: dict[str, str] = {}
    if rol == "admin":
        cabeceras = cabecera(token_admin)
    elif rol in {"cliente", "autenticado"}:
        cabeceras = cabecera(token_cliente)
    elif rol == "cliente2":
        cabeceras = cabecera(token_cliente_sin_preventa)

    # Confirmar un pedido necesita un carrito con líneas: se prepara antes.
    if (metodo, ruta) == ("POST", "/api/v1/pedidos/confirmar"):
        http.post(
            "/api/v1/carrito/items",
            json={"product_id": 1, "quantity": 1},
            headers=cabeceras,
        )

    respuesta = http.request(
        metodo,
        _ruta_con_parametros(ruta),
        params=QUERY.get(ruta),
        json=_cuerpo_de_endpoint(metodo, ruta),
        headers=cabeceras,
    )

    assert respuesta.status_code != 500, (
        f"{metodo} {ruta} devolvió 500: {respuesta.text}"
    )
