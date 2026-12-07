"""Router de productos: catálogo público y mantenimiento."""

from __future__ import annotations

from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query, status

from app.core.dependencies import Administrador, Conexion
from app.repositories.producto_repo import ProductoRepository
from app.repositories.resena_repo import ResenaRepository
from app.schemas.producto_schema import (
    CatalogoPagina,
    ProductoActualizar,
    ProductoCrear,
    ProductoDetalle,
    ProductoEstado,
    ProductoImagen,
    ProductoRespuesta,
)
from app.services.producto_service import ProductoService

router = APIRouter(prefix="/productos", tags=["Productos"])

OrdenProducto = Annotated[
    str,
    Query(pattern=r"^(precio_asc|precio_desc|nombre_asc|nombre_desc)$"),
]


def get_service() -> ProductoService:
    """Provee el servicio de productos al router."""
    return ProductoService(ProductoRepository(), ResenaRepository())


ServicioProducto = Annotated[ProductoService, Depends(get_service)]


@router.get("", response_model=list[ProductoRespuesta] | CatalogoPagina, summary="Busca productos en el catálogo")
def buscar_productos(
    servicio: ServicioProducto,
    connection: Conexion,
    q: str | None = None,
    marca_id: int | None = None,
    categoria_id: int | None = None,
    precio_min: int | None = None,
    precio_max: int | None = None,
    orden: OrdenProducto = "nombre_asc",
    offset: int = 0,
    limit: int = 50,
    tipo: Literal["preventas", "expansiones"] | None = None,
    pagina: Annotated[int | None, Query(ge=1, le=2147483647)] = None,
    busqueda: Annotated[str | None, Query(deprecated=True)] = None,
) -> list[ProductoRespuesta] | CatalogoPagina:
    """Búsqueda pública por nombre, marca, categoría y rango de precio."""
    return servicio.buscar_catalogo(
        connection,
        q=q if q is not None else busqueda,
        marca_id=marca_id,
        categoria_id=categoria_id,
        precio_min=precio_min,
        precio_max=precio_max,
        orden=orden,
        offset=offset,
        limit=limit,
        tipo=tipo,
        pagina=pagina,
    )


@router.get(
    "/destacados",
    response_model=list[ProductoRespuesta],
    summary="Productos destacados",
)
def productos_destacados(
    servicio: ServicioProducto,
    connection: Conexion,
    cantidad: int = 8,
) -> list[ProductoRespuesta]:
    """Devuelve los productos destacados del catálogo."""
    return servicio.destacados(connection, cantidad)


@router.get(
    "/ofertas",
    response_model=list[ProductoRespuesta],
    summary="Ofertas vigentes",
)
def ofertas_vigentes(
    servicio: ServicioProducto,
    connection: Conexion,
    cantidad: int = 8,
) -> list[ProductoRespuesta]:
    """Devuelve las ofertas vigentes del catálogo."""
    return servicio.ofertas_vigentes(connection, cantidad)


@router.get(
    "/admin/listar",
    response_model=list[ProductoRespuesta],
    summary="Lista productos para mantenimiento (administración)",
)
def listar_productos_admin(
    _administrador: Administrador,
    servicio: ServicioProducto,
    connection: Conexion,
    busqueda: str | None = None,
    marca_id: int | None = None,
    categoria_id: int | None = None,
    precio_min: int | None = None,
    precio_max: int | None = None,
    is_active: bool | None = None,
    orden: OrdenProducto = "nombre_asc",
    offset: int = 0,
    limit: int = 50,
) -> list[ProductoRespuesta]:
    """Lista productos, incluidos los inactivos, para mantenimiento."""
    return servicio.listar(
        connection,
        busqueda=busqueda,
        marca_id=marca_id,
        categoria_id=categoria_id,
        precio_min=precio_min,
        precio_max=precio_max,
        is_active=is_active,
        orden=orden,
        offset=offset,
        limit=limit,
    )


@router.get(
    "/{producto_id}",
    response_model=ProductoDetalle,
    summary="Detalle de un producto",
)
def detalle_producto(
    producto_id: int,
    servicio: ServicioProducto,
    connection: Conexion,
) -> ProductoDetalle:
    """Devuelve el detalle con disponibilidad, calificación promedio y reseñas."""
    return servicio.detalle(connection, producto_id)


@router.post(
    "",
    response_model=ProductoRespuesta,
    status_code=status.HTTP_201_CREATED,
    summary="Crea un producto (administración)",
)
def crear_producto(
    datos: ProductoCrear,
    _administrador: Administrador,
    servicio: ServicioProducto,
    connection: Conexion,
) -> ProductoRespuesta:
    """Crea un producto con sus categorías e imágenes."""
    return servicio.crear(connection, datos)


@router.put(
    "/{producto_id}",
    response_model=ProductoRespuesta,
    summary="Actualiza un producto (administración)",
)
def actualizar_producto(
    producto_id: int,
    datos: ProductoActualizar,
    administrador: Administrador,
    servicio: ServicioProducto,
    connection: Conexion,
) -> ProductoRespuesta:
    """Actualiza un producto existente."""
    return servicio.actualizar(
        connection,
        producto_id,
        datos.model_dump(exclude_unset=True),
        usuario_id=int(administrador["id"]),
    )


@router.put(
    "/{producto_id}/estado",
    response_model=ProductoRespuesta,
    summary="Activa o desactiva un producto (administración)",
)
def cambiar_estado_producto(
    producto_id: int,
    datos: ProductoEstado,
    _administrador: Administrador,
    servicio: ServicioProducto,
    connection: Conexion,
) -> ProductoRespuesta:
    """Activa o desactiva lógicamente un producto."""
    return servicio.activar_desactivar(connection, producto_id, datos.is_active)


@router.post(
    "/{producto_id}/categorias/{categoria_id}",
    response_model=ProductoRespuesta,
    summary="Asocia una categoría a un producto (administración)",
)
def agregar_categoria(
    producto_id: int,
    categoria_id: int,
    _administrador: Administrador,
    servicio: ServicioProducto,
    connection: Conexion,
) -> ProductoRespuesta:
    """Asocia una categoría existente al producto."""
    return servicio.agregar_categoria(connection, producto_id, categoria_id)


@router.delete(
    "/{producto_id}/categorias/{categoria_id}",
    response_model=ProductoRespuesta,
    summary="Desasocia una categoría de un producto (administración)",
)
def quitar_categoria(
    producto_id: int,
    categoria_id: int,
    _administrador: Administrador,
    servicio: ServicioProducto,
    connection: Conexion,
) -> ProductoRespuesta:
    """Quita la asociación entre producto y categoría."""
    return servicio.quitar_categoria(connection, producto_id, categoria_id)


@router.post(
    "/{producto_id}/imagenes",
    response_model=ProductoRespuesta,
    summary="Agrega una imagen a un producto (administración)",
)
def agregar_imagen(
    producto_id: int,
    datos: ProductoImagen,
    _administrador: Administrador,
    servicio: ServicioProducto,
    connection: Conexion,
) -> ProductoRespuesta:
    """Registra la URL de una imagen del producto."""
    return servicio.agregar_imagen(
        connection, producto_id, datos.image_url, datos.number_image
    )
