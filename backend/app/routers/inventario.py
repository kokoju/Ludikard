"""Router de inventario (mantenimiento de existencias, solo administrador)."""

from __future__ import annotations

from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends, status

from app.core.dependencies import Administrador, Conexion
from app.repositories.inventario_repo import InventarioRepository
from app.schemas.inventario_schema import (
    BodegaRespuesta,
    MovimientoCrear,
    MovimientoRespuesta,
    ProductoBajoMinimo,
    StockRespuesta,
)
from app.services.inventario_service import InventarioService

router = APIRouter(prefix="/inventario", tags=["Inventario"])


def get_service() -> InventarioService:
    """Provee el servicio de inventario al router."""
    return InventarioService(InventarioRepository())


ServicioInventario = Annotated[InventarioService, Depends(get_service)]


@router.get(
    "/stock",
    response_model=list[StockRespuesta],
    summary="Consulta las existencias",
)
def listar_stock(
    _administrador: Administrador,
    servicio: ServicioInventario,
    connection: Conexion,
    busqueda: str | None = None,
    producto_id: int | None = None,
    bodega_id: int | None = None,
    offset: int = 0,
    limit: int = 100,
) -> list[StockRespuesta]:
    """Lista las existencias con filtros."""
    return servicio.listar_stock(
        connection,
        busqueda=busqueda,
        producto_id=producto_id,
        bodega_id=bodega_id,
        offset=offset,
        limit=limit,
    )


@router.get(
    "/stock/{producto_id}",
    response_model=list[StockRespuesta],
    summary="Existencias de un producto",
)
def obtener_stock(
    producto_id: int,
    _administrador: Administrador,
    servicio: ServicioInventario,
    connection: Conexion,
    bodega_id: int | None = None,
) -> list[StockRespuesta]:
    """Devuelve las existencias de un producto, por bodega si se indica."""
    return servicio.obtener_stock(connection, producto_id, bodega_id)


@router.get(
    "/bajo-minimo",
    response_model=list[ProductoBajoMinimo],
    summary="Productos por debajo del mínimo de stock",
)
def productos_bajo_minimo(
    _administrador: Administrador,
    servicio: ServicioInventario,
    connection: Conexion,
    bodega_id: int | None = None,
) -> list[ProductoBajoMinimo]:
    """Lista los productos cuya existencia está por debajo del mínimo."""
    return servicio.productos_bajo_minimo(connection, bodega_id=bodega_id)


@router.get(
    "/movimientos",
    response_model=list[MovimientoRespuesta],
    summary="Historial de movimientos de inventario",
)
def listar_movimientos(
    _administrador: Administrador,
    servicio: ServicioInventario,
    connection: Conexion,
    producto_id: int | None = None,
    bodega_id: int | None = None,
    desde: date | None = None,
    hasta: date | None = None,
    offset: int = 0,
    limit: int = 100,
) -> list[MovimientoRespuesta]:
    """Lista los movimientos de inventario con filtros."""
    return servicio.listar_movimientos(
        connection,
        producto_id=producto_id,
        bodega_id=bodega_id,
        desde=desde,
        hasta=hasta,
        offset=offset,
        limit=limit,
    )


@router.post(
    "/movimientos",
    status_code=status.HTTP_201_CREATED,
    summary="Registra un movimiento de inventario",
)
def registrar_movimiento(
    datos: MovimientoCrear,
    administrador: Administrador,
    servicio: ServicioInventario,
    connection: Conexion,
) -> dict:
    """Registra una entrada, salida o ajuste de existencias.

    La validación de existencia no negativa vive en el procedimiento
    almacenado; Python no la reimplementa.
    """
    return servicio.registrar_movimiento(
        connection,
        producto_id=datos.product_id,
        bodega_id=datos.warehouse_id,
        cantidad=datos.quantity,
        accion=datos.action,
        motivo=datos.reason,
        usuario_id=int(administrador["id"]),
    )


@router.get(
    "/bodegas",
    response_model=list[BodegaRespuesta],
    summary="Lista las bodegas",
)
def listar_bodegas(
    _administrador: Administrador,
    servicio: ServicioInventario,
    connection: Conexion,
) -> list[BodegaRespuesta]:
    """Devuelve las bodegas registradas."""
    return servicio.listar_bodegas(connection)
