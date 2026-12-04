"""Servicio de auditoría: coordina la consulta de la bitácora."""

from __future__ import annotations

from datetime import date
from typing import Any

import pyodbc

from app.core.exceptions import translating_sql_errors
from app.repositories.auditoria_repo import AuditoriaRepository


class AuditoriaService:
    """Orquesta la consulta de la bitácora de auditoría."""

    def __init__(self, repo: AuditoriaRepository) -> None:
        self.repo = repo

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
        """Lista los cambios registrados con los filtros indicados."""
        with translating_sql_errors():
            return self.repo.listar(
                connection,
                entidad=entidad,
                entidad_id=entidad_id,
                desde=desde,
                hasta=hasta,
                offset=offset,
                limit=limit,
            )
