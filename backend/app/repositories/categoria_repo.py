"""Repositorio de categorías: ejecuta procedimientos almacenados de `categories`."""

from __future__ import annotations

from typing import Any

import pyodbc

from app.database.session import call_procedure

# ---------------------------------------------------------------------------
# TODO (procedimientos almacenados pendientes de crear en database/):
# Este repositorio llama a los siguientes SP, que AÚN NO EXISTEN en la base
# de datos. Hay que crearlos con exactamente estos parámetros.
#
#   - sp_categorias_crear: @name | OUTPUT @categoria_id
#   - sp_categorias_listar: @busqueda, @is_active, @offset, @limit
#   - sp_categorias_obtener_por_id: @categoria_id
#   - sp_categorias_actualizar: @categoria_id, @name
#   - sp_categorias_activar_desactivar: @categoria_id, @is_active
# ---------------------------------------------------------------------------


class CategoriaRepository:
    """Acceso a datos de categorías mediante procedimientos almacenados."""

    def crear(self, connection: pyodbc.Connection, *, name: str) -> int:
        """Crea una categoría. Llama a `sp_categorias_crear`."""
        resultado = call_procedure(
            connection, "sp_categorias_crear", {"name": name}, {"categoria_id": "BIGINT"}
        )
        return int(resultado.outputs["categoria_id"])

    def listar(
        self,
        connection: pyodbc.Connection,
        *,
        busqueda: str | None = None,
        is_active: bool | None = None,
        offset: int = 0,
        limit: int = 100,
    ) -> list[dict[str, Any]]:
        """Lista categorías con filtros. Llama a `sp_categorias_listar`."""
        resultado = call_procedure(
            connection,
            "sp_categorias_listar",
            {
                "busqueda": busqueda,
                "is_active": is_active,
                "offset": offset,
                "limit": limit,
            },
        )
        return resultado.filas

    def obtener_por_id(
        self, connection: pyodbc.Connection, categoria_id: int
    ) -> dict[str, Any] | None:
        """Obtiene una categoría por id. Llama a `sp_categorias_obtener_por_id`."""
        resultado = call_procedure(
            connection, "sp_categorias_obtener_por_id", {"categoria_id": categoria_id}
        )
        return resultado.filas[0] if resultado.filas else None

    def actualizar(
        self, connection: pyodbc.Connection, categoria_id: int, *, name: str
    ) -> None:
        """Actualiza una categoría. Llama a `sp_categorias_actualizar`."""
        call_procedure(
            connection,
            "sp_categorias_actualizar",
            {"categoria_id": categoria_id, "name": name},
        )

    def activar_desactivar(
        self, connection: pyodbc.Connection, categoria_id: int, is_active: bool
    ) -> None:
        """Activa o desactiva una categoría. Llama a `sp_categorias_activar_desactivar`."""
        call_procedure(
            connection,
            "sp_categorias_activar_desactivar",
            {"categoria_id": categoria_id, "is_active": is_active},
        )
