"""Repositorio de envíos: ejecuta los procedimientos de zonas y tarifas."""

from __future__ import annotations

from typing import Any

import pyodbc

from app.database.session import call_procedure

# -------------------------------------------------------------------------
# Contrato con los procedimientos almacenados (`database/sql/migrations/`).
#
#   - sp_envios_zonas_listar: (sin parámetros)
#   - sp_envios_calcular_costo: @provincia, @ciudad | OUTPUT @costo
#   - sp_envios_actualizar_estado: @envio_id, @estado
# ---------------------------------------------------------------------------


class EnvioRepository:
    """Acceso a datos de envíos mediante procedimientos almacenados."""

    def listar_zonas(self, connection: pyodbc.Connection) -> list[dict[str, Any]]:
        """Zonas de envío activas. Llama a `sp_envios_zonas_listar`."""
        resultado = call_procedure(connection, "sp_envios_zonas_listar")
        return resultado.filas

    def calcular_costo(
        self,
        connection: pyodbc.Connection,
        *,
        provincia: str,
        ciudad: str | None = None,
    ) -> int:
        """Costo de envío del destino. Llama a `sp_envios_calcular_costo`."""
        resultado = call_procedure(
            connection,
            "sp_envios_calcular_costo",
            {"provincia": provincia, "ciudad": ciudad},
            {"costo": "BIGINT"},
        )
        return int(resultado.outputs["costo"])

    def actualizar_estado(
        self, connection: pyodbc.Connection, envio_id: int, estado: str
    ) -> None:
        """Cambia el estado del envío. Llama a `sp_envios_actualizar_estado`."""
        call_procedure(
            connection,
            "sp_envios_actualizar_estado",
            {"envio_id": envio_id, "estado": estado},
        )
