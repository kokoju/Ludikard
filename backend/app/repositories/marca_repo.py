"""Repositorio de marcas: ejecuta procedimientos almacenados de `brands`."""

from __future__ import annotations

from typing import Any

import pyodbc

from app.database.session import call_procedure

# ---------------------------------------------------------------------------
# TODO (procedimientos almacenados pendientes de crear en database/):
# Este repositorio llama a los siguientes SP, que AÚN NO EXISTEN en la base
# de datos. Hay que crearlos con exactamente estos parámetros.
#
#   - sp_marcas_crear: @name, @slug, @web_url, @logo_url, @description | OUTPUT @marca_id
#   - sp_marcas_listar: @busqueda, @is_active, @offset, @limit
#   - sp_marcas_obtener_por_id: @marca_id
#   - sp_marcas_actualizar: @marca_id, @name, @slug, @web_url, @logo_url, @description
#   - sp_marcas_activar_desactivar: @marca_id, @is_active
# ---------------------------------------------------------------------------


class MarcaRepository:
    """Acceso a datos de marcas mediante procedimientos almacenados."""

    def crear(
        self,
        connection: pyodbc.Connection,
        *,
        name: str,
        slug: str,
        web_url: str | None = None,
        logo_url: str | None = None,
        description: str | None = None,
    ) -> int:
        """Crea una marca. Llama a `sp_marcas_crear`."""
        resultado = call_procedure(
            connection,
            "sp_marcas_crear",
            {
                "name": name,
                "slug": slug,
                "web_url": web_url,
                "logo_url": logo_url,
                "description": description,
            },
            {"marca_id": "BIGINT"},
        )
        return int(resultado.outputs["marca_id"])

    def listar(
        self,
        connection: pyodbc.Connection,
        *,
        busqueda: str | None = None,
        is_active: bool | None = None,
        offset: int = 0,
        limit: int = 100,
    ) -> list[dict[str, Any]]:
        """Lista marcas con filtros. Llama a `sp_marcas_listar`."""
        resultado = call_procedure(
            connection,
            "sp_marcas_listar",
            {
                "busqueda": busqueda,
                "is_active": is_active,
                "offset": offset,
                "limit": limit,
            },
        )
        return resultado.filas

    def obtener_por_id(
        self, connection: pyodbc.Connection, marca_id: int
    ) -> dict[str, Any] | None:
        """Obtiene una marca por id. Llama a `sp_marcas_obtener_por_id`."""
        resultado = call_procedure(
            connection, "sp_marcas_obtener_por_id", {"marca_id": marca_id}
        )
        return resultado.filas[0] if resultado.filas else None

    def actualizar(
        self,
        connection: pyodbc.Connection,
        marca_id: int,
        *,
        name: str | None = None,
        slug: str | None = None,
        web_url: str | None = None,
        logo_url: str | None = None,
        description: str | None = None,
    ) -> None:
        """Actualiza una marca. Llama a `sp_marcas_actualizar`."""
        call_procedure(
            connection,
            "sp_marcas_actualizar",
            {
                "marca_id": marca_id,
                "name": name,
                "slug": slug,
                "web_url": web_url,
                "logo_url": logo_url,
                "description": description,
            },
        )

    def activar_desactivar(
        self, connection: pyodbc.Connection, marca_id: int, is_active: bool
    ) -> None:
        """Activa o desactiva una marca. Llama a `sp_marcas_activar_desactivar`."""
        call_procedure(
            connection,
            "sp_marcas_activar_desactivar",
            {"marca_id": marca_id, "is_active": is_active},
        )
