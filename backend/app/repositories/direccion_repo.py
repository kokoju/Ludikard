"""Repositorio de direcciones: ejecuta procedimientos almacenados de `address`."""

from __future__ import annotations

from decimal import Decimal
from typing import Any

import pyodbc

from app.database.session import call_procedure

# ---------------------------------------------------------------------------
# TODO (procedimientos almacenados pendientes de crear en database/):
# Este repositorio llama a los siguientes SP, que AÚN NO EXISTEN en la base
# de datos. Hay que crearlos con exactamente estos parámetros.
#
#   - sp_direcciones_crear: @usuario_id, @province, @city, @zip_code, @line_1, @line_2, @latitude, @longitude | OUTPUT @direccion_id
#   - sp_direcciones_listar: @usuario_id
#   - sp_direcciones_obtener_por_id: @direccion_id, @usuario_id
#   - sp_direcciones_actualizar: @direccion_id, @usuario_id, @province, @city, @zip_code, @line_1, @line_2, @latitude, @longitude
#   - sp_direcciones_eliminar: @direccion_id, @usuario_id
# ---------------------------------------------------------------------------


class DireccionRepository:
    """Acceso a datos de direcciones mediante procedimientos almacenados."""

    def crear(
        self,
        connection: pyodbc.Connection,
        usuario_id: int,
        *,
        province: str,
        city: str,
        zip_code: str,
        line_1: str,
        line_2: str | None = None,
        latitude: Decimal,
        longitude: Decimal,
    ) -> int:
        """Crea una dirección. Llama a `sp_direcciones_crear`."""
        resultado = call_procedure(
            connection,
            "sp_direcciones_crear",
            {
                "usuario_id": usuario_id,
                "province": province,
                "city": city,
                "zip_code": zip_code,
                "line_1": line_1,
                "line_2": line_2,
                "latitude": latitude,
                "longitude": longitude,
            },
            {"direccion_id": "BIGINT"},
        )
        return int(resultado.outputs["direccion_id"])

    def listar(
        self, connection: pyodbc.Connection, usuario_id: int
    ) -> list[dict[str, Any]]:
        """Lista las direcciones del usuario. Llama a `sp_direcciones_listar`."""
        resultado = call_procedure(
            connection, "sp_direcciones_listar", {"usuario_id": usuario_id}
        )
        return resultado.filas

    def obtener_por_id(
        self, connection: pyodbc.Connection, direccion_id: int, usuario_id: int
    ) -> dict[str, Any] | None:
        """Obtiene una dirección del usuario. Llama a `sp_direcciones_obtener_por_id`."""
        resultado = call_procedure(
            connection,
            "sp_direcciones_obtener_por_id",
            {"direccion_id": direccion_id, "usuario_id": usuario_id},
        )
        return resultado.filas[0] if resultado.filas else None

    def actualizar(
        self,
        connection: pyodbc.Connection,
        direccion_id: int,
        usuario_id: int,
        *,
        province: str | None = None,
        city: str | None = None,
        zip_code: str | None = None,
        line_1: str | None = None,
        line_2: str | None = None,
        latitude: Decimal | None = None,
        longitude: Decimal | None = None,
    ) -> None:
        """Actualiza una dirección. Llama a `sp_direcciones_actualizar`."""
        call_procedure(
            connection,
            "sp_direcciones_actualizar",
            {
                "direccion_id": direccion_id,
                "usuario_id": usuario_id,
                "province": province,
                "city": city,
                "zip_code": zip_code,
                "line_1": line_1,
                "line_2": line_2,
                "latitude": latitude,
                "longitude": longitude,
            },
        )

    def eliminar(
        self, connection: pyodbc.Connection, direccion_id: int, usuario_id: int
    ) -> None:
        """Elimina una dirección. Llama a `sp_direcciones_eliminar`."""
        call_procedure(
            connection,
            "sp_direcciones_eliminar",
            {"direccion_id": direccion_id, "usuario_id": usuario_id},
        )
