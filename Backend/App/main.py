from fastapi import FastAPI
from .Routers import health

app = FastAPI(
    title="Ludikard API",
    version="0.1.0",
)


app.include_router(health.router)