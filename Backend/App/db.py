import os
from contextlib import contextmanager
import pyodbc

DB_HOST = os.getenv("MSSQL_HOST")
DB_PORT = os.getenv("MSSQL_PORT")
DB_NAME = os.getenv("MSSQL_DB_NAME")
DB_USER = os.getenv("MSSQL_USER")
DB_PASSWORD = os.getenv("MSSQL_SA_PASSWORD")


def get_connection_string() -> str:
    return (
        f"DRIVER={{ODBC Driver 18 for SQL Server}};"
        f"SERVER={DB_HOST},{DB_PORT};"
        f"DATABASE={DB_NAME};"
        f"UID={DB_USER};"
        f"PWD={DB_PASSWORD};"
        f"Encrypt=yes;"
        f"TrustServerCertificate=yes;"
    )


@contextmanager
def get_db_connection():
    conn = pyodbc.connect(get_connection_string(), timeout=10)
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()