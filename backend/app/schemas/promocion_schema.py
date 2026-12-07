"""Modelos Pydantic v2 del dominio de promociones y cupones."""

from __future__ import annotations

from datetime import datetime
from decimal import Decimal
from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field


class PromocionBase(BaseModel):
    """Campos comunes de una promoción."""

    category_id: int
    name: Annotated[str, Field(min_length=1, max_length=100)]
    description: Annotated[str | None, Field(max_length=500)] = None
    discount: Annotated[Decimal, Field(ge=0, le=1)]
    start_date: datetime
    end_date: datetime


class PromocionCrear(PromocionBase):
    """Datos para crear una promoción."""


class PromocionActualizar(BaseModel):
    """Datos para actualizar una promoción."""

    category_id: int | None = None
    name: Annotated[str | None, Field(min_length=1, max_length=100)] = None
    description: Annotated[str | None, Field(max_length=500)] = None
    discount: Annotated[Decimal | None, Field(ge=0, le=1)] = None
    start_date: datetime | None = None
    end_date: datetime | None = None


class PromocionEstado(BaseModel):
    """Estado solicitado para una campaña."""

    is_active: bool


class PromocionRespuesta(BaseModel):
    """Promoción devuelta por la API."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    category_id: int
    category_name: str | None = None
    name: str
    description: str | None = None
    discount: Decimal = Decimal("0")
    start_date: datetime
    end_date: datetime
    is_active: bool = True
    created_at: datetime | None = None
    updated_at: datetime | None = None


class CuponCrear(BaseModel):
    """Datos para crear un cupón de descuento."""

    code: Annotated[str, Field(min_length=1, max_length=50)]
    discount: Annotated[Decimal, Field(ge=0, le=1)]
    valid_until: datetime


class CuponRespuesta(BaseModel):
    """Cupón devuelto por la API."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    code: str
    discount: Decimal = Decimal("0")
    valid_until: datetime
    created_at: datetime | None = None
    updated_at: datetime | None = None
