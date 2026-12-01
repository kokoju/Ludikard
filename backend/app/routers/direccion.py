"""Router de direcciones de entrega (solo cliente autenticado)."""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, status

from app.core.dependencies import Cliente, Conexion
from app.repositories.direccion_repo import DireccionRepository
from app.schemas.direccion_schema import (
    DireccionActualizar,
    DireccionCrear,
    DireccionRespuesta,
)
from app.services.direccion_service import DireccionService

router = APIRouter(prefix="/direcciones", tags=["Direcciones"])


def get_service() -> DireccionService:
    """Provee el servicio de direcciones al router."""
    return DireccionService(DireccionRepository())


ServicioDireccion = Annotated[DireccionService, Depends(get_service)]


@router.get("", response_model=list[DireccionRespuesta], summary="Lista mis direcciones")
def listar_direcciones(
    cliente: Cliente,
    servicio: ServicioDireccion,
    connection: Conexion,
) -> list[DireccionRespuesta]:
    """Lista las direcciones del cliente autenticado."""
    return servicio.listar(connection, int(cliente["id"]))


@router.post(
    "",
    response_model=DireccionRespuesta,
    status_code=status.HTTP_201_CREATED,
    summary="Agrega una dirección",
)
def crear_direccion(
    datos: DireccionCrear,
    cliente: Cliente,
    servicio: ServicioDireccion,
    connection: Conexion,
) -> DireccionRespuesta:
    """Crea una dirección de entrega para el cliente autenticado."""
    return servicio.crear(connection, int(cliente["id"]), datos)


@router.get(
    "/{direccion_id}",
    response_model=DireccionRespuesta,
    summary="Obtiene una de mis direcciones",
)
def obtener_direccion(
    direccion_id: int,
    cliente: Cliente,
    servicio: ServicioDireccion,
    connection: Conexion,
) -> DireccionRespuesta:
    """Devuelve una dirección propia por id."""
    return servicio.obtener(connection, direccion_id, int(cliente["id"]))


@router.put(
    "/{direccion_id}",
    response_model=DireccionRespuesta,
    summary="Actualiza una de mis direcciones",
)
def actualizar_direccion(
    direccion_id: int,
    datos: DireccionActualizar,
    cliente: Cliente,
    servicio: ServicioDireccion,
    connection: Conexion,
) -> DireccionRespuesta:
    """Actualiza una dirección propia."""
    return servicio.actualizar(
        connection,
        direccion_id,
        int(cliente["id"]),
        datos.model_dump(exclude_unset=True),
    )


@router.delete(
    "/{direccion_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Elimina una de mis direcciones",
)
def eliminar_direccion(
    direccion_id: int,
    cliente: Cliente,
    servicio: ServicioDireccion,
    connection: Conexion,
) -> None:
    """Elimina una dirección propia que no esté referenciada por un envío."""
    servicio.eliminar(connection, direccion_id, int(cliente["id"]))
