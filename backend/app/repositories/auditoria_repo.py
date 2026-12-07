"""Repositorio de auditoría: ejecuta el procedimiento de la bitácora."""

from __future__ import annotations

from datetime import date
from typing import Any

import pyodbc

from app.database.session import call_procedure

# -------------------------------------------------------------------------
# Contrato con los procedimientos almacenados (`database/sql/03_procedimientos.sql` y `database/sql/06_reportes.sql`).
#
#   - sp_auditoria_listar: @entidad, @entidad_id, @desde, @hasta, @offset, @limit
# ---------------------------------------------------------------------------


class AuditoriaRepository:
    """Acceso a datos de la bitácora de auditoría mediante procedimientos."""

    def listar(
        self,
        connection: pyodbc.Connection,
        *,
        entidad: str | None = None,
        entidad_id: int | None = None,
        desde: date | None = None,
        hasta: date | None = None,
        offset: int = 0,
        limit: int = 100,
    ) -> list[dict[str, Any]]:
        """Consulta la bitácora. Llama a `sp_auditoria_listar`."""
        resultado = call_procedure(
            connection,
            "sp_auditoria_listar",
            {
                "entidad": entidad,
                "entidad_id": entidad_id,
                "desde": desde,
                "hasta": hasta,
                "offset": offset,
                "limit": limit,
            },
        )
        return resultado.filas
