"""Router de auditoría (bitácora de cambios, solo administrador)."""

from __future__ import annotations

from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends

from app.core.dependencies import Administrador, Conexion
from app.repositories.auditoria_repo import AuditoriaRepository
from app.schemas.auditoria_schema import AuditoriaRespuesta
from app.services.auditoria_service import AuditoriaService

router = APIRouter(prefix="/auditoria", tags=["Auditoría"])


def get_service() -> AuditoriaService:
    """Provee el servicio de auditoría al router."""
    return AuditoriaService(AuditoriaRepository())


ServicioAuditoria = Annotated[AuditoriaService, Depends(get_service)]


@router.get(
    "",
    response_model=list[AuditoriaRespuesta],
    summary="Consulta la bitácora de cambios",
)
def listar_auditoria(
    _administrador: Administrador,
    servicio: ServicioAuditoria,
    connection: Conexion,
    entidad: str | None = None,
    entidad_id: int | None = None,
    desde: date | None = None,
    hasta: date | None = None,
    offset: int = 0,
    limit: int = 100,
) -> list[AuditoriaRespuesta]:
    """Lista los renglones de `dbo.audit_log` con filtros y paginación."""
    return servicio.listar(
        connection,
        entidad=entidad,
        entidad_id=entidad_id,
        desde=desde,
        hasta=hasta,
        offset=offset,
        limit=limit,
    )
