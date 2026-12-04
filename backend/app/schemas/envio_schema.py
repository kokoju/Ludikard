"""Modelos Pydantic v2 del dominio de envíos."""

from __future__ import annotations

from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field


class ZonaEnvioRespuesta(BaseModel):
    """Zona de envío con su tarifa.

    Las columnas son las que devuelve `sp_envios_zonas_listar`.
    """

    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    province: str | None = None
    city: str | None = None
    cost: int
    is_active: bool


class CostoEnvioRespuesta(BaseModel):
    """Costo de envío para un destino (colones enteros, sin IVA aparte)."""

    provincia: str
    ciudad: str | None = None
    costo: int


class EnvioEstado(BaseModel):
    """Nuevo estado del envío.

    Los seis estados son los que admite `dbo.shipping` y valida
    `sp_envios_actualizar_estado`.
    """

    status: Annotated[
        str,
        Field(
            pattern=r"^(pending|preparing|shipped|delivered|failed|returned)$"
        ),
    ]
