"""Router de pedidos, checkout y exportación a PDF.

Autorización:
- el cliente autenticado solo ve y cancela sus propios pedidos;
- el administrador ve cualquier pedido, cambia estados y cancela.
"""

from __future__ import annotations

from datetime import date
from io import BytesIO
from typing import Annotated

from fastapi import APIRouter, Depends, status
from fastapi.responses import StreamingResponse

from app.core.dependencies import (
    ROLE_ADMIN,
    Administrador,
    Cliente,
    Conexion,
    UsuarioActual,
)
from app.repositories.pedido_repo import PedidoRepository
from app.schemas.pedido_schema import (
    PedidoCancelar,
    PedidoConfirmar,
    PedidoDetalle,
    PedidoEstado,
    PedidoRespuesta,
)
from app.services.pdf_service import generar_pdf_pedido
from app.services.pedido_service import PedidoService

router = APIRouter(prefix="/pedidos", tags=["Pedidos"])


def get_service() -> PedidoService:
    """Provee el servicio de pedidos al router."""
    return PedidoService(PedidoRepository())


ServicioPedido = Annotated[PedidoService, Depends(get_service)]


def _es_admin(usuario: dict) -> bool:
    """Indica si el usuario autenticado tiene rol de administrador."""
    return usuario.get("role") == ROLE_ADMIN


@router.post(
    "/confirmar",
    response_model=PedidoDetalle,
    status_code=status.HTTP_201_CREATED,
    summary="Confirma el pedido (checkout atómico)",
)
def confirmar_pedido(
    datos: PedidoConfirmar,
    cliente: Cliente,
    servicio: ServicioPedido,
    connection: Conexion,
) -> PedidoDetalle:
    """Confirma la compra: stock, precios y descuentos se validan en SQL Server."""
    return servicio.confirmar(connection, int(cliente["id"]), datos)


@router.get("", response_model=list[PedidoRespuesta], summary="Historial de mis pedidos")
def historial_pedidos(
    cliente: Cliente,
    servicio: ServicioPedido,
    connection: Conexion,
    estado: str | None = None,
    desde: date | None = None,
    hasta: date | None = None,
    offset: int = 0,
    limit: int = 50,
) -> list[PedidoRespuesta]:
    """Devuelve el historial de pedidos del cliente autenticado."""
    return servicio.historial_cliente(
        connection,
        int(cliente["id"]),
        estado=estado,
        desde=desde,
        hasta=hasta,
        offset=offset,
        limit=limit,
    )


@router.get(
    "/admin/listar",
    response_model=list[PedidoRespuesta],
    summary="Lista todos los pedidos (administración)",
)
def listar_pedidos_admin(
    _administrador: Administrador,
    servicio: ServicioPedido,
    connection: Conexion,
    estado: str | None = None,
    cliente_id: int | None = None,
    desde: date | None = None,
    hasta: date | None = None,
    offset: int = 0,
    limit: int = 100,
) -> list[PedidoRespuesta]:
    """Lista los pedidos del sistema con filtros."""
    return servicio.listar_todos(
        connection,
        estado=estado,
        cliente_id=cliente_id,
        desde=desde,
        hasta=hasta,
        offset=offset,
        limit=limit,
    )


@router.get(
    "/{pedido_id}",
    response_model=PedidoDetalle,
    summary="Detalle de un pedido",
)
def detalle_pedido(
    pedido_id: int,
    usuario: UsuarioActual,
    servicio: ServicioPedido,
    connection: Conexion,
) -> PedidoDetalle:
    """Devuelve el detalle de un pedido propio (o cualquiera si es administrador)."""
    es_admin = _es_admin(usuario)
    usuario_id = None if es_admin else int(usuario["id"])
    return servicio.detalle(connection, pedido_id, usuario_id, es_admin=es_admin)


@router.put(
    "/{pedido_id}/estado",
    response_model=PedidoDetalle,
    summary="Cambia el estado de un pedido (administración)",
)
def cambiar_estado_pedido(
    pedido_id: int,
    datos: PedidoEstado,
    administrador: Administrador,
    servicio: ServicioPedido,
    connection: Conexion,
) -> PedidoDetalle:
    """Cambia el estado del pedido; el SP valida la transición."""
    return servicio.cambiar_estado(
        connection, pedido_id, datos.status, int(administrador["id"])
    )


@router.put(
    "/{pedido_id}/cancelar",
    response_model=PedidoDetalle,
    summary="Cancela un pedido",
)
def cancelar_pedido(
    pedido_id: int,
    datos: PedidoCancelar,
    usuario: UsuarioActual,
    servicio: ServicioPedido,
    connection: Conexion,
) -> PedidoDetalle:
    """Cancela el pedido y reintegran existencias una sola vez."""
    es_admin = _es_admin(usuario)
    return servicio.cancelar(
        connection,
        pedido_id,
        int(usuario["id"]),
        datos.motivo,
        es_admin=es_admin,
    )


@router.get(
    "/{pedido_id}/pdf",
    summary="Exporta el pedido a PDF",
    response_class=StreamingResponse,
)
def exportar_pedido_pdf(
    pedido_id: int,
    usuario: UsuarioActual,
    servicio: ServicioPedido,
    connection: Conexion,
) -> StreamingResponse:
    """Genera el PDF del pedido con su detalle."""
    es_admin = _es_admin(usuario)
    usuario_id = None if es_admin else int(usuario["id"])
    pedido = servicio.detalle(connection, pedido_id, usuario_id, es_admin=es_admin)
    contenido = generar_pdf_pedido(pedido)
    return StreamingResponse(
        BytesIO(contenido),
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="pedido_{pedido_id}.pdf"'},
    )
