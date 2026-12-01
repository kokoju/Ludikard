"""Router de categorías del catálogo."""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, status

from app.core.dependencies import Administrador, Conexion
from app.repositories.categoria_repo import CategoriaRepository
from app.schemas.categoria_schema import (
    CategoriaActualizar,
    CategoriaCrear,
    CategoriaEstado,
    CategoriaRespuesta,
)
from app.services.categoria_service import CategoriaService

router = APIRouter(prefix="/categorias", tags=["Categorías"])


def get_service() -> CategoriaService:
    """Provee el servicio de categorías al router."""
    return CategoriaService(CategoriaRepository())


ServicioCategoria = Annotated[CategoriaService, Depends(get_service)]


@router.get("", response_model=list[CategoriaRespuesta], summary="Lista categorías")
def listar_categorias(
    servicio: ServicioCategoria,
    connection: Conexion,
    busqueda: str | None = None,
    is_active: bool | None = None,
    offset: int = 0,
    limit: int = 100,
) -> list[CategoriaRespuesta]:
    """Lista categorías con búsqueda y filtro de estado."""
    return servicio.listar(
        connection,
        busqueda=busqueda,
        is_active=is_active,
        offset=offset,
        limit=limit,
    )


@router.get(
    "/{categoria_id}",
    response_model=CategoriaRespuesta,
    summary="Obtiene una categoría",
)
def obtener_categoria(
    categoria_id: int,
    servicio: ServicioCategoria,
    connection: Conexion,
) -> CategoriaRespuesta:
    """Devuelve una categoría por id."""
    return servicio.obtener(connection, categoria_id)


@router.post(
    "",
    response_model=CategoriaRespuesta,
    status_code=status.HTTP_201_CREATED,
    summary="Crea una categoría (administración)",
)
def crear_categoria(
    datos: CategoriaCrear,
    _administrador: Administrador,
    servicio: ServicioCategoria,
    connection: Conexion,
) -> CategoriaRespuesta:
    """Crea una categoría nueva."""
    return servicio.crear(connection, datos)


@router.put(
    "/{categoria_id}",
    response_model=CategoriaRespuesta,
    summary="Actualiza una categoría (administración)",
)
def actualizar_categoria(
    categoria_id: int,
    datos: CategoriaActualizar,
    _administrador: Administrador,
    servicio: ServicioCategoria,
    connection: Conexion,
) -> CategoriaRespuesta:
    """Actualiza una categoría existente."""
    return servicio.actualizar(connection, categoria_id, datos.model_dump(exclude_unset=True))


@router.put(
    "/{categoria_id}/estado",
    response_model=CategoriaRespuesta,
    summary="Activa o desactiva una categoría (administración)",
)
def cambiar_estado_categoria(
    categoria_id: int,
    datos: CategoriaEstado,
    _administrador: Administrador,
    servicio: ServicioCategoria,
    connection: Conexion,
) -> CategoriaRespuesta:
    """Activa o desactiva lógicamente una categoría."""
    return servicio.activar_desactivar(
        connection, categoria_id, datos.is_active
    )
