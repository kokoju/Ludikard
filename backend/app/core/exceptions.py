"""Excepciones propias del backend y traducción de errores de SQL Server.

Los procedimientos almacenados reportan sus errores con `THROW`/`RAISERROR`
usando los códigos del catálogo `dbo.error_catalog` (50001…50038). Este módulo
es el **único lugar** del backend donde se decide qué excepción y qué status
HTTP corresponden a cada código: `translate_sql_error` lee el número que
reporta SQL Server y lo resuelve contra `CATALOGO_ERRORES`, una tabla única que
cubre los 38 códigos del catálogo más las etiquetas heredadas.

Convención de mensajes de los SP: usar el código entre corchetes, por ejemplo
`THROW 50001, '[STOCK_INSUFICIENTE] No hay existencias suficientes', 1;`.
"""

from __future__ import annotations

import re
from contextlib import contextmanager
from dataclasses import dataclass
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


class CuentaSuspendidaError(LudikardError):
    code = "ACCOUNT_SUSPENDED"
    status_code = 403

    def __init__(self) -> None:
        super().__init__("Tu cuenta está suspendida. Contacta a soporte si crees que es un error.")

    def to_dict(self) -> dict[str, Any]:
        return {"code": self.code, "message": self.message}


class NotFoundError(LudikardError):
    """El recurso solicitado no existe."""

    code = "no_encontrado"
    status_code = 404


class DuplicateResourceError(LudikardError):
    """Violación de una restricción UNIQUE."""

    code = "duplicado"
    status_code = 409


class BusinessRuleError(LudikardError):
    """Regla de negocio incumplida: la operación choca con el estado actual."""

    code = "regla_negocio"
    status_code = 409


class ValidacionNegocioError(LudikardError):
    """Los datos enviados no permiten completar la operación."""

    code = "validacion_negocio"
    status_code = 422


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


class CarritoVacioError(BusinessRuleError):
    """El carrito no tiene líneas que se puedan procesar."""

    code = "carrito_vacio"
    status_code = 409


class CarritoCantidadInvalidaError(BusinessRuleError):
    """La cantidad indicada para una línea del carrito no es válida."""

    code = "cantidad_invalida"
    status_code = 409


class ProductoInactivoError(BusinessRuleError):
    """El producto está desactivado y no admite la operación."""

    code = "producto_inactivo"
    status_code = 409


class ProductoNoLanzadoError(BusinessRuleError):
    """El producto ya está en el mercado y no admite preventas."""

    code = "producto_no_lanzado"
    status_code = 409


class PromocionInvalidaError(BusinessRuleError):
    """La promoción no cumple las reglas del catálogo."""

    code = "promocion_invalida"
    status_code = 409


class ResenaSinCompraError(BusinessRuleError):
    """Solo se puede reseñar un producto que el cliente compró."""

    code = "resena_sin_compra"
    status_code = 409


class MovimientoInvalidoError(BusinessRuleError):
    """El movimiento de inventario no es válido para el stock actual."""

    code = "movimiento_invalido"
    status_code = 409


class EnvioSinZonaError(BusinessRuleError):
    """No hay zona de envío configurada para la provincia o ciudad."""

    code = "envio_sin_zona"
    status_code = 409


class ModeracionInvalidaError(BusinessRuleError):
    """La acción de moderación ya se aplicó a la reseña."""

    code = "moderacion_invalida"
    status_code = 409


class DevolucionInvalidaError(BusinessRuleError):
    """La devolución no admite esa operación en su estado actual."""

    code = "devolucion_invalida"
    status_code = 409


class DevolucionCantidadInvalidaError(BusinessRuleError):
    """La cantidad a devolver supera lo comprado o lo ya devuelto."""

    code = "devolucion_cantidad_invalida"
    status_code = 409


class DevolucionYaResueltaError(BusinessRuleError):
    """La devolución ya fue resuelta por un administrador."""

    code = "devolucion_ya_resuelta"
    status_code = 409


class DevolucionLineaInvalidaError(ValidacionNegocioError):
    """Una línea de la devolución no corresponde al pedido."""

    code = "devolucion_linea_invalida"
    status_code = 422


class DireccionInvalidaError(NotFoundError):
    """La dirección no existe o no pertenece al usuario."""

    code = "direccion_invalida"
    status_code = 404


class ParametroInvalidoError(ValidacionNegocioError):
    """Un parámetro recibido no cumple las reglas del procedimiento."""

    code = "parametro_invalido"
    status_code = 422


class ReferenciaInvalidaError(ValidacionNegocioError):
    """La operación referencia un registro que no existe."""

    code = "referencia_invalida"
    status_code = 422


class OperacionNoPermitidaError(LudikardError):
    """La operación está prohibida por las reglas de la base de datos."""

    code = "operacion_no_permitida"
    status_code = 405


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


@dataclass(frozen=True)
class ReglaError:
    """Regla que asocia un código de la base de datos con su respuesta HTTP.

    Attributes:
        etiqueta: etiqueta que el procedimiento escribe entre corchetes.
        excepcion: excepción del backend que se lanza al recibir el código.
        numero: número del error en `dbo.error_catalog` (None para etiquetas
            heredadas que ningún procedimiento emite).
    """

    etiqueta: str
    excepcion: type[LudikardError]
    numero: int | None = None


# ---------------------------------------------------------------------------
# Catálogo único de errores. Todos los códigos de `dbo.error_catalog` (50001 a
# 50038) están aquí: si un procedimiento emite un código, el backend ya sabe
# qué status HTTP corresponde. Al final se listan las etiquetas heredadas que
# el backend reconocía pero que ningún procedimiento actual emite.
# ---------------------------------------------------------------------------
CATALOGO_ERRORES: tuple[ReglaError, ...] = (
    # --- 404 · el recurso no existe ---------------------------------------
    ReglaError("NO_ENCONTRADO", NotFoundError, 50007),
    ReglaError("USUARIO_NO_ENCONTRADO", NotFoundError, 50017),
    ReglaError("DIRECCION_INVALIDA", DireccionInvalidaError, 50011),
    # --- 401 · credenciales ------------------------------------------------
    ReglaError("USUARIO_INACTIVO", CredencialesInvalidasError, 50018),
    # --- 403 · el usuario no es el dueño del recurso ------------------------
    ReglaError("USUARIO_NO_AUTORIZADO", PermisosInsuficientesError, 50027),
    # --- 405 · la base prohíbe la operación ---------------------------------
    ReglaError("DELETE_FISICO_PROHIBIDO", OperacionNoPermitidaError, 50028),
    # --- 409 · conflicto con el estado actual -------------------------------
    ReglaError("STOCK_INSUFICIENTE", StockInsuficienteError, 50001),
    ReglaError("STOCK_NEGATIVO", StockInsuficienteError, 50002),
    ReglaError("TRANSICION_INVALIDA", TransicionInvalidaError, 50003),
    ReglaError("CANCELACION_INVALIDA", CancelacionInvalidaError, 50004),
    ReglaError("CANCELACION_YA_APLICADA", CancelacionInvalidaError, 50005),
    ReglaError("DUPLICADO", DuplicateResourceError, 50008),
    ReglaError("CARRITO_VACIO", CarritoVacioError, 50009),
    ReglaError("PRODUCTO_INACTIVO", ProductoInactivoError, 50010),
    ReglaError("PROMOCION_INVALIDA", PromocionInvalidaError, 50015),
    ReglaError("RESENA_DUPLICADA", DuplicateResourceError, 50019),
    ReglaError("RESENA_SIN_COMPRA", ResenaSinCompraError, 50020),
    ReglaError("MOVIMIENTO_INVALIDO", MovimientoInvalidoError, 50021),
    ReglaError("EXISTENCIA_NEGATIVA", StockInsuficienteError, 50022),
    ReglaError("ENVIO_SIN_ZONA", EnvioSinZonaError, 50023),
    ReglaError("CARRITO_CANTIDAD_INVALIDA", CarritoCantidadInvalidaError, 50025),
    ReglaError("STOCK_SIN_REGISTRO", StockInsuficienteError, 50026),
    ReglaError("PRODUCTO_NO_LANZADO", ProductoNoLanzadoError, 50029),
    ReglaError("RESENA_YA_APROBADA", ModeracionInvalidaError, 50032),
    ReglaError("RESENA_YA_DESCARTADA", ModeracionInvalidaError, 50033),
    ReglaError("DEVOLUCION_PEDIDO_INVALIDO", DevolucionInvalidaError, 50034),
    ReglaError("DEVOLUCION_CANTIDAD_EXCEDIDA", DevolucionCantidadInvalidaError, 50036),
    ReglaError("DEVOLUCION_YA_RESUELTA", DevolucionYaResueltaError, 50037),
    ReglaError("DEVOLUCION_ESTADO_INVALIDO", DevolucionInvalidaError, 50038),
    # --- 400 · el cupón no se puede aplicar --------------------------------
    ReglaError("CUPON_INVALIDO", CouponInvalidoError, 50013),
    ReglaError("CUPON_VENCIDO", CouponInvalidoError, 50014),
    # --- 422 · los datos no permiten completar la operación -----------------
    ReglaError("PARAMETRO_INVALIDO", ParametroInvalidoError, 50006),
    ReglaError("METODO_PAGO_INVALIDO", ParametroInvalidoError, 50012),
    ReglaError("RANGO_FECHA_INVALIDO", ParametroInvalidoError, 50016),
    ReglaError("ORDEN_ESTADO_INVALIDO", ParametroInvalidoError, 50024),
    ReglaError("CONTACTO_INVALIDO", ParametroInvalidoError, 50030),
    ReglaError("CAMPOS_OBLIGATORIOS", ParametroInvalidoError, 50031),
    ReglaError("DEVOLUCION_LINEA_INVALIDA", DevolucionLineaInvalidaError, 50035),
    # --- Etiquetas heredadas: ningún procedimiento actual las emite ---------
    ReglaError("SIN_EXISTENCIAS", StockInsuficienteError),
    ReglaError("ESTADO_INVALIDO", TransicionInvalidaError),
    ReglaError("PEDIDO_NO_CANCELABLE", CancelacionInvalidaError),
    ReglaError("YA_EXISTE", DuplicateResourceError),
    ReglaError("NO_ENCONTRADA", NotFoundError),
)

_POR_NUMERO: dict[int, ReglaError] = {
    regla.numero: regla for regla in CATALOGO_ERRORES if regla.numero is not None
}
_POR_ETIQUETA: dict[str, ReglaError] = {regla.etiqueta: regla for regla in CATALOGO_ERRORES}

# Errores del motor de SQL Server que no dependen del catálogo de negocio.
_SQL_ERROR_MAP: dict[int, type[LudikardError]] = {
    2601: DuplicateResourceError,  # Violación de UNIQUE
    2627: DuplicateResourceError,  # Violación de la restricción UNIQUE
    547: ReferenciaInvalidaError,  # Violación de FK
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


def _extract_business_code(message: str) -> ReglaError | None:
    """Busca en el mensaje la etiqueta de negocio del catálogo."""
    upper = message.upper()
    for etiqueta, regla in _POR_ETIQUETA.items():
        if f"[{etiqueta}]" in upper or f"{etiqueta}:" in upper:
            return regla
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
    """Convierte un error de SQL Server en una excepción propia.

    La resolución sigue este orden:

    1. el número de error que reporta SQL Server, contra `CATALOGO_ERRORES`;
    2. la etiqueta `[ETIQUETA]` escrita en el mensaje del procedimiento;
    3. el mapa de errores del motor de SQL Server (`_SQL_ERROR_MAP`);
    4. un error genérico de base de datos (HTTP 500).
    """
    if not isinstance(exc, pyodbc.Error):
        return ErrorBaseDatosError(f"Error inesperado: {exc}")

    number, message = _sql_error_details(exc)

    regla = _POR_NUMERO.get(number) if number is not None else None
    if regla is None:
        regla = _extract_business_code(message)
    if regla is not None:
        limpio = _clean_message(message)
        limpio = re.sub(r"^\[[A-Z_]+\]\s*", "", limpio).strip()
        return regla.excepcion(limpio or message)

    if number is not None:
        mapped = _SQL_ERROR_MAP.get(number)
        if mapped is DuplicateResourceError:
            return DuplicateResourceError("Ya existe un registro con esos valores únicos.")
        if mapped is ReferenciaInvalidaError:
            return ReferenciaInvalidaError(
                "La operación referencia un registro que no existe.",
                details=f"SQL Server: {message}",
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
