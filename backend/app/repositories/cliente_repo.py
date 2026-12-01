"""Repositorio de clientes: ejecuta procedimientos almacenados de clientes."""

from __future__ import annotations

from typing import Any

import pyodbc

from app.database.session import call_procedure

# ---------------------------------------------------------------------------
# TODO (procedimientos almacenados pendientes de crear en database/):
# Este repositorio llama a los siguientes SP, que AÚN NO EXISTEN en la base
# de datos. Hay que crearlos con exactamente estos parámetros.
#
#   - sp_clientes_listar: @busqueda, @is_active, @offset, @limit
#   - sp_clientes_obtener_por_id: @cliente_id
#   - sp_clientes_actualizar: @cliente_id, @first_name, @last_name, @phone_number
#   - sp_clientes_activar_desactivar: @cliente_id, @is_active, @motivo
# ---------------------------------------------------------------------------


class ClienteRepository:
    """Acceso a datos de clientes mediante procedimientos almacenados."""

    def listar(
        self,
        connection: pyodbc.Connection,
        *,
        busqueda: str | None = None,
        is_active: bool | None = None,
        offset: int = 0,
        limit: int = 50,
    ) -> list[dict[str, Any]]:
        """Lista clientes con filtros. Llama a `sp_clientes_listar`."""
        resultado = call_procedure(
            connection,
            "sp_clientes_listar",
            {
                "busqueda": busqueda,
                "is_active": is_active,
                "offset": offset,
                "limit": limit,
            },
        )
        return resultado.filas

    def obtener_por_id(
        self, connection: pyodbc.Connection, cliente_id: int
    ) -> dict[str, Any] | None:
        """Obtiene un cliente por id. Llama a `sp_clientes_obtener_por_id`."""
        resultado = call_procedure(
            connection, "sp_clientes_obtener_por_id", {"cliente_id": cliente_id}
        )
        return resultado.filas[0] if resultado.filas else None

    def actualizar(
        self,
        connection: pyodbc.Connection,
        cliente_id: int,
        *,
        first_name: str | None = None,
        last_name: str | None = None,
        phone_number: str | None = None,
    ) -> None:
        """Actualiza los datos de un cliente. Llama a `sp_clientes_actualizar`."""
        call_procedure(
            connection,
            "sp_clientes_actualizar",
            {
                "cliente_id": cliente_id,
                "first_name": first_name,
                "last_name": last_name,
                "phone_number": phone_number,
            },
        )

    def activar_desactivar(
        self,
        connection: pyodbc.Connection,
        cliente_id: int,
        is_active: bool,
        motivo: str | None = None,
    ) -> None:
        """Activa o desactiva un cliente. Llama a `sp_clientes_activar_desactivar`."""
        call_procedure(
            connection,
            "sp_clientes_activar_desactivar",
            {"cliente_id": cliente_id, "is_active": is_active, "motivo": motivo},
        )
