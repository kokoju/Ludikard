"""Repositorio del carrito: ejecuta procedimientos almacenados del carrito."""

from __future__ import annotations

from typing import Any

import pyodbc

from app.database.session import call_procedure

# ---------------------------------------------------------------------------
# TODO (procedimientos almacenados pendientes de crear en database/):
# Este repositorio llama a los siguientes SP, que AÚN NO EXISTEN en la base
# de datos. Hay que crearlos con exactamente estos parámetros.
#
#   - sp_carrito_obtener: @usuario_id
#   - sp_carrito_agregar: @usuario_id, @producto_id, @cantidad | OUTPUT @carrito_id
#   - sp_carrito_cambiar_cantidad: @usuario_id, @producto_id, @cantidad
#   - sp_carrito_eliminar_linea: @usuario_id, @producto_id
#   - sp_carrito_vaciar: @usuario_id
#   - sp_carrito_aplicar_cupon: @usuario_id, @codigo
#   - sp_carrito_quitar_cupon: @usuario_id
# ---------------------------------------------------------------------------


class CarritoRepository:
    """Acceso a datos del carrito mediante procedimientos almacenados."""

    def obtener(
        self, connection: pyodbc.Connection, usuario_id: int
    ) -> dict[str, Any] | None:
        """Consulta el carrito con sus líneas y totales. Llama a `sp_carrito_obtener`."""
        resultado = call_procedure(
            connection, "sp_carrito_obtener", {"usuario_id": usuario_id}
        )
        return resultado.filas[0] if resultado.filas else None

    def agregar(
        self, connection: pyodbc.Connection, usuario_id: int, producto_id: int, cantidad: int
    ) -> int:
        """Agrega un producto al carrito. Llama a `sp_carrito_agregar`."""
        resultado = call_procedure(
            connection,
            "sp_carrito_agregar",
            {
                "usuario_id": usuario_id,
                "producto_id": producto_id,
                "cantidad": cantidad,
            },
            {"carrito_id": "BIGINT"},
        )
        return int(resultado.outputs["carrito_id"])

    def cambiar_cantidad(
        self, connection: pyodbc.Connection, usuario_id: int, producto_id: int, cantidad: int
    ) -> None:
        """Cambia la cantidad de una línea. Llama a `sp_carrito_cambiar_cantidad`."""
        call_procedure(
            connection,
            "sp_carrito_cambiar_cantidad",
            {
                "usuario_id": usuario_id,
                "producto_id": producto_id,
                "cantidad": cantidad,
            },
        )

    def eliminar_linea(
        self, connection: pyodbc.Connection, usuario_id: int, producto_id: int
    ) -> None:
        """Elimina una línea del carrito. Llama a `sp_carrito_eliminar_linea`."""
        call_procedure(
            connection,
            "sp_carrito_eliminar_linea",
            {"usuario_id": usuario_id, "producto_id": producto_id},
        )

    def vaciar(self, connection: pyodbc.Connection, usuario_id: int) -> None:
        """Vacía el carrito. Llama a `sp_carrito_vaciar`."""
        call_procedure(connection, "sp_carrito_vaciar", {"usuario_id": usuario_id})

    def aplicar_cupon(self, connection: pyodbc.Connection, usuario_id: int, codigo: str) -> None:
        """Aplica un cupón al carrito. Llama a `sp_carrito_aplicar_cupon`."""
        call_procedure(
            connection,
            "sp_carrito_aplicar_cupon",
            {"usuario_id": usuario_id, "codigo": codigo},
        )

    def quitar_cupon(self, connection: pyodbc.Connection, usuario_id: int) -> None:
        """Quita el cupón del carrito. Llama a `sp_carrito_quitar_cupon`."""
        call_procedure(connection, "sp_carrito_quitar_cupon", {"usuario_id": usuario_id})
