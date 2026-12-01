"""Servicio de direcciones: coordina el repositorio de direcciones."""

from __future__ import annotations

from typing import Any

import pyodbc

from app.core.exceptions import NotFoundError, translating_sql_errors
from app.repositories.direccion_repo import DireccionRepository
from app.schemas.direccion_schema import DireccionCrear


class DireccionService:
    """Orquesta las direcciones de entrega del cliente autenticado."""

    def __init__(self, repo: DireccionRepository) -> None:
        self.repo = repo

    def crear(
        self, connection: pyodbc.Connection, usuario_id: int, datos: DireccionCrear
    ) -> dict[str, Any]:
        """Crea una dirección a nombre del cliente autenticado."""
        with translating_sql_errors():
            direccion_id = self.repo.crear(
                connection,
                usuario_id,
                province=datos.province,
                city=datos.city,
                zip_code=datos.zip_code,
                line_1=datos.line_1,
                line_2=datos.line_2,
                latitude=datos.latitude,
                longitude=datos.longitude,
            )
            direccion = self.repo.obtener_por_id(connection, direccion_id, usuario_id)
        if direccion is None:
            raise NotFoundError("No se pudo leer la dirección recién creada.")
        return direccion

    def listar(self, connection: pyodbc.Connection, usuario_id: int) -> list[dict[str, Any]]:
        """Lista las direcciones del cliente autenticado."""
        with translating_sql_errors():
            return self.repo.listar(connection, usuario_id)

    def obtener(
        self, connection: pyodbc.Connection, direccion_id: int, usuario_id: int
    ) -> dict[str, Any]:
        """Obtiene una dirección propia."""
        with translating_sql_errors():
            direccion = self.repo.obtener_por_id(connection, direccion_id, usuario_id)
        if direccion is None:
            raise NotFoundError("La dirección no existe.")
        return direccion

    def actualizar(
        self,
        connection: pyodbc.Connection,
        direccion_id: int,
        usuario_id: int,
        cambios: dict[str, Any],
    ) -> dict[str, Any]:
        """Actualiza una dirección propia."""
        with translating_sql_errors():
            self.repo.actualizar(connection, direccion_id, usuario_id, **cambios)
            direccion = self.repo.obtener_por_id(connection, direccion_id, usuario_id)
        if direccion is None:
            raise NotFoundError("La dirección no existe.")
        return direccion

    def eliminar(
        self, connection: pyodbc.Connection, direccion_id: int, usuario_id: int
    ) -> None:
        """Elimina una dirección propia (si no está referenciada por un envío)."""
        with translating_sql_errors():
            self.repo.eliminar(connection, direccion_id, usuario_id)
