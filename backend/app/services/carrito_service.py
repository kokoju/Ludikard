"""Servicio de carrito: coordina el repositorio de carrito.

Los totales (subtotal, descuento, envío) los calcula el procedimiento
almacenado; Python solo devuelve lo que SQL Server devuelve.
"""

from __future__ import annotations

from typing import Any

import pyodbc

from app.core.exceptions import NotFoundError, translating_sql_errors
from app.repositories.carrito_repo import CarritoRepository


class CarritoService:
    """Orquesta las operaciones del carrito de un cliente."""

    def __init__(self, repo: CarritoRepository) -> None:
        self.repo = repo

    def consultar(self, connection: pyodbc.Connection, usuario_id: int) -> dict[str, Any]:
        """Devuelve el carrito del cliente; si no existe, uno vacío."""
        with translating_sql_errors():
            carrito = self.repo.obtener(connection, usuario_id)
        if carrito is None:
            return {
                "id": 0,
                "user_id": usuario_id,
                "coupon_code": None,
                "valid_until": None,
                "items": [],
                "subtotal": 0,
                "discount_amount": 0,
                "shipping_cost": 0,
                "total": 0,
            }
        return carrito

    def agregar(
        self,
        connection: pyodbc.Connection,
        usuario_id: int,
        producto_id: int,
        cantidad: int,
    ) -> dict[str, Any]:
        """Agrega un producto al carrito."""
        with translating_sql_errors():
            self.repo.agregar(connection, usuario_id, producto_id, cantidad)
            carrito = self.repo.obtener(connection, usuario_id)
        if carrito is None:
            raise NotFoundError("El carrito no existe.")
        return carrito

    def cambiar_cantidad(
        self,
        connection: pyodbc.Connection,
        usuario_id: int,
        producto_id: int,
        cantidad: int,
    ) -> dict[str, Any]:
        """Cambia la cantidad de una línea del carrito."""
        with translating_sql_errors():
            self.repo.cambiar_cantidad(connection, usuario_id, producto_id, cantidad)
            carrito = self.repo.obtener(connection, usuario_id)
        if carrito is None:
            raise NotFoundError("El carrito no existe.")
        return carrito

    def eliminar_linea(
        self, connection: pyodbc.Connection, usuario_id: int, producto_id: int
    ) -> dict[str, Any]:
        """Elimina una línea del carrito."""
        with translating_sql_errors():
            self.repo.eliminar_linea(connection, usuario_id, producto_id)
            carrito = self.repo.obtener(connection, usuario_id)
        if carrito is None:
            raise NotFoundError("El carrito no existe.")
        return carrito

    def vaciar(self, connection: pyodbc.Connection, usuario_id: int) -> dict[str, Any]:
        """Vacía el carrito del cliente."""
        with translating_sql_errors():
            self.repo.vaciar(connection, usuario_id)
            carrito = self.repo.obtener(connection, usuario_id)
        if carrito is None:
            raise NotFoundError("El carrito no existe.")
        return carrito

    def aplicar_cupon(
        self, connection: pyodbc.Connection, usuario_id: int, codigo: str
    ) -> dict[str, Any]:
        """Aplica un cupón al carrito."""
        with translating_sql_errors():
            self.repo.aplicar_cupon(connection, usuario_id, codigo)
            carrito = self.repo.obtener(connection, usuario_id)
        if carrito is None:
            raise NotFoundError("El carrito no existe.")
        return carrito

    def quitar_cupon(self, connection: pyodbc.Connection, usuario_id: int) -> dict[str, Any]:
        """Quita el cupón aplicado al carrito."""
        with translating_sql_errors():
            self.repo.quitar_cupon(connection, usuario_id)
            carrito = self.repo.obtener(connection, usuario_id)
        if carrito is None:
            raise NotFoundError("El carrito no existe.")
        return carrito
