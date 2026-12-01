"""Modelos Pydantic v2 del dominio de categorías."""

from __future__ import annotations

from datetime import datetime
from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field


class CategoriaBase(BaseModel):
    """Campos comunes de una categoría."""

    name: Annotated[str, Field(min_length=1, max_length=100)]


class CategoriaCrear(CategoriaBase):
    """Datos para crear una categoría."""


class CategoriaActualizar(BaseModel):
    """Datos para actualizar una categoría."""

    name: Annotated[str | None, Field(min_length=1, max_length=100)] = None


class CategoriaEstado(BaseModel):
    """Activación o desactivación lógica de una categoría."""

    is_active: bool


class CategoriaRespuesta(BaseModel):
    """Categoría devuelta por la API."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    is_active: bool = True
    created_at: datetime | None = None
    updated_at: datetime | None = None
