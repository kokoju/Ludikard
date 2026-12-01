"""Modelos Pydantic v2 del dominio de reportes R1 a R10."""

from __future__ import annotations

from datetime import date
from typing import Annotated, Any

from pydantic import BaseModel, Field


class RangoFechas(BaseModel):
    """Rango de fechas opcional usado por varios reportes."""

    desde: date | None = None
    hasta: date | None = None


class ReporteTopClientes(BaseModel):
    """R1: top 5 clientes por monto comprado."""

    cliente_id: int
    cliente_nombre: str
    monto_comprado: int
    cantidad_pedidos: int
    productos_diferentes: int


class ReporteMatrizCategoria(BaseModel):
    """R2: total comprado por cliente y categoría."""

    cliente_id: int
    cliente_nombre: str
    categoria_id: int
    categoria_nombre: str
    total_comprado: int


class ReporteVentasMarcaMes(BaseModel):
    """R3: ventas mensuales por marca en un año."""

    anio: int
    mes: int
    marca_id: int
    marca_nombre: str
    total_vendido: int
    cantidad_pedidos: int


class ReporteEvolucionMensual(BaseModel):
    """R4: ventas, pedidos y ticket promedio por mes."""

    anio: int
    mes: int
    total_vendido: int
    cantidad_pedidos: int
    ticket_promedio: int


class ReporteProductosVendidos(BaseModel):
    """R5: top 10 de productos por unidades y por ingresos."""

    producto_id: int
    producto_nombre: str
    categoria_nombre: str | None = None
    marca_nombre: str | None = None
    unidades_vendidas: int
    ingresos: int


class ReporteInventarioCritico(BaseModel):
    """R6: productos bajo mínimo de stock."""

    producto_id: int
    producto_nombre: str
    bodega_nombre: str | None = None
    existencia_actual: int
    minimo_stock: int
    unidades_faltantes: int
    estimacion_reposicion: int


class ReporteRentabilidad(BaseModel):
    """R7: ingresos, costo histórico y utilidad bruta."""

    producto_id: int
    producto_nombre: str
    categoria_nombre: str | None = None
    ingresos: int
    costo_historico: int
    utilidad_bruta: int
    unidades_vendidas: int


class ReporteClienteSinCompras(BaseModel):
    """R8: clientes que no compraron en el rango indicado."""

    cliente_id: int
    cliente_nombre: str
    email: str
    total_pedidos: int


class ReporteComparacionTemporal(BaseModel):
    """R9: ventas del mes y variación respecto del mes anterior."""

    anio: int
    mes: int
    ventas: int
    variacion_absoluta: int
    variacion_porcentual: float | None = None


class ReporteResumenPedidos(BaseModel):
    """R10: pedidos por estado, número de líneas, total, fecha y cliente."""

    pedido_id: int
    cliente_id: int
    cliente_nombre: str
    estado: str
    numero_lineas: int
    total: int
    fecha: str | None = None


class ReporteGenerico(BaseModel):
    """Respuesta genérica para reportes con columnas variables."""

    filas: list[dict[str, Any]] = Field(default_factory=list)
    total: int = 0


class ReporteCSVRequest(BaseModel):
    """Opciones de exportación de un reporte a CSV."""

    nombre_archivo: Annotated[str, Field(min_length=1, max_length=120)] = "reporte.csv"
