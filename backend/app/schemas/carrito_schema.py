"""Modelos Pydantic v2 del dominio de carrito de compras."""

from __future__ import annotations

from datetime import datetime
from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field


class CarritoItemCrear(BaseModel):
    """Datos para agregar un producto al carrito."""

    product_id: int
    quantity: Annotated[int, Field(gt=0, le=999)]


class CarritoItemActualizar(BaseModel):
    """Nueva cantidad de una línea del carrito."""

    quantity: Annotated[int, Field(gt=0, le=999)]


class CarritoItemRespuesta(BaseModel):
    """Línea del carrito con los precios calculados por SQL Server."""

    model_config = ConfigDict(from_attributes=True)

    product_id: int
    product_name: str
    quantity: int
    unit_price_at_add: int
    current_price: int = 0
    subtotal: int = 0


class CarritoRespuesta(BaseModel):
    """Carrito con sus líneas y totales."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    user_id: int
    coupon_code: str | None = None
    valid_until: datetime | None = None
    items: list[CarritoItemRespuesta] = Field(default_factory=list)
    subtotal: int = 0
    discount_amount: int = 0
    shipping_cost: int = 0
    total: int = 0
