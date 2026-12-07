"""Repositorio de preventas: ejecuta procedimientos almacenados de preventa."""

from __future__ import annotations

from typing import Any

import pyodbc

from app.database.session import call_procedure

# ---------------------------------------------------------------------------
# Contrato con los procedimientos almacenados (`database/sql/03_procedimientos.sql`).
#
#   - sp_preventas_suscribir: @usuario_id, @producto_id, @canal_preferido,
#     @correo, @telefono | OUTPUT @suscripcion_id
#   - sp_preventas_listar_por_usuario: @usuario_id
#   - sp_preventas_listar_por_producto: @producto_id
#   - sp_preventas_pendientes: @producto_id, @offset, @limit
#   - sp_preventas_notificar: @suscripcion_id, @usuario_id
#   - sp_preventas_cancelar: @suscripcion_id, @usuario_id
# ---------------------------------------------------------------------------


class PreventaRepository:
    """Acceso a datos de preventas mediante procedimientos almacenados."""

    def suscribir(
        self,
        connection: pyodbc.Connection,
        usuario_id: int,
        *,
        producto_id: int,
        canal_preferido: str = "correo",
        correo: str | None = None,
        telefono: str | None = None,
    ) -> int:
        """Suscribe al usuario a la preventa de un producto. `sp_preventas_suscribir`."""
        resultado = call_procedure(
            connection,
            "sp_preventas_suscribir",
            {
                "usuario_id": usuario_id,
                "producto_id": producto_id,
                "canal_preferido": canal_preferido,
                "correo": correo,
                "telefono": telefono,
            },
            {"suscripcion_id": "BIGINT"},
        )
        return int(resultado.outputs["suscripcion_id"])

    def listar_por_usuario(
        self, connection: pyodbc.Connection, usuario_id: int, *, solo_en_espera: bool = False,
        producto_id: int | None = None
    ) -> list[dict[str, Any]]:
        """Preventas del usuario. `sp_preventas_listar_por_usuario`."""
        resultado = call_procedure(
            connection, "sp_preventas_listar_por_usuario",
            {"usuario_id": usuario_id, "solo_en_espera": solo_en_espera, "producto_id": producto_id}
        )
        return resultado.filas

    def listar_por_producto(
        self, connection: pyodbc.Connection, producto_id: int
    ) -> list[dict[str, Any]]:
        """Preventas de un producto. `sp_preventas_listar_por_producto`."""
        resultado = call_procedure(
            connection, "sp_preventas_listar_por_producto", {"producto_id": producto_id}
        )
        return resultado.filas

    def listar_pendientes(
        self,
        connection: pyodbc.Connection,
        *,
        producto_id: int | None = None,
        offset: int = 0,
        limit: int = 50,
    ) -> list[dict[str, Any]]:
        """Preventas pendientes de notificación. `sp_preventas_pendientes`."""
        resultado = call_procedure(
            connection,
            "sp_preventas_pendientes",
            {"producto_id": producto_id, "offset": offset, "limit": limit},
        )
        return resultado.filas

    def notificar(
        self, connection: pyodbc.Connection, suscripcion_id: int, usuario_id: int | None = None
    ) -> None:
        """Marca la preventa como notificada. `sp_preventas_notificar`."""
        call_procedure(
            connection,
            "sp_preventas_notificar",
            {"suscripcion_id": suscripcion_id, "usuario_id": usuario_id},
        )

    def cancelar(
        self, connection: pyodbc.Connection, suscripcion_id: int, usuario_id: int | None = None
    ) -> None:
        """Cancela la preventa. `sp_preventas_cancelar`."""
        call_procedure(
            connection,
            "sp_preventas_cancelar",
            {"suscripcion_id": suscripcion_id, "usuario_id": usuario_id},
        )
