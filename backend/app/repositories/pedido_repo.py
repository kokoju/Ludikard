"""Repositorio de pedidos: ejecuta procedimientos almacenados de pedidos."""

from __future__ import annotations

from datetime import date
from typing import Any

import pyodbc

from app.database.session import call_procedure
from app.database.transformadores import materializar_pedido

# ---------------------------------------------------------------------------
# Contrato con los procedimientos almacenados (`database/sql/03_procedimientos.sql`).
#
#   - sp_pedidos_confirmar: @usuario_id, @direccion_id, @metodo_pago,
#     @referencia, @codigo_cupon | OUTPUT @pedido_id
#   - sp_pedidos_cambiar_estado: @pedido_id, @estado, @usuario_id
#   - sp_pedidos_cancelar: @pedido_id, @usuario_id, @motivo
#   - sp_pedidos_historial_cliente: @usuario_id, @estado, @desde, @hasta,
#     @offset, @limit
#   - sp_pedidos_listar_todos: @estado, @cliente_id, @desde, @hasta,
#     @offset, @limit
#   - sp_pedidos_obtener_detalle: @pedido_id, @usuario_id
#
# Las columnas `details`, `shipping`, `payment` y `status_history` de
# `sp_pedidos_obtener_detalle` regresan como JSON serializado y se
# materializan con `materializar_pedido`.
# ---------------------------------------------------------------------------


class PedidoRepository:
    """Acceso a datos de pedidos mediante procedimientos almacenados."""

    def confirmar(
        self,
        connection: pyodbc.Connection,
        usuario_id: int,
        *,
        direccion_id: int,
        metodo_pago: str,
        referencia: str,
        codigo_cupon: str | None = None,
    ) -> int:
        """Confirma el pedido de forma atómica. Llama a `sp_pedidos_confirmar`."""
        resultado = call_procedure(
            connection,
            "sp_pedidos_confirmar",
            {
                "usuario_id": usuario_id,
                "direccion_id": direccion_id,
                "metodo_pago": metodo_pago,
                "referencia": referencia,
                "codigo_cupon": codigo_cupon,
            },
            {"pedido_id": "BIGINT"},
        )
        return int(resultado.outputs["pedido_id"])

    def cambiar_estado(
        self, connection: pyodbc.Connection, pedido_id: int, estado: str, usuario_id: int
    ) -> None:
        """Cambia el estado del pedido. Llama a `sp_pedidos_cambiar_estado`."""
        call_procedure(
            connection,
            "sp_pedidos_cambiar_estado",
            {"pedido_id": pedido_id, "estado": estado, "usuario_id": usuario_id},
        )

    def cancelar(
        self,
        connection: pyodbc.Connection,
        pedido_id: int,
        usuario_id: int,
        motivo: str | None = None,
    ) -> None:
        """Cancela el pedido y devuelve existencias. Llama a `sp_pedidos_cancelar`."""
        call_procedure(
            connection,
            "sp_pedidos_cancelar",
            {"pedido_id": pedido_id, "usuario_id": usuario_id, "motivo": motivo},
        )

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
        """Historial de pedidos del cliente. Llama a `sp_pedidos_historial_cliente`."""
        resultado = call_procedure(
            connection,
            "sp_pedidos_historial_cliente",
            {
                "usuario_id": usuario_id,
                "estado": estado,
                "desde": desde,
                "hasta": hasta,
                "offset": offset,
                "limit": limit,
            },
        )
        return resultado.filas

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
        """Lista todos los pedidos (administración). Llama a `sp_pedidos_listar_todos`."""
        resultado = call_procedure(
            connection,
            "sp_pedidos_listar_todos",
            {
                "estado": estado,
                "cliente_id": cliente_id,
                "desde": desde,
                "hasta": hasta,
                "offset": offset,
                "limit": limit,
            },
        )
        return resultado.filas

    def obtener_detalle(
        self,
        connection: pyodbc.Connection,
        pedido_id: int,
        usuario_id: int | None = None,
    ) -> dict[str, Any] | None:
        """Detalle completo del pedido. Llama a `sp_pedidos_obtener_detalle`."""
        resultado = call_procedure(
            connection,
            "sp_pedidos_obtener_detalle",
            {"pedido_id": pedido_id, "usuario_id": usuario_id},
        )
        if not resultado.filas:
            return None
        return materializar_pedido(resultado.filas[0])
