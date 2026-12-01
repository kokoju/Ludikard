"""Repositorio de reseñas: ejecuta procedimientos almacenados de `reviews`."""

from __future__ import annotations

from typing import Any

import pyodbc

from app.database.session import call_procedure

# ---------------------------------------------------------------------------
# TODO (procedimientos almacenados pendientes de crear en database/):
# Este repositorio llama a los siguientes SP, que AÚN NO EXISTEN en la base
# de datos. Hay que crearlos con exactamente estos parámetros.
#
#   - sp_resenas_crear: @producto_id, @usuario_id, @puntaje, @comentario | OUTPUT @resena_id
#   - sp_resenas_listar_por_producto: @producto_id
#   - sp_resenas_listar_por_usuario: @usuario_id
#   - sp_resenas_obtener_por_id: @resena_id, @usuario_id
#   - sp_resenas_actualizar: @resena_id, @usuario_id, @puntaje, @comentario
#   - sp_resenas_eliminar: @resena_id, @usuario_id
# ---------------------------------------------------------------------------


class ResenaRepository:
    """Acceso a datos de reseñas mediante procedimientos almacenados."""

    def crear(
        self,
        connection: pyodbc.Connection,
        *,
        producto_id: int,
        usuario_id: int,
        puntaje: int,
        comentario: str | None = None,
    ) -> int:
        """Crea una reseña. Llama a `sp_resenas_crear`."""
        resultado = call_procedure(
            connection,
            "sp_resenas_crear",
            {
                "producto_id": producto_id,
                "usuario_id": usuario_id,
                "puntaje": puntaje,
                "comentario": comentario,
            },
            {"resena_id": "BIGINT"},
        )
        return int(resultado.outputs["resena_id"])

    def listar_por_producto(
        self, connection: pyodbc.Connection, producto_id: int
    ) -> list[dict[str, Any]]:
        """Reseñas de un producto. Llama a `sp_resenas_listar_por_producto`."""
        resultado = call_procedure(
            connection, "sp_resenas_listar_por_producto", {"producto_id": producto_id}
        )
        return resultado.filas

    def listar_por_usuario(
        self, connection: pyodbc.Connection, usuario_id: int
    ) -> list[dict[str, Any]]:
        """Reseñas del usuario. Llama a `sp_resenas_listar_por_usuario`."""
        resultado = call_procedure(
            connection, "sp_resenas_listar_por_usuario", {"usuario_id": usuario_id}
        )
        return resultado.filas

    def obtener_por_id(
        self, connection: pyodbc.Connection, resena_id: int, usuario_id: int
    ) -> dict[str, Any] | None:
        """Obtiene una reseña propia. Llama a `sp_resenas_obtener_por_id`."""
        resultado = call_procedure(
            connection,
            "sp_resenas_obtener_por_id",
            {"resena_id": resena_id, "usuario_id": usuario_id},
        )
        return resultado.filas[0] if resultado.filas else None

    def actualizar(
        self,
        connection: pyodbc.Connection,
        resena_id: int,
        usuario_id: int,
        *,
        puntaje: int,
        comentario: str | None = None,
    ) -> None:
        """Actualiza una reseña propia. Llama a `sp_resenas_actualizar`."""
        call_procedure(
            connection,
            "sp_resenas_actualizar",
            {
                "resena_id": resena_id,
                "usuario_id": usuario_id,
                "puntaje": puntaje,
                "comentario": comentario,
            },
        )

    def eliminar(
        self, connection: pyodbc.Connection, resena_id: int, usuario_id: int
    ) -> None:
        """Elimina una reseña propia. Llama a `sp_resenas_eliminar`."""
        call_procedure(
            connection,
            "sp_resenas_eliminar",
            {"resena_id": resena_id, "usuario_id": usuario_id},
        )
