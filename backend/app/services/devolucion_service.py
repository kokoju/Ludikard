"""Servicio de devoluciones: coordina solicitudes, consultas y resoluciones.

Las reglas que видran de la base de datos (pedido del cliente, estado
`delivered`/`completed`, cantidades devueltas, reintegro único de
existencias) viven en los procedimientos almacenados; Python solo coordina.
"""

from __future__ import annotations

from datetime import date
from typing import Any

import pyodbc

from app.core.exceptions import NotFoundError, translating_sql_errors
from app.repositories.devolucion_repo import DevolucionRepository
from app.schemas.devolucion_schema import DevolucionSolicitar


class DevolucionService:
    """Orquesta el ciclo de vida de las devoluciones."""

    def __init__(self, repo: DevolucionRepository) -> None:
        self.repo = repo

    def solicitar(
        self,
        connection: pyodbc.Connection,
        usuario_id: int,
        datos: DevolucionSolicitar,
    ) -> dict[str, Any]:
        """Registra la devolución del cliente y devuelve la ficha."""
        with translating_sql_errors():
            devolucion_id = self.repo.solicitar(
                connection,
                pedido_id=datos.order_id,
                usuario_id=usuario_id,
                motivo=datos.reason,
                detalle=[linea.model_dump() for linea in datos.detail],
            )
            devolucion = self.repo.obtener_por_id(connection, devolucion_id)
        if devolucion is None:
            raise NotFoundError("No se pudo leer la devolución recién registrada.")
        return devolucion

    def obtener(
        self,
        connection: pyodbc.Connection,
        devolucion_id: int,
        usuario_id: int | None = None,
    ) -> dict[str, Any]:
        """Devuelve una devolución; un cliente solo ve las suyas."""
        with translating_sql_errors():
            devolucion = self.repo.obtener_por_id(connection, devolucion_id, usuario_id)
        if devolucion is None:
            raise NotFoundError("La devolución no existe.")
        return devolucion

    def listar_propias(
        self,
        connection: pyodbc.Connection,
        usuario_id: int,
        *,
        estado: str | None = None,
        offset: int = 0,
        limit: int = 50,
    ) -> list[dict[str, Any]]:
        """Devoluciones del cliente autenticado."""
        with translating_sql_errors():
            return self.repo.listar_propias(
                connection,
                usuario_id,
                estado=estado,
                offset=offset,
                limit=limit,
            )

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
        """Lista todas las devoluciones (administración)."""
        with translating_sql_errors():
            return self.repo.listar_todas(
                connection,
                estado=estado,
                pedido_id=pedido_id,
                usuario_id=usuario_id,
                desde=desde,
                hasta=hasta,
                offset=offset,
                limit=limit,
            )

    def resolver(
        self,
        connection: pyodbc.Connection,
        devolucion_id: int,
        estado: str,
        usuario_id: int,
    ) -> dict[str, Any]:
        """Resuelve la devolución (aprobar, rechazar o completar)."""
        with translating_sql_errors():
            self.repo.resolver(connection, devolucion_id, estado, usuario_id)
            devolucion = self.repo.obtener_por_id(connection, devolucion_id)
        if devolucion is None:
            raise NotFoundError("La devolución no existe.")
        return devolucion
