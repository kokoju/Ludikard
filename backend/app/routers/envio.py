"""Router de envíos (zonas, tarifas y estado del envío).

Autorización:
- la consulta de zonas y de costo la puede hacer cualquier usuario
  autenticado (admin o cliente): el checkout necesita la tarifa;
- el cambio de estado de un envío es del administrador.
"""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends

from app.core.dependencies import Administrador, Conexion, UsuarioActual
from app.repositories.envio_repo import EnvioRepository
from app.schemas.envio_schema import (
    CostoEnvioRespuesta,
    EnvioEstado,
    ZonaEnvioRespuesta,
)
from app.services.envio_service import EnvioService

router = APIRouter(prefix="/envios", tags=["Envíos"])


def get_service() -> EnvioService:
    """Provee el servicio de envíos al router."""
    return EnvioService(EnvioRepository())


ServicioEnvio = Annotated[EnvioService, Depends(get_service)]


@router.get(
    "/zonas",
    response_model=list[ZonaEnvioRespuesta],
    summary="Lista las zonas de envío y sus tarifas",
)
def listar_zonas(
    _usuario: UsuarioActual,
    servicio: ServicioEnvio,
    connection: Conexion,
) -> list[ZonaEnvioRespuesta]:
    """Devuelve las zonas de envío activas con su costo en colones."""
    return servicio.listar_zonas(connection)


@router.get(
    "/costo",
    response_model=CostoEnvioRespuesta,
    summary="Calcula el costo de envío a un destino",
)
def calcular_costo(
    _usuario: UsuarioActual,
    servicio: ServicioEnvio,
    connection: Conexion,
    provincia: str,
    ciudad: str | None = None,
) -> CostoEnvioRespuesta:
    """Devuelve la tarifa de envío para la provincia (y ciudad) indicadas."""
    return servicio.calcular_costo(connection, provincia=provincia, ciudad=ciudad)


@router.put(
    "/{envio_id}/estado",
    summary="Cambia el estado de un envío (administración)",
)
def actualizar_estado_envio(
    envio_id: int,
    datos: EnvioEstado,
    _administrador: Administrador,
    servicio: ServicioEnvio,
    connection: Conexion,
) -> dict:
    """Actualiza el estado del envío; el SP valida el valor y la existencia."""
    servicio.actualizar_estado(connection, envio_id, datos.status)
    return {"id": envio_id, "status": datos.status}
