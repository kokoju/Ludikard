"""Modelos Pydantic v2 del dominio de pedidos, checkout y envíos."""

from __future__ import annotations

from datetime import datetime
from decimal import Decimal
from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field


class PedidoConfirmar(BaseModel):
    """Datos del checkout: dirección, pago simulado y resumen."""

    address_id: int
    method: Annotated[
        str, Field(pattern=r"^(credit_card|paypal|bank_transfer|cash_on_delivery)$")
    ]
    reference: Annotated[str, Field(min_length=1, max_length=100)]
    coupon_code: str | None = Field(default=None, max_length=50)


class PedidoEstado(BaseModel):
    """Nuevo estado del pedido.

    Los ocho estados son los que admite `dbo.order` y valida
    `sp_pedidos_cambiar_estado` contra `dbo.order_status_transitions`:
    `pending`, `confirmed`, `processing`, `shipped`, `delivered`, `completed`,
    `cancelled` y `refunded`.
    """

    status: Annotated[
        str,
        Field(
            pattern=r"^(pending|confirmed|processing|shipped|delivered|completed|cancelled|refunded)$"
        ),
    ]


class PedidoCancelar(BaseModel):
    """Motivo opcional de cancelación."""

    motivo: str | None = Field(default=None, max_length=500)


class PedidoDetalleLinea(BaseModel):
    """Línea de detalle del pedido con el precio histórico."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    product_id: int
    name: str
    quantity: int
    price: int
    discount: Decimal = Decimal("0")


class PedidoHistorialEstado(BaseModel):
    """Cambio de estado registrado en el historial."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    status: str
    date: datetime
    changed_by: int | None = None


class PedidoEnvio(BaseModel):
    """Datos de envío del pedido."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    address_id: int
    province: str
    city: str
    zip_code: str
    line_1: str
    line_2: str | None = None
    status: str
    shipping_cost: int = 0


class PedidoPago(BaseModel):
    """Pago simulado asociado al pedido."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    method: str
    amount: int
    reference: str
    status: str
    created_at: datetime | None = None


class PedidoRespuesta(BaseModel):
    """Encabezado de pedido devuelto por la API."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    user_id: int
    status: str
    total_price: int
    discount: Decimal = Decimal("0")
    created_at: datetime | None = None
    updated_at: datetime | None = None


class PedidoDetalle(PedidoRespuesta):
    """Pedido completo con líneas, envío, pago e historial de estados."""

    details: list[PedidoDetalleLinea] = Field(default_factory=list)
    shipping: PedidoEnvio | None = None
    payment: PedidoPago | None = None
    status_history: list[PedidoHistorialEstado] = Field(default_factory=list)
    subtotal: int = 0
    discount_amount: int = 0
    shipping_cost: int = 0
