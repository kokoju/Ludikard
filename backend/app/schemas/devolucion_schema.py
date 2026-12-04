"""Modelos Pydantic v2 del dominio de devoluciones."""

from __future__ import annotations

from datetime import datetime
from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field


class DevolucionLinea(BaseModel):
    """Línea a devolver: producto y cantidad."""

    product_id: int
    quantity: Annotated[int, Field(gt=0)]


class DevolucionSolicitar(BaseModel):
    """Solicitud de devolución de un pedido entregado.

    El motivo es obligatorio y las líneas deben corresponder a productos
    comprados en ese pedido: ambas reglas las valida el procedimiento
    almacenado, no Python.
    """

    order_id: int
    reason: Annotated[str, Field(min_length=3, max_length=500)]
    detail: Annotated[list[DevolucionLinea], Field(min_length=1)]


class DevolucionDetalleRespuesta(BaseModel):
    """Línea devuelta con el precio histórico del pedido."""

    model_config = ConfigDict(from_attributes=True)

    product_id: int
    product_name: str | None = None
    quantity: int
    unit_price: int = 0
    amount: int = 0


class DevolucionRespuesta(BaseModel):
    """Devolución devuelta por la API."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    order_id: int
    user_id: int
    user_name: str | None = None
    reason: str
    status: str
    requested_at: datetime | None = None
    resolved_at: datetime | None = None
    resolved_by: int | None = None
    total_amount: int = 0
    detail: list[DevolucionDetalleRespuesta] = Field(default_factory=list)


class DevolucionResolver(BaseModel):
    """Resolución administrativa de una devolución.

    `aprobada` y `completada` reintegran al inventario **solo** las líneas
    devueltas (una sola vez); `rechazada` no mueve existencias.
    """

    status: Annotated[
        str, Field(pattern=r"^(aprobada|rechazada|completada)$")
    ]
