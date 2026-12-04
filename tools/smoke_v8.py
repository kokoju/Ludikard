"""Smoke HTTP contra el backend en ejecucion (http://127.0.0.1:8000).

Comprueba, dominio por dominio, que las 12 rutas nuevas de la ampliacion V8:
- responden 200 con el token del rol correcto,
- responden 403 con el token del rol incorrecto (o 401 sin token),
- y que un caso de error por dominio devuelve el HTTP esperado.
"""

from __future__ import annotations

import os
import sys
from pathlib import Path

import pyodbc
import requests

sys.stdout.reconfigure(encoding="utf-8", errors="replace")

RAIZ = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(RAIZ / "backend"))
os.environ.setdefault("MSSQL_HOST", "127.0.0.1")

from app.core.config import get_settings  # noqa: E402

BASE = "http://127.0.0.1:8000/api/v1"
PASSWORD = "Ludikard2026!"

fallos: list[str] = []


def conexion() -> pyodbc.Connection:
    """Conexión directa a la base (para el reintegro y la limpieza)."""
    return pyodbc.connect(get_settings().connection_string, autocommit=True)


def revisar(etiqueta: str, esperado: int, respuesta: requests.Response) -> object:
    """Verifica el código HTTP y registra el fallo si no coincide."""
    ok = respuesta.status_code == esperado
    marca = "OK  " if ok else "FALLA"
    print(f"[{marca}] {etiqueta}: {respuesta.status_code} (esperado {esperado})")
    if not ok:
        fallos.append(f"{etiqueta}: {respuesta.status_code} != {esperado} · {respuesta.text[:300]}")
    try:
        return respuesta.json()
    except ValueError:
        return respuesta.text


def token(email: str) -> str:
    """Inicia sesión y devuelve el access token."""
    r = requests.post(
        f"{BASE}/usuarios/login", json={"email": email, "password": PASSWORD}, timeout=30
    )
    r.raise_for_status()
    return r.json()["access_token"]


def cabecera(tok: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {tok}"}


admin = token("admin@ludikard.cr")
cliente = token("cliente02@correo.cr")  # dueño del pedido 2 (delivered)
otro = token("cliente01@correo.cr")  # no es el dueño del pedido 2

# Marcas para restaurar la base al final (la limpieza borra lo que el smoke
# escribió después de estos identificadores).
_cnx = conexion()
try:
    audit_max_id = int(_cnx.execute("SELECT ISNULL(MAX(id), 0) FROM dbo.audit_log;").fetchone()[0])
    movimiento_max_id = int(
        _cnx.execute("SELECT ISNULL(MAX(id), 0) FROM dbo.audit_inventory;").fetchone()[0]
    )
finally:
    _cnx.close()

print("=== 1. Auditoría (admin) ===")
revisar("GET /auditoria (admin)", 200, requests.get(f"{BASE}/auditoria", headers=cabecera(admin), timeout=30))
revisar("GET /auditoria (cliente)", 403, requests.get(f"{BASE}/auditoria", headers=cabecera(cliente), timeout=30))
revisar("GET /auditoria (sin token)", 401, requests.get(f"{BASE}/auditoria", timeout=30))
revisar(
    "GET /auditoria?limit=0 (error de dominio)",
    422,
    requests.get(f"{BASE}/auditoria", params={"limit": 0}, headers=cabecera(admin), timeout=30),
)

print("\n=== 2. Moderación de reseñas (admin) ===")
revisar(
    "GET /resenas/admin/listar (admin)",
    200,
    requests.get(f"{BASE}/resenas/admin/listar", headers=cabecera(admin), timeout=30),
)
revisar(
    "GET /resenas/admin/listar (cliente)",
    403,
    requests.get(f"{BASE}/resenas/admin/listar", headers=cabecera(cliente), timeout=30),
)
resenas = requests.get(
    f"{BASE}/resenas/admin/listar", params={"limit": 5}, headers=cabecera(admin), timeout=30
).json()
if resenas:
    id_resena = resenas[0]["id"]
    print(f"       reseña de prueba: {id_resena} · estado {resenas[0]['status']}")
    revisar(
        f"PUT /resenas/admin/{id_resena}/descartar (admin)",
        200,
        requests.put(
            f"{BASE}/resenas/admin/{id_resena}/descartar", headers=cabecera(admin), timeout=30
        ),
    )
    revisar(
        f"PUT /resenas/admin/{id_resena}/descartar otra vez (error de dominio)",
        409,
        requests.put(
            f"{BASE}/resenas/admin/{id_resena}/descartar", headers=cabecera(admin), timeout=30
        ),
    )
    revisar(
        f"PUT /resenas/admin/{id_resena}/aprobar (admin)",
        200,
        requests.put(
            f"{BASE}/resenas/admin/{id_resena}/aprobar", headers=cabecera(admin), timeout=30
        ),
    )
    revisar(
        f"PUT /resenas/admin/{id_resena}/descartar (cliente)",
        403,
        requests.put(
            f"{BASE}/resenas/admin/{id_resena}/descartar", headers=cabecera(cliente), timeout=30
        ),
    )

print("\n=== 3. Envíos ===")
revisar("GET /envios/zonas (cliente)", 200, requests.get(f"{BASE}/envios/zonas", headers=cabecera(cliente), timeout=30))
revisar(
    "GET /envios/costo (cliente)",
    200,
    requests.get(
        f"{BASE}/envios/costo",
        params={"provincia": "San José", "ciudad": "Escazú"},
        headers=cabecera(cliente),
        timeout=30,
    ),
)
revisar(
    "GET /envios/costo sin zona (error de dominio)",
    409,
    requests.get(
        f"{BASE}/envios/costo",
        params={"provincia": "Provincia Inventada"},
        headers=cabecera(cliente),
        timeout=30,
    ),
)
envios = requests.get(f"{BASE}/envios/zonas", headers=cabecera(cliente), timeout=30).json()
pedido = requests.get(f"{BASE}/pedidos/2", headers=cabecera(admin), timeout=30).json()
envio_id = pedido["shipping"]["id"]
estado_envio_original = pedido["shipping"]["status"]
print(f"       envío del pedido 2: {envio_id} (estado {estado_envio_original})")
revisar(
    f"PUT /envios/{envio_id}/estado (admin)",
    200,
    requests.put(
        f"{BASE}/envios/{envio_id}/estado",
        json={"status": "shipped"},
        headers=cabecera(admin),
        timeout=30,
    ),
)
revisar(
    f"PUT /envios/{envio_id}/estado (cliente)",
    403,
    requests.put(
        f"{BASE}/envios/{envio_id}/estado",
        json={"status": "shipped"},
        headers=cabecera(cliente),
        timeout=30,
    ),
)
revisar(
    "PUT /envios/999999/estado (error de dominio)",
    404,
    requests.put(
        f"{BASE}/envios/999999/estado",
        json={"status": "shipped"},
        headers=cabecera(admin),
        timeout=30,
    ),
)

print("\n=== 4. Devoluciones ===")
revisar(
    "POST /devoluciones (cliente)",
    201,
    requests.post(
        f"{BASE}/devoluciones",
        json={
            "order_id": 2,
            "reason": "Producto defectuoso (smoke)",
            "detail": [{"product_id": 14, "quantity": 1}],
        },
        headers=cabecera(cliente),
        timeout=30,
    ),
)
creada = requests.get(f"{BASE}/devoluciones", headers=cabecera(cliente), timeout=30).json()[-1]
print(f"       devolución creada: {creada['id']} · {creada['status']} · total {creada['total_amount']}")
revisar("GET /devoluciones (cliente)", 200, requests.get(f"{BASE}/devoluciones", headers=cabecera(cliente), timeout=30))
revisar(
    f"GET /devoluciones/{creada['id']} (cliente dueño)",
    200,
    requests.get(f"{BASE}/devoluciones/{creada['id']}", headers=cabecera(cliente), timeout=30),
)
revisar(
    f"GET /devoluciones/{creada['id']} (otro cliente)",
    404,
    requests.get(f"{BASE}/devoluciones/{creada['id']}", headers=cabecera(otro), timeout=30),
)
revisar(
    "GET /devoluciones/admin/listar (admin)",
    200,
    requests.get(f"{BASE}/devoluciones/admin/listar", headers=cabecera(admin), timeout=30),
)
revisar(
    "GET /devoluciones/admin/listar (cliente)",
    403,
    requests.get(f"{BASE}/devoluciones/admin/listar", headers=cabecera(cliente), timeout=30),
)
revisar(
    "POST /devoluciones con cantidad excedida (error de dominio)",
    409,
    requests.post(
        f"{BASE}/devoluciones",
        json={
            "order_id": 2,
            "reason": "Quiero devolver de mas",
            "detail": [{"product_id": 14, "quantity": 9}],
        },
        headers=cabecera(cliente),
        timeout=30,
    ),
)
revisar(
    "POST /devoluciones de pedido ajeno (error de dominio)",
    403,
    requests.post(
        f"{BASE}/devoluciones",
        json={
            "order_id": 1,
            "reason": "Pedido de otro cliente",
            "detail": [{"product_id": 11, "quantity": 1}],
        },
        headers=cabecera(cliente),
        timeout=30,
    ),
)
revisar(
    "POST /devoluciones como admin (error de dominio)",
    403,
    requests.post(
        f"{BASE}/devoluciones",
        json={
            "order_id": 2,
            "reason": "El admin no solicita",
            "detail": [{"product_id": 14, "quantity": 1}],
        },
        headers=cabecera(admin),
        timeout=30,
    ),
)

print("\n=== 5. Reintegro del inventario al aprobar ===")


def reintegros_http() -> list[dict]:
    """Movimientos `add`/`return` del producto 14 según la API."""
    movimientos = requests.get(
        f"{BASE}/inventario/movimientos",
        params={"producto_id": 14, "limit": 100},
        headers=cabecera(admin),
        timeout=30,
    ).json()
    return [m for m in movimientos if m.get("action") == "add" and m.get("reason") == "return"]


def reintegros_sql() -> int:
    """Movimientos `add`/`return` del pedido 2 según la base (fuente de verdad)."""
    cnx = conexion()
    try:
        return int(
            cnx.execute(
                "SELECT COUNT(*) FROM dbo.audit_inventory "
                "WHERE order_id = 2 AND action = 'add' AND reason = 'return';"
            ).fetchone()[0]
        )
    finally:
        cnx.close()


antes_stock = requests.get(
    f"{BASE}/inventario/stock/14", headers=cabecera(admin), timeout=30
).json()
antes_movimientos = reintegros_http()
antes_sql = reintegros_sql()
print(f"       stock del producto 14 antes: {antes_stock[0]['quantity']}")
print(f"       reintegros add/return antes: API {len(antes_movimientos)} · BD {antes_sql}")
revisar(
    f"PUT /devoluciones/admin/{creada['id']}/resolver (admin)",
    200,
    requests.put(
        f"{BASE}/devoluciones/admin/{creada['id']}/resolver",
        json={"status": "aprobada"},
        headers=cabecera(admin),
        timeout=30,
    ),
)
despues_stock = requests.get(
    f"{BASE}/inventario/stock/14", headers=cabecera(admin), timeout=30
).json()
despues_movimientos = reintegros_http()
despues_sql = reintegros_sql()
print(f"       stock del producto 14 después: {despues_stock[0]['quantity']}")
print(f"       reintegros add/return después: API {len(despues_movimientos)} · BD {despues_sql}")
revisar(
    f"PUT /devoluciones/admin/{creada['id']}/resolver otra vez (error de dominio)",
    409,
    requests.put(
        f"{BASE}/devoluciones/admin/{creada['id']}/resolver",
        json={"status": "aprobada"},
        headers=cabecera(admin),
        timeout=30,
    ),
)
final_stock = requests.get(
    f"{BASE}/inventario/stock/14", headers=cabecera(admin), timeout=30
).json()
final_movimientos = reintegros_http()
final_sql = reintegros_sql()
print(f"       stock del producto 14 final: {final_stock[0]['quantity']}")
print(f"       reintegros add/return final: API {len(final_movimientos)} · BD {final_sql}")

if despues_stock[0]["quantity"] != antes_stock[0]["quantity"] + 1:
    fallos.append(
        f"El stock no subió exactamente en 1: {antes_stock[0]['quantity']} -> "
        f"{despues_stock[0]['quantity']}"
    )
if len(despues_movimientos) - len(antes_movimientos) != 1:
    fallos.append(
        f"La API reporta {len(despues_movimientos) - len(antes_movimientos)} reintegros nuevos (se esperaba 1)"
    )
if despues_sql - antes_sql != 1:
    fallos.append(
        f"La BD reporta {despues_sql - antes_sql} reintegros nuevos del pedido 2 (se esperaba 1)"
    )
if final_stock[0]["quantity"] != despues_stock[0]["quantity"]:
    fallos.append("La segunda resolución volvió a mover el stock (debería ser idempotente)")
if final_sql != despues_sql:
    fallos.append("La segunda resolución volvió a registrar un reintegro (debería ser idempotente)")

print("\n=== 6. Limpieza (la base queda como estaba) ===")
cnx = conexion()
try:
    cnx.execute("DELETE FROM dbo.devolucion_detalle WHERE devolucion_id = ?;", creada["id"])
    cnx.execute("DELETE FROM dbo.devolucion WHERE id = ?;", creada["id"])
    cnx.execute(
        "DELETE FROM dbo.audit_inventory WHERE order_id = 2 AND action = 'add' "
        "AND reason = 'return';"
    )
    cnx.execute(
        "UPDATE dbo.stock SET quantity = ? WHERE product_id = 14 AND warehouse_id = 1;",
        antes_stock[0]["quantity"],
    )
    cnx.execute(
        "UPDATE dbo.shipping SET status = ? WHERE id = ?;", estado_envio_original, envio_id
    )
    cnx.execute("DELETE FROM dbo.audit_log WHERE id > ?;", audit_max_id)
    cnx.execute(
        "DELETE FROM dbo.audit_inventory WHERE id > ?;", movimiento_max_id
    )
    print(f"       devolución {creada['id']} eliminada")
    print(f"       stock del producto 14 restaurado a {antes_stock[0]['quantity']}")
    print(f"       envío {envio_id} restaurado a '{estado_envio_original}'")
    print(f"       bitácora restaurada (audit_log y audit_inventory hasta {audit_max_id})")
finally:
    cnx.close()

print()
if fallos:
    print(f"FALLOS ({len(fallos)}):")
    for fallo in fallos:
        print(f"  - {fallo}")
    raise SystemExit(1)
print("SMOKE OK: todas las comprobaciones pasaron.")