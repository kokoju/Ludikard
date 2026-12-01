"""Hash de contraseñas (bcrypt) y emisión/verificación de tokens JWT."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any

import bcrypt
import jwt

from app.core.config import get_settings
from app.core.exceptions import CredencialesInvalidasError

# bcrypt solo considera los primeros 72 bytes de la contraseña.
_MAX_PASSWORD_BYTES = 72


def hash_password(password: str) -> str:
    """Genera el hash bcrypt de una contraseña en texto plano."""
    encoded = password.encode("utf-8")[:_MAX_PASSWORD_BYTES]
    return bcrypt.hashpw(encoded, bcrypt.gensalt()).decode("utf-8")


def verify_password(password: str, password_hash: str) -> bool:
    """Verifica una contraseña en texto plano contra su hash bcrypt."""
    if not password_hash:
        return False
    try:
        return bcrypt.checkpw(
            password.encode("utf-8")[:_MAX_PASSWORD_BYTES], password_hash.encode("utf-8")
        )
    except (ValueError, TypeError):
        return False


def create_access_token(*, subject: str, role: str) -> str:
    """Crea un JWT de acceso para el usuario indicado."""
    settings = get_settings()
    now = datetime.now(timezone.utc)
    expires = now + timedelta(minutes=settings.access_token_expire_minutes)
    payload: dict[str, Any] = {
        "sub": str(subject),
        "role": role,
        "iat": int(now.timestamp()),
        "exp": int(expires.timestamp()),
    }
    token = jwt.encode(payload, settings.jwt_secret, algorithm=settings.jwt_algorithm)
    return token if isinstance(token, str) else token.decode("utf-8")


def decode_access_token(token: str) -> dict[str, Any]:
    """Decodifica y valida un JWT de acceso."""
    settings = get_settings()
    try:
        return jwt.decode(token, settings.jwt_secret, algorithms=[settings.jwt_algorithm])
    except jwt.PyJWTError as exc:
        raise CredencialesInvalidasError("El token es inválido o ha expirado.") from exc


def token_expire_minutes() -> int:
    """Minutos de vigencia configurados para el token."""
    return get_settings().access_token_expire_minutes
