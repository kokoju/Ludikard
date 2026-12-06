# Ludikard — Backend (FastAPI)

API del e-commerce Ludikard (Proyecto Programado II de Bases de Datos).
**Toda** lectura y escritura de datos se ejecuta mediante **procedimientos
almacenados** de SQL Server: el backend no contiene SQL propio ni SQL
dinámico.

## Estructura

```
backend/
├── app/
│   ├── main.py              # App FastAPI, CORS, manejadores globales de excepciones
│   ├── core/
│   │   ├── config.py        # Settings (lee el .env de la raíz del repo)
│   │   ├── security.py      # bcrypt + emisión/verificación de JWT
│   │   ├── dependencies.py  # get_current_user, require_admin, require_cliente
│   │   └── exceptions.py    # Jerarquía de errores + traducción de errores SQL
│   ├── database/session.py  # Conexión y call_procedure (única capa con SQL)
│   ├── schemas/             # Pydantic v2 (create / update / response)
│   ├── repositories/        # Única capa que hace EXEC sp_...
│   ├── services/            # Orquestación, hashing, traducción de errores
│   └── routers/             # Validación de entrada y códigos HTTP
├── requirements.txt
└── Dockerfile
```

## Cómo correr

### Local (desde `backend/`)

```bash
python -m venv .venv
.venv\Scripts\activate          # Windows
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

Documentación interactiva: <http://127.0.0.1:8000/docs>
Health check: <http://127.0.0.1:8000/health_router/health> (lo usa `deploy.sh`).

### Docker (desde la raíz del repo)

```bash
docker compose up --build
```

## Variables de entorno

El archivo `.env` vive en la **raíz del repositorio** (no en `backend/`).
`app/core/config.py` lo busca subiendo desde su propia ubicación, de modo que
funciona igual en local y dentro del contenedor.

| Variable | Por defecto | Descripción |
|---|---|---|
| `MSSQL_HOST` | `localhost` | Host o nombre del servicio de SQL Server. |
| `MSSQL_PORT` | `1433` | Puerto de SQL Server. |
| `MSSQL_DB_NAME` | `LudikardDB` | Base de datos. |
| `MSSQL_USER` | `ludikard_app` | Usuario de aplicación con mínimo privilegio. |
| `MSSQL_APP_PASSWORD` | — (obligatoria) | Contraseña de la API; mínimo 12 caracteres. |
| `MSSQL_DRIVER` | `ODBC Driver 18 for SQL Server` | Driver ODBC instalado. |
| `JWT_SECRET` | — (obligatorio) | Clave de firma de los JWT. |
| `JWT_ALGORITHM` | `HS256` | Algoritmo de firma. |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | `60` | Vigencia del token. |

## Autenticación y roles

JWT Bearer. El rol vive en `users.role` (`'admin'` o `'client'`).

- **admin** — mantenimiento de usuarios, clientes, marcas, categorías,
  productos, inventario, promociones y reportes.
- **client** — catálogo público, carrito, direcciones, pedidos propios y
  reseñas.

## Notas sobre los parámetros `OUTPUT`

El ODBC Driver 18 no devuelve los valores `OUTPUT` cuando el procedimiento se
invoca con `EXEC` directo. `app/database/session.py::call_procedure` envuelve
la llamada en SQL **estático** (nunca dinámico) con esta forma:

```sql
SET NOCOUNT ON;
DECLARE @__out_0 BIGINT;
EXEC dbo.sp_x @param=?, @id=@__out_0 OUTPUT;
SELECT @__out_0 AS id;
```

Los parámetros `OUTPUT` se declaran así:
`{"usuario_id": "BIGINT"}` (nombre del parámetro del SP → tipo SQL).

## Procedimientos almacenados

La base ya tiene **todos** los procedimientos que la API invoca: los crea
Flyway desde `database/sql/migrations/` (`V1…V10`). El estado vigente es:

| Dato | Valor |
|---|---|
| OpenAPI | **85 paths / 106 operaciones** |
| Llamadas a la base | **101** procedimientos distintos (91 literales + los 10 de reportes) |
| Objetos en la base | 119 procedimientos, 1 función escalar, 7 vistas, 4 triggers, 31 tablas de aplicación |
| Pruebas | `backend/tests/` — **229 pruebas** contra la base real |

El detalle procedimiento por procedimiento (firma, columnas, códigos de error
y traducción) está en
[`../database/AUDITORIA_CONTRATO.md`](../database/AUDITORIA_CONTRATO.md).

| Dominio | Procedimientos |
|---|---|
| Usuarios | `sp_usuarios_registrar`, `sp_usuarios_obtener_por_email`, `sp_usuarios_obtener_por_id`, `sp_usuarios_actualizar`, `sp_usuarios_cambiar_password`, `sp_usuarios_cambiar_rol`, `sp_usuarios_activar_desactivar`, `sp_usuarios_registrar_ultimo_acceso`, `sp_usuarios_listar`, `sp_usuarios_roles` |
| Clientes | `sp_clientes_listar`, `sp_clientes_obtener_por_id`, `sp_clientes_actualizar`, `sp_clientes_activar_desactivar` |
| Marcas | `sp_marcas_crear`, `sp_marcas_listar`, `sp_marcas_obtener_por_id`, `sp_marcas_actualizar`, `sp_marcas_activar_desactivar` |
| Categorías | `sp_categorias_crear`, `sp_categorias_listar`, `sp_categorias_obtener_por_id`, `sp_categorias_actualizar`, `sp_categorias_activar_desactivar` |
| Productos | `sp_productos_crear`, `sp_productos_listar`, `sp_productos_catalogo`, `sp_productos_destacados`, `sp_productos_ofertas_vigentes`, `sp_productos_obtener_detalle`, `sp_productos_actualizar`, `sp_productos_activar_desactivar`, `sp_productos_agregar_categoria`, `sp_productos_quitar_categoria`, `sp_productos_agregar_imagen` |
| Direcciones | `sp_direcciones_crear`, `sp_direcciones_listar`, `sp_direcciones_obtener_por_id`, `sp_direcciones_actualizar`, `sp_direcciones_eliminar` |
| Carrito | `sp_carrito_obtener`, `sp_carrito_agregar`, `sp_carrito_cambiar_cantidad`, `sp_carrito_eliminar_linea`, `sp_carrito_vaciar`, `sp_carrito_aplicar_cupon`, `sp_carrito_quitar_cupon` |
| Pedidos | `sp_pedidos_confirmar`, `sp_pedidos_cambiar_estado`, `sp_pedidos_cancelar`, `sp_pedidos_historial_cliente`, `sp_pedidos_listar_todos`, `sp_pedidos_obtener_detalle` |
| Inventario | `sp_inventario_registrar_movimiento`, `sp_inventario_listar_stock`, `sp_inventario_obtener_stock`, `sp_inventario_productos_bajo_minimo`, `sp_inventario_listar_movimientos`, `sp_inventario_listar_bodegas` |
| Reseñas | `sp_resenas_crear`, `sp_resenas_listar_por_producto`, `sp_resenas_listar_por_usuario`, `sp_resenas_obtener_por_id`, `sp_resenas_actualizar`, `sp_resenas_eliminar`, `sp_resenas_listar_todas`, `sp_resenas_obtener_moderacion`, `sp_AprobarResena`, `sp_Resenas_DescartarSpam` |
| Promociones | `sp_promociones_crear`, `sp_promociones_listar`, `sp_promociones_obtener_por_id`, `sp_promociones_actualizar`, `sp_promociones_desactivar`, `sp_cupones_crear`, `sp_cupones_listar` |
| Devoluciones | `sp_devoluciones_solicitar`, `sp_devoluciones_obtener_por_id`, `sp_devoluciones_listar_propias`, `sp_devoluciones_listar_todas`, `sp_devoluciones_resolver` |
| Envíos y auditoría | `sp_envios_zonas_listar`, `sp_envios_calcular_costo`, `sp_envios_actualizar_estado`, `sp_auditoria_listar`, `sp_auditoria_registrar` |
| Preventas | `sp_preventas_suscribir`, `sp_preventas_listar_por_usuario`, `sp_preventas_listar_por_producto`, `sp_preventas_pendientes`, `sp_preventas_notificar`, `sp_preventas_cancelar` |
| Reportes | `sp_reporte_r1_top_clientes` … `sp_reporte_r10_resumen_pedidos` (10 SP) |

### Reglas para los SP

- Los errores de negocio deben reportarse con `THROW`/`RAISERROR` usando un
  código entre corchetes para que la API los traduzca:
  `THROW 50001, '[STOCK_INSUFICIENTE] No hay existencias suficientes', 1;`
- Códigos reconocidos: `STOCK_INSUFICIENTE`, `TRANSICION_INVALIDA`,
  `CANCELACION_INVALIDA`, `CUPON_INVALIDO`, `DUPLICADO`, `NO_ENCONTRADO`.
- Las reglas críticas (stock, transiciones, descuentos, cancelación,
  checkout atómico) **deben** vivir en el SP, no en Python.
- Los SP que devuelven un id nuevo deben declararlo `OUTPUT`
  (p. ej. `@usuario_id BIGINT OUTPUT`).

## Reportes

R1–R10 tienen endpoint propio bajo `/api/v1/reportes/...`, más dos endpoints
de exportación separados:

- `GET /api/v1/reportes/{codigo}/csv`
- `GET /api/v1/reportes/{codigo}/excel`

El PDF de un pedido es `GET /api/v1/pedidos/{pedido_id}/pdf`.
