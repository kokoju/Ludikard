"""Router de clientes (mantenimiento, solo administrador)."""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends

from app.core.dependencies import Administrador, Conexion
from app.repositories.cliente_repo import ClienteRepository
from app.schemas.cliente_schema import (
    ClienteActualizar,
    ClienteEstado,
    ClienteRespuesta,
)
from app.services.cliente_service import ClienteService

router = APIRouter(prefix="/clientes", tags=["Clientes"])


def get_service() -> ClienteService:
    """Provee el servicio de clientes al router."""
    return ClienteService(ClienteRepository())


ServicioCliente = Annotated[ClienteService, Depends(get_service)]


@router.get("", response_model=list[ClienteRespuesta], summary="Lista clientes")
def listar_clientes(
    _administrador: Administrador,
    servicio: ServicioCliente,
    connection: Conexion,
    busqueda: str | None = None,
    is_active: bool | None = None,
    offset: int = 0,
    limit: int = 50,
) -> list[ClienteRespuesta]:
    """Lista clientes con búsqueda y filtro de estado."""
    return servicio.listar(
        connection,
        busqueda=busqueda,
        is_active=is_active,
        offset=offset,
        limit=limit,
    )


@router.get(
    "/{cliente_id}",
    response_model=ClienteRespuesta,
    summary="Obtiene un cliente",
)
def obtener_cliente(
    cliente_id: int,
    _administrador: Administrador,
    servicio: ServicioCliente,
    connection: Conexion,
) -> ClienteRespuesta:
    """Devuelve un cliente por id."""
    return servicio.obtener(connection, cliente_id)


@router.put(
    "/{cliente_id}",
    response_model=ClienteRespuesta,
    summary="Actualiza un cliente",
)
def actualizar_cliente(
    cliente_id: int,
    datos: ClienteActualizar,
    _administrador: Administrador,
    servicio: ServicioCliente,
    connection: Conexion,
) -> ClienteRespuesta:
    """Actualiza los datos de un cliente."""
    return servicio.actualizar(connection, cliente_id, datos.model_dump(exclude_unset=True))


@router.put(
    "/{cliente_id}/estado",
    response_model=ClienteRespuesta,
    summary="Activa o desactiva un cliente",
)
def cambiar_estado_cliente(
    cliente_id: int,
    datos: ClienteEstado,
    _administrador: Administrador,
    servicio: ServicioCliente,
    connection: Conexion,
) -> ClienteRespuesta:
    """Activa o desactiva lógicamente un cliente."""
    return servicio.activar_desactivar(
        connection, cliente_id, datos.is_active, datos.motivo
    )
