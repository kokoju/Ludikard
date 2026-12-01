"""Servicio de clientes: coordina el repositorio de clientes."""

from __future__ import annotations

from typing import Any

import pyodbc

from app.core.exceptions import NotFoundError, translating_sql_errors
from app.repositories.cliente_repo import ClienteRepository


class ClienteService:
    """Orquesta las operaciones de mantenimiento de clientes."""

    def __init__(self, repo: ClienteRepository) -> None:
        self.repo = repo

    def listar(
        self,
        connection: pyodbc.Connection,
        *,
        busqueda: str | None = None,
        is_active: bool | None = None,
        offset: int = 0,
        limit: int = 50,
    ) -> list[dict[str, Any]]:
        """Lista clientes con filtros."""
        with translating_sql_errors():
            return self.repo.listar(
                connection,
                busqueda=busqueda,
                is_active=is_active,
                offset=offset,
                limit=limit,
            )

    def obtener(self, connection: pyodbc.Connection, cliente_id: int) -> dict[str, Any]:
        """Obtiene un cliente por id."""
        with translating_sql_errors():
            cliente = self.repo.obtener_por_id(connection, cliente_id)
        if cliente is None:
            raise NotFoundError("El cliente no existe.")
        return cliente

    def actualizar(
        self, connection: pyodbc.Connection, cliente_id: int, cambios: dict[str, Any]
    ) -> dict[str, Any]:
        """Actualiza los datos de un cliente."""
        with translating_sql_errors():
            self.repo.actualizar(connection, cliente_id, **cambios)
            cliente = self.repo.obtener_por_id(connection, cliente_id)
        if cliente is None:
            raise NotFoundError("El cliente no existe.")
        return cliente

    def activar_desactivar(
        self,
        connection: pyodbc.Connection,
        cliente_id: int,
        is_active: bool,
        motivo: str | None = None,
    ) -> dict[str, Any]:
        """Activa o desactiva un cliente."""
        with translating_sql_errors():
            self.repo.activar_desactivar(connection, cliente_id, is_active, motivo)
            cliente = self.repo.obtener_por_id(connection, cliente_id)
        if cliente is None:
            raise NotFoundError("El cliente no existe.")
        return cliente
