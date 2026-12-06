"""Pruebas del mínimo privilegio de la conexión usada por la API."""

from __future__ import annotations

import pyodbc
import pytest


def test_api_no_usa_cuenta_administrativa(conexion: pyodbc.Connection) -> None:
    """La API conecta como usuario limitado, nunca como `sa` o administrador."""
    cursor = conexion.execute(
        "SELECT SUSER_SNAME(), "
        "IS_ROLEMEMBER('db_owner'), "
        "IS_SRVROLEMEMBER('sysadmin'), "
        "IS_ROLEMEMBER('LudikardAppRole');"
    )
    usuario, db_owner, sysadmin, rol_aplicacion = cursor.fetchone()
    cursor.close()

    assert usuario.lower() != "sa"
    assert not db_owner
    assert not sysadmin
    assert rol_aplicacion


def test_api_no_tiene_select_directo_sobre_tablas(
    conexion: pyodbc.Connection,
) -> None:
    """El usuario de aplicación no puede saltarse los procedimientos almacenados."""
    with pytest.raises(pyodbc.Error):
        conexion.execute("SELECT TOP 1 id FROM dbo.products;").close()
