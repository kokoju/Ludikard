"""Servicio de categorías: coordina el repositorio de categorías."""

from __future__ import annotations

from typing import Any

import pyodbc

from app.core.exceptions import NotFoundError, translating_sql_errors
from app.repositories.categoria_repo import CategoriaRepository
from app.schemas.categoria_schema import CategoriaCrear


class CategoriaService:
    """Orquesta las operaciones del catálogo de categorías."""

    def __init__(self, repo: CategoriaRepository) -> None:
        self.repo = repo

    def crear(self, connection: pyodbc.Connection, datos: CategoriaCrear) -> dict[str, Any]:
        """Crea una categoría y devuelve el registro completo."""
        with translating_sql_errors():
            categoria_id = self.repo.crear(connection, name=datos.name)
            categoria = self.repo.obtener_por_id(connection, categoria_id)
        if categoria is None:
            raise NotFoundError("No se pudo leer la categoría recién creada.")
        return categoria

    def listar(
        self,
        connection: pyodbc.Connection,
        *,
        busqueda: str | None = None,
        is_active: bool | None = None,
        offset: int = 0,
        limit: int = 100,
    ) -> list[dict[str, Any]]:
        """Lista categorías con filtros."""
        with translating_sql_errors():
            return self.repo.listar(
                connection,
                busqueda=busqueda,
                is_active=is_active,
                offset=offset,
                limit=limit,
            )

    def obtener(self, connection: pyodbc.Connection, categoria_id: int) -> dict[str, Any]:
        """Obtiene una categoría por id."""
        with translating_sql_errors():
            categoria = self.repo.obtener_por_id(connection, categoria_id)
        if categoria is None:
            raise NotFoundError("La categoría no existe.")
        return categoria

    def actualizar(
        self, connection: pyodbc.Connection, categoria_id: int, cambios: dict[str, Any]
    ) -> dict[str, Any]:
        """Actualiza una categoría."""
        with translating_sql_errors():
            self.repo.actualizar(connection, categoria_id, **cambios)
            categoria = self.repo.obtener_por_id(connection, categoria_id)
        if categoria is None:
            raise NotFoundError("La categoría no existe.")
        return categoria

    def activar_desactivar(
        self, connection: pyodbc.Connection, categoria_id: int, is_active: bool
    ) -> dict[str, Any]:
        """Activa o desactiva una categoría."""
        with translating_sql_errors():
            self.repo.activar_desactivar(connection, categoria_id, is_active)
            categoria = self.repo.obtener_por_id(connection, categoria_id)
        if categoria is None:
            raise NotFoundError("La categoría no existe.")
        return categoria
