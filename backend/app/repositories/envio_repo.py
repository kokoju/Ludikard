"""Repositorio de envíos: ejecuta los procedimientos de zonas y tarifas."""

from __future__ import annotations

from typing import Any

import pyodbc

from app.database.session import call_procedure

# -------------------------------------------------------------------------
# Contrato con los procedimientos almacenados (`database/sql/03_procedimientos.sql` y `database/sql/06_reportes.sql`).
#
#   - sp_envios_zonas_listar: (sin parámetros)
#   - sp_envios_calcular_costo: @provincia, @ciudad, @subtotal | OUTPUT @costo
#   - sp_envios_regla_obtener: (sin parámetros; dos conjuntos: regla y ejemplos)
#   - sp_envios_actualizar_estado: @envio_id, @estado
#
# El precio del envío lo calcula la base de datos (`dbo.fn_envio_costo`);
# aquí no se replica ninguna fórmula.
# ---------------------------------------------------------------------------


class EnvioRepository:
    """Acceso a datos de envíos mediante procedimientos almacenados."""

    def listar_zonas(self, connection: pyodbc.Connection) -> list[dict[str, Any]]:
        """Zonas de envío activas (cobertura). Llama a `sp_envios_zonas_listar`."""
        resultado = call_procedure(connection, "sp_envios_zonas_listar")
        return resultado.filas

    def calcular_costo(
        self,
        connection: pyodbc.Connection,
        *,
        provincia: str,
        ciudad: str | None = None,
        subtotal: int = 0,
    ) -> int:
        """Costo de envío del destino para el subtotal indicado."""
        resultado = call_procedure(
            connection,
            "sp_envios_calcular_costo",
            {"provincia": provincia, "ciudad": ciudad, "subtotal": subtotal},
            {"costo": "BIGINT"},
        )
        return int(resultado.outputs["costo"])

    def obtener_regla(
        self, connection: pyodbc.Connection
    ) -> tuple[dict[str, Any], list[dict[str, Any]]]:
        """Regla de envío y ejemplos numéricos. Llama a `sp_envios_regla_obtener`."""
        resultado = call_procedure(connection, "sp_envios_regla_obtener")
        conjuntos = resultado.resultados
        regla = dict(conjuntos[0][0]) if conjuntos and conjuntos[0] else {}
        ejemplos = list(conjuntos[1]) if len(conjuntos) > 1 else []
        return regla, ejemplos

    def actualizar_estado(
        self, connection: pyodbc.Connection, envio_id: int, estado: str
    ) -> None:
        """Cambia el estado del envío. Llama a `sp_envios_actualizar_estado`."""
        call_procedure(
            connection,
            "sp_envios_actualizar_estado",
            {"envio_id": envio_id, "estado": estado},
        )
