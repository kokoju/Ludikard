"""Servicio de usuarios y autenticación.

Responsabilidades de esta capa:
- calcular el hash de la contraseña antes de llamar al procedimiento;
- verificar la contraseña al iniciar sesión;
- emitir el token JWT;
- traducir los errores del procedimiento a excepciones propias.
"""

from __future__ import annotations

from http.client import HTTPConnection, HTTPSConnection, HTTPException
from ipaddress import ip_address
from pathlib import PurePosixPath
import socket
from typing import Any
from urllib.parse import urlsplit

import pyodbc

from app.core.exceptions import (
    CredencialesInvalidasError,
    CuentaSuspendidaError,
    NotFoundError,
    translating_sql_errors,
)
from app.core.security import (
    create_access_token,
    hash_password,
    token_expire_minutes,
    verify_password,
)
from app.repositories.usuario_repo import UsuarioRepository
from app.schemas.usuario_schema import UsuarioCrear

# Rol con el que nace **siempre** una cuenta creada por el registro público.
# El administrador se convierte en tal con `PUT /usuarios/{id}/rol`.
ROLE_CLIENTE_REGISTRO = "client"

# Mantiene el trabajo de bcrypt también cuando el correo no existe.
HASH_CREDENCIAL_INEXISTENTE = hash_password("credencial-inexistente")


def tamano_avatar(url: str) -> int:
    """Consulta una URL pública, sin redirecciones y con DNS fijado para la conexión."""
    destino = urlsplit(url)
    puerto = destino.port or (443 if destino.scheme == "https" else 80)
    try:
        direcciones = socket.getaddrinfo(destino.hostname, puerto, type=socket.SOCK_STREAM)
        ips = [item[4][0] for item in direcciones]
        if not ips or any(not ip_address(ip).is_global or ip_address(ip).is_multicast for ip in ips):
            return 0

        conexion_http = HTTPSConnection if destino.scheme == "https" else HTTPConnection
        cliente = conexion_http(destino.hostname, puerto, timeout=2)
        # Conservar el host original para Host y la validación TLS.
        cliente._create_connection = lambda _, *args: socket.create_connection((ips[0], puerto), 2)
        try:
            recurso = destino.path + ("?" + destino.query if destino.query else "")
            cliente.request("HEAD", recurso)
            respuesta = cliente.getresponse()
            longitud = respuesta.getheader("Content-Length", "")
            if 200 <= respuesta.status < 300 and longitud.isascii() and longitud.isdecimal() and len(longitud) <= 19:
                return min(int(longitud), 2**63 - 1)
        finally:
            cliente.close()
    except (OSError, HTTPException, ValueError):
        pass
    return 0


class UsuarioService:
    """Orquesta las operaciones de usuario y autenticación."""

    def __init__(self, repo: UsuarioRepository) -> None:
        self.repo = repo

    def registrar(self, connection: pyodbc.Connection, datos: UsuarioCrear) -> dict[str, Any]:
        """Registra un usuario nuevo con la contraseña hasheada.

        El registro es **público y siempre crea un cliente**: el rol lo
        asigna después un administrador con `PUT /usuarios/{id}/rol`. Por eso
        el rol no se toma del cuerpo de la petición, sino que se fija aquí.
        """
        password_hash = hash_password(datos.password)
        with translating_sql_errors():
            usuario_id = self.repo.registrar(
                connection,
                username=datos.username,
                first_name=datos.first_name,
                last_name=datos.last_name,
                email=str(datos.email),
                phone_number=datos.phone_number,
                password_hash=password_hash,
                role=ROLE_CLIENTE_REGISTRO,
            )
            usuario = self.repo.obtener_por_id(connection, usuario_id)
        if usuario is None:
            raise NotFoundError("No se pudo leer el usuario recién registrado.")
        return usuario

    def login(self, connection: pyodbc.Connection, email: str, password: str) -> dict[str, Any]:
        """Verifica las credenciales y devuelve el token de acceso.

        `sp_usuarios_obtener_por_email` expone el hash en la columna
        `password_hash`; es el único procedimiento que lo devuelve, por eso la
        verificación se hace contra esa columna y no contra `password`.
        """
        with translating_sql_errors():
            usuario = self.repo.obtener_por_email(connection, email)

        password_hash = usuario["password_hash"] if usuario else HASH_CREDENCIAL_INEXISTENTE
        password_valido = verify_password(password, password_hash)
        if usuario is None or not password_valido:
            raise CredencialesInvalidasError("El correo o la contraseña no son correctos.")
        if not usuario["is_active"]:
            raise CuentaSuspendidaError()

        with translating_sql_errors():
            self.repo.registrar_ultimo_acceso(connection, int(usuario["id"]))

        # El hash nunca sale de la API.
        usuario.pop("password_hash", None)

        token = create_access_token(subject=str(usuario["id"]), role=usuario["role"])
        return {
            "access_token": token,
            "token_type": "bearer",
            "expires_in": token_expire_minutes(),
            "usuario": usuario,
        }

    def obtener_por_id(self, connection: pyodbc.Connection, usuario_id: int) -> dict[str, Any] | None:
        """Obtiene un usuario por id."""
        with translating_sql_errors():
            return self.repo.obtener_por_id(connection, usuario_id)

    def listar_avatares(self, connection: pyodbc.Connection, usuario_id: int) -> list[dict[str, Any]]:
        with translating_sql_errors():
            return self.repo.listar_avatares(connection, usuario_id)

    def obtener_perfil(self, connection: pyodbc.Connection, usuario_id: int) -> dict[str, Any]:
        """Obtiene el perfil del usuario autenticado."""
        usuario = self.obtener_por_id(connection, usuario_id)
        if usuario is None:
            raise NotFoundError("El usuario no existe.")
        return usuario

    def actualizar(
        self, connection: pyodbc.Connection, usuario_id: int, cambios: dict[str, Any]
    ) -> dict[str, Any]:
        """Actualiza los datos de un usuario y devuelve el estado nuevo."""
        avatar = cambios.get("avatar_url")
        campos = {clave: valor for clave, valor in cambios.items() if clave != "avatar_url"}
        if avatar:
            nombre = PurePosixPath(urlsplit(avatar).path).name
            extension = PurePosixPath(nombre).suffix.lower()
            tamano = tamano_avatar(avatar)
        with translating_sql_errors():
            if campos:
                self.repo.actualizar(connection, usuario_id, **campos)
            if avatar:
                self.repo.activar_avatar(connection, usuario_id, avatar, nombre[-255:], extension, tamano)
            usuario = self.repo.obtener_por_id(connection, usuario_id)
        if usuario is None:
            raise NotFoundError("El usuario no existe.")
        return usuario

    def cambiar_password(
        self,
        connection: pyodbc.Connection,
        usuario_id: int,
        password_actual: str,
        password_nuevo: str,
    ) -> None:
        """Cambia la contraseña tras verificar la actual.

        La verificación previa necesita el hash almacenado. El único
        procedimiento que lo expone es `sp_usuarios_obtener_por_email`, así
        que primero se lee la ficha del usuario para conocer su correo y
        después se pide esa fila.
        """
        usuario = self.obtener_por_id(connection, usuario_id)
        if usuario is None:
            raise NotFoundError("El usuario no existe.")

        with translating_sql_errors():
            con_hash = self.repo.obtener_por_email(connection, str(usuario["email"]))
        if con_hash is None:
            raise NotFoundError("El usuario no existe.")
        if not verify_password(password_actual, con_hash.get("password_hash", "")):
            raise CredencialesInvalidasError("La contraseña actual no es correcta.")
        with translating_sql_errors():
            self.repo.cambiar_password(connection, usuario_id, hash_password(password_nuevo))

    def cambiar_rol(self, connection: pyodbc.Connection, usuario_id: int, role: str) -> dict[str, Any]:
        """Cambia el rol de un usuario (administración)."""
        with translating_sql_errors():
            self.repo.cambiar_rol(connection, usuario_id, role)
            usuario = self.repo.obtener_por_id(connection, usuario_id)
        if usuario is None:
            raise NotFoundError("El usuario no existe.")
        return usuario

    def activar_desactivar(
        self,
        connection: pyodbc.Connection,
        usuario_id: int,
        is_active: bool,
        motivo: str | None = None,
    ) -> dict[str, Any]:
        """Activa o desactiva un usuario (administración)."""
        with translating_sql_errors():
            self.repo.activar_desactivar(connection, usuario_id, is_active, motivo)
            usuario = self.repo.obtener_por_id(connection, usuario_id)
        if usuario is None:
            raise NotFoundError("El usuario no existe.")
        return usuario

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
        """Lista usuarios con filtros (administración)."""
        with translating_sql_errors():
            return self.repo.listar(
                connection,
                busqueda=busqueda,
                role=role,
                is_active=is_active,
                offset=offset,
                limit=limit,
            )

    def roles(self, connection: pyodbc.Connection) -> list[dict[str, Any]]:
        """Lista los roles disponibles."""
        with translating_sql_errors():
            return self.repo.roles_disponibles(connection)
