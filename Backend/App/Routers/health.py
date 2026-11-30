from fastapi import APIRouter, HTTPException
from App.db import get_db_connection

router = APIRouter(prefix="/health_router", tags=["Health"])


@router.get("/health")
def check_database():
    try:
        with get_db_connection() as conn:
            cursor = conn.cursor()
            cursor.execute("SELECT DB_NAME(), @@VERSION;")
            row = cursor.fetchone()
            return {
                "status": "ok",
                "database": row[0],
                "sql_server_version": row[1].splitlines()[0] if row and row[1] else None,
            }
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Error de conexión a SQL Server: {exc}")