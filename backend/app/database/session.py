"""Conexión a SQL Server y ejecución de procedimientos almacenados.

Única capa que habla con la base de datos. No se permite SQL concatenado con
datos del usuario ni SQL dinámico: todo se ejecuta con `EXEC dbo.sp_...` y
parámetros posicionales (`?`).

Nota sobre los parámetros OUTPUT
--------------------------------
El ODBC Driver 18 for SQL Server no devuelve los valores de los parámetros
`OUTPUT` cuando el procedimiento se invoca con `EXEC` directo: la llamada se
traduce a `sp_executesql`, que no los admite. El patrón probado y usado aquí
es envolver la llamada en SQL **estático** (nunca dinámico, nunca concatenado
con datos del usuario):

    SET NOCOUNT ON;
    DECLARE @__out_0 BIGINT;
    EXEC dbo.sp_x @param=?, @id=@__out_0 OUTPUT;
    SELECT @__out_0 AS id;

El `SELECT` final devuelve los valores `OUTPUT` como un último conjunto de
resultados, que `call_procedure` separa de las filas devueltas por el SP.
"""

from __future__ import annotations

import re
from collections.abc import Iterator, Generator, Mapping
from contextlib import contextmanager
from dataclasses import dataclass, field
from typing import Any

import pyodbc

from app.core.config import get_settings
from app.core.exceptions import BaseDatosNoDisponibleError

# Nombre de procedimiento: solo identificadores para impedir inyección.
_SP_NAME_RE = re.compile(r"^[A-Za-z_][A-Za-z0-9_]*$")


@dataclass
class ResultadoSP:
    """Resultado de la ejecución de un procedimiento almacenado."""

    filas: list[dict[str, Any]] = field(default_factory=list)
    outputs: dict[str, Any] = field(default_factory=dict)
    resultados: list[list[dict[str, Any]]] = field(default_factory=list)


@contextmanager
def get_db_connection() -> Generator[pyodbc.Connection]:
    """Abre una conexión a SQL Server y la cierra siempre (context manager)."""
    settings = get_settings()
    try:
        connection = pyodbc.connect(settings.connection_string, timeout=15, autocommit=False)
    except pyodbc.Error as exc:
        raise BaseDatosNoDisponibleError(
            "No se pudo conectar con SQL Server. Verifique que el servicio esté "
            "levantado y que las credenciales del .env sean correctas.",
            details=str(exc),
        ) from exc
    try:
        yield connection
        connection.commit()
    except Exception:
        try:
            connection.rollback()
        except pyodbc.Error:
            pass
        raise
    finally:
        connection.close()


def get_db() -> Iterator[pyodbc.Connection]:
    """Dependencia de FastAPI que entrega la conexión del request."""
    with get_db_connection() as connection:
        yield connection


def _construir_llamada(
    sp_name: str,
    params: Mapping[str, Any],
    outputs: Mapping[str, str],
) -> tuple[str, list[Any]]:
    """Construye la llamada estática al procedimiento y sus valores."""
    if not _SP_NAME_RE.match(sp_name):
        raise ValueError(f"Nombre de procedimiento inválido: {sp_name!r}")

    argumentos = [f"@{nombre}=?" for nombre in params]
    valores = list(params.values())
    declaraciones: list[str] = []
    seleccion: list[str] = []

    for indice, (nombre, tipo_sql) in enumerate(outputs.items()):
        variable = f"@__out_{indice}"
        declaraciones.append(f"DECLARE {variable} {tipo_sql};")
        argumentos.append(f"@{nombre}={variable} OUTPUT")
        seleccion.append(f"{variable} AS {nombre}")

    if not argumentos:
        return f"EXEC dbo.{sp_name}", valores

    sentencia = "SET NOCOUNT ON; " + " ".join(declaraciones)
    sentencia += f" EXEC dbo.{sp_name} " + ", ".join(argumentos) + ";"
    if seleccion:
        sentencia += " SELECT " + ", ".join(seleccion) + ";"
    return sentencia, valores


def call_procedure(
    connection: pyodbc.Connection,
    sp_name: str,
    params: Mapping[str, Any] | None = None,
    outputs: Mapping[str, str] | None = None,
) -> ResultadoSP:
    """Ejecuta un procedimiento almacenado y devuelve filas y valores OUTPUT.

    Args:
        connection: conexión abierta a SQL Server.
        sp_name: nombre del procedimiento (sin el prefijo `dbo.`).
        params: parámetros de entrada del procedimiento, en orden.
        outputs: parámetros `OUTPUT` del procedimiento y su tipo SQL, para
            poder leerlos con el driver ODBC 18.

    Returns:
        ResultadoSP con las filas del procedimiento y los valores OUTPUT.
    """
    parametros = dict(params or {})
    salidas = dict(outputs or {})
    sentencia, valores = _construir_llamada(sp_name, parametros, salidas)

    cursor = connection.cursor()
    try:
        if valores:
            cursor.execute(sentencia, *valores)
        else:
            cursor.execute(sentencia)

        resultados: list[list[dict[str, Any]]] = []
        while True:
            if cursor.description:
                columnas = [descripcion[0] for descripcion in cursor.description]
                resultados.append(
                    [dict(zip(columnas, fila)) for fila in cursor.fetchall()]
                )
            if not cursor.nextset():
                break
    finally:
        cursor.close()

    valores_output: dict[str, Any] = {}
    filas: list[dict[str, Any]] = []
    if salidas:
        if resultados:
            fila_output = resultados[-1][0] if resultados[-1] else {}
            valores_output = {nombre: fila_output.get(nombre) for nombre in salidas}
            resultados = resultados[:-1]
        filas = resultados[0] if resultados else []
    else:
        filas = resultados[0] if resultados else []

    return ResultadoSP(filas=filas, outputs=valores_output, resultados=resultados)
