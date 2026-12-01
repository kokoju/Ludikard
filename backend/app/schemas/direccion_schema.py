"""Modelos Pydantic v2 del dominio de direcciones de entrega."""

from __future__ import annotations

from datetime import datetime
from decimal import Decimal
from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field


class DireccionBase(BaseModel):
    """Campos comunes de una dirección."""

    province: Annotated[str, Field(min_length=1, max_length=100)]
    city: Annotated[str, Field(min_length=1, max_length=100)]
    zip_code: Annotated[str, Field(min_length=1, max_length=20)]
    line_1: Annotated[str, Field(min_length=1, max_length=255)]
    line_2: Annotated[str | None, Field(max_length=255)] = None
    latitude: Annotated[Decimal, Field(ge=-90, le=90)]
    longitude: Annotated[Decimal, Field(ge=-180, le=180)]


class DireccionCrear(DireccionBase):
    """Datos para crear una dirección."""


class DireccionActualizar(BaseModel):
    """Datos para actualizar una dirección."""

    province: Annotated[str | None, Field(min_length=1, max_length=100)] = None
    city: Annotated[str | None, Field(min_length=1, max_length=100)] = None
    zip_code: Annotated[str | None, Field(min_length=1, max_length=20)] = None
    line_1: Annotated[str | None, Field(min_length=1, max_length=255)] = None
    line_2: Annotated[str | None, Field(max_length=255)] = None
    latitude: Annotated[Decimal | None, Field(ge=-90, le=90)] = None
    longitude: Annotated[Decimal | None, Field(ge=-180, le=180)] = None


class DireccionRespuesta(BaseModel):
    """Dirección devuelta por la API."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    user_id: int
    province: str
    city: str
    zip_code: str
    line_1: str
    line_2: str | None = None
    latitude: Decimal
    longitude: Decimal
    created_at: datetime | None = None
    updated_at: datetime | None = None
