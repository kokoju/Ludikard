"""Repositorio de usuarios: ejecuta procedimientos almacenados de `users`."""

from __future__ import annotations

from typing import Any

import pyodbc

from app.database.session import call_procedure

# -------------------------------------------------------------------------
# Contrato con los procedimientos almacenados (`database/sql/03_procedimientos.sql`).
#
#   - sp_usuarios_registrar: @username, @first_name, @last_name, @email, @phone_number, @password_hash, @role | OUTPUT @usuario_id
#   - sp_usuarios_obtener_por_email: @email
#   - sp_usuarios_obtener_por_id: @usuario_id
#   - sp_usuarios_actualizar: @usuario_id, @first_name, @last_name, @email, @phone_number
#   - sp_usuarios_cambiar_password: @usuario_id, @password_hash
#   - sp_usuarios_cambiar_rol: @usuario_id, @role
#   - sp_usuarios_activar_desactivar: @usuario_id, @is_active, @motivo
#   - sp_usuarios_registrar_ultimo_acceso: @usuario_id
#   - sp_usuarios_listar: @busqueda, @role, @is_active, @offset, @limit
#   - sp_usuarios_roles: (sin parámetros)
# ---------------------------------------------------------------------------


class UsuarioRepository:
    """Acceso a datos de usuarios mediante procedimientos almacenados."""

    def registrar(
        self,
        connection: pyodbc.Connection,
        *,
        username: str,
        first_name: str,
        last_name: str,
        email: str,
        phone_number: str | None,
        password_hash: str,
        role: str,
    ) -> int:
        """Registra un usuario. Llama a `sp_usuarios_registrar`."""
        resultado = call_procedure(
            connection,
            "sp_usuarios_registrar",
            {
                "username": username,
                "first_name": first_name,
                "last_name": last_name,
                "email": email,
                "phone_number": phone_number,
                "password_hash": password_hash,
                "role": role,
            },
            {"usuario_id": "BIGINT"},
        )
        return int(resultado.outputs["usuario_id"])

    def obtener_por_email(self, connection: pyodbc.Connection, email: str) -> dict[str, Any] | None:
        """Busca un usuario por correo. Llama a `sp_usuarios_obtener_por_email`."""
        resultado = call_procedure(
            connection, "sp_usuarios_obtener_por_email", {"email": email}
        )
        return resultado.filas[0] if resultado.filas else None

    def listar_avatares(self, connection: pyodbc.Connection, usuario_id: int) -> list[dict[str, Any]]:
        return call_procedure(connection, "sp_usuarios_listar_avatares", {"usuario_id": usuario_id}).filas

    def obtener_por_id(self, connection: pyodbc.Connection, usuario_id: int) -> dict[str, Any] | None:
        """Obtiene un usuario por id. Llama a `sp_usuarios_obtener_por_id`."""
        resultado = call_procedure(
            connection, "sp_usuarios_obtener_por_id", {"usuario_id": usuario_id}
        )
        return resultado.filas[0] if resultado.filas else None

    def actualizar(
        self,
        connection: pyodbc.Connection,
        usuario_id: int,
        *,
        first_name: str | None = None,
        last_name: str | None = None,
        email: str | None = None,
        phone_number: str | None = None,
    ) -> None:
        """Actualiza los datos de un usuario. Llama a `sp_usuarios_actualizar`."""
        call_procedure(
            connection,
            "sp_usuarios_actualizar",
            {
                "usuario_id": usuario_id,
                "first_name": first_name,
                "last_name": last_name,
                "email": email,
                "phone_number": phone_number,
            },
        )

    def activar_avatar(
        self, connection: pyodbc.Connection, usuario_id: int,
        url: str, nombre: str, extension: str, tamano: int,
    ) -> None:
        call_procedure(connection, "sp_usuarios_activar_avatar", {
            "usuario_id": usuario_id,
            "avatar_url": url,
            "avatar_nombre": nombre,
            "avatar_extension": extension,
            "avatar_tamano": tamano,
        })

    def cambiar_password(
        self, connection: pyodbc.Connection, usuario_id: int, password_hash: str
    ) -> None:
        """Cambia la contraseña (ya hasheada). Llama a `sp_usuarios_cambiar_password`."""
        call_procedure(
            connection,
            "sp_usuarios_cambiar_password",
            {"usuario_id": usuario_id, "password_hash": password_hash},
        )

    def cambiar_rol(self, connection: pyodbc.Connection, usuario_id: int, role: str) -> None:
        """Cambia el rol del usuario. Llama a `sp_usuarios_cambiar_rol`."""
        call_procedure(
            connection,
            "sp_usuarios_cambiar_rol",
            {"usuario_id": usuario_id, "role": role},
        )

    def activar_desactivar(
        self,
        connection: pyodbc.Connection,
        usuario_id: int,
        is_active: bool,
        motivo: str | None = None,
    ) -> None:
        """Activa o desactiva un usuario. Llama a `sp_usuarios_activar_desactivar`."""
        call_procedure(
            connection,
            "sp_usuarios_activar_desactivar",
            {"usuario_id": usuario_id, "is_active": is_active, "motivo": motivo},
        )

    def registrar_ultimo_acceso(self, connection: pyodbc.Connection, usuario_id: int) -> None:
        """Actualiza `last_login`. Llama a `sp_usuarios_registrar_ultimo_acceso`."""
        call_procedure(
            connection, "sp_usuarios_registrar_ultimo_acceso", {"usuario_id": usuario_id}
        )

    def listar(
        self,
        connection: pyodbc.Connection,
        *,
        busqueda: str | None = None,
        role: str | None = None,
        is_active: bool | None = None,
        offset: int = 0,
        limit: int = 50,
    ) -> list[dict[str, Any]]:
        """Lista usuarios con filtros. Llama a `sp_usuarios_listar`."""
        resultado = call_procedure(
            connection,
            "sp_usuarios_listar",
            {
                "busqueda": busqueda,
                "role": role,
                "is_active": is_active,
                "offset": offset,
                "limit": limit,
            },
        )
        return resultado.filas

    def roles_disponibles(self, connection: pyodbc.Connection) -> list[dict[str, Any]]:
        """Lista los roles válidos. Llama a `sp_usuarios_roles`."""
        resultado = call_procedure(connection, "sp_usuarios_roles")
        return resultado.filas
