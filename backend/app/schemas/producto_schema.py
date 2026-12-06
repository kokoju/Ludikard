"""Modelos Pydantic v2 del dominio de productos."""

from __future__ import annotations

from datetime import datetime
from decimal import Decimal
from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field


class ProductoBase(BaseModel):
    """Campos comunes de un producto."""

    gtin: Annotated[str, Field(min_length=1, max_length=20)]
    name: Annotated[str, Field(min_length=1, max_length=255)]
    price: Annotated[int, Field(gt=0)]
    description: Annotated[str | None, Field(max_length=500)] = None
    brand: int
    category_ids: list[int] = Field(default_factory=list)
    is_expansion: bool = False
    base_game_id: int | None = None
    is_preorder: bool = False
    release_date: datetime | None = None
    image_urls: list[Annotated[str, Field(max_length=500)]] = Field(default_factory=list)


class ProductoCrear(ProductoBase):
    """Datos para crear un producto (administración)."""

    discount: Annotated[Decimal, Field(ge=0, le=1)] = Decimal("0")


class ProductoActualizar(BaseModel):
    """Datos para actualizar un producto.

    Solo se admiten los campos que acepta `sp_productos_actualizar`. Las
    categorías se cambian con los endpoints dedicados
    (`POST`/`DELETE /productos/{id}/categorias/{categoria_id}`) y las imágenes
    con `POST /productos/{id}/imagenes`, porque el procedimiento de
    actualización no administra ninguna de las dos. `extra="forbid"` hace que
    un campo no soportado se rechace con 422 en lugar de descartarse en
    silencio.
    """

    model_config = ConfigDict(extra="forbid")

    gtin: Annotated[str | None, Field(min_length=1, max_length=20)] = None
    name: Annotated[str | None, Field(min_length=1, max_length=255)] = None
    price: Annotated[int | None, Field(gt=0)] = None
    discount: Annotated[Decimal | None, Field(ge=0, le=1)] = None
    description: Annotated[str | None, Field(max_length=500)] = None
    brand: int | None = None
    is_expansion: bool | None = None
    base_game_id: int | None = None
    is_preorder: bool | None = None
    release_date: datetime | None = None


class ProductoEstado(BaseModel):
    """Activación o desactivación lógica de un producto."""

    is_active: bool


class ProductoImagen(BaseModel):
    """Imagen a asociar a un producto."""

    image_url: Annotated[str, Field(max_length=500)]
    number_image: Annotated[int, Field(gt=0)]


class FiltroProductos(BaseModel):
    """Filtros del catálogo público y del mantenimiento."""

    busqueda: str | None = None
    marca_id: int | None = None
    categoria_id: int | None = None
    precio_min: int | None = None
    precio_max: int | None = None
    is_active: bool | None = None
    orden: Annotated[
        str, Field(pattern=r"^(precio_asc|precio_desc|nombre_asc|nombre_desc)$")
    ] = "nombre_asc"
    offset: Annotated[int, Field(ge=0)] = 0
    limit: Annotated[int, Field(gt=0, le=200)] = 50


class ProductoRespuesta(BaseModel):
    """Producto devuelto por la API."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    gtin: str
    name: str
    price: int
    discount: Decimal = Decimal("0")
    description: str | None = None
    brand: int
    brand_name: str | None = None
    category_ids: list[int] = Field(default_factory=list)
    category_names: list[str] = Field(default_factory=list)
    image_urls: list[str] = Field(default_factory=list)
    is_active: bool = True
    is_expansion: bool = False
    base_game_id: int | None = None
    estado_lanzamiento: str | None = None
    is_preorder: bool = False
    release_date: datetime | None = None
    stock_total: int = 0
    calificacion_promedio: float | None = None
    resenas_count: int = 0
    created_at: datetime | None = None
    updated_at: datetime | None = None


class CatalogoPagina(BaseModel):
    items: list[ProductoRespuesta]
    total: int
    total_paginas: int
    pagina: int


class ProductoDetalle(ProductoRespuesta):
    """Detalle de producto con disponibilidad y reseñas.

    `sp_productos_obtener_detalle` añade `cost`, `is_featured`,
    `estado_lanzamiento` y `disponibilidad` a las columnas del listado.
    """

    precio_vigente: int | None = None
    descuento_vigente: Decimal | None = None
    expansion_ids: list[int] = Field(default_factory=list)
    disponibilidad: int = 0
    cost: int | None = None
    is_featured: bool = False
    resenas: list["ResenaRespuesta"] = Field(default_factory=list)


class ProductoDestacado(BaseModel):
    """Producto destacado del catálogo público."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    price: int
    discount: Decimal = Decimal("0")
    image_urls: list[str] = Field(default_factory=list)


# Import diferido para evitar dependencias circulares entre schemas.
from app.schemas.resena_schema import ResenaRespuesta  # noqa: E402

ProductoDetalle.model_rebuild()
