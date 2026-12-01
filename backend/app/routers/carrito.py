"""Router del carrito de compras (solo cliente autenticado)."""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Body, Depends, status

from app.core.dependencies import Cliente, Conexion
from app.repositories.carrito_repo import CarritoRepository
from app.schemas.carrito_schema import (
    CarritoItemActualizar,
    CarritoItemCrear,
    CarritoRespuesta,
)
from app.services.carrito_service import CarritoService

router = APIRouter(prefix="/carrito", tags=["Carrito"])


def get_service() -> CarritoService:
    """Provee el servicio de carrito al router."""
    return CarritoService(CarritoRepository())


ServicioCarrito = Annotated[CarritoService, Depends(get_service)]


@router.get("", response_model=CarritoRespuesta, summary="Consulta mi carrito")
def consultar_carrito(
    cliente: Cliente,
    servicio: ServicioCarrito,
    connection: Conexion,
) -> CarritoRespuesta:
    """Devuelve el carrito con sus líneas y totales."""
    return servicio.consultar(connection, int(cliente["id"]))


@router.post(
    "/items",
    response_model=CarritoRespuesta,
    status_code=status.HTTP_201_CREATED,
    summary="Agrega un producto al carrito",
)
def agregar_item(
    datos: CarritoItemCrear,
    cliente: Cliente,
    servicio: ServicioCarrito,
    connection: Conexion,
) -> CarritoRespuesta:
    """Agrega un producto al carrito del cliente."""
    return servicio.agregar(
        connection, int(cliente["id"]), datos.product_id, datos.quantity
    )


@router.put(
    "/items/{producto_id}",
    response_model=CarritoRespuesta,
    summary="Cambia la cantidad de una línea",
)
def cambiar_cantidad(
    producto_id: int,
    datos: CarritoItemActualizar,
    cliente: Cliente,
    servicio: ServicioCarrito,
    connection: Conexion,
) -> CarritoRespuesta:
    """Actualiza la cantidad de un producto en el carrito."""
    return servicio.cambiar_cantidad(
        connection, int(cliente["id"]), producto_id, datos.quantity
    )


@router.delete(
    "/items/{producto_id}",
    response_model=CarritoRespuesta,
    summary="Elimina una línea del carrito",
)
def eliminar_item(
    producto_id: int,
    cliente: Cliente,
    servicio: ServicioCarrito,
    connection: Conexion,
) -> CarritoRespuesta:
    """Quita un producto del carrito."""
    return servicio.eliminar_linea(connection, int(cliente["id"]), producto_id)


@router.delete("", response_model=CarritoRespuesta, summary="Vacía el carrito")
def vaciar_carrito(
    cliente: Cliente,
    servicio: ServicioCarrito,
    connection: Conexion,
) -> CarritoRespuesta:
    """Elimina todas las líneas del carrito."""
    return servicio.vaciar(connection, int(cliente["id"]))


@router.post("/cupon", response_model=CarritoRespuesta, summary="Aplica un cupón al carrito")
def aplicar_cupon(
    codigo: Annotated[str, Body(min_length=1, max_length=50)],
    cliente: Cliente,
    servicio: ServicioCarrito,
    connection: Conexion,
) -> CarritoRespuesta:
    """Aplica un cupón de descuento al carrito."""
    return servicio.aplicar_cupon(connection, int(cliente["id"]), codigo)


@router.delete("/cupon", response_model=CarritoRespuesta, summary="Quita el cupón del carrito")
def quitar_cupon(
    cliente: Cliente,
    servicio: ServicioCarrito,
    connection: Conexion,
) -> CarritoRespuesta:
    """Elimina el cupón aplicado al carrito."""
    return servicio.quitar_cupon(connection, int(cliente["id"]))
