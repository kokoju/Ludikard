"""Servicio de promociones y cupones: coordina su repositorio."""

from __future__ import annotations

from typing import Any

import pyodbc

from app.core.exceptions import NotFoundError, translating_sql_errors
from app.repositories.promocion_repo import PromocionRepository
from app.schemas.promocion_schema import CuponCrear, PromocionCrear


# Traducción de los nombres del contrato HTTP (`PromocionActualizar`) a los
# nombres de los parámetros del procedimiento almacenado. Sin este mapa el
# router entrega `category_id`, `name`… y el repositorio espera
# `categoria_id`, `nombre`…: el `**cambios` reventaba con un TypeError (500).
CAMPOS_A_PARAMETROS = {
    "category_id": "categoria_id",
    "name": "nombre",
    "description": "descripcion",
    "discount": "descuento",
    "start_date": "fecha_inicio",
    "end_date": "fecha_fin",
}


class PromocionService:
    """Orquesta las promociones y los cupones de descuento."""

    def __init__(self, repo: PromocionRepository) -> None:
        self.repo = repo

    def crear(self, connection: pyodbc.Connection, datos: PromocionCrear) -> dict[str, Any]:
        """Crea una promoción con su período de vigencia."""
        with translating_sql_errors():
            promocion_id = self.repo.crear(
                connection,
                categoria_id=datos.category_id,
                nombre=datos.name,
                descuento=datos.discount,
                fecha_inicio=datos.start_date,
                fecha_fin=datos.end_date,
                descripcion=datos.description,
            )
            promocion = self.repo.obtener_por_id(connection, promocion_id)
        if promocion is None:
            raise NotFoundError("No se pudo leer la promoción recién creada.")
        return promocion

    def listar(
        self,
        connection: pyodbc.Connection,
        *,
        solo_vigentes: bool = False,
        categoria_id: int | None = None,
        offset: int = 0,
        limit: int = 100,
    ) -> list[dict[str, Any]]:
        """Lista promociones; puede filtrar solo las vigentes."""
        with translating_sql_errors():
            return self.repo.listar(
                connection,
                solo_vigentes=solo_vigentes,
                categoria_id=categoria_id,
                offset=offset,
                limit=limit,
            )

    def obtener(self, connection: pyodbc.Connection, promocion_id: int) -> dict[str, Any]:
        """Obtiene una promoción por id."""
        with translating_sql_errors():
            promocion = self.repo.obtener_por_id(connection, promocion_id)
        if promocion is None:
            raise NotFoundError("La promoción no existe.")
        return promocion

    def actualizar(
        self, connection: pyodbc.Connection, promocion_id: int, cambios: dict[str, Any]
    ) -> dict[str, Any]:
        """Actualiza una promoción."""
        cambios_repo = {
            CAMPOS_A_PARAMETROS.get(clave, clave): valor for clave, valor in cambios.items()
        }
        with translating_sql_errors():
            self.repo.actualizar(connection, promocion_id, **cambios_repo)
            promocion = self.repo.obtener_por_id(connection, promocion_id)
        if promocion is None:
            raise NotFoundError("La promoción no existe.")
        return promocion

    def cambiar_estado(self, connection: pyodbc.Connection, promocion_id: int, is_active: bool) -> dict[str, Any]:
        """Actualiza el estado de una promoción."""
        with translating_sql_errors():
            self.repo.cambiar_estado(connection, promocion_id, is_active)
            promocion = self.repo.obtener_por_id(connection, promocion_id)
        if promocion is None:
            raise NotFoundError("La promoción no existe.")
        return promocion

    def crear_cupon(self, connection: pyodbc.Connection, datos: CuponCrear) -> dict[str, Any]:
        """Crea un cupón de descuento."""
        with translating_sql_errors():
            cupon_id = self.repo.crear_cupon(
                connection,
                codigo=datos.code,
                descuento=datos.discount,
                vigente_hasta=datos.valid_until,
            )
            cupones = self.repo.listar_cupones(connection, solo_vigentes=False)
        cupon = next((item for item in cupones if item.get("id") == cupon_id), None)
        if cupon is None:
            return {
                "id": cupon_id,
                "code": datos.code,
                "discount": datos.discount,
                "valid_until": datos.valid_until,
            }
        return cupon

    def listar_cupones(
        self, connection: pyodbc.Connection, *, solo_vigentes: bool = True
    ) -> list[dict[str, Any]]:
        """Lista los cupones registrados."""
        with translating_sql_errors():
            return self.repo.listar_cupones(connection, solo_vigentes=solo_vigentes)
