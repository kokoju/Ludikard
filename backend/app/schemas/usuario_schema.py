"""Modelos Pydantic v2 del dominio de usuarios y autenticación."""

from __future__ import annotations

from datetime import datetime
import re
from typing import Annotated, Any
from urllib.parse import urlsplit

from pydantic import BaseModel, ConfigDict, EmailStr, Field, HttpUrl, TypeAdapter, ValidationError, field_validator

Password = Annotated[str, Field(min_length=8, max_length=72)]


class UsuarioBase(BaseModel):
    """Campos comunes de un usuario."""

    username: Annotated[str, Field(min_length=3, max_length=30, pattern=r"^[A-Za-z0-9_.-]+$")]
    first_name: Annotated[str, Field(min_length=1, max_length=100)]
    last_name: Annotated[str, Field(min_length=1, max_length=100)]
    email: EmailStr
    phone_number: Annotated[str | None, Field(max_length=20)] = None


class UsuarioCrear(UsuarioBase):
    """Datos para registrar un usuario.

    La contraseña llega en texto plano al schema pero el service la convierte a
    hash bcrypt antes de llamar al procedimiento almacenado.

    **El registro público solo crea clientes.** El campo `role` no existe en
    este schema y `extra="forbid"` hace que mandar `role` en el cuerpo sea un
    **422**: nadie puede autoascenderse a administrador por la API pública.
    Para crear un administrador, un administrador registra al usuario (que
    nace como cliente) y luego llama a `PUT /usuarios/{id}/rol` con el cuerpo
    JSON plano `"admin"`.
    """

    model_config = ConfigDict(extra="forbid")

    password: Password

    @field_validator("password")
    @classmethod
    def validar_password(cls, value: str) -> str:
        """Impide contraseñas vacías o con espacios-only."""
        if not value.strip():
            raise ValueError("La contraseña no puede estar vacía.")
        return value


class UsuarioActualizar(BaseModel):
    """Datos editables de un usuario (administración)."""

    first_name: Annotated[str | None, Field(min_length=1, max_length=100)] = None
    last_name: Annotated[str | None, Field(min_length=1, max_length=100)] = None
    email: EmailStr | None = None
    phone_number: Annotated[str | None, Field(max_length=20)] = None
    avatar_url: Annotated[str | None, Field(max_length=500)] = None


    @field_validator("avatar_url")
    @classmethod
    def validar_avatar_url(cls, value: str | None) -> str | None:
        if value is None:
            return None
        try:
            url = urlsplit(value)
            TypeAdapter(HttpUrl).validate_python(value)
            if (not re.match(r"^https?://", value, re.IGNORECASE)
                    or re.search(r"[\s\\]", value)
                    or not url.hostname
                    or url.username is not None
                    or not re.search(r"\.(jpe?g|png|webp|gif)$", url.path, re.IGNORECASE)):
                raise ValueError
        except (ValueError, ValidationError):
            raise ValueError(
                "Usa una URL HTTP o HTTPS válida de una imagen JPG, JPEG, PNG, WebP o GIF."
            ) from None
        return value


class UsuarioEstado(BaseModel):
    """Activación o desactivación lógica de un usuario."""

    is_active: bool
    motivo: Annotated[str | None, Field(max_length=500)] = None


class AvatarUsuario(BaseModel):
    id: int
    avatar_url: str
    uploaded_at: datetime
    is_active: bool


class UsuarioRespuesta(BaseModel):
    """Representación pública de un usuario (nunca incluye el hash)."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    username: str
    first_name: str
    last_name: str
    email: EmailStr
    phone_number: str | None = None
    avatar_url: str | None = None
    role: str
    is_active: bool
    joined_at: datetime | None = None
    last_login: datetime | None = None


class UsuarioLogin(BaseModel):
    """Credenciales de acceso."""

    email: EmailStr
    password: str


class CambioPassword(BaseModel):
    """Cambio de contraseña del usuario autenticado."""

    password_actual: str
    password_nuevo: Password


class TokenRespuesta(BaseModel):
    """Respuesta del inicio de sesión."""

    access_token: str
    token_type: str = "bearer"
    expires_in: int
    usuario: UsuarioRespuesta


class TokenPayload(BaseModel):
    """Contenido del JWT emitido."""

    sub: str
    role: str
    iat: int
    exp: int

    @classmethod
    def from_dict(cls, data: dict[str, Any]) -> "TokenPayload":
        """Construye el payload validando sus campos."""
        return cls.model_validate(data)
