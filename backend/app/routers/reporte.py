"""Router de reportes analíticos R1 a R10 (solo administrador).

Cada reporte tiene su propio endpoint con los query params que necesita.
Las exportaciones a CSV y Excel son endpoints separados, igual que la
exportación a PDF de un pedido.
"""

from __future__ import annotations

from datetime import date
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Query
from fastapi.responses import Response

from app.core.dependencies import Administrador, Conexion
from app.repositories.reporte_repo import ReporteRepository
from app.services.reporte_service import ReporteService

router = APIRouter(prefix="/reportes", tags=["Reportes"])


def get_service() -> ReporteService:
    """Provee el servicio de reportes al router."""
    return ReporteService(ReporteRepository())


ServicioReporte = Annotated[ReporteService, Depends(get_service)]

Anio = Annotated[int, Query(ge=2000, le=2100, description="Año del reporte.")]
TopN = Annotated[int, Query(ge=1, le=100, description="Cantidad de filas a listar.")]


@router.get("/r1/top-clientes", summary="R1: top 5 clientes por monto comprado")
def r1_top_clientes(
    _administrador: Administrador,
    servicio: ServicioReporte,
    connection: Conexion,
    desde: date | None = None,
    hasta: date | None = None,
) -> list[dict[str, Any]]:
    """Clientes que más han comprado en el rango indicado."""
    return servicio.r1_top_clientes(connection, desde=desde, hasta=hasta)


@router.get("/r2/matriz-cliente-categoria", summary="R2: total comprado por cliente y categoría")
def r2_matriz_cliente_categoria(
    _administrador: Administrador,
    servicio: ServicioReporte,
    connection: Conexion,
    desde: date | None = None,
    hasta: date | None = None,
) -> list[dict[str, Any]]:
    """Matriz de compras cliente × categoría."""
    return servicio.r2_matriz_cliente_categoria(connection, desde=desde, hasta=hasta)


@router.get("/r3/ventas-mensuales-marca", summary="R3: ventas mensuales por marca")
def r3_ventas_mensuales_marca(
    _administrador: Administrador,
    servicio: ServicioReporte,
    connection: Conexion,
    anio: Anio,
) -> list[dict[str, Any]]:
    """Ventas mes a mes por marca durante el año."""
    return servicio.r3_ventas_mensuales_marca(connection, anio=anio)


@router.get("/r4/evolucion-mensual", summary="R4: evolución mensual de ventas")
def r4_evolucion_mensual(
    _administrador: Administrador,
    servicio: ServicioReporte,
    connection: Conexion,
    anio: Anio,
) -> list[dict[str, Any]]:
    """Ventas, pedidos y ticket promedio por mes."""
    return servicio.r4_evolucion_mensual(connection, anio=anio)


@router.get("/r5/productos-mas-vendidos", summary="R5: top de productos vendidos")
def r5_productos_mas_vendidos(
    _administrador: Administrador,
    servicio: ServicioReporte,
    connection: Conexion,
    anio: Anio,
    top_n: TopN = 10,
) -> list[dict[str, Any]]:
    """Productos más vendidos por unidades e ingresos."""
    return servicio.r5_productos_mas_vendidos(connection, anio=anio, top_n=top_n)


@router.get("/r6/inventario-critico", summary="R6: inventario crítico")
def r6_inventario_critico(
    _administrador: Administrador,
    servicio: ServicioReporte,
    connection: Conexion,
    bodega_id: int | None = None,
) -> list[dict[str, Any]]:
    """Productos cuya existencia está por debajo del mínimo."""
    return servicio.r6_inventario_critico(connection, bodega_id=bodega_id)


@router.get("/r7/rentabilidad", summary="R7: rentabilidad por producto")
def r7_rentabilidad(
    _administrador: Administrador,
    servicio: ServicioReporte,
    connection: Conexion,
    anio: Anio,
    categoria_id: int | None = None,
) -> list[dict[str, Any]]:
    """Ingresos, costo histórico y utilidad bruta por producto."""
    return servicio.r7_rentabilidad(connection, anio=anio, categoria_id=categoria_id)


@router.get("/r8/clientes-sin-compras", summary="R8: clientes sin compras")
def r8_clientes_sin_compras(
    _administrador: Administrador,
    servicio: ServicioReporte,
    connection: Conexion,
    desde: date | None = None,
    hasta: date | None = None,
) -> list[dict[str, Any]]:
    """Clientes que no realizaron compras en el rango indicado."""
    return servicio.r8_clientes_sin_compras(connection, desde=desde, hasta=hasta)


@router.get("/r9/comparacion-temporal", summary="R9: comparación mensual")
def r9_comparacion_temporal(
    _administrador: Administrador,
    servicio: ServicioReporte,
    connection: Conexion,
    anio: Anio,
) -> list[dict[str, Any]]:
    """Ventas del mes y variación respecto del mes anterior."""
    return servicio.r9_comparacion_temporal(connection, anio=anio)


@router.get("/r10/resumen-pedidos", summary="R10: resumen de pedidos")
def r10_resumen_pedidos(
    _administrador: Administrador,
    servicio: ServicioReporte,
    connection: Conexion,
    desde: date | None = None,
    hasta: date | None = None,
    estado: str | None = None,
    cliente_id: int | None = None,
) -> list[dict[str, Any]]:
    """Pedidos por estado, número de líneas, total, fecha y cliente."""
    return servicio.r10_resumen_pedidos(
        connection,
        desde=desde,
        hasta=hasta,
        estado=estado,
        cliente_id=cliente_id,
    )


@router.get(
    "/{codigo}/csv",
    summary="Exporta un reporte a CSV",
    response_class=Response,
)
def exportar_csv(
    codigo: str,
    _administrador: Administrador,
    servicio: ServicioReporte,
    connection: Conexion,
    desde: date | None = None,
    hasta: date | None = None,
    anio: int | None = None,
    top_n: int | None = None,
    bodega_id: int | None = None,
    categoria_id: int | None = None,
    estado: str | None = None,
    cliente_id: int | None = None,
) -> Response:
    """Descarga el reporte indicado en formato CSV."""
    filas = servicio.ejecutar(
        connection,
        codigo,
        desde=desde,
        hasta=hasta,
        anio=anio,
        top_n=top_n,
        bodega_id=bodega_id,
        categoria_id=categoria_id,
        estado=estado,
        cliente_id=cliente_id,
    )
    contenido, _ = servicio.a_csv(filas, f"{codigo.lower()}.csv")
    return Response(
        content=contenido.encode("utf-8-sig"),
        media_type="text/csv; charset=utf-8",
        headers={
            "Content-Disposition": f'attachment; filename="{codigo.lower()}.csv"'
        },
    )


@router.get(
    "/{codigo}/excel",
    summary="Exporta un reporte a Excel",
    response_class=Response,
)
def exportar_excel(
    codigo: str,
    _administrador: Administrador,
    servicio: ServicioReporte,
    connection: Conexion,
    desde: date | None = None,
    hasta: date | None = None,
    anio: int | None = None,
    top_n: int | None = None,
    bodega_id: int | None = None,
    categoria_id: int | None = None,
    estado: str | None = None,
    cliente_id: int | None = None,
) -> Response:
    """Descarga el reporte indicado en formato XLSX."""
    filas = servicio.ejecutar(
        connection,
        codigo,
        desde=desde,
        hasta=hasta,
        anio=anio,
        top_n=top_n,
        bodega_id=bodega_id,
        categoria_id=categoria_id,
        estado=estado,
        cliente_id=cliente_id,
    )
    contenido, _ = servicio.a_excel(filas, f"{codigo.lower()}.xlsx")
    return Response(
        content=contenido,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={
            "Content-Disposition": f'attachment; filename="{codigo.lower()}.xlsx"'
        },
    )
