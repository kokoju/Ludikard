"""Configuración leída desde el .env de la raíz del repositorio.

El archivo `.env` vive en la raíz del repositorio (no en `backend/`). Para que
`uvicorn app.main:app --reload` funcione desde `backend/` y también dentro de
Docker, se busca el `.env` subiendo en los directorios padre de este archivo.
"""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


def _find_env_file() -> Path | None:
    """Busca el `.env` en la raíz del repositorio subiendo desde este archivo."""
    for parent in Path(__file__).resolve().parents:
        candidate = parent / ".env"
        if candidate.is_file():
            return candidate
    return None


class Settings(BaseSettings):
    """Variables de entorno de Ludikard."""

    model_config = SettingsConfigDict(
        env_file=_find_env_file(),
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    # --- SQL Server (nombres reutilizados de docker-compose.yml / .env) ---
    mssql_host: str = Field(default="localhost", description="Host o servicio de SQL Server.")
    mssql_port: int = Field(default=1433, description="Puerto de SQL Server.")
    mssql_db_name: str = Field(default="LudikardDB", description="Nombre de la base de datos.")
    mssql_user: str = Field(
        default="ludikard_app",
        description="Usuario de aplicación; no debe ser una cuenta administrativa.",
    )
    mssql_app_password: str = Field(
        default="",
        description="Contraseña del usuario de aplicación, tomada del entorno.",
    )
    mssql_driver: str = Field(
        default="ODBC Driver 18 for SQL Server",
        description="Driver ODBC instalado en el host.",
    )

    # --- JWT ---
    jwt_secret: str = Field(..., description="Clave secreta para firmar los JWT.")
    jwt_algorithm: str = Field(default="HS256", description="Algoritmo de firma JWT.")
    access_token_expire_minutes: int = Field(default=60, description="Duración del token en minutos.")

    # --- CORS (frontend estático servido por `python -m http.server 8080`) ---
    cors_origins: list[str] = Field(
        default=["http://localhost:8080", "http://127.0.0.1:8080"],
        description=(
            "Orígenes permitidos por CORS. En el entorno se puede sobrescribir con "
            "CORS_ORIGINS separados por comas."
        ),
    )

    @field_validator("cors_origins", mode="before")
    @classmethod
    def _separar_cors_origins(cls, valor: object) -> object:
        """Acepta `CORS_ORIGINS` como lista JSON o como texto separado por comas."""
        if isinstance(valor, str):
            return [parte.strip() for parte in valor.split(",") if parte.strip()]
        return valor

    @field_validator("mssql_app_password")
    @classmethod
    def _validar_contrasena_aplicacion(cls, valor: str) -> str:
        """Exige una contraseña de aplicación explícita y no trivial."""
        if len(valor) < 12:
            raise ValueError(
                "MSSQL_APP_PASSWORD debe configurarse con una contraseña de al menos 12 caracteres."
            )
        return valor

    @property
    def connection_string(self) -> str:
        """Cadena de conexión ODBC (sin secretos en el código, solo en el entorno)."""
        return (
            f"DRIVER={{{self.mssql_driver}}};"
            f"SERVER={self.mssql_host},{self.mssql_port};"
            f"DATABASE={self.mssql_db_name};"
            f"UID={self.mssql_user};"
            f"PWD={self.mssql_app_password};"
            "Encrypt=yes;"
            "TrustServerCertificate=yes;"
        )


@lru_cache
def get_settings() -> Settings:
    """Devuelve la configuración cacheada."""
    return Settings()
