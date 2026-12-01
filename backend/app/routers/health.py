"""Router de salud del servicio.

La ruta `/health_router/health` se conserva porque `deploy.sh` la usa como
health check del contenedor.
"""

from __future__ import annotations

from fastapi import APIRouter

router = APIRouter(prefix="/health_router", tags=["Salud"])


@router.get("/health", summary="Estado del servicio")
def health() -> dict[str, str]:
    """Devuelve el estado del backend. No requiere base de datos."""
    return {"status": "ok", "service": "ludikard-backend"}
