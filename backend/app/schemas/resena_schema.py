"""Modelos Pydantic v2 del dominio de reseñas."""

from __future__ import annotations

from datetime import datetime
from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field


class ResenaBase(BaseModel):
    """Campos comunes de una reseña."""

    score: Annotated[int, Field(ge=1, le=5)]
    content: Annotated[str | None, Field(max_length=500)] = None


class ResenaCrear(ResenaBase):
    """Datos para calificar un producto.

    La regla de "una reseña por cliente y producto comprado" la valida el
    procedimiento almacenado, no Python.
    """

    product_id: int


class ResenaActualizar(ResenaBase):
    """Datos para editar una reseña propia."""


class ResenaPermiso(BaseModel):
    puede_resenar: bool
    ya_reseno: bool


class ResenaRespuesta(BaseModel):
    """Reseña devuelta por la API."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    compra_verificada: bool | None = None
    product_id: int
    user_id: int
    user_name: str | None = None
    score: int
    content: str | None = None
    created_at: datetime | None = None
    updated_at: datetime | None = None


class ResenaPropia(ResenaRespuesta):
    product_name: str
    product_active: bool
    image_url: str | None = None


class ResenaModeracionRespuesta(ResenaRespuesta):
    """Reseña en la vista de moderación (administración).

    El estado se deriva de `reviews.is_active`: `aprobada` (visible en la
    tienda) o `descartada` (borrado lógico).
    """

    product_name: str | None = None
    status: str
    is_active: bool = True
