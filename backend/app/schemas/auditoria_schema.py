"""Modelos Pydantic v2 del dominio de auditoría."""

from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, ConfigDict


class AuditoriaRespuesta(BaseModel):
    """Renglón de la bitácora genérica de cambios (`dbo.audit_log`).

    Las columnas son las que devuelve `sp_auditoria_listar`.
    """

    model_config = ConfigDict(from_attributes=True)

    id: int
    entity_name: str
    entity_id: int
    product_id: int | None = None
    action: str | None = None
    field_name: str
    old_value: str | None = None
    new_value: str | None = None
    changed_by: int | None = None
    changed_at: datetime | None = None
