"""Router de usuarios y autenticación."""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Body, Depends, status

from app.core.dependencies import (
    Administrador,
    Conexion,
    UsuarioActual,
    get_usuario_service,
)
from app.schemas.usuario_schema import (
    CambioPassword,
    TokenRespuesta,
    AvatarUsuario,
    UsuarioActualizar,
    UsuarioCrear,
    UsuarioEstado,
    UsuarioLogin,
    UsuarioRespuesta,
)
from app.services.usuario_service import UsuarioService

router = APIRouter(prefix="/usuarios", tags=["Usuarios y autenticación"])


def get_service() -> UsuarioService:
    """Provee el servicio de usuarios al router."""
    return get_usuario_service()


ServicioUsuario = Annotated[UsuarioService, Depends(get_service)]


@router.post(
    "/registro",
    response_model=UsuarioRespuesta,
    status_code=status.HTTP_201_CREATED,
    summary="Registra un nuevo usuario",
)
def registrar(
    datos: UsuarioCrear,
    servicio: ServicioUsuario,
    connection: Conexion,
) -> UsuarioRespuesta:
    """Crea una cuenta de cliente o administrador."""
    return servicio.registrar(connection, datos)


@router.post(
    "/login",
    response_model=TokenRespuesta,
    summary="Inicia sesión y devuelve un token JWT",
)
def login(
    datos: UsuarioLogin,
    servicio: ServicioUsuario,
    connection: Conexion,
) -> TokenRespuesta:
    """Verifica las credenciales y emite el token de acceso."""
    return servicio.login(connection, str(datos.email), datos.password)


@router.get("/perfil", response_model=UsuarioRespuesta, summary="Perfil del usuario autenticado")
def perfil(
    usuario_actual: UsuarioActual,
    servicio: ServicioUsuario,
    connection: Conexion,
) -> UsuarioRespuesta:
    """Devuelve los datos del usuario autenticado."""
    return servicio.obtener_perfil(connection, int(usuario_actual["id"]))


@router.get("/perfil/avatares", response_model=list[AvatarUsuario])
def listar_avatares(
    usuario_actual: UsuarioActual, servicio: ServicioUsuario, connection: Conexion,
) -> list[AvatarUsuario]:
    return servicio.listar_avatares(connection, int(usuario_actual["id"]))


@router.put(
    "/perfil",
    response_model=UsuarioRespuesta,
    summary="Actualiza el perfil del usuario autenticado",
)
def actualizar_perfil(
    datos: UsuarioActualizar,
    usuario_actual: UsuarioActual,
    servicio: ServicioUsuario,
    connection: Conexion,
) -> UsuarioRespuesta:
    """Actualiza los datos personales del usuario autenticado."""
    return servicio.actualizar(
        connection,
        int(usuario_actual["id"]),
        datos.model_dump(exclude_unset=True),
    )


@router.post(
    "/perfil/password",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Cambia la contraseña del usuario autenticado",
)
def cambiar_password(
    datos: CambioPassword,
    usuario_actual: UsuarioActual,
    servicio: ServicioUsuario,
    connection: Conexion,
) -> None:
    """Cambia la contraseña verificando la actual."""
    servicio.cambiar_password(
        connection,
        int(usuario_actual["id"]),
        datos.password_actual,
        datos.password_nuevo,
    )


@router.get(
    "",
    response_model=list[UsuarioRespuesta],
    summary="Lista usuarios (administración)",
)
def listar_usuarios(
    _administrador: Administrador,
    servicio: ServicioUsuario,
    connection: Conexion,
    busqueda: str | None = None,
    role: str | None = None,
    is_active: bool | None = None,
    offset: int = 0,
    limit: int = 50,
) -> list[UsuarioRespuesta]:
    """Lista usuarios del sistema con filtros."""
    return servicio.listar(
        connection,
        busqueda=busqueda,
        role=role,
        is_active=is_active,
        offset=offset,
        limit=limit,
    )


@router.get(
    "/roles",
    response_model=list[dict],
    summary="Lista los roles disponibles (administración)",
)
def listar_roles(
    _administrador: Administrador,
    servicio: ServicioUsuario,
    connection: Conexion,
) -> list[dict]:
    """Devuelve los roles que admite la base de datos."""
    return servicio.roles(connection)


@router.get(
    "/{usuario_id}",
    response_model=UsuarioRespuesta,
    summary="Obtiene un usuario (administración)",
)
def obtener_usuario(
    usuario_id: int,
    _administrador: Administrador,
    servicio: ServicioUsuario,
    connection: Conexion,
) -> UsuarioRespuesta:
    """Devuelve un usuario por id."""
    return servicio.obtener_perfil(connection, usuario_id)


@router.put(
    "/{usuario_id}",
    response_model=UsuarioRespuesta,
    summary="Actualiza un usuario (administración)",
)
def actualizar_usuario(
    usuario_id: int,
    datos: UsuarioActualizar,
    _administrador: Administrador,
    servicio: ServicioUsuario,
    connection: Conexion,
) -> UsuarioRespuesta:
    """Actualiza los datos de un usuario."""
    return servicio.actualizar(connection, usuario_id, datos.model_dump(exclude_unset=True))


@router.put(
    "/{usuario_id}/rol",
    response_model=UsuarioRespuesta,
    summary="Cambia el rol de un usuario (administración)",
    description=(
        "Cambia el rol de un usuario.\n\n"
        "**El cuerpo es un JSON plano con el rol, no un objeto:** "
        '`"admin"` o `"client"` (por ejemplo `PUT /usuarios/7/rol` con el '
        'cuerpo `"admin"`). No es `{"role": "admin"}`.\n\n'
        "El registro público (`POST /usuarios/registro`) **siempre crea "
        "clientes**: este endpoint es la única forma de crear administradores."
    ),
)
def cambiar_rol(
    usuario_id: int,
    role: Annotated[
        str,
        Body(
            pattern=r"^(client|admin)$",
            examples=["admin"],
            json_schema_extra={"title": "Rol", "description": "Rol nuevo: admin | client"},
        ),
    ],
    _administrador: Administrador,
    servicio: ServicioUsuario,
    connection: Conexion,
) -> UsuarioRespuesta:
    """Cambia el rol del usuario indicado."""
    return servicio.cambiar_rol(connection, usuario_id, role)


@router.put(
    "/{usuario_id}/estado",
    response_model=UsuarioRespuesta,
    summary="Activa o desactiva un usuario (administración)",
)
def cambiar_estado(
    usuario_id: int,
    datos: UsuarioEstado,
    _administrador: Administrador,
    servicio: ServicioUsuario,
    connection: Conexion,
) -> UsuarioRespuesta:
    """Activa o desactiva lógicamente un usuario."""
    return servicio.activar_desactivar(
        connection, usuario_id, datos.is_active, datos.motivo
    )
