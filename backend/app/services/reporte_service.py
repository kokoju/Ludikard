"""Servicio de reportes R1 a R10.

Cada reporte llama a su procedimiento almacenado; el cálculo analítico vive
completamente en SQL Server (excluye pedidos cancelados y usa el importe
histórico del detalle del pedido).
"""

from __future__ import annotations

import csv
import io
from datetime import date
from io import BytesIO
from typing import Any

import pyodbc
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill

from app.core.exceptions import ReporteInvalidoError, translating_sql_errors
from app.repositories.reporte_repo import ReporteRepository


class ReporteService:
    """Orquesta la ejecución de los reportes analíticos."""

    def __init__(self, repo: ReporteRepository) -> None:
        self.repo = repo

    def r1_top_clientes(
        self, connection: pyodbc.Connection, *, desde: date | None, hasta: date | None
    ) -> list[dict[str, Any]]:
        """R1: top 5 clientes por monto comprado."""
        with translating_sql_errors():
            return self.repo.r1_top_clientes(connection, desde=desde, hasta=hasta)

    def r2_matriz_cliente_categoria(
        self, connection: pyodbc.Connection, *, desde: date | None, hasta: date | None
    ) -> list[dict[str, Any]]:
        """R2: matriz cliente × categoría."""
        with translating_sql_errors():
            return self.repo.r2_matriz_cliente_categoria(connection, desde=desde, hasta=hasta)

    def r3_ventas_mensuales_marca(
        self, connection: pyodbc.Connection, *, anio: int
    ) -> list[dict[str, Any]]:
        """R3: ventas mensuales por marca en el año indicado."""
        with translating_sql_errors():
            return self.repo.r3_ventas_mensuales_marca(connection, anio=anio)

    def r4_evolucion_mensual(
        self, connection: pyodbc.Connection, *, anio: int
    ) -> list[dict[str, Any]]:
        """R4: evolución mensual de ventas, pedidos y ticket promedio."""
        with translating_sql_errors():
            return self.repo.r4_evolucion_mensual(connection, anio=anio)

    def r5_productos_mas_vendidos(
        self, connection: pyodbc.Connection, *, anio: int, top_n: int = 10
    ) -> list[dict[str, Any]]:
        """R5: top 10 de productos por unidades y por ingresos."""
        with translating_sql_errors():
            return self.repo.r5_productos_mas_vendidos(connection, anio=anio, top_n=top_n)

    def r6_inventario_critico(
        self, connection: pyodbc.Connection, *, bodega_id: int | None
    ) -> list[dict[str, Any]]:
        """R6: inventario crítico (productos bajo mínimo)."""
        with translating_sql_errors():
            return self.repo.r6_inventario_critico(connection, bodega_id=bodega_id)

    def r7_rentabilidad(
        self, connection: pyodbc.Connection, *, anio: int, categoria_id: int | None
    ) -> list[dict[str, Any]]:
        """R7: ingresos, costo histórico y utilidad bruta."""
        with translating_sql_errors():
            return self.repo.r7_rentabilidad(connection, anio=anio, categoria_id=categoria_id)

    def r8_clientes_sin_compras(
        self, connection: pyodbc.Connection, *, desde: date | None, hasta: date | None
    ) -> list[dict[str, Any]]:
        """R8: clientes que no compraron en el rango indicado."""
        with translating_sql_errors():
            return self.repo.r8_clientes_sin_compras(connection, desde=desde, hasta=hasta)

    def r9_comparacion_temporal(
        self, connection: pyodbc.Connection, *, anio: int
    ) -> list[dict[str, Any]]:
        """R9: comparación mensual con LAG."""
        with translating_sql_errors():
            return self.repo.r9_comparacion_temporal(connection, anio=anio)

    def r10_resumen_pedidos(
        self,
        connection: pyodbc.Connection,
        *,
        desde: date | None,
        hasta: date | None,
        estado: str | None,
        cliente_id: int | None,
    ) -> list[dict[str, Any]]:
        """R10: resumen de pedidos por estado, líneas, total, fecha y cliente."""
        with translating_sql_errors():
            return self.repo.r10_resumen_pedidos(
                connection,
                desde=desde,
                hasta=hasta,
                estado=estado,
                cliente_id=cliente_id,
            )

    def ejecutar(
        self, connection: pyodbc.Connection, codigo: str, **params: Any
    ) -> list[dict[str, Any]]:
        """Ejecuta un reporte por su código (`r1`..`r10`).

        Permite exponer un endpoint único de exportación (CSV/Excel) sin
        duplicar la lógica de cada reporte.
        """
        return self._ejecutar_por_codigo(connection, codigo.lower(), params)

    @staticmethod
    def a_csv(
        filas: list[dict[str, Any]], nombre_archivo: str = "reporte.csv"
    ) -> tuple[str, str]:
        """Convierte las filas de un reporte en un archivo CSV en memoria."""
        buffer = io.StringIO()
        if filas:
            columnas = list(filas[0].keys())
            escritor = csv.DictWriter(buffer, fieldnames=columnas, delimiter=";")
            escritor.writeheader()
            for fila in filas:
                escritor.writerow({columna: fila.get(columna) for columna in columnas})
        return buffer.getvalue(), nombre_archivo

    @staticmethod
    def a_excel(
        filas: list[dict[str, Any]], nombre_archivo: str = "reporte.xlsx"
    ) -> tuple[bytes, str]:
        """Convierte las filas de un reporte en un archivo XLSX en memoria."""
        libro = Workbook()
        hoja = libro.active
        hoja.title = "Reporte"

        if filas:
            columnas = list(filas[0].keys())
            hoja.append(columnas)
            for fila in filas:
                hoja.append([fila.get(columna) for columna in columnas])
            encabezado = Font(bold=True)
            relleno = PatternFill("solid", fgColor="1F4E79")
            for celda in hoja[1]:
                celda.font = encabezado
                celda.fill = relleno
                celda.font = Font(bold=True, color="FFFFFF")
            for indice, columna in enumerate(columnas, start=1):
                ancho = max(
                    [len(str(columna))]
                    + [len(str(fila.get(columna, ""))) for fila in filas[:200]]
                )
                hoja.column_dimensions[
                    hoja.cell(row=1, column=indice).column_letter
                ].width = min(max(ancho + 2, 10), 50)
            hoja.freeze_panes = "A2"

        buffer = BytesIO()
        libro.save(buffer)
        return buffer.getvalue(), nombre_archivo

    def _ejecutar_por_codigo(
        self, connection: pyodbc.Connection, codigo: str, p: dict[str, Any]
    ) -> list[dict[str, Any]]:
        """Despacha un reporte por su código `r1`..`r10`.

        Los parámetros que no aplican a un reporte se ignoran, de modo que el
        endpoint de exportación pueda aceptar el conjunto completo de query
        params sin tener que distinguirlos.
        """
        desde = p.get("desde")
        hasta = p.get("hasta")
        anio = p.get("anio")
        if codigo == "r1":
            return self.r1_top_clientes(connection, desde=desde, hasta=hasta)
        if codigo == "r2":
            return self.r2_matriz_cliente_categoria(connection, desde=desde, hasta=hasta)
        if codigo == "r3":
            return self.r3_ventas_mensuales_marca(connection, anio=anio)
        if codigo == "r4":
            return self.r4_evolucion_mensual(connection, anio=anio)
        if codigo == "r5":
            return self.r5_productos_mas_vendidos(
                connection, anio=anio, top_n=p.get("top_n") or 10
            )
        if codigo == "r6":
            return self.r6_inventario_critico(connection, bodega_id=p.get("bodega_id"))
        if codigo == "r7":
            return self.r7_rentabilidad(
                connection, anio=anio, categoria_id=p.get("categoria_id")
            )
        if codigo == "r8":
            return self.r8_clientes_sin_compras(connection, desde=desde, hasta=hasta)
        if codigo == "r9":
            return self.r9_comparacion_temporal(connection, anio=anio)
        if codigo == "r10":
            return self.r10_resumen_pedidos(
                connection,
                desde=desde,
                hasta=hasta,
                estado=p.get("estado"),
                cliente_id=p.get("cliente_id"),
            )
        raise ReporteInvalidoError(
            f"Reporte desconocido: {codigo!r}. Use uno de: "
            "r1, r2, r3, r4, r5, r6, r7, r8, r9, r10"
        )
