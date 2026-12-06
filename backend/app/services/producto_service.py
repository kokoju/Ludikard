"""Servicio de productos: coordina el repositorio de productos y las reseñas."""

from __future__ import annotations

from typing import Any

import pyodbc

from app.core.exceptions import NotFoundError, translating_sql_errors
from app.repositories.producto_repo import ProductoRepository
from app.repositories.resena_repo import ResenaRepository
from app.schemas.producto_schema import ProductoCrear


class ProductoService:
    """Orquesta el mantenimiento y la consulta pública del catálogo."""

    def __init__(self, repo: ProductoRepository, resena_repo: ResenaRepository) -> None:
        self.repo = repo
        self.resena_repo = resena_repo

    def crear(self, connection: pyodbc.Connection, datos: ProductoCrear) -> dict[str, Any]:
        """Crea un producto con sus categorías e imágenes."""
        with translating_sql_errors():
            producto_id = self.repo.crear(
                connection,
                gtin=datos.gtin,
                name=datos.name,
                price=datos.price,
                discount=datos.discount,
                brand=datos.brand,
                description=datos.description,
                category_ids=datos.category_ids,
                is_expansion=datos.is_expansion,
                base_game_id=datos.base_game_id,
                is_preorder=datos.is_preorder,
                release_date=datos.release_date,
                image_urls=datos.image_urls,
            )
            producto = self.repo.obtener_detalle(connection, producto_id)
        if producto is None:
            raise NotFoundError("No se pudo leer el producto recién creado.")
        return producto

    def listar(
        self,
        connection: pyodbc.Connection,
        *,
        busqueda: str | None = None,
        marca_id: int | None = None,
        categoria_id: int | None = None,
        precio_min: int | None = None,
        precio_max: int | None = None,
        is_active: bool | None = None,
        orden: str = "nombre_asc",
        offset: int = 0,
        limit: int = 50,
    ) -> list[dict[str, Any]]:
        """Lista productos para mantenimiento (administración)."""
        with translating_sql_errors():
            return self.repo.listar(
                connection,
                busqueda=busqueda,
                marca_id=marca_id,
                categoria_id=categoria_id,
                precio_min=precio_min,
                precio_max=precio_max,
                is_active=is_active,
                orden=orden,
                offset=offset,
                limit=limit,
            )

    def buscar_catalogo(
        self,
        connection: pyodbc.Connection,
        *,
        busqueda: str | None = None,
        marca_id: int | None = None,
        categoria_id: int | None = None,
        precio_min: int | None = None,
        precio_max: int | None = None,
        orden: str = "nombre_asc",
        offset: int = 0,
        limit: int = 50,
        tipo: str | None = None,
        pagina: int | None = None,
    ) -> list[dict[str, Any]] | dict[str, Any]:
        """Búsqueda del catálogo público por nombre, marca, categoría y precio."""
        with translating_sql_errors():
            return self.repo.buscar_catalogo(
                connection,
                busqueda=busqueda,
                marca_id=marca_id,
                categoria_id=categoria_id,
                precio_min=precio_min,
                precio_max=precio_max,
                orden=orden,
                offset=offset,
                limit=limit,
                tipo=tipo,
                pagina=pagina,
            )

    def destacados(self, connection: pyodbc.Connection, cantidad: int = 8) -> list[dict[str, Any]]:
        """Productos destacados del catálogo público."""
        with translating_sql_errors():
            return self.repo.destacados(connection, cantidad=cantidad)

    def ofertas_vigentes(
        self, connection: pyodbc.Connection, cantidad: int = 8
    ) -> list[dict[str, Any]]:
        """Ofertas vigentes del catálogo público."""
        with translating_sql_errors():
            return self.repo.ofertas_vigentes(connection, cantidad=cantidad)

    def detalle(self, connection: pyodbc.Connection, producto_id: int) -> dict[str, Any]:
        """Detalle de producto con disponibilidad, calificación y reseñas."""
        with translating_sql_errors():
            producto = self.repo.obtener_detalle(connection, producto_id)
            if producto is None:
                raise NotFoundError("El producto no existe.")
            resenas = self.resena_repo.listar_por_producto(connection, producto_id)
        producto["resenas"] = resenas
        return producto

    def actualizar(
        self,
        connection: pyodbc.Connection,
        producto_id: int,
        cambios: dict[str, Any],
        usuario_id: int | None = None,
    ) -> dict[str, Any]:
        """Actualiza un producto y devuelve su estado nuevo.

        `usuario_id` es el administrador responsable: se envía a
        `sp_productos_actualizar` para que la auditoría de precio registre el
        actor del cambio.
        """
        with translating_sql_errors():
            self.repo.actualizar(connection, producto_id, usuario_id=usuario_id, **cambios)
            producto = self.repo.obtener_detalle(connection, producto_id)
        if producto is None:
            raise NotFoundError("El producto no existe.")
        return producto

    def activar_desactivar(
        self, connection: pyodbc.Connection, producto_id: int, is_active: bool
    ) -> dict[str, Any]:
        """Activa o desactiva un producto."""
        with translating_sql_errors():
            self.repo.activar_desactivar(connection, producto_id, is_active)
            producto = self.repo.obtener_detalle(connection, producto_id)
        if producto is None:
            raise NotFoundError("El producto no existe.")
        return producto

    def agregar_categoria(
        self, connection: pyodbc.Connection, producto_id: int, categoria_id: int
    ) -> dict[str, Any]:
        """Asocia una categoría a un producto."""
        with translating_sql_errors():
            self.repo.agregar_categoria(connection, producto_id, categoria_id)
            producto = self.repo.obtener_detalle(connection, producto_id)
        if producto is None:
            raise NotFoundError("El producto no existe.")
        return producto

    def quitar_categoria(
        self, connection: pyodbc.Connection, producto_id: int, categoria_id: int
    ) -> dict[str, Any]:
        """Desasocia una categoría de un producto."""
        with translating_sql_errors():
            self.repo.quitar_categoria(connection, producto_id, categoria_id)
            producto = self.repo.obtener_detalle(connection, producto_id)
        if producto is None:
            raise NotFoundError("El producto no existe.")
        return producto

    def agregar_imagen(
        self,
        connection: pyodbc.Connection,
        producto_id: int,
        image_url: str,
        number_image: int,
    ) -> dict[str, Any]:
        """Agrega una imagen a un producto."""
        with translating_sql_errors():
            self.repo.agregar_imagen(connection, producto_id, image_url, number_image)
            producto = self.repo.obtener_detalle(connection, producto_id)
        if producto is None:
            raise NotFoundError("El producto no existe.")
        return producto
