"""Modelos Pydantic v2 del dominio de clientes."""

from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field


class ClienteActualizar(BaseModel):
    """Datos editables de un cliente."""

    first_name: str | None = Field(default=None, min_length=1, max_length=100)
    last_name: str | None = Field(default=None, min_length=1, max_length=100)
    phone_number: str | None = Field(default=None, max_length=20)


class ClienteEstado(BaseModel):
    """Activación o desactivación lógica de un cliente."""

    is_active: bool
    motivo: str | None = Field(default=None, max_length=500)


class ClienteRespuesta(BaseModel):
    """Cliente devuelto por la API."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    username: str
    first_name: str
    last_name: str
    email: str
    phone_number: str | None = None
    is_active: bool = True
    joined_at: datetime | None = None
    last_login: datetime | None = None
    total_pedidos: int = 0
    total_comprado: int = 0
