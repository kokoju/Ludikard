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

    def permiso(self, connection: pyodbc.Connection, producto_id: int, usuario_id: int) -> dict[str, Any]:
        with translating_sql_errors():
            return self.repo.permiso(connection, producto_id, usuario_id)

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

    def listar_mias(
        self, connection: pyodbc.Connection, usuario_id: int, *, offset: int, limit: int,
    ) -> list[dict[str, Any]]:
        """Reseñas escritas por el cliente autenticado."""
        with translating_sql_errors():
            return self.repo.listar_por_usuario(connection, usuario_id, offset=offset, limit=limit)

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

    def listar_todas(
        self,
        connection: pyodbc.Connection,
        *,
        estado: str | None = None,
        puntaje: int | None = None,
        producto_id: int | None = None,
        offset: int = 0,
        limit: int = 50,
    ) -> list[dict[str, Any]]:
        """Todas las reseñas para moderar (administración)."""
        with translating_sql_errors():
            return self.repo.listar_todas(
                connection,
                estado=estado,
                puntaje=puntaje,
                producto_id=producto_id,
                offset=offset,
                limit=limit,
            )

    def aprobar(
        self, connection: pyodbc.Connection, resena_id: int, usuario_id: int
    ) -> dict[str, Any]:
        """Aprueba (reactiva) una reseña."""
        with translating_sql_errors():
            self.repo.aprobar(connection, resena_id, usuario_id)
            resena = self.repo.obtener_moderacion(connection, resena_id)
        if resena is None:
            raise NotFoundError("La reseña no existe.")
        return resena

    def descartar_spam(
        self, connection: pyodbc.Connection, resena_id: int, usuario_id: int
    ) -> dict[str, Any]:
        """Descarta una reseña (borrado lógico)."""
        with translating_sql_errors():
            self.repo.descartar_spam(connection, resena_id, usuario_id)
            resena = self.repo.obtener_moderacion(connection, resena_id)
        if resena is None:
            raise NotFoundError("La reseña no existe.")
        return resena
