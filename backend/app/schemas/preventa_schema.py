"""Modelos Pydantic v2 del dominio de preventas."""

from __future__ import annotations

from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field

CanalPreferido = Literal["correo", "telefono", "ambos"]


class PreventaSuscripcionCrear(BaseModel):
    """Datos para suscribirse a la preventa de un producto."""

    model_config = ConfigDict(extra="forbid")

    product_id: int
    canal_preferido: CanalPreferido = "correo"
    correo: Annotated[str | None, Field(max_length=255)] = None
    telefono: Annotated[str | None, Field(max_length=20)] = None


class PreventaRespuesta(BaseModel):
    """Suscripción a una preventa.

    Los tres procedimientos de listado exponen columnas distintas: el listado
    por usuario no trae `usuario_nombre` ni `email`, el listado por producto y
    el de pendientes no traen `estado_lanzamiento` ni `fecha_notificacion`.
    Los campos que no llegan se declaran opcionales.
    """

    model_config = ConfigDict(from_attributes=True)

    id: int
    user_id: int
    product_id: int
    producto_nombre: str | None = None
    usuario_nombre: str | None = None
    email: str | None = None
    canal_preferido: str
    correo: str | None = None
    telefono: str | None = None
    estado: str
    estado_lanzamiento: str | None = None
    release_date: datetime | None = None
    precio_vigente: int | None = None
    image_url: str | None = None
    fecha_registro: datetime
    fecha_notificacion: datetime | None = None


class PreventaNotificacion(BaseModel):
    """Datos opcionales al notificar una preventa."""

    model_config = ConfigDict(extra="forbid")

    usuario_id: int | None = None
