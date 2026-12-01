"""Servicio de pedidos: coordina checkout, estados, cancelación e historial.

El checkout atómico, las transiciones de estado, la cancelación con reintegro
único de existencias y el cálculo de totales viven en los procedimientos
almacenados. Python solo llama al SP y devuelve el resultado.
"""

from __future__ import annotations

from datetime import date
from typing import Any

import pyodbc

from app.core.exceptions import (
    NotFoundError,
    PermisosInsuficientesError,
    translating_sql_errors,
)
from app.repositories.pedido_repo import PedidoRepository
from app.schemas.pedido_schema import PedidoConfirmar


class PedidoService:
    """Orquesta el ciclo de vida de los pedidos."""

    def __init__(self, repo: PedidoRepository) -> None:
        self.repo = repo

    def confirmar(
        self, connection: pyodbc.Connection, usuario_id: int, datos: PedidoConfirmar
    ) -> dict[str, Any]:
        """Confirma el pedido: el SP valida stock, precios y descuentos en una transacción."""
        with translating_sql_errors():
            pedido_id = self.repo.confirmar(
                connection,
                usuario_id,
                direccion_id=datos.address_id,
                metodo_pago=datos.method,
                referencia=datos.referencia,
                codigo_cupon=datos.coupon_code,
            )
            pedido = self.repo.obtener_detalle(connection, pedido_id, usuario_id)
        if pedido is None:
            raise NotFoundError("No se pudo leer el pedido recién confirmado.")
        return pedido

    def cambiar_estado(
        self, connection: pyodbc.Connection, pedido_id: int, estado: str, usuario_id: int
    ) -> dict[str, Any]:
        """Cambia el estado del pedido (administración)."""
        with translating_sql_errors():
            self.repo.cambiar_estado(connection, pedido_id, estado, usuario_id)
            pedido = self.repo.obtener_detalle(connection, pedido_id)
        if pedido is None:
            raise NotFoundError("El pedido no existe.")
        return pedido

    def cancelar(
        self,
        connection: pyodbc.Connection,
        pedido_id: int,
        usuario_id: int,
        motivo: str | None = None,
        es_admin: bool = False,
    ) -> dict[str, Any]:
        """Cancela el pedido y reintegran existencias una sola vez."""
        with translating_sql_errors():
            self.repo.cancelar(connection, pedido_id, usuario_id, motivo)
            pedido = self.repo.obtener_detalle(connection, pedido_id)
        if pedido is None:
            raise NotFoundError("El pedido no existe.")
        if not es_admin and pedido.get("user_id") != usuario_id:
            raise PermisosInsuficientesError("El pedido no pertenece al usuario autenticado.")
        return pedido

    def historial_cliente(
        self,
        connection: pyodbc.Connection,
        usuario_id: int,
        *,
        estado: str | None = None,
        desde: date | None = None,
        hasta: date | None = None,
        offset: int = 0,
        limit: int = 50,
    ) -> list[dict[str, Any]]:
        """Historial de pedidos del cliente autenticado."""
        with translating_sql_errors():
            return self.repo.historial_cliente(
                connection,
                usuario_id,
                estado=estado,
                desde=desde,
                hasta=hasta,
                offset=offset,
                limit=limit,
            )

    def listar_todos(
        self,
        connection: pyodbc.Connection,
        *,
        estado: str | None = None,
        cliente_id: int | None = None,
        desde: date | None = None,
        hasta: date | None = None,
        offset: int = 0,
        limit: int = 100,
    ) -> list[dict[str, Any]]:
        """Lista todos los pedidos (administración)."""
        with translating_sql_errors():
            return self.repo.listar_todos(
                connection,
                estado=estado,
                cliente_id=cliente_id,
                desde=desde,
                hasta=hasta,
                offset=offset,
                limit=limit,
            )

    def detalle(
        self,
        connection: pyodbc.Connection,
        pedido_id: int,
        usuario_id: int | None = None,
        es_admin: bool = False,
    ) -> dict[str, Any]:
        """Detalle del pedido; un cliente solo puede ver los suyos."""
        with translating_sql_errors():
            pedido = self.repo.obtener_detalle(connection, pedido_id, usuario_id)
        if pedido is None:
            raise NotFoundError("El pedido no existe.")
        if not es_admin and pedido.get("user_id") != usuario_id:
            raise PermisosInsuficientesError("El pedido no pertenece al usuario autenticado.")
        return pedido
