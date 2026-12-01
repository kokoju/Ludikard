"""Repositorio de promociones y cupones: ejecuta procedimientos almacenados."""

from __future__ import annotations

from datetime import datetime
from decimal import Decimal
from typing import Any

import pyodbc

from app.database.session import call_procedure

# ---------------------------------------------------------------------------
# TODO (procedimientos almacenados pendientes de crear en database/):
# Este repositorio llama a los siguientes SP, que AÚN NO EXISTEN en la base
# de datos. Hay que crearlos con exactamente estos parámetros.
#
#   - sp_promociones_crear: @categoria_id, @nombre, @descripcion, @descuento, @fecha_inicio, @fecha_fin | OUTPUT @promocion_id
#   - sp_promociones_listar: @solo_vigentes, @categoria_id, @offset, @limit
#   - sp_promociones_obtener_por_id: @promocion_id
#   - sp_promociones_actualizar: @promocion_id, @categoria_id, @nombre, @descripcion, @descuento, @fecha_inicio, @fecha_fin
#   - sp_promociones_desactivar: @promocion_id
#   - sp_cupones_crear: @codigo, @descuento, @vigente_hasta | OUTPUT @cupon_id
#   - sp_cupones_listar: @solo_vigentes
# ---------------------------------------------------------------------------


class PromocionRepository:
    """Acceso a datos de promociones y cupones mediante procedimientos."""

    def crear(
        self,
        connection: pyodbc.Connection,
        *,
        categoria_id: int,
        nombre: str,
        descuento: Decimal,
        fecha_inicio: datetime,
        fecha_fin: datetime,
        descripcion: str | None = None,
    ) -> int:
        """Crea una promoción. Llama a `sp_promociones_crear`."""
        resultado = call_procedure(
            connection,
            "sp_promociones_crear",
            {
                "categoria_id": categoria_id,
                "nombre": nombre,
                "descripcion": descripcion,
                "descuento": descuento,
                "fecha_inicio": fecha_inicio,
                "fecha_fin": fecha_fin,
            },
            {"promocion_id": "BIGINT"},
        )
        return int(resultado.outputs["promocion_id"])

    def listar(
        self,
        connection: pyodbc.Connection,
        *,
        solo_vigentes: bool = False,
        categoria_id: int | None = None,
        offset: int = 0,
        limit: int = 100,
    ) -> list[dict[str, Any]]:
        """Lista promociones. Llama a `sp_promociones_listar`."""
        resultado = call_procedure(
            connection,
            "sp_promociones_listar",
            {
                "solo_vigentes": solo_vigentes,
                "categoria_id": categoria_id,
                "offset": offset,
                "limit": limit,
            },
        )
        return resultado.filas

    def obtener_por_id(
        self, connection: pyodbc.Connection, promocion_id: int
    ) -> dict[str, Any] | None:
        """Obtiene una promoción. Llama a `sp_promociones_obtener_por_id`."""
        resultado = call_procedure(
            connection, "sp_promociones_obtener_por_id", {"promocion_id": promocion_id}
        )
        return resultado.filas[0] if resultado.filas else None

    def actualizar(
        self,
        connection: pyodbc.Connection,
        promocion_id: int,
        *,
        categoria_id: int | None = None,
        nombre: str | None = None,
        descripcion: str | None = None,
        descuento: Decimal | None = None,
        fecha_inicio: datetime | None = None,
        fecha_fin: datetime | None = None,
    ) -> None:
        """Actualiza una promoción. Llama a `sp_promociones_actualizar`."""
        call_procedure(
            connection,
            "sp_promociones_actualizar",
            {
                "promocion_id": promocion_id,
                "categoria_id": categoria_id,
                "nombre": nombre,
                "descripcion": descripcion,
                "descuento": descuento,
                "fecha_inicio": fecha_inicio,
                "fecha_fin": fecha_fin,
            },
        )

    def desactivar(self, connection: pyodbc.Connection, promocion_id: int) -> None:
        """Desactiva una promoción. Llama a `sp_promociones_desactivar`."""
        call_procedure(
            connection, "sp_promociones_desactivar", {"promocion_id": promocion_id}
        )

    def crear_cupon(
        self,
        connection: pyodbc.Connection,
        *,
        codigo: str,
        descuento: Decimal,
        vigente_hasta: datetime,
    ) -> int:
        """Crea un cupón. Llama a `sp_cupones_crear`."""
        resultado = call_procedure(
            connection,
            "sp_cupones_crear",
            {"codigo": codigo, "descuento": descuento, "vigente_hasta": vigente_hasta},
            {"cupon_id": "BIGINT"},
        )
        return int(resultado.outputs["cupon_id"])

    def listar_cupones(
        self, connection: pyodbc.Connection, *, solo_vigentes: bool = True
    ) -> list[dict[str, Any]]:
        """Lista cupones. Llama a `sp_cupones_listar`."""
        resultado = call_procedure(
            connection, "sp_cupones_listar", {"solo_vigentes": solo_vigentes}
        )
        return resultado.filas
