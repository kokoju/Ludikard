"""Repositorio de reportes R1 a R10: ejecuta los procedimientos de reportes."""

from __future__ import annotations

from datetime import date
from typing import Any

import pyodbc

from app.database.session import call_procedure

# ---------------------------------------------------------------------------
# TODO (procedimientos almacenados pendientes de crear en database/):
# Este repositorio llama a los siguientes SP, que AÚN NO EXISTEN en la base
# de datos. Hay que crearlos con exactamente estos parámetros.
#
#   - sp_reporte_r1_top_clientes: @desde, @hasta
#   - sp_reporte_r2_matriz_cliente_categoria: @desde, @hasta
#   - sp_reporte_r3_ventas_mensuales_marca: @anio
#   - sp_reporte_r4_evolucion_mensual: @anio
#   - sp_reporte_r5_productos_mas_vendidos: @anio, @top_n
#   - sp_reporte_r6_inventario_critico: @bodega_id
#   - sp_reporte_r7_rentabilidad: @anio, @categoria_id
#   - sp_reporte_r8_clientes_sin_compras: @desde, @hasta
#   - sp_reporte_r9_comparacion_temporal: @anio
#   - sp_reporte_r10_resumen_pedidos: @desde, @hasta, @estado, @cliente_id
# ---------------------------------------------------------------------------


class ReporteRepository:
    """Acceso a los datos de los reportes mediante procedimientos almacenados."""

    def _ejecutar(
        self,
        connection: pyodbc.Connection,
        sp_name: str,
        params: dict[str, Any],
    ) -> list[dict[str, Any]]:
        """Ejecuta un procedimiento de reporte y devuelve sus filas."""
        resultado = call_procedure(connection, sp_name, params)
        return resultado.filas

    def r1_top_clientes(
        self,
        connection: pyodbc.Connection,
        *,
        desde: date | None = None,
        hasta: date | None = None,
    ) -> list[dict[str, Any]]:
        """R1: top 5 clientes. Llama a `sp_reporte_r1_top_clientes`."""
        return self._ejecutar(
            connection,
            "sp_reporte_r1_top_clientes",
            {"desde": desde, "hasta": hasta},
        )

    def r2_matriz_cliente_categoria(
        self,
        connection: pyodbc.Connection,
        *,
        desde: date | None = None,
        hasta: date | None = None,
    ) -> list[dict[str, Any]]:
        """R2: matriz cliente × categoría. Llama a `sp_reporte_r2_matriz_cliente_categoria`."""
        return self._ejecutar(
            connection,
            "sp_reporte_r2_matriz_cliente_categoria",
            {"desde": desde, "hasta": hasta},
        )

    def r3_ventas_mensuales_marca(
        self, connection: pyodbc.Connection, *, anio: int
    ) -> list[dict[str, Any]]:
        """R3: ventas mensuales por marca. Llama a `sp_reporte_r3_ventas_mensuales_marca`."""
        return self._ejecutar(
            connection,
            "sp_reporte_r3_ventas_mensuales_marca",
            {"anio": anio},
        )

    def r4_evolucion_mensual(
        self, connection: pyodbc.Connection, *, anio: int
    ) -> list[dict[str, Any]]:
        """R4: evolución mensual. Llama a `sp_reporte_r4_evolucion_mensual`."""
        return self._ejecutar(
            connection,
            "sp_reporte_r4_evolucion_mensual",
            {"anio": anio},
        )

    def r5_productos_mas_vendidos(
        self, connection: pyodbc.Connection, *, anio: int, top_n: int = 10
    ) -> list[dict[str, Any]]:
        """R5: productos más vendidos. Llama a `sp_reporte_r5_productos_mas_vendidos`."""
        return self._ejecutar(
            connection,
            "sp_reporte_r5_productos_mas_vendidos",
            {"anio": anio, "top_n": top_n},
        )

    def r6_inventario_critico(
        self, connection: pyodbc.Connection, *, bodega_id: int | None = None
    ) -> list[dict[str, Any]]:
        """R6: inventario crítico. Llama a `sp_reporte_r6_inventario_critico`."""
        return self._ejecutar(
            connection,
            "sp_reporte_r6_inventario_critico",
            {"bodega_id": bodega_id},
        )

    def r7_rentabilidad(
        self,
        connection: pyodbc.Connection,
        *,
        anio: int,
        categoria_id: int | None = None,
    ) -> list[dict[str, Any]]:
        """R7: rentabilidad. Llama a `sp_reporte_r7_rentabilidad`."""
        return self._ejecutar(
            connection,
            "sp_reporte_r7_rentabilidad",
            {"anio": anio, "categoria_id": categoria_id},
        )

    def r8_clientes_sin_compras(
        self,
        connection: pyodbc.Connection,
        *,
        desde: date | None = None,
        hasta: date | None = None,
    ) -> list[dict[str, Any]]:
        """R8: clientes sin compras. Llama a `sp_reporte_r8_clientes_sin_compras`."""
        return self._ejecutar(
            connection,
            "sp_reporte_r8_clientes_sin_compras",
            {"desde": desde, "hasta": hasta},
        )

    def r9_comparacion_temporal(
        self, connection: pyodbc.Connection, *, anio: int
    ) -> list[dict[str, Any]]:
        """R9: comparación temporal. Llama a `sp_reporte_r9_comparacion_temporal`."""
        return self._ejecutar(
            connection,
            "sp_reporte_r9_comparacion_temporal",
            {"anio": anio},
        )

    def r10_resumen_pedidos(
        self,
        connection: pyodbc.Connection,
        *,
        desde: date | None = None,
        hasta: date | None = None,
        estado: str | None = None,
        cliente_id: int | None = None,
    ) -> list[dict[str, Any]]:
        """R10: resumen de pedidos. Llama a `sp_reporte_r10_resumen_pedidos`."""
        return self._ejecutar(
            connection,
            "sp_reporte_r10_resumen_pedidos",
            {
                "desde": desde,
                "hasta": hasta,
                "estado": estado,
                "cliente_id": cliente_id,
            },
        )
