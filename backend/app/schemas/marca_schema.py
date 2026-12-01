"""Modelos Pydantic v2 del dominio de marcas."""

from __future__ import annotations

from datetime import datetime
from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field


class MarcaBase(BaseModel):
    """Campos comunes de una marca."""

    name: Annotated[str, Field(min_length=1, max_length=100)]
    web_url: Annotated[str | None, Field(max_length=500)] = None
    slug: Annotated[str, Field(min_length=1, max_length=100, pattern=r"^[a-z0-9-]+$")]
    logo_url: Annotated[str | None, Field(max_length=500)] = None
    description: Annotated[str | None, Field(max_length=500)] = None


class MarcaCrear(MarcaBase):
    """Datos para crear una marca."""


class MarcaActualizar(BaseModel):
    """Datos para actualizar una marca."""

    name: Annotated[str | None, Field(min_length=1, max_length=100)] = None
    web_url: Annotated[str | None, Field(max_length=500)] = None
    slug: Annotated[str | None, Field(min_length=1, max_length=100, pattern=r"^[a-z0-9-]+$")] = None
    logo_url: Annotated[str | None, Field(max_length=500)] = None
    description: Annotated[str | None, Field(max_length=500)] = None


class MarcaEstado(BaseModel):
    """Activación o desactivación lógica de una marca."""

    is_active: bool


class MarcaRespuesta(BaseModel):
    """Marca devuelta por la API."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    web_url: str | None = None
    slug: str
    logo_url: str | None = None
    description: str | None = None
    is_active: bool = True
    created_at: datetime | None = None
    updated_at: datetime | None = None
