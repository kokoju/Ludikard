"""Repositorio de productos: ejecuta procedimientos almacenados de `products`."""

from __future__ import annotations

from decimal import Decimal
from typing import Any

import pyodbc

from app.database.session import call_procedure
from app.database.transformadores import lista_json, materializar_producto

# ---------------------------------------------------------------------------
# Contrato con los procedimientos almacenados (`database/sql/migrations/`).
#
#   - sp_productos_crear: @gtin, @name, @price, @discount, @brand, @description,
#     @category_ids, @is_expansion, @base_game_id, @is_preorder, @release_date,
#     @image_urls | OUTPUT @producto_id
#   - sp_productos_listar: @busqueda, @marca_id, @categoria_id, @precio_min,
#     @precio_max, @is_active, @orden, @offset, @limit
#   - sp_productos_catalogo: @busqueda, @marca_id, @categoria_id, @precio_min,
#     @precio_max, @orden, @offset, @limit
#   - sp_productos_destacados: @cantidad
#   - sp_productos_ofertas_vigentes: @cantidad
#   - sp_productos_obtener_detalle: @producto_id
#   - sp_productos_actualizar: @producto_id, @gtin, @name, @price, @discount,
#     @description, @brand, @is_expansion, @base_game_id, @is_preorder,
#     @release_date, @usuario_id
#   - sp_productos_activar_desactivar: @producto_id, @is_active
#   - sp_productos_agregar_categoria: @producto_id, @categoria_id
#   - sp_productos_quitar_categoria: @producto_id, @categoria_id
#   - sp_productos_agregar_imagen: @producto_id, @image_url, @number_image
#
# `@category_ids` e `@image_urls` viajan como CSV; las columnas `category_ids`,
# `category_names` e `image_urls` regresan como JSON serializado y se
# materializan con `materializar_producto`.
# ---------------------------------------------------------------------------


class ProductoRepository:
    """Acceso a datos de productos mediante procedimientos almacenados."""

    def crear(
        self,
        connection: pyodbc.Connection,
        *,
        gtin: str,
        name: str,
        price: int,
        discount: Decimal,
        brand: int,
        description: str | None = None,
        category_ids: list[int] | None = None,
        is_expansion: bool = False,
        base_game_id: int | None = None,
        is_preorder: bool = False,
        release_date: Any = None,
        image_urls: list[str] | None = None,
    ) -> int:
        """Crea un producto. Llama a `sp_productos_crear`."""
        resultado = call_procedure(
            connection,
            "sp_productos_crear",
            {
                "gtin": gtin,
                "name": name,
                "price": price,
                "discount": discount,
                "brand": brand,
                "description": description,
                "category_ids": ",".join(str(categoria) for categoria in category_ids or []),
                "is_expansion": is_expansion,
                "base_game_id": base_game_id,
                "is_preorder": is_preorder,
                "release_date": release_date,
                "image_urls": ",".join(image_urls or []),
            },
            {"producto_id": "BIGINT"},
        )
        return int(resultado.outputs["producto_id"])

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
        """Lista productos con filtros. Llama a `sp_productos_listar`."""
        resultado = call_procedure(
            connection,
            "sp_productos_listar",
            {
                "busqueda": busqueda,
                "marca_id": marca_id,
                "categoria_id": categoria_id,
                "precio_min": precio_min,
                "precio_max": precio_max,
                "is_active": is_active,
                "orden": orden,
                "offset": offset,
                "limit": limit,
            },
        )
        return [materializar_producto(fila) for fila in resultado.filas]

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
        """Búsqueda del catálogo público. Llama a `sp_productos_catalogo`."""
        resultado = call_procedure(
            connection,
            "sp_productos_catalogo",
            {
                "busqueda": busqueda,
                "marca_id": marca_id,
                "categoria_id": categoria_id,
                "precio_min": precio_min,
                "precio_max": precio_max,
                "orden": orden,
                "offset": offset,
                "limit": limit,
                "tipo": tipo,
                "pagina": pagina,
            },
        )
        productos = [materializar_producto(fila) for fila in resultado.filas]
        if pagina is not None:
            return {"items": productos, **resultado.resultados[1][0]}
        return productos

    def destacados(
        self, connection: pyodbc.Connection, *, cantidad: int = 8
    ) -> list[dict[str, Any]]:
        """Productos destacados. Llama a `sp_productos_destacados`."""
        resultado = call_procedure(
            connection, "sp_productos_destacados", {"cantidad": cantidad}
        )
        return [materializar_producto(fila) for fila in resultado.filas]

    def ofertas_vigentes(
        self, connection: pyodbc.Connection, *, cantidad: int = 8
    ) -> list[dict[str, Any]]:
        """Ofertas vigentes. Llama a `sp_productos_ofertas_vigentes`."""
        resultado = call_procedure(
            connection, "sp_productos_ofertas_vigentes", {"cantidad": cantidad}
        )
        return [materializar_producto(fila) for fila in resultado.filas]

    def obtener_detalle(
        self, connection: pyodbc.Connection, producto_id: int
    ) -> dict[str, Any] | None:
        """Detalle de producto. Llama a `sp_productos_obtener_detalle`."""
        resultado = call_procedure(
            connection, "sp_productos_obtener_detalle", {"producto_id": producto_id}
        )
        if not resultado.filas:
            return None
        producto = materializar_producto(resultado.filas[0])
        producto["expansion_ids"] = lista_json(producto.get("expansion_ids"))
        return producto

    def actualizar(
        self,
        connection: pyodbc.Connection,
        producto_id: int,
        *,
        usuario_id: int | None = None,
        gtin: str | None = None,
        name: str | None = None,
        price: int | None = None,
        discount: Decimal | None = None,
        description: str | None = None,
        brand: int | None = None,
        is_expansion: bool | None = None,
        base_game_id: int | None = None,
        is_preorder: bool | None = None,
        release_date: Any = None,
    ) -> None:
        """Actualiza un producto. Llama a `sp_productos_actualizar`.

        `usuario_id` identifica al administrador responsable del cambio: el
        procedimiento lo guarda en `SESSION_CONTEXT` y el trigger
        `trg_products_auditoria_precio` lo usa como actor de la auditoría.
        """
        call_procedure(
            connection,
            "sp_productos_actualizar",
            {
                "producto_id": producto_id,
                "gtin": gtin,
                "name": name,
                "price": price,
                "discount": discount,
                "description": description,
                "brand": brand,
                "is_expansion": is_expansion,
                "base_game_id": base_game_id,
                "is_preorder": is_preorder,
                "release_date": release_date,
                "usuario_id": usuario_id,
            },
        )

    def activar_desactivar(
        self, connection: pyodbc.Connection, producto_id: int, is_active: bool
    ) -> None:
        """Activa o desactiva un producto. Llama a `sp_productos_activar_desactivar`."""
        call_procedure(
            connection,
            "sp_productos_activar_desactivar",
            {"producto_id": producto_id, "is_active": is_active},
        )

    def agregar_categoria(
        self, connection: pyodbc.Connection, producto_id: int, categoria_id: int
    ) -> None:
        """Asocia una categoría. Llama a `sp_productos_agregar_categoria`."""
        call_procedure(
            connection,
            "sp_productos_agregar_categoria",
            {"producto_id": producto_id, "categoria_id": categoria_id},
        )

    def quitar_categoria(
        self, connection: pyodbc.Connection, producto_id: int, categoria_id: int
    ) -> None:
        """Desasocia una categoría. Llama a `sp_productos_quitar_categoria`."""
        call_procedure(
            connection,
            "sp_productos_quitar_categoria",
            {"producto_id": producto_id, "categoria_id": categoria_id},
        )

    def agregar_imagen(
        self,
        connection: pyodbc.Connection,
        producto_id: int,
        image_url: str,
        number_image: int,
    ) -> None:
        """Agrega una imagen. Llama a `sp_productos_agregar_imagen`."""
        call_procedure(
            connection,
            "sp_productos_agregar_imagen",
            {
                "producto_id": producto_id,
                "image_url": image_url,
                "number_image": number_image,
            },
        )
