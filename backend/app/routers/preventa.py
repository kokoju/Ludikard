"""Router de preventas: suscripción de clientes y gestión por administración.

Autorización:
- el cliente autenticado se suscribe y cancela sus propias preventas;
- el administrador consulta y notifica las preventas de cualquier producto.
"""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, status

from app.core.dependencies import Administrador, Cliente, Conexion
from app.repositories.preventa_repo import PreventaRepository
from app.schemas.preventa_schema import (
    PreventaRespuesta,
    PreventaSuscripcionCrear,
)
from app.services.preventa_service import PreventaService

router = APIRouter(prefix="/preventas", tags=["Preventas"])


def get_service() -> PreventaService:
    """Provee el servicio de preventas al router."""
    return PreventaService(PreventaRepository())


ServicioPreventa = Annotated[PreventaService, Depends(get_service)]


@router.post(
    "",
    response_model=PreventaRespuesta,
    status_code=status.HTTP_201_CREATED,
    summary="Suscribe al cliente a la preventa de un producto (cliente)",
)
def suscribir_preventa(
    datos: PreventaSuscripcionCrear,
    cliente: Cliente,
    servicio: ServicioPreventa,
    connection: Conexion,
) -> PreventaRespuesta:
    """Registra la preventa. El SP valida el canal de contacto y el lanzamiento."""
    return servicio.suscribir(connection, int(cliente["id"]), datos)


@router.get(
    "/mias",
    response_model=list[PreventaRespuesta],
    summary="Lista mis preventas (cliente)",
)
def listar_mis_preventas(
    cliente: Cliente,
    servicio: ServicioPreventa,
    connection: Conexion,
    solo_en_espera: bool = False,
    producto_id: int | None = None,
) -> list[PreventaRespuesta]:
    """Devuelve las preventas del cliente autenticado."""
    return servicio.listar_por_usuario(connection, int(cliente["id"]), solo_en_espera=solo_en_espera, producto_id=producto_id)


@router.get(
    "/productos/{producto_id}",
    response_model=list[PreventaRespuesta],
    summary="Lista las preventas de un producto (administración)",
)
def listar_preventas_producto(
    producto_id: int,
    _administrador: Administrador,
    servicio: ServicioPreventa,
    connection: Conexion,
) -> list[PreventaRespuesta]:
    """Devuelve las preventas registradas para un producto."""
    return servicio.listar_por_producto(connection, producto_id)


@router.get(
    "/pendientes",
    response_model=list[PreventaRespuesta],
    summary="Lista las preventas pendientes de notificación (administración)",
)
def listar_preventas_pendientes(
    _administrador: Administrador,
    servicio: ServicioPreventa,
    connection: Conexion,
    producto_id: int | None = None,
    offset: int = 0,
    limit: int = 50,
) -> list[PreventaRespuesta]:
    """Devuelve las preventas en estado `pendiente`."""
    return servicio.listar_pendientes(
        connection, producto_id=producto_id, offset=offset, limit=limit
    )


@router.post(
    "/{suscripcion_id}/notificar",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Notifica una preventa (administración)",
)
def notificar_preventa(
    suscripcion_id: int,
    administrador: Administrador,
    servicio: ServicioPreventa,
    connection: Conexion,
) -> None:
    """Marca la preventa como `notificado`."""
    servicio.notificar(connection, suscripcion_id, int(administrador["id"]))


@router.delete(
    "/{suscripcion_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Cancela mi preventa (cliente)",
)
def cancelar_preventa(
    suscripcion_id: int,
    usuario: Cliente,
    servicio: ServicioPreventa,
    connection: Conexion,
) -> None:
    """Cancela una preventa del usuario autenticado."""
    servicio.cancelar(connection, suscripcion_id, int(usuario["id"]))
