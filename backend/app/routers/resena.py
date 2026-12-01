"""Router de reseñas de productos."""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, status

from app.core.dependencies import Cliente, Conexion
from app.repositories.resena_repo import ResenaRepository
from app.schemas.resena_schema import (
    ResenaActualizar,
    ResenaCrear,
    ResenaRespuesta,
)
from app.services.resena_service import ResenaService

router = APIRouter(prefix="/resenas", tags=["Reseñas"])


def get_service() -> ResenaService:
    """Provee el servicio de reseñas al router."""
    return ResenaService(ResenaRepository())


ServicioResena = Annotated[ResenaService, Depends(get_service)]


@router.get(
    "/producto/{producto_id}",
    response_model=list[ResenaRespuesta],
    summary="Reseñas públicas de un producto",
)
def listar_por_producto(
    producto_id: int,
    servicio: ServicioResena,
    connection: Conexion,
) -> list[ResenaRespuesta]:
    """Devuelve las reseñas de un producto."""
    return servicio.listar_por_producto(connection, producto_id)


@router.get(
    "/mias",
    response_model=list[ResenaRespuesta],
    summary="Mis reseñas",
)
def listar_mias(
    cliente: Cliente,
    servicio: ServicioResena,
    connection: Conexion,
) -> list[ResenaRespuesta]:
    """Devuelve las reseñas escritas por el cliente autenticado."""
    return servicio.listar_mias(connection, int(cliente["id"]))


@router.post(
    "",
    response_model=ResenaRespuesta,
    status_code=status.HTTP_201_CREATED,
    summary="Crea una reseña",
)
def crear_resena(
    datos: ResenaCrear,
    cliente: Cliente,
    servicio: ServicioResena,
    connection: Conexion,
) -> ResenaRespuesta:
    """Crea una reseña para un producto comprado.

    La regla de "una reseña por cliente y producto comprado" la valida el
    procedimiento almacenado.
    """
    return servicio.crear(connection, int(cliente["id"]), datos)


@router.put(
    "/{resena_id}",
    response_model=ResenaRespuesta,
    summary="Actualiza mi reseña",
)
def actualizar_resena(
    resena_id: int,
    datos: ResenaActualizar,
    cliente: Cliente,
    servicio: ServicioResena,
    connection: Conexion,
) -> ResenaRespuesta:
    """Actualiza una reseña propia."""
    return servicio.actualizar(
        connection,
        resena_id,
        int(cliente["id"]),
        puntaje=datos.score,
        comentario=datos.content,
    )


@router.delete(
    "/{resena_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Elimina mi reseña",
)
def eliminar_resena(
    resena_id: int,
    cliente: Cliente,
    servicio: ServicioResena,
    connection: Conexion,
) -> None:
    """Elimina una reseña propia."""
    servicio.eliminar(connection, resena_id, int(cliente["id"]))
