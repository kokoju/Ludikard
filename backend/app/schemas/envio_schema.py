"""Modelos Pydantic v2 del dominio de envíos."""

from __future__ import annotations

from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field


class ZonaEnvioRespuesta(BaseModel):
    """Zona de envío (cobertura geográfica).

    La zona ya no trae tarifa: el precio del envío lo define la regla de
    envío por porcentaje que vive en la base de datos.
    """

    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    province: str | None = None
    city: str | None = None
    is_active: bool


class CostoEnvioRespuesta(BaseModel):
    """Costo de envío para un subtotal (colones enteros, sin IVA aparte)."""

    provincia: str
    ciudad: str | None = None
    subtotal: int = Field(ge=0)
    costo: int = Field(ge=0)


class EjemploEnvio(BaseModel):
    """Ejemplo numérico de la regla, calculado por la base de datos."""

    subtotal: int
    costo: int


class ReglaEnvioRespuesta(BaseModel):
    """Regla de envío configurada en la base de datos.

    `tasa` es una fracción (`0.08` = 8 %). El frontend la convierte a
    porcentaje con `Ludikard.format.fraccionAPorcentaje()`; los montos
    siempre vienen calculados por el backend.
    """

    tasa: float
    base: str
    redondeo: str
    ejemplos: list[EjemploEnvio]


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
