"""Servicio de envíos: coordina zonas, regla de envío y estados del envío."""

from __future__ import annotations

from typing import Any

import pyodbc

from app.core.exceptions import translating_sql_errors
from app.repositories.envio_repo import EnvioRepository


class EnvioService:
    """Orquesta la consulta de zonas y el cambio de estado de los envíos."""

    def __init__(self, repo: EnvioRepository) -> None:
        self.repo = repo

    def listar_zonas(self, connection: pyodbc.Connection) -> list[dict[str, Any]]:
        """Zonas de envío con su cobertura."""
        with translating_sql_errors():
            return self.repo.listar_zonas(connection)

    def calcular_costo(
        self,
        connection: pyodbc.Connection,
        *,
        provincia: str,
        ciudad: str | None = None,
        subtotal: int = 0,
    ) -> dict[str, Any]:
        """Costo de envío para el destino y el subtotal indicados."""
        with translating_sql_errors():
            costo = self.repo.calcular_costo(
                connection, provincia=provincia, ciudad=ciudad, subtotal=subtotal
            )
        return {
            "provincia": provincia,
            "ciudad": ciudad,
            "subtotal": subtotal,
            "costo": costo,
        }

    def obtener_regla(self, connection: pyodbc.Connection) -> dict[str, Any]:
        """Regla de envío (tasa, base, redondeo) y ejemplos de la base de datos."""
        with translating_sql_errors():
            regla, ejemplos = self.repo.obtener_regla(connection)

        return {
            "tasa": float(regla.get("tasa") or 0),
            "base": str(regla.get("base") or "subtotal"),
            "redondeo": str(regla.get("redondeo") or "entero"),
            "ejemplos": [
                {
                    "subtotal": int(ejemplo["subtotal"]),
                    "costo": int(ejemplo["costo"]),
                }
                for ejemplo in ejemplos
            ],
        }

    def actualizar_estado(
        self, connection: pyodbc.Connection, envio_id: int, estado: str
    ) -> None:
        """Cambia el estado del envío; el SP valida la transición."""
        with translating_sql_errors():
            self.repo.actualizar_estado(connection, envio_id, estado)
