"""Materialización de las columnas que SQL Server devuelve como texto JSON.

Varios procedimientos almacenados agregan datos con `FOR JSON PATH` o con
`STRING_AGG` entre corchetes, así que las columnas llegan al driver como
`nvarchar` con el JSON serializado, no como una lista o un objeto.

Los schemas Pydantic declaran el tipo real (`list[...]`, modelos), de modo que
el repositorio convierte el texto en la estructura declarada **antes** de que
el servicio o el router la validen. Aquí no se ejecuta SQL: solo se interpreta
el texto que el procedimiento ya devolvió.
"""

from __future__ import annotations

import json
from typing import Any


def lista_json(valor: Any) -> list[Any]:
    """Convierte una columna JSON serializada en una lista.

    Devuelve una lista vacía cuando el valor es `NULL`, vacío o `[]`, que es
    lo que los procedimientos usan para indicar "sin elementos".
    """
    if valor is None:
        return []
    if isinstance(valor, list):
        return list(valor)
    texto = str(valor).strip()
    if not texto or texto == "[]":
        return []
    if not texto.startswith("["):
        # La base podría devolver una lista CSV en lugar de JSON.
        return [parte.strip() for parte in texto.split(",") if parte.strip()]
    return list(json.loads(texto))


def objeto_json(valor: Any) -> dict[str, Any] | None:
    """Convierte una columna JSON serializada en un objeto (o `None`).

    Devuelve `None` cuando el valor es `NULL` o vacío, que es lo que los
    procedimientos usan para indicar "sin registro".
    """
    if valor is None:
        return None
    if isinstance(valor, dict):
        return dict(valor)
    texto = str(valor).strip()
    if not texto or texto == "null":
        return None
    return dict(json.loads(texto))


def materializar_producto(fila: dict[str, Any]) -> dict[str, Any]:
    """Convierte las columnas agregadas de un producto a listas reales."""
    fila["category_ids"] = lista_json(fila.get("category_ids"))
    fila["category_names"] = lista_json(fila.get("category_names"))
    fila["image_urls"] = lista_json(fila.get("image_urls"))
    return fila


def materializar_carrito(fila: dict[str, Any]) -> dict[str, Any]:
    """Convierte la columna `items` del carrito a una lista real."""
    fila["items"] = lista_json(fila.get("items"))
    return fila


def materializar_pedido(fila: dict[str, Any]) -> dict[str, Any]:
    """Convierte las columnas JSON del detalle de un pedido."""
    fila["details"] = lista_json(fila.get("details"))
    fila["shipping"] = objeto_json(fila.get("shipping"))
    fila["payment"] = objeto_json(fila.get("payment"))
    fila["status_history"] = lista_json(fila.get("status_history"))
    return fila


def materializar_devolucion(fila: dict[str, Any]) -> dict[str, Any]:
    """Convierte la columna `detail` (JSON) de una devolución a una lista real."""
    fila["detail"] = lista_json(fila.get("detail"))
    return fila
