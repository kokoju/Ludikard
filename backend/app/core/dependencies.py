"""Dependencias de autenticación y autorización de los routers.

La validación del token (`get_token_payload`) no toca la base de datos: si el
token falta o es inválido, la petición se rechaza con 401 sin abrir ninguna
conexión a SQL Server. Solo después se carga la ficha del usuario para
comprobar que siga existiendo y activo.
"""

from __future__ import annotations

from typing import Annotated, Any

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
import pyodbc

from app.core.exceptions import (
    CredencialesInvalidasError,
    PermisosInsuficientesError,
)
from app.core.security import decode_access_token
from app.database.session import get_db
from app.repositories.usuario_repo import UsuarioRepository
from app.services.usuario_service import UsuarioService

bearer_scheme = HTTPBearer(auto_error=False)

# Roles almacenados en la tabla `users` (CHECK: 'admin' | 'client').
ROLE_ADMIN = "admin"
ROLE_CLIENTE = "client"


def get_usuario_service() -> UsuarioService:
    """Provee el servicio de usuarios a los routers."""
    return UsuarioService(UsuarioRepository())


def get_token_payload(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)],
) -> dict[str, Any]:
    """Valida el token Bearer y devuelve su contenido (sin tocar la base)."""
    if credentials is None or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Debe autenticarse para acceder a este recurso.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    payload = decode_access_token(credentials.credentials)
    if payload.get("sub") is None:
        raise CredencialesInvalidasError("El token no identifica a un usuario.")
    return payload


def get_current_user(
    payload: Annotated[dict[str, Any], Depends(get_token_payload)],
    connection: Annotated[pyodbc.Connection, Depends(get_db)],
    usuario_service: Annotated[UsuarioService, Depends(get_usuario_service)],
) -> dict[str, Any]:
    """Obtiene el usuario autenticado a partir del token JWT."""
    usuario_id = int(payload["sub"])

    usuario = usuario_service.obtener_por_id(connection, usuario_id)
    if usuario is None:
        raise CredencialesInvalidasError("El usuario del token no existe.")
    if not usuario.get("is_active", False):
        raise PermisosInsuficientesError("El usuario está inactivo.")
    return usuario


def require_admin(
    current_user: Annotated[dict[str, Any], Depends(get_current_user)],
) -> dict[str, Any]:
    """Exige rol de administrador."""
    if current_user.get("role") != ROLE_ADMIN:
        raise PermisosInsuficientesError("Se requiere rol de administrador.")
    return current_user


def require_cliente(
    current_user: Annotated[dict[str, Any], Depends(get_current_user)],
) -> dict[str, Any]:
    """Exige rol de cliente."""
    if current_user.get("role") != ROLE_CLIENTE:
        raise PermisosInsuficientesError("Se requiere rol de cliente.")
    return current_user


TokenPayload = Annotated[dict[str, Any], Depends(get_token_payload)]
UsuarioActual = Annotated[dict[str, Any], Depends(get_current_user)]
Administrador = Annotated[dict[str, Any], Depends(require_admin)]
Cliente = Annotated[dict[str, Any], Depends(require_cliente)]
Conexion = Annotated[pyodbc.Connection, Depends(get_db)]
