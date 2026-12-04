"""Router de devoluciones.

Autorización:
- el cliente solicita devoluciones de sus pedidos y consulta las suyas;
- el administrador lista todas y las resuelve (aprobar, rechazar o
  completar). Al aprobar o completar se reintegran al inventario **solo**
  las líneas devueltas, una sola vez.
"""

from __future__ import annotations

from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends, status

from app.core.dependencies import Administrador, Cliente, Conexion
from app.repositories.devolucion_repo import DevolucionRepository
from app.schemas.devolucion_schema import (
    DevolucionResolver,
    DevolucionRespuesta,
    DevolucionSolicitar,
)
from app.services.devolucion_service import DevolucionService

router = APIRouter(prefix="/devoluciones", tags=["Devoluciones"])


def get_service() -> DevolucionService:
    """Provee el servicio de devoluciones al router."""
    return DevolucionService(DevolucionRepository())


ServicioDevolucion = Annotated[DevolucionService, Depends(get_service)]


@router.post(
    "",
    response_model=DevolucionRespuesta,
    status_code=status.HTTP_201_CREATED,
    summary="Solicita una devolución (cliente)",
)
def solicitar_devolucion(
    datos: DevolucionSolicitar,
    cliente: Cliente,
    servicio: ServicioDevolucion,
    connection: Conexion,
) -> DevolucionRespuesta:
    """Solicita la devolución de un pedido entregado.

    El SP valida que el pedido sea del cliente, que esté `delivered` o
    `completed` y que las cantidades no superen lo comprado ni lo ya
    devuelto.
    """
    return servicio.solicitar(connection, int(cliente["id"]), datos)


@router.get(
    "",
    response_model=list[DevolucionRespuesta],
    summary="Lista mis devoluciones (cliente)",
)
def listar_mis_devoluciones(
    cliente: Cliente,
    servicio: ServicioDevolucion,
    connection: Conexion,
    estado: str | None = None,
    offset: int = 0,
    limit: int = 50,
) -> list[DevolucionRespuesta]:
    """Devuelve las devoluciones del cliente autenticado."""
    return servicio.listar_propias(
        connection,
        int(cliente["id"]),
        estado=estado,
        offset=offset,
        limit=limit,
    )


@router.get(
    "/admin/listar",
    response_model=list[DevolucionRespuesta],
    summary="Lista todas las devoluciones (administración)",
)
def listar_devoluciones_admin(
    _administrador: Administrador,
    servicio: ServicioDevolucion,
    connection: Conexion,
    estado: str | None = None,
    pedido_id: int | None = None,
    usuario_id: int | None = None,
    desde: date | None = None,
    hasta: date | None = None,
    offset: int = 0,
    limit: int = 50,
) -> list[DevolucionRespuesta]:
    """Lista las devoluciones del sistema con filtros."""
    return servicio.listar_todas(
        connection,
        estado=estado,
        pedido_id=pedido_id,
        usuario_id=usuario_id,
        desde=desde,
        hasta=hasta,
        offset=offset,
        limit=limit,
    )


@router.get(
    "/{devolucion_id}",
    response_model=DevolucionRespuesta,
    summary="Consulta una devolución propia (cliente)",
)
def obtener_devolucion(
    devolucion_id: int,
    cliente: Cliente,
    servicio: ServicioDevolucion,
    connection: Conexion,
) -> DevolucionRespuesta:
    """Devuelve una devolución del cliente autenticado."""
    return servicio.obtener(connection, devolucion_id, int(cliente["id"]))


@router.put(
    "/admin/{devolucion_id}/resolver",
    response_model=DevolucionRespuesta,
    summary="Resuelve una devolución (administración)",
)
def resolver_devolucion(
    devolucion_id: int,
    datos: DevolucionResolver,
    administrador: Administrador,
    servicio: ServicioDevolucion,
    connection: Conexion,
) -> DevolucionRespuesta:
    """Aprueba, rechaza o completa una devolución.

    Al aprobar o completar, el SP reintegra al inventario solo las líneas
    devueltas y lo hace una sola vez.
    """
    return servicio.resolver(
        connection, devolucion_id, datos.status, int(administrador["id"])
    )
