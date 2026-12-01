"""Excepciones propias del backend y traducción de errores de SQL Server.

Los procedimientos almacenados reportan sus errores con `THROW`/`RAISERROR`.
Para que el usuario reciba un mensaje comprensible, los servicios envuelven las
llamadas en `translating_sql_errors()` y este módulo convierte el error de
`pyodbc` en una excepción propia con código y status HTTP.

Convención de mensajes de los SP: usar el código entre corchetes, por ejemplo
`THROW 50001, '[STOCK_INSUFICIENTE] No hay existencias suficientes', 1;`.
"""

from __future__ import annotations

import re
from contextlib import contextmanager
from typing import Any, Iterator

import pyodbc

# El driver ODBC reporta el número de error al final del mensaje: "(50001) (SQLExecDirectW)".
_MSG_NUMBER_RE = re.compile(r"\((\d{4,5})\)\s*(?:\(SQLExecDirectW\))?\s*$")
_MSG_LEGACY_RE = re.compile(r"Msg\s+(\d+)", re.IGNORECASE)


class LudikardError(Exception):
    """Error controlado que se convierte en respuesta JSON."""

    code: str = "error"
    status_code: int = 400

    def __init__(self, message: str, *, details: Any | None = None) -> None:
        super().__init__(message)
        self.message = message
        self.details = details

    def to_dict(self) -> dict[str, Any]:
        payload: dict[str, Any] = {"detail": self.message, "code": self.code}
        if self.details is not None:
            payload["details"] = self.details
        return payload


class NotFoundError(LudikardError):
    """El recurso solicitado no existe."""

    code = "no_encontrado"
    status_code = 404


class DuplicateResourceError(LudikardError):
    """Violación de una restricción UNIQUE."""

    code = "duplicado"
    status_code = 409


class BusinessRuleError(LudikardError):
    """Regla de negocio incumplida reportada por el procedimiento almacenado."""

    code = "regla_negocio"
    status_code = 400


class StockInsuficienteError(BusinessRuleError):
    """No hay existencias suficientes para completar la operación."""

    code = "stock_insuficiente"
    status_code = 409


class TransicionInvalidaError(BusinessRuleError):
    """La transición de estado solicitada no está permitida."""

    code = "transicion_invalida"
    status_code = 409


class CancelacionInvalidaError(BusinessRuleError):
    """El pedido no se puede cancelar (ya enviado, ya cancelado, etc.)."""

    code = "cancelacion_invalida"
    status_code = 409


class CouponInvalidoError(BusinessRuleError):
    """Cupón inexistente, vencido o no aplicable."""

    code = "cupon_invalido"
    status_code = 400


class CredencialesInvalidasError(LudikardError):
    """Correo, contraseña o token inválidos."""

    code = "credenciales_invalidas"
    status_code = 401


class PermisosInsuficientesError(LudikardError):
    """El usuario autenticado no tiene el rol requerido."""

    code = "permisos_insuficientes"
    status_code = 403


class ProcedimientoNoDisponibleError(LudikardError):
    """El procedimiento almacenado no existe o no está accessible en la base."""

    code = "procedimiento_no_disponible"
    status_code = 503


class BaseDatosNoDisponibleError(LudikardError):
    """No se pudo abrir una conexión con SQL Server."""

    code = "base_datos_no_disponible"
    status_code = 503


class ReporteInvalidoError(LudikardError):
    """El código de reporte solicitado no existe."""

    code = "reporte_invalido"
    status_code = 404


class ErrorBaseDatosError(LudikardError):
    """Fallo genérico de SQL Server que no se pudo clasificar."""

    code = "error_base_datos"
    status_code = 500


# Códigos de negocio que los procedimientos deben escribir en sus mensajes.
_CODE_TO_EXCEPTION: dict[str, type[LudikardError]] = {
    "STOCK_INSUFICIENTE": StockInsuficienteError,
    "STOCK_NEGATIVO": StockInsuficienteError,
    "SIN_EXISTENCIAS": StockInsuficienteError,
    "TRANSICION_INVALIDA": TransicionInvalidaError,
    "ESTADO_INVALIDO": TransicionInvalidaError,
    "CANCELACION_INVALIDA": CancelacionInvalidaError,
    "CANCELACION_YA_APLICADA": CancelacionInvalidaError,
    "PEDIDO_NO_CANCELABLE": CancelacionInvalidaError,
    "CUPON_INVALIDO": CouponInvalidoError,
    "CUPON_VENCIDO": CouponInvalidoError,
    "DUPLICADO": DuplicateResourceError,
    "YA_EXISTE": DuplicateResourceError,
    "NO_ENCONTRADO": NotFoundError,
    "NO_ENCONTRADA": NotFoundError,
}

_SQL_ERROR_MAP: dict[int, type[LudikardError]] = {
    2601: DuplicateResourceError,  # Violación de UNIQUE
    2627: DuplicateResourceError,  # Violación de la restricción UNIQUE
    547: BusinessRuleError,  # Violación de FK
    2812: ProcedimientoNoDisponibleError,  # No se encontró el procedimiento
    229: ErrorBaseDatosError,  # Permisos insuficientes
    262: ErrorBaseDatosError,  # El objeto ya existe
    2714: ErrorBaseDatosError,  # Ya existe un objeto con ese nombre
}


def _sql_error_details(exc: pyodbc.Error) -> tuple[int | None, str]:
    """Extrae el número de error de SQL Server y el mensaje original."""
    message = ""
    if len(exc.args) > 1 and isinstance(exc.args[1], str):
        message = exc.args[1]
    else:
        message = str(exc)
    match = _MSG_NUMBER_RE.search(message) or _MSG_LEGACY_RE.search(message)
    number = int(match.group(1)) if match else None
    return number, message


def _extract_business_code(message: str) -> type[LudikardError] | None:
    """Busca un código de negocio conocido dentro del mensaje del SP."""
    upper = message.upper()
    for code, exception_type in _CODE_TO_EXCEPTION.items():
        if f"[{code}]" in upper or f"{code}:" in upper:
            return exception_type
    return None


def _clean_message(message: str) -> str:
    """Quita los prefijos técnicos del driver ODBC para dejar un mensaje legible."""
    limpio = re.sub(
        r"^\[42000\]\s*\[Microsoft\]\[ODBC Driver[^\]]*\]\[SQL Server\]\s*",
        "",
        message,
        flags=re.IGNORECASE,
    )
    limpio = re.sub(r"\s*\(\d{4,5}\)\s*(?:\(SQLExecDirectW\))?\s*$", "", limpio)
    return limpio.strip()


def translate_sql_error(exc: Exception) -> LudikardError:
    """Convierte un error de SQL Server en una excepción propia."""
    if not isinstance(exc, pyodbc.Error):
        return ErrorBaseDatosError(f"Error inesperado: {exc}")

    number, message = _sql_error_details(exc)

    business_type = _extract_business_code(message)
    if business_type is not None:
        limpio = _clean_message(message)
        limpio = re.sub(r"^\[[A-Z_]+\]\s*", "", limpio).strip()
        return business_type(limpio or message)

    if number is not None:
        mapped = _SQL_ERROR_MAP.get(number)
        if mapped is DuplicateResourceError:
            return DuplicateResourceError("Ya existe un registro con esos valores únicos.")
        if mapped is BusinessRuleError:
            return BusinessRuleError(
                "La operación infringe una regla de integridad o una regla de negocio."
            )
        if mapped is ProcedimientoNoDisponibleError:
            return ProcedimientoNoDisponibleError(
                "El procedimiento almacenado solicitado no está disponible en la base de datos.",
                details=f"SQL Server: {message}",
            )
        if mapped is ErrorBaseDatosError:
            return ErrorBaseDatosError(
                "SQL Server rechazó la operación por una restricción o permiso.",
                details=f"SQL Server: {message}",
            )

    return ErrorBaseDatosError(
        "Error de SQL Server al ejecutar la operación.", details=f"SQL Server: {message}"
    )


@contextmanager
def translating_sql_errors() -> Iterator[None]:
    """Traduce errores de `pyodbc` lanzados dentro del bloque."""
    try:
        yield
    except pyodbc.Error as exc:
        raise translate_sql_error(exc) from exc
