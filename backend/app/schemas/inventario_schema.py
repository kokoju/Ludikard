"""Modelos Pydantic v2 del dominio de inventario."""

from __future__ import annotations

from datetime import datetime
from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field


class MovimientoCrear(BaseModel):
    """Movimiento de inventario: entrada, salida o ajuste."""

    product_id: int
    warehouse_id: int
    quantity: Annotated[int, Field(gt=0)]
    action: Annotated[str, Field(pattern=r"^(add|remove|update)$")]
    reason: Annotated[
        str, Field(pattern=r"^(restock|sale|return|damage|theft|other)$")
    ]


class MovimientoRespuesta(BaseModel):
    """Movimiento de inventario registrado."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    warehouse_id: int
    product_id: int
    product_name: str | None = None
    action: str
    reason: str
    old_quantity: int
    new_quantity: int
    changed_by: int | None = None
    created_at: datetime | None = None


class StockRespuesta(BaseModel):
    """Existencias de un producto en una bodega."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    warehouse_id: int
    warehouse_name: str | None = None
    product_id: int
    product_name: str | None = None
    quantity: int
    min_stock: int = 0


class ProductoBajoMinimo(BaseModel):
    """Producto cuyo stock está por debajo del mínimo configurado."""

    model_config = ConfigDict(from_attributes=True)

    product_id: int
    product_name: str
    warehouse_id: int
    warehouse_name: str | None = None
    current_quantity: int
    min_stock: int
    missing_units: int
    suggested_restock: int


class BodegaRespuesta(BaseModel):
    """Bodega del inventario."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    location: str | None = None
