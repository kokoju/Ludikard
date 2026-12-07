"""Repositorio de reseñas: ejecuta procedimientos almacenados de `reviews`."""

from __future__ import annotations

from typing import Any

import pyodbc

from app.database.session import call_procedure

# -------------------------------------------------------------------------
# Contrato con los procedimientos almacenados (`database/sql/03_procedimientos.sql`).
#
#   - sp_resenas_crear: @producto_id, @usuario_id, @puntaje, @comentario | OUTPUT @resena_id
#   - sp_resenas_listar_por_producto: @producto_id
#   - sp_resenas_listar_por_usuario: @usuario_id
#   - sp_resenas_obtener_por_id: @resena_id, @usuario_id
#   - sp_resenas_actualizar: @resena_id, @usuario_id, @puntaje, @comentario
#   - sp_resenas_eliminar: @resena_id, @usuario_id
#   - sp_resenas_listar_todas: @estado, @puntaje, @producto_id, @offset, @limit
#   - sp_resenas_obtener_moderacion: @resena_id
#   - sp_AprobarResena: @resena_id, @usuario_id
#   - sp_Resenas_DescartarSpam: @resena_id, @usuario_id
# ---------------------------------------------------------------------------


class ResenaRepository:
    """Acceso a datos de reseñas mediante procedimientos almacenados."""

    def permiso(self, connection: pyodbc.Connection, producto_id: int, usuario_id: int) -> dict[str, Any]:
        resultado = call_procedure(connection, "sp_resenas_permiso", {
            "producto_id": producto_id,
            "usuario_id": usuario_id,
        })
        return resultado.filas[0]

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
        self, connection: pyodbc.Connection, usuario_id: int, *, offset: int, limit: int
    ) -> list[dict[str, Any]]:
        """Reseñas del usuario. Llama a `sp_resenas_listar_por_usuario`."""
        resultado = call_procedure(
            connection, "sp_resenas_listar_por_usuario",
            {"usuario_id": usuario_id, "offset": offset, "limit": limit}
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
        """Todas las reseñas (moderación). Llama a `sp_resenas_listar_todas`."""
        resultado = call_procedure(
            connection,
            "sp_resenas_listar_todas",
            {
                "estado": estado,
                "puntaje": puntaje,
                "producto_id": producto_id,
                "offset": offset,
                "limit": limit,
            },
        )
        return resultado.filas

    def obtener_moderacion(
        self, connection: pyodbc.Connection, resena_id: int
    ) -> dict[str, Any] | None:
        """Reseña para moderación. Llama a `sp_resenas_obtener_moderacion`."""
        resultado = call_procedure(
            connection,
            "sp_resenas_obtener_moderacion",
            {"resena_id": resena_id},
        )
        return resultado.filas[0] if resultado.filas else None

    def aprobar(
        self, connection: pyodbc.Connection, resena_id: int, usuario_id: int
    ) -> None:
        """Aprueba (reactiva) una reseña. Llama a `sp_AprobarResena`."""
        call_procedure(
            connection,
            "sp_AprobarResena",
            {"resena_id": resena_id, "usuario_id": usuario_id},
        )

    def descartar_spam(
        self, connection: pyodbc.Connection, resena_id: int, usuario_id: int
    ) -> None:
        """Descarta una reseña. Llama a `sp_Resenas_DescartarSpam`."""
        call_procedure(
            connection,
            "sp_Resenas_DescartarSpam",
            {"resena_id": resena_id, "usuario_id": usuario_id},
        )
