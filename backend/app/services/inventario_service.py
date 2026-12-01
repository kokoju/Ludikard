"""Servicio de inventario: coordina movimientos y consultas de existencias."""

from __future__ import annotations

from datetime import date
from typing import Any

import pyodbc

from app.core.exceptions import translating_sql_errors
from app.repositories.inventario_repo import InventarioRepository


class InventarioService:
    """Orquesta el registro de movimientos y las consultas de inventario."""

    def __init__(self, repo: InventarioRepository) -> None:
        self.repo = repo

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
    ) -> dict[str, Any]:
        """Registra una entrada, salida o ajuste de inventario.

        La validación de existencia no negativa vive en el procedimiento
        almacenado; Python no la reimplementa.
        """
        with translating_sql_errors():
            movimiento_id = self.repo.registrar_movimiento(
                connection,
                producto_id=producto_id,
                bodega_id=bodega_id,
                cantidad=cantidad,
                accion=accion,
                motivo=motivo,
                usuario_id=usuario_id,
            )
            movimientos = self.repo.listar_movimientos(
                connection, producto_id=producto_id, limit=1
            )
        return {
            "id": movimiento_id,
            "producto_id": producto_id,
            "warehouse_id": bodega_id,
            "action": accion,
            "reason": motivo,
            "quantity": cantidad,
            "movimiento": movimientos[0] if movimientos else None,
        }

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
        """Consulta las existencias."""
        with translating_sql_errors():
            return self.repo.listar_stock(
                connection,
                busqueda=busqueda,
                producto_id=producto_id,
                bodega_id=bodega_id,
                offset=offset,
                limit=limit,
            )

    def obtener_stock(
        self,
        connection: pyodbc.Connection,
        producto_id: int,
        bodega_id: int | None = None,
    ) -> list[dict[str, Any]]:
        """Existencias de un producto."""
        with translating_sql_errors():
            return self.repo.obtener_stock(connection, producto_id, bodega_id)

    def productos_bajo_minimo(
        self, connection: pyodbc.Connection, *, bodega_id: int | None = None
    ) -> list[dict[str, Any]]:
        """Productos cuya existencia está por debajo del mínimo."""
        with translating_sql_errors():
            return self.repo.productos_bajo_minimo(connection, bodega_id=bodega_id)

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
        """Historial de movimientos de inventario."""
        with translating_sql_errors():
            return self.repo.listar_movimientos(
                connection,
                producto_id=producto_id,
                bodega_id=bodega_id,
                desde=desde,
                hasta=hasta,
                offset=offset,
                limit=limit,
            )

    def listar_bodegas(self, connection: pyodbc.Connection) -> list[dict[str, Any]]:
        """Lista las bodegas registradas."""
        with translating_sql_errors():
            return self.repo.listar_bodegas(connection)
