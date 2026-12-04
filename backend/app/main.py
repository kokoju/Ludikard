"""Punto de entrada de la API de Ludikard.

Expone la documentación interactiva en `/docs` y registra los routers del
dominio bajo el prefijo `/api/v1`. La ruta de salud `/health_router/health`
queda fuera del prefijo porque `deploy.sh` la consulta directamente.
"""

from __future__ import annotations

import logging

from fastapi import FastAPI, Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.core.config import get_settings
from app.core.exceptions import (
    BusinessRuleError,
    CredencialesInvalidasError,
    DuplicateResourceError,
    ErrorBaseDatosError,
    LudikardError,
    NotFoundError,
    OperacionNoPermitidaError,
    ParametroInvalidoError,
    PermisosInsuficientesError,
    ProcedimientoNoDisponibleError,
    ValidacionNegocioError,
)
from app.routers import (
    auditoria,
    carrito,
    categoria,
    cliente,
    devolucion,
    direccion,
    envio,
    health,
    inventario,
    marca,
    pedido,
    preventa,
    promocion,
    producto,
    reporte,
    resena,
    usuario,
)

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("ludikard")

app = FastAPI(
    title="Ludikard API",
    description=(
        "API del e-commerce Ludikard (Proyecto Programado II de Bases de Datos). "
        "Todas las operaciones de base de datos se ejecutan mediante procedimientos "
        "almacenados; la API no contiene SQL propio."
    ),
    version="1.0.0",
)

# --- CORS -------------------------------------------------------------------
# El frontend es HTML estático servido con `python -m http.server 8080` desde
# `frontend/`, así que el navegador lo abre en otro origen que la API. Los
# orígenes permitidos se leen de la configuración (`CORS_ORIGINS`), con los
# dos puertos de desarrollo local como valor por defecto.
configuracion = get_settings()
app.add_middleware(
    CORSMiddleware,
    allow_origins=configuracion.cors_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "Accept"],
)

# --- Routers del dominio bajo /api/v1 -------------------------------------
app.include_router(usuario.router, prefix="/api/v1")
app.include_router(cliente.router, prefix="/api/v1")
app.include_router(marca.router, prefix="/api/v1")
app.include_router(categoria.router, prefix="/api/v1")
app.include_router(producto.router, prefix="/api/v1")
app.include_router(direccion.router, prefix="/api/v1")
app.include_router(carrito.router, prefix="/api/v1")
app.include_router(pedido.router, prefix="/api/v1")
app.include_router(inventario.router, prefix="/api/v1")
app.include_router(resena.router, prefix="/api/v1")
app.include_router(promocion.router, prefix="/api/v1")
app.include_router(reporte.router, prefix="/api/v1")
app.include_router(preventa.router, prefix="/api/v1")
app.include_router(auditoria.router, prefix="/api/v1")
app.include_router(envio.router, prefix="/api/v1")
app.include_router(devolucion.router, prefix="/api/v1")

# --- Salud (fuera del prefijo, usada por deploy.sh) -----------------------
app.include_router(health.router)


@app.get("/", summary="Información del servicio")
def raiz() -> dict[str, str]:
    """Indica la versión y dónde está la documentación."""
    return {
        "servicio": "ludikard-backend",
        "version": app.version,
        "documentacion": "/docs",
        "api": "/api/v1",
    }


# --- Manejadores globales de excepciones ----------------------------------
@app.exception_handler(LudikardError)
async def handler_ludikard_error(request: Request, exc: LudikardError) -> JSONResponse:
    """Convierte las excepciones propias en respuestas JSON Homogeneas."""
    logger.warning("%s %s -> %s", request.method, request.url.path, exc.message)
    return JSONResponse(status_code=exc.status_code, content=exc.to_dict())


@app.exception_handler(RequestValidationError)
async def handler_validacion(request: Request, exc: RequestValidationError) -> JSONResponse:
    """Normaliza los errores de validación de Pydantic."""
    return JSONResponse(
        status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
        content={
            "detail": "Los datos enviados no son válidos.",
            "code": "validacion",
            "errors": _serializar_errores(exc.errors()),
        },
    )


@app.exception_handler(StarletteHTTPException)
async def handler_http(request: Request, exc: StarletteHTTPException) -> JSONResponse:
    """Normaliza los errores HTTP lanzados por FastAPI."""
    codigos = {
        status.HTTP_400_BAD_REQUEST: "error",
        status.HTTP_401_UNAUTHORIZED: "credenciales_invalidas",
        status.HTTP_403_FORBIDDEN: "permisos_insuficientes",
        status.HTTP_404_NOT_FOUND: "no_encontrado",
        status.HTTP_409_CONFLICT: "conflicto",
    }
    return JSONResponse(
        status_code=exc.status_code,
        content={
            "detail": exc.detail,
            "code": codigos.get(exc.status_code, "error"),
        },
        headers=getattr(exc, "headers", None),
    )


@app.exception_handler(Exception)
async def handler_inesperado(request: Request, exc: Exception) -> JSONResponse:
    """Captura cualquier error no controlado sin filtrar detalles internos."""
    logger.exception("Error no controlado en %s %s", request.method, request.url.path)
    return JSONResponse(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        content={
            "detail": "Ocurrió un error inesperado al procesar la solicitud.",
            "code": "error_interno",
        },
    )


def _serializar_errores(errores: list[dict]) -> list[dict]:
    """Convierte los errores de Pydantic a tipos serializables en JSON."""
    serializables: list[dict] = []
    for error in errores:
        serializables.append(
            {
                "campo": ".".join(str(parte) for parte in error.get("loc", [])),
                "mensaje": error.get("msg", ""),
                "tipo": error.get("type", ""),
            }
        )
    return serializables


# Reexporta las excepciones para que otros módulos las importen desde aquí.
__all__ = [
    "app",
    "BusinessRuleError",
    "CredencialesInvalidasError",
    "DuplicateResourceError",
    "ErrorBaseDatosError",
    "LudikardError",
    "NotFoundError",
    "OperacionNoPermitidaError",
    "ParametroInvalidoError",
    "PermisosInsuficientesError",
    "ProcedimientoNoDisponibleError",
    "ValidacionNegocioError",
]
