"""Repositorio de inventario: ejecuta procedimientos almacenados de stock."""

from __future__ import annotations

from datetime import date
from typing import Any

import pyodbc

from app.database.session import call_procedure

# ---------------------------------------------------------------------------
# TODO (procedimientos almacenados pendientes de crear en database/):
# Este repositorio llama a los siguientes SP, que AÚN NO EXISTEN en la base
# de datos. Hay que crearlos con exactamente estos parámetros.
#
#   - sp_inventario_registrar_movimiento: @producto_id, @bodega_id, @cantidad, @accion, @motivo, @usuario_id | OUTPUT @movimiento_id
#   - sp_inventario_listar_stock: @busqueda, @producto_id, @bodega_id, @offset, @limit
#   - sp_inventario_obtener_stock: @producto_id, @bodega_id
#   - sp_inventario_productos_bajo_minimo: @bodega_id
#   - sp_inventario_listar_movimientos: @producto_id, @bodega_id, @desde, @hasta, @offset, @limit
#   - sp_inventario_listar_bodegas: (sin parámetros)
# ---------------------------------------------------------------------------


class InventarioRepository:
    """Acceso a datos de inventario mediante procedimientos almacenados."""

    def registrar_movimiento(
        self,
        connection: pyodbc.Connection,
        *,
        producto_id: int,
        bodega_id: int,
        cantidad: int,
        accion: str,
        motivo: str,
        usuario_id: int,
    ) -> int:
        """Registra entrada, salida o ajuste. Llama a `sp_inventario_registrar_movimiento`."""
        resultado = call_procedure(
            connection,
            "sp_inventario_registrar_movimiento",
            {
                "producto_id": producto_id,
                "bodega_id": bodega_id,
                "cantidad": cantidad,
                "accion": accion,
                "motivo": motivo,
                "usuario_id": usuario_id,
            },
            {"movimiento_id": "BIGINT"},
        )
        return int(resultado.outputs["movimiento_id"])

    def listar_stock(
        self,
        connection: pyodbc.Connection,
        *,
        busqueda: str | None = None,
        producto_id: int | None = None,
        bodega_id: int | None = None,
        offset: int = 0,
        limit: int = 100,
    ) -> list[dict[str, Any]]:
        """Consulta existencias. Llama a `sp_inventario_listar_stock`."""
        resultado = call_procedure(
            connection,
            "sp_inventario_listar_stock",
            {
                "busqueda": busqueda,
                "producto_id": producto_id,
                "bodega_id": bodega_id,
                "offset": offset,
                "limit": limit,
            },
        )
        return resultado.filas

    def obtener_stock(
        self,
        connection: pyodbc.Connection,
        producto_id: int,
        bodega_id: int | None = None,
    ) -> list[dict[str, Any]]:
        """Existencias de un producto. Llama a `sp_inventario_obtener_stock`."""
        resultado = call_procedure(
            connection,
            "sp_inventario_obtener_stock",
            {"producto_id": producto_id, "bodega_id": bodega_id},
        )
        return resultado.filas

    def productos_bajo_minimo(
        self, connection: pyodbc.Connection, *, bodega_id: int | None = None
    ) -> list[dict[str, Any]]:
        """Productos bajo mínimo. Llama a `sp_inventario_productos_bajo_minimo`."""
        resultado = call_procedure(
            connection,
            "sp_inventario_productos_bajo_minimo",
            {"bodega_id": bodega_id},
        )
        return resultado.filas

    def listar_movimientos(
        self,
        connection: pyodbc.Connection,
        *,
        producto_id: int | None = None,
        bodega_id: int | None = None,
        desde: date | None = None,
        hasta: date | None = None,
        offset: int = 0,
        limit: int = 100,
    ) -> list[dict[str, Any]]:
        """Historial de movimientos. Llama a `sp_inventario_listar_movimientos`."""
        resultado = call_procedure(
            connection,
            "sp_inventario_listar_movimientos",
            {
                "producto_id": producto_id,
                "bodega_id": bodega_id,
                "desde": desde,
                "hasta": hasta,
                "offset": offset,
                "limit": limit,
            },
        )
        return resultado.filas

    def listar_bodegas(self, connection: pyodbc.Connection) -> list[dict[str, Any]]:
        """Lista las bodegas. Llama a `sp_inventario_listar_bodegas`."""
        resultado = call_procedure(connection, "sp_inventario_listar_bodegas")
        return resultado.filas
