"""Servicio de reseñas: coordina el repositorio de reseñas.

La regla de una reseña por cliente y producto comprado la valida el
procedimiento almacenado, no Python.
"""

from __future__ import annotations

from typing import Any

import pyodbc

from app.core.exceptions import NotFoundError, translating_sql_errors
from app.repositories.resena_repo import ResenaRepository
from app.schemas.resena_schema import ResenaCrear


class ResenaService:
    """Orquesta la creación y consulta de reseñas."""

    def __init__(self, repo: ResenaRepository) -> None:
        self.repo = repo

    def crear(
        self, connection: pyodbc.Connection, usuario_id: int, datos: ResenaCrear
    ) -> dict[str, Any]:
        """Crea una reseña para un producto."""
        with translating_sql_errors():
            resena_id = self.repo.crear(
                connection,
                producto_id=datos.product_id,
                usuario_id=usuario_id,
                puntaje=datos.score,
                comentario=datos.content,
            )
            resena = self.repo.obtener_por_id(connection, resena_id, usuario_id)
        if resena is None:
            raise NotFoundError("No se pudo leer la reseña recién creada.")
        return resena

    def listar_por_producto(
        self, connection: pyodbc.Connection, producto_id: int
    ) -> list[dict[str, Any]]:
        """Reseñas públicas de un producto."""
        with translating_sql_errors():
            return self.repo.listar_por_producto(connection, producto_id)

    def listar_mias(self, connection: pyodbc.Connection, usuario_id: int) -> list[dict[str, Any]]:
        """Reseñas escritas por el cliente autenticado."""
        with translating_sql_errors():
            return self.repo.listar_por_usuario(connection, usuario_id)

    def actualizar(
        self,
        connection: pyodbc.Connection,
        resena_id: int,
        usuario_id: int,
        *,
        puntaje: int,
        comentario: str | None = None,
    ) -> dict[str, Any]:
        """Actualiza una reseña propia."""
        with translating_sql_errors():
            self.repo.actualizar(
                connection, resena_id, usuario_id, puntaje=puntaje, comentario=comentario
            )
            resena = self.repo.obtener_por_id(connection, resena_id, usuario_id)
        if resena is None:
            raise NotFoundError("La reseña no existe.")
        return resena

    def eliminar(self, connection: pyodbc.Connection, resena_id: int, usuario_id: int) -> None:
        """Elimina una reseña propia."""
        with translating_sql_errors():
            self.repo.eliminar(connection, resena_id, usuario_id)
