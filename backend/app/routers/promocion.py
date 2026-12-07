"""Router de promociones y cupones de descuento."""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, status

from app.core.dependencies import Administrador, Conexion
from app.repositories.promocion_repo import PromocionRepository
from app.schemas.promocion_schema import (
    CuponCrear,
    CuponRespuesta,
    PromocionActualizar,
    PromocionCrear,
    PromocionEstado,
    PromocionRespuesta,
)
from app.services.promocion_service import PromocionService

router = APIRouter(prefix="/promociones", tags=["Promociones y cupones"])


def get_service() -> PromocionService:
    """Provee el servicio de promociones al router."""
    return PromocionService(PromocionRepository())


ServicioPromocion = Annotated[PromocionService, Depends(get_service)]


@router.get(
    "",
    response_model=list[PromocionRespuesta],
    summary="Lista promociones",
)
def listar_promociones(
    servicio: ServicioPromocion,
    connection: Conexion,
    solo_vigentes: bool = False,
    categoria_id: int | None = None,
    offset: int = 0,
    limit: int = 100,
) -> list[PromocionRespuesta]:
    """Lista las promociones; puede filtrar solo las vigentes."""
    return servicio.listar(
        connection,
        solo_vigentes=solo_vigentes,
        categoria_id=categoria_id,
        offset=offset,
        limit=limit,
    )


@router.get(
    "/{promocion_id}",
    response_model=PromocionRespuesta,
    summary="Obtiene una promoción",
)
def obtener_promocion(
    promocion_id: int,
    servicio: ServicioPromocion,
    connection: Conexion,
) -> PromocionRespuesta:
    """Devuelve una promoción por id."""
    return servicio.obtener(connection, promocion_id)


@router.post(
    "",
    response_model=PromocionRespuesta,
    status_code=status.HTTP_201_CREATED,
    summary="Crea una promoción (administración)",
)
def crear_promocion(
    datos: PromocionCrear,
    _administrador: Administrador,
    servicio: ServicioPromocion,
    connection: Conexion,
) -> PromocionRespuesta:
    """Crea una promoción con su período de vigencia."""
    return servicio.crear(connection, datos)


@router.put(
    "/{promocion_id}",
    response_model=PromocionRespuesta,
    summary="Actualiza una promoción (administración)",
)
def actualizar_promocion(
    promocion_id: int,
    datos: PromocionActualizar,
    _administrador: Administrador,
    servicio: ServicioPromocion,
    connection: Conexion,
) -> PromocionRespuesta:
    """Actualiza una promoción existente."""
    return servicio.actualizar(
        connection, promocion_id, datos.model_dump(exclude_unset=True)
    )


@router.put(
    "/{promocion_id}/estado",
    response_model=PromocionRespuesta,
    summary="Cambia el estado de una campaña (administración)",
)
def cambiar_estado_promocion(
    promocion_id: int,
    datos: PromocionEstado,
    _administrador: Administrador,
    servicio: ServicioPromocion,
    connection: Conexion,
) -> PromocionRespuesta:
    return servicio.cambiar_estado(connection, promocion_id, datos.is_active)


@router.put(
    "/{promocion_id}/desactivar",
    response_model=PromocionRespuesta,
    summary="Desactiva una promoción (administración)",
)
def desactivar_promocion(
    promocion_id: int,
    _administrador: Administrador,
    servicio: ServicioPromocion,
    connection: Conexion,
) -> PromocionRespuesta:
    """Desactiva lógicamente una promoción."""
    return servicio.cambiar_estado(connection, promocion_id, False)


@router.get(
    "/cupones/listar",
    response_model=list[CuponRespuesta],
    summary="Lista los cupones (administración)",
)
def listar_cupones(
    _administrador: Administrador,
    servicio: ServicioPromocion,
    connection: Conexion,
    solo_vigentes: bool = True,
) -> list[CuponRespuesta]:
    """Lista los cupones de descuento registrados (solo administradores).

    El catálogo de cupones **no es público**: expone los códigos y los
    descuentos de todas las campañas. El checkout del cliente valida un
    cupón con `POST /carrito/cupon`, que no necesita este listado.
    """
    return servicio.listar_cupones(connection, solo_vigentes=solo_vigentes)


@router.post(
    "/cupones",
    response_model=CuponRespuesta,
    status_code=status.HTTP_201_CREATED,
    summary="Crea un cupón (administración)",
)
def crear_cupon(
    datos: CuponCrear,
    _administrador: Administrador,
    servicio: ServicioPromocion,
    connection: Conexion,
) -> CuponRespuesta:
    """Crea un cupón de descuento."""
    return servicio.crear_cupon(connection, datos)
