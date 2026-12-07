"""Repositorio de devoluciones: ejecuta los procedimientos del dominio."""

from __future__ import annotations

from datetime import date
from typing import Any

import pyodbc

from app.database.session import call_procedure
from app.database.transformadores import materializar_devolucion

# -------------------------------------------------------------------------
# Contrato con los procedimientos almacenados (`database/sql/03_procedimientos.sql`).
#
#   - sp_devoluciones_solicitar: @pedido_id, @usuario_id, @motivo, @detalle
#     (CSV "producto_id:cantidad") | OUTPUT @devolucion_id
#   - sp_devoluciones_obtener_por_id: @devolucion_id, @usuario_id=NULL
#   - sp_devoluciones_listar_propias: @usuario_id, @estado, @offset, @limit
#   - sp_devoluciones_listar_todas: @estado, @pedido_id, @usuario_id, @desde,
#     @hasta, @offset, @limit
#   - sp_devoluciones_resolver: @devolucion_id, @estado, @usuario_id
#
# La columna `detail` de las respuestas llega como texto JSON y se
# materializa en `app.database.transformadores`.
# ---------------------------------------------------------------------------


class DevolucionRepository:
    """Acceso a datos de devoluciones mediante procedimientos almacenados."""

    def solicitar(
        self,
        connection: pyodbc.Connection,
        *,
        pedido_id: int,
        usuario_id: int,
        motivo: str,
        detalle: list[dict[str, Any]],
    ) -> int:
        """Registra la devolución. Llama a `sp_devoluciones_solicitar`."""
        lineas = ",".join(
            f"{int(linea['product_id'])}:{int(linea['quantity'])}" for linea in detalle
        )
        resultado = call_procedure(
            connection,
            "sp_devoluciones_solicitar",
            {
                "pedido_id": pedido_id,
                "usuario_id": usuario_id,
                "motivo": motivo,
                "detalle": lineas,
            },
            {"devolucion_id": "BIGINT"},
        )
        return int(resultado.outputs["devolucion_id"])

    def obtener_por_id(
        self,
        connection: pyodbc.Connection,
        devolucion_id: int,
        usuario_id: int | None = None,
    ) -> dict[str, Any] | None:
        """Devolución por id. Llama a `sp_devoluciones_obtener_por_id`."""
        resultado = call_procedure(
            connection,
            "sp_devoluciones_obtener_por_id",
            {"devolucion_id": devolucion_id, "usuario_id": usuario_id},
        )
        if not resultado.filas:
            return None
        return materializar_devolucion(resultado.filas[0])

    def listar_propias(
        self,
        connection: pyodbc.Connection,
        usuario_id: int,
        *,
        estado: str | None = None,
        offset: int = 0,
        limit: int = 50,
    ) -> list[dict[str, Any]]:
        """Devoluciones del cliente. Llama a `sp_devoluciones_listar_propias`."""
        resultado = call_procedure(
            connection,
            "sp_devoluciones_listar_propias",
            {
                "usuario_id": usuario_id,
                "estado": estado,
                "offset": offset,
                "limit": limit,
            },
        )
        return [materializar_devolucion(fila) for fila in resultado.filas]

    def listar_todas(
        self,
        connection: pyodbc.Connection,
        *,
        estado: str | None = None,
        pedido_id: int | None = None,
        usuario_id: int | None = None,
        desde: date | None = None,
        hasta: date | None = None,
        offset: int = 0,
        limit: int = 50,
    ) -> list[dict[str, Any]]:
        """Todas las devoluciones. Llama a `sp_devoluciones_listar_todas`."""
        resultado = call_procedure(
            connection,
            "sp_devoluciones_listar_todas",
            {
                "estado": estado,
                "pedido_id": pedido_id,
                "usuario_id": usuario_id,
                "desde": desde,
                "hasta": hasta,
                "offset": offset,
                "limit": limit,
            },
        )
        return [materializar_devolucion(fila) for fila in resultado.filas]

    def resolver(
        self,
        connection: pyodbc.Connection,
        devolucion_id: int,
        estado: str,
        usuario_id: int,
    ) -> None:
        """Resuelve la devolución. Llama a `sp_devoluciones_resolver`."""
        call_procedure(
            connection,
            "sp_devoluciones_resolver",
            {
                "devolucion_id": devolucion_id,
                "estado": estado,
                "usuario_id": usuario_id,
            },
        )
