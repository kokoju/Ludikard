"""Router de reseñas de productos."""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, Query, status

from app.core.dependencies import Administrador, Cliente, Conexion
from app.repositories.resena_repo import ResenaRepository
from app.schemas.resena_schema import (
    ResenaActualizar,
    ResenaCrear,
    ResenaModeracionRespuesta,
    ResenaPermiso,
    ResenaPropia,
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


@router.get("/producto/{producto_id}/permiso", response_model=ResenaPermiso)
def permiso_resena(
    producto_id: int, cliente: Cliente, servicio: ServicioResena, connection: Conexion,
) -> ResenaPermiso:
    return servicio.permiso(connection, producto_id, int(cliente["id"]))


@router.get(
    "/mias",
    response_model=list[ResenaPropia],
    summary="Mis reseñas",
)
def listar_mias(
    cliente: Cliente,
    servicio: ServicioResena,
    connection: Conexion,
    offset: Annotated[int, Query(ge=0, le=2147483647)] = 0,
    limit: Annotated[int, Query(ge=1, le=50)] = 50,
) -> list[ResenaPropia]:
    """Devuelve las reseñas escritas por el cliente autenticado."""
    return servicio.listar_mias(connection, int(cliente["id"]), offset=offset, limit=limit)


@router.get(
    "/admin/listar",
    response_model=list[ResenaModeracionRespuesta],
    summary="Lista todas las reseñas (moderación, administración)",
)
def listar_resenas_admin(
    _administrador: Administrador,
    servicio: ServicioResena,
    connection: Conexion,
    estado: str | None = None,
    puntuacion: int | None = None,
    producto_id: int | None = None,
    offset: int = 0,
    limit: int = 50,
) -> list[ResenaModeracionRespuesta]:
    """Lista todas las reseñas con filtros de estado, puntuación y producto."""
    return servicio.listar_todas(
        connection,
        estado=estado,
        puntaje=puntuacion,
        producto_id=producto_id,
        offset=offset,
        limit=limit,
    )


@router.put(
    "/admin/{resena_id}/aprobar",
    response_model=ResenaModeracionRespuesta,
    summary="Aprueba una reseña (administración)",
)
def aprobar_resena(
    resena_id: int,
    administrador: Administrador,
    servicio: ServicioResena,
    connection: Conexion,
) -> ResenaModeracionRespuesta:
    """Aprueba (reactiva) una reseña; el SP avisa si ya estaba aprobada."""
    return servicio.aprobar(connection, resena_id, int(administrador["id"]))


@router.put(
    "/admin/{resena_id}/descartar",
    response_model=ResenaModeracionRespuesta,
    summary="Descarta una reseña por spam (administración)",
)
def descartar_resena(
    resena_id: int,
    administrador: Administrador,
    servicio: ServicioResena,
    connection: Conexion,
) -> ResenaModeracionRespuesta:
    """Descarta (desactiva) una reseña; el SP avisa si ya estaba descartada."""
    return servicio.descartar_spam(connection, resena_id, int(administrador["id"]))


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
