"""Servicio de preventas: coordina el repositorio de preventas."""

from __future__ import annotations

from typing import Any

import pyodbc

from app.core.exceptions import NotFoundError, translating_sql_errors
from app.repositories.preventa_repo import PreventaRepository
from app.schemas.preventa_schema import PreventaSuscripcionCrear


class PreventaService:
    """Orquesta las suscripciones a preventas de los productos no lanzados."""

    def __init__(self, repo: PreventaRepository) -> None:
        self.repo = repo

    def suscribir(
        self,
        connection: pyodbc.Connection,
        usuario_id: int,
        datos: PreventaSuscripcionCrear,
    ) -> dict[str, Any]:
        """Registra la preventa y devuelve la suscripción creada."""
        with translating_sql_errors():
            suscripcion_id = self.repo.suscribir(
                connection,
                usuario_id,
                producto_id=datos.product_id,
                canal_preferido=datos.canal_preferido,
                correo=datos.correo,
                telefono=datos.telefono,
            )
            propias = self.repo.listar_por_usuario(connection, usuario_id, producto_id=datos.product_id)

        for suscripcion in propias:
            if int(suscripcion["id"]) == suscripcion_id:
                return suscripcion
        raise NotFoundError("No se pudo leer la preventa recién registrada.")

    def listar_por_usuario(
        self, connection: pyodbc.Connection, usuario_id: int, *, solo_en_espera: bool = False,
        producto_id: int | None = None
    ) -> list[dict[str, Any]]:
        """Preventas del cliente autenticado."""
        with translating_sql_errors():
            return self.repo.listar_por_usuario(connection, usuario_id, solo_en_espera=solo_en_espera, producto_id=producto_id)

    def listar_por_producto(
        self, connection: pyodbc.Connection, producto_id: int
    ) -> list[dict[str, Any]]:
        """Preventas registradas para un producto."""
        with translating_sql_errors():
            return self.repo.listar_por_producto(connection, producto_id)

    def listar_pendientes(
        self,
        connection: pyodbc.Connection,
        *,
        producto_id: int | None = None,
        offset: int = 0,
        limit: int = 50,
    ) -> list[dict[str, Any]]:
        """Preventas pendientes de notificación."""
        with translating_sql_errors():
            return self.repo.listar_pendientes(
                connection, producto_id=producto_id, offset=offset, limit=limit
            )

    def notificar(
        self,
        connection: pyodbc.Connection,
        suscripcion_id: int,
        usuario_id: int | None = None,
    ) -> None:
        """Notifica una preventa (`sp_preventas_notificar`)."""
        with translating_sql_errors():
            self.repo.notificar(connection, suscripcion_id, usuario_id)

    def cancelar(
        self,
        connection: pyodbc.Connection,
        suscripcion_id: int,
        usuario_id: int | None = None,
    ) -> None:
        """Cancela una preventa (`sp_preventas_cancelar`)."""
        with translating_sql_errors():
            self.repo.cancelar(connection, suscripcion_id, usuario_id)
