"""Servicio de marcas: coordina el repositorio de marcas."""

from __future__ import annotations

from typing import Any

import pyodbc

from app.core.exceptions import NotFoundError, translating_sql_errors
from app.repositories.marca_repo import MarcaRepository
from app.schemas.marca_schema import MarcaCrear


class MarcaService:
    """Orquesta las operaciones del catálogo de marcas."""

    def __init__(self, repo: MarcaRepository) -> None:
        self.repo = repo

    def crear(self, connection: pyodbc.Connection, datos: MarcaCrear) -> dict[str, Any]:
        """Crea una marca y devuelve el registro completo."""
        with translating_sql_errors():
            marca_id = self.repo.crear(
                connection,
                name=datos.name,
                slug=datos.slug,
                web_url=datos.web_url,
                logo_url=datos.logo_url,
                description=datos.description,
            )
            marca = self.repo.obtener_por_id(connection, marca_id)
        if marca is None:
            raise NotFoundError("No se pudo leer la marca recién creada.")
        return marca

    def listar(
        self,
        connection: pyodbc.Connection,
        *,
        busqueda: str | None = None,
        is_active: bool | None = None,
        offset: int = 0,
        limit: int = 100,
    ) -> list[dict[str, Any]]:
        """Lista marcas con filtros."""
        with translating_sql_errors():
            return self.repo.listar(
                connection,
                busqueda=busqueda,
                is_active=is_active,
                offset=offset,
                limit=limit,
            )

    def obtener(self, connection: pyodbc.Connection, marca_id: int) -> dict[str, Any]:
        """Obtiene una marca por id."""
        with translating_sql_errors():
            marca = self.repo.obtener_por_id(connection, marca_id)
        if marca is None:
            raise NotFoundError("La marca no existe.")
        return marca

    def actualizar(
        self, connection: pyodbc.Connection, marca_id: int, cambios: dict[str, Any]
    ) -> dict[str, Any]:
        """Actualiza una marca."""
        with translating_sql_errors():
            self.repo.actualizar(connection, marca_id, **cambios)
            marca = self.repo.obtener_por_id(connection, marca_id)
        if marca is None:
            raise NotFoundError("La marca no existe.")
        return marca

    def activar_desactivar(
        self, connection: pyodbc.Connection, marca_id: int, is_active: bool
    ) -> dict[str, Any]:
        """Activa o desactiva una marca."""
        with translating_sql_errors():
            self.repo.activar_desactivar(connection, marca_id, is_active)
            marca = self.repo.obtener_por_id(connection, marca_id)
        if marca is None:
            raise NotFoundError("La marca no existe.")
        return marca
