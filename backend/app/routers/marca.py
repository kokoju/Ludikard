"""Router de marcas del catálogo."""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, status

from app.core.dependencies import Administrador, Conexion
from app.repositories.marca_repo import MarcaRepository
from app.schemas.marca_schema import (
    MarcaActualizar,
    MarcaCrear,
    MarcaEstado,
    MarcaRespuesta,
)
from app.services.marca_service import MarcaService

router = APIRouter(prefix="/marcas", tags=["Marcas"])


def get_service() -> MarcaService:
    """Provee el servicio de marcas al router."""
    return MarcaService(MarcaRepository())


ServicioMarca = Annotated[MarcaService, Depends(get_service)]


@router.get("", response_model=list[MarcaRespuesta], summary="Lista marcas")
def listar_marcas(
    servicio: ServicioMarca,
    connection: Conexion,
    busqueda: str | None = None,
    is_active: bool | None = None,
    offset: int = 0,
    limit: int = 100,
) -> list[MarcaRespuesta]:
    """Lista marcas con búsqueda y filtro de estado."""
    return servicio.listar(
        connection,
        busqueda=busqueda,
        is_active=is_active,
        offset=offset,
        limit=limit,
    )


@router.get(
    "/{marca_id}",
    response_model=MarcaRespuesta,
    summary="Obtiene una marca",
)
def obtener_marca(
    marca_id: int,
    servicio: ServicioMarca,
    connection: Conexion,
) -> MarcaRespuesta:
    """Devuelve una marca por id."""
    return servicio.obtener(connection, marca_id)


@router.post(
    "",
    response_model=MarcaRespuesta,
    status_code=status.HTTP_201_CREATED,
    summary="Crea una marca (administración)",
)
def crear_marca(
    datos: MarcaCrear,
    _administrador: Administrador,
    servicio: ServicioMarca,
    connection: Conexion,
) -> MarcaRespuesta:
    """Crea una marca nueva."""
    return servicio.crear(connection, datos)


@router.put(
    "/{marca_id}",
    response_model=MarcaRespuesta,
    summary="Actualiza una marca (administración)",
)
def actualizar_marca(
    marca_id: int,
    datos: MarcaActualizar,
    _administrador: Administrador,
    servicio: ServicioMarca,
    connection: Conexion,
) -> MarcaRespuesta:
    """Actualiza una marca existente."""
    return servicio.actualizar(connection, marca_id, datos.model_dump(exclude_unset=True))


@router.put(
    "/{marca_id}/estado",
    response_model=MarcaRespuesta,
    summary="Activa o desactiva una marca (administración)",
)
def cambiar_estado_marca(
    marca_id: int,
    datos: MarcaEstado,
    _administrador: Administrador,
    servicio: ServicioMarca,
    connection: Conexion,
) -> MarcaRespuesta:
    """Activa o desactiva lógicamente una marca."""
    return servicio.activar_desactivar(connection, marca_id, datos.is_active)
