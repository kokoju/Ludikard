# Contrato de procedimientos almacenados — Ludikard

Capa de datos del e-commerce Ludikard (SQL Server 2022). Este documento es
el contrato entre la base de datos y las capas que la consumen:

- **Backend FastAPI** (`backend/app/repositories/*.py`) — 82 procedimientos canónicos.
- **Frontend** (`frontend/**`) — alias con los nombres que usa la interfaz.
- **Reportes** R1–R10 (`backend/app/routers/reportes*.py`).

Todo el acceso a datos pasa por procedimientos almacenados: no hay SQL en la
aplicación ni SQL dinámico con parámetros del usuario.

---

## 1. Convenciones generales

| Tema | Regla |
|---|---|
| Escritura | Todo procedimiento que escribe lleva `SET NOCOUNT ON`, `SET XACT_ABORT ON`, `TRY…CATCH` y `THROW`. |
| Transacciones | Las operaciones compuestas (checkout, cancelación, movimientos) son atómicas: o se aplican todas las líneas o ninguna. |
| Dinero | Colones **sin céntimos**, entero `BIGINT` en las columnas nuevas (`subtotal`, `discount_amount`, `shipping_cost`, `amount_total`, `unit_cost`). **No hay IVA**: los precios ya lo incluyen. |
| Descuentos | `discount` es una fracción `NUMERIC(3,2)` entre 0 y 1 (0.15 = 15 %). |
| Contraseñas | Solo hash **bcrypt** (`VARCHAR(100)`, 60 caracteres). Nunca se guarda ni se registra la contraseña en claro. |
| Errores | `THROW <código>, '[<CODIGO_NEGOCIO>] mensaje', 1`. Códigos propios **50001–50031** catalogados en `dbo.error_catalog`. El backend traduce el prefijo `[CODIGO_NEGOCIO]`. |
| Identificadores nuevos | Se devuelven con `OUTPUT` (`@usuario_id`, `@pedido_id`, `@producto_id`, …). |
| Listas de entrada | Texto CSV (`'1,2,3'`), interpretado con `STRING_SPLIT`. |
| Listas de salida | Texto **JSON** (`FOR JSON PATH`), que el backend materializa con `json.loads`. |
| Paginación | `@offset` (por omisión 0) y `@limit` (por omisión 50; máximo 500, salvo `sp_pedidos_listar_todos` con 100). |
| Fechas | `@desde` / `@hasta` son `DATE` (inclusivos). `@anio` es `INT` (2000–2100). |
| Borrados | Nunca hay `DELETE` físico sobre registros con historial: se usa borrado lógico (`is_active = 0`) o cancelación. |

### 1.1 Patrón de invocación (backend)

`backend/app/database/session.py::call_procedure` envuelve la llamada en SQL
estático porque el ODBC Driver 18 no devuelve `OUTPUT` con `EXEC` directo:

```sql
SET NOCOUNT ON;
DECLARE @__out_0 BIGINT;
EXEC dbo.sp_x @param=?, @id=@__out_0 OUTPUT;
SELECT @__out_0 AS id;
```

Los parámetros `OUTPUT` se declaran así: `{"usuario_id": "BIGINT"}`.

### 1.2 Tipos de las colecciones

| Dónde | Formato | Ejemplo |
|---|---|---|
| Entrada (`@category_ids`, `@categoria_ids`) | CSV | `'3,7,12'` |
| Salida (`category_ids`, `category_names`, `image_urls`) | CSV | `'3,7,12'` |
| Salida (`items` del carrito, `details`, `shipping`, `payment`, `status_history` del pedido) | JSON | `[{"product_id":1,"quantity":2}]` |

> **Ajuste pendiente en el backend:** Pydantic v2 no valida `list[...]` a
> partir de un `str`. Las columnas JSON (`items`, `details`, `shipping`,
> `payment`, `status_history`) requieren un adaptador (`json.loads` antes de
> validar) y las columnas CSV (`category_ids`, `category_names`, `image_urls`)
> requieren el mismo tratamiento. Ese cambio vive en `backend/`, fuera del
> alcance de esta capa.

---

## 2. Mapa de migraciones (Flyway)

| Versión | Archivo | Contenido |
|---|---|---|
| `V1` | `database/sql/init/V1__createDatabase.sql` | Crea la base `LudikardDB`. |
| `V1` | `database/sql/migrations/V1__structureBDLudikard.sql` | **Esquema completo**: 28 tablas (23 del esquema original + 5 de la extensión aditiva: `order_status_transitions`, `audit_log`, `shipping_zones`, `preventa_suscripcion`, `error_catalog`), columnas de costo/descuento, FK, CHECK, índices y las semillas de `order_status_transitions` y `error_catalog`. |
| `V2` | `database/sql/migrations/V2__data.sql` | Datos semilla: 10 marcas, 10 categorías, 50 productos, 21 usuarios, 32 pedidos, 5 promociones, 3 cupones, 20 reseñas, 206 movimientos, 22 preventas. |
| `V3` | `database/sql/migrations/V3__procedures.sql` | 100 procedimientos (82 canónicos + 18 alias del frontend) + rol `LudikardAppRole`. |
| `V4` | `database/sql/migrations/V4__views.sql` | 7 vistas de lectura. |
| `V5` | `database/sql/migrations/V5__triggers.sql` | 4 triggers (auditoría y borrado lógico/prohibido). |
| `V6` | `database/sql/migrations/V6__reports.sql` | Reportes R1–R10 + concesión de `EXECUTE` al rol de aplicación. |
| `V7` | `database/sql/migrations/V7__tests.sql` | 10 casos de prueba con veredicto `PASS/FAIL`; la migración falla si alguna prueba no pasa. |
| `V7` | `database/sql/migrations/V7__tests.sql.conf` | `executeInTransaction=false`: obligatorio porque las fases negativas llaman a procedimientos con `XACT_ABORT ON`, cuyo error invalidaría la transacción de Flyway. |
| `V8` | `database/sql/migrations/V8__devoluciones_y_moderacion_resenas.sql` | **Ampliación aditiva** (no edita `V1…V7`): 7 códigos de negocio (`50032…50038`), tablas `dbo.devolucion` y `dbo.devolucion_detalle` con FK/CHECK/índices, 7 procedimientos nuevos (`sp_resenas_listar_todas`, `sp_resenas_obtener_moderacion`, `sp_devoluciones_solicitar`, `_obtener_por_id`, `_listar_propias`, `_listar_todas`, `_resolver`) y `CREATE OR ALTER` de `sp_AprobarResena` / `sp_Resenas_DescartarSpam` para que avisen cuando la acción ya se aplicó y quede rastro en `dbo.audit_log`. |

> **Numeración continua.** Las correcciones que antes vivían en
> `V2__schema_extensions.sql` y `V9__fix_clientes_actualizar_y_devoluciones.sql`
> se fusionaron dentro de los archivos que les correspondían (`V1` y `V3`) y
> el resto se renumeró para no dejar huecos: la serie vigente es `V1…V8`.
>
> **V8 es aditiva.** A partir de esa versión las correcciones del esquema se
> aplican **en una migración nueva**; los archivos `V1…V7` ya están aplicados
> en producción y no se editan.

> **Por qué V7 va fuera de la transacción de Flyway.** Las fases negativas de
> las pruebas provoke un error en procedimientos que usan `SET XACT_ABORT ON`;
> en T-SQL ese error *dooms* la transacción completa y el `ROLLBACK` interno
> del procedimiento revierte **toda** la pila de transacciones. Si Flyway
> tuviera abierta la suya, también se perderían las tablas temporales de
> trabajo del script (`Invalid object name '#tmp_resultados'`). Con
> `executeInTransaction=false` cada fase positiva abre y revierte su propia
> transacción, que es exactamente la semántica deseada.

Fuera de Flyway (scripts manuales de verificación):

| Archivo | Uso |
|---|---|
| `database/sql/tests/sesion_1_concurrencia.sql` | Sesión 1 de la prueba de concurrencia (prepara el escenario y bloquea el stock). |
| `database/sql/tests/sesion_2_concurrencia.sql` | Sesión 2 (compra simultánea del mismo stock). |
| `database/sql/tests/verificar_privilegios_rol.sql` | Comprueba que el rol de aplicación solo puede ejecutar procedimientos. |

Todos los scripts usan `CREATE OR ALTER`, separadores `GO` y son **idempotentes**
en cuanto a estructura (las migraciones de objetos —`V3` procedimientos, `V4`
vistas, `V5` triggers y `V6` reportes— se pueden volver a aplicar sin efectos
adversos; el esquema de `V1` y la semilla de `V2` se crean una sola vez).

---

## 3. Reglas de negocio que viven en la base

| Regla | Dónde | Detalle |
|---|---|---|
| Anti-sobreventa | `sp_pedidos_confirmar`, `sp_inventario_registrar_movimiento` | Bloqueo explícito `UPDLOCK, HOLDLOCK` sobre `dbo.stock`, tomado **siempre en orden ascendente por `product_id`** para evitar deadlocks. Si no hay existencias → `50001`. |
| Bodega de venta | `sp_pedidos_confirmar` | La bodega activa de menor `id` (en la semilla: `Bodega Central`, id 1). Todo el stock semilla vive ahí. |
| Checkout atómico | `sp_pedidos_confirmar` | Encabezado + detalle + pago + envío + descuento de existencias + auditoría, todo en una sola transacción. |
| Cancelación | `sp_pedidos_cancelar` | Reintegra el stock **una sola vez** (busca el movimiento `add/return` del pedido), marca el pedido `cancelled`, el pago `refunded` y el envío `failed`. Segunda cancelación → `50005`. Pedido enviado → `50004`. |
| Transiciones de estado | `sp_pedidos_cambiar_estado` | Validadas contra `dbo.order_status_transitions`. Transición no permitida → `50003`. Estados: `pending`, `confirmed`, `processing`, `shipped`, `delivered`, `completed`, `cancelled`, `refunded`. Al pasar a `refunded` **reintegra el stock una sola vez** (movimiento `add`/`return` en `audit_inventory`), marca el pago `refunded` y el envío `returned`. |
| Descuentos | `sp_carrito_obtener`, `sp_pedidos_confirmar` | Por línea se aplica el **mayor** entre el descuento del producto y la promoción vigente de su categoría (no se acumulan). El cupón se aplica solo sobre las líneas **sin** promoción de categoría. El envío se suma al final. |
| Reseñas | `sp_resenas_crear` | Solo quien compró el producto (pedido no cancelado/reembolsado) puede reseñar → `50020`. Un cliente no puede reseñar dos veces el mismo producto → `50019`. |
| Moderación de reseñas | `sp_AprobarResena`, `sp_Resenas_DescartarSpam` (V8) | El estado se deriva de `reviews.is_active`: `1` → `aprobada`, `0` → `descartada`. Aplicar dos veces la misma acción → `50032` / `50033`. Cada moderación deja un renglón en `dbo.audit_log` (entidad `reviews`, campo `is_active`). |
| Devoluciones | `sp_devoluciones_solicitar` (V8) | Solo el dueño del pedido puede solicitarla y solo si el pedido está `delivered` o `completed` → `50034`. Cada línea debe corresponder al pedido → `50035`; la cantidad no puede superar lo comprado ni lo ya devuelto → `50036`. |
| Reintegro por devolución | `sp_devoluciones_resolver` (V8) | Resolver como `aprobada` o `completada` reintegral al inventario **solo las líneas devueltas**, **una sola vez** (patrón `NOT EXISTS` sobre `dbo.audit_inventory`, `action='add'`, `reason='return'`). `rechazada` no mueve existencias. Resolver dos veces → `50037`. La resolución **no** cambia el estado del pedido: el reembolso económico sigue en `PUT /pedidos/{id}/estado` con `refunded`. |
| Preventas | `sp_preventas_*` | Solo productos con `estado_lanzamiento <> 'lanzado'` → `50029`. `UNIQUE(user_id, product_id)` → `50008`. Estados: `pendiente`, `notificado`, `cancelado`. Canal preferido: `correo`, `telefono`, `ambos` → `50030`. |
| Auditoría | Triggers de V5 | Un renglón en `dbo.audit_log` por fila modificada (trigger multi-fila con `inserted JOIN deleted`). |
| Borrado lógico | `trg_address_delete_logico` | `DELETE` sobre `dbo.address` se traduce en `is_active = 0`. |
| Borrado físico prohibido | `trg_order_preventir_delete` | `DELETE` sobre `dbo.[order]` falla con `50028`. |

---

## 4. Catálogo de errores (`dbo.error_catalog`)

| Código | Código de negocio | Módulo | Mensaje base |
|---|---|---|---|
| 50001 | `STOCK_INSUFICIENTE` | inventario | No hay existencias suficientes para completar la operación. |
| 50002 | `STOCK_NEGATIVO` | inventario | La operación dejaría la existencia en negativo. |
| 50003 | `TRANSICION_INVALIDA` | pedidos | La transición de estado solicitada no está permitida. |
| 50004 | `CANCELACION_INVALIDA` | pedidos | El pedido no se puede cancelar en su estado actual. |
| 50005 | `CANCELACION_YA_APLICADA` | pedidos | El pedido ya fue cancelado y las existencias ya fueron reintegradas. |
| 50006 | `PARAMETRO_INVALIDO` | general | Uno o más parámetros tienen un valor inválido. |
| 50007 | `NO_ENCONTRADO` | general | El registro solicitado no existe. |
| 50008 | `DUPLICADO` | general | Ya existe un registro con esos valores únicos. |
| 50009 | `CARRITO_VACIO` | carrito | El carrito no tiene líneas para procesar. |
| 50010 | `PRODUCTO_INACTIVO` | productos | El producto no está disponible en el catálogo. |
| 50011 | `DIRECCION_INVALIDA` | direcciones | La dirección no existe o no pertenece al usuario. |
| 50012 | `METODO_PAGO_INVALIDO` | pedidos | El método de pago no está permitido. |
| 50013 | `CUPON_INVALIDO` | carrito | El cupón no existe o no está activo. |
| 50014 | `CUPON_VENCIDO` | carrito | El cupón está vencido. |
| 50015 | `PROMOCION_INVALIDA` | promociones | La promoción tiene un período o descuento inválido. |
| 50016 | `RANGO_FECHA_INVALIDO` | general | El rango de fechas es inválido. |
| 50017 | `USUARIO_NO_ENCONTRADO` | usuarios | El usuario no existe. |
| 50018 | `USUARIO_INACTIVO` | usuarios | El usuario está inactivo. |
| 50019 | `RESENA_DUPLICADA` | reseñas | El cliente ya publicó una reseña para ese producto. |
| 50020 | `RESENA_SIN_COMPRA` | reseñas | Solo los clientes que compraron el producto pueden reseñarlo. |
| 50021 | `MOVIMIENTO_INVALIDO` | inventario | El tipo o el motivo del movimiento no son válidos. |
| 50022 | `EXISTENCIA_NEGATIVA` | inventario | La existencia no puede quedar en negativo. |
| 50023 | `ENVIO_SIN_ZONA` | envios | No existe una zona de envío para el destino indicado. |
| 50024 | `ORDEN_ESTADO_INVALIDO` | pedidos | El valor de ordenamiento solicitado no es válido. |
| 50025 | `CARRITO_CANTIDAD_INVALIDA` | carrito | La cantidad debe ser un entero entre 1 y 999. |
| 50026 | `STOCK_SIN_REGISTRO` | inventario | El producto no tiene registro de existencias en esa bodega. |
| 50027 | `USUARIO_NO_AUTORIZADO` | general | El usuario no tiene permisos para realizar la operación. |
| 50028 | `DELETE_FISICO_PROHIBIDO` | general | El borrado físico está prohibido: use la desactivación lógica. |
| 50029 | `PRODUCTO_NO_LANZADO` | preventa | El producto ya está en el mercado o no admite preventas. |
| 50030 | `CONTACTO_INVALIDO` | preventa | El medio de contacto seleccionado no es válido. |
| 50031 | `CAMPOS_OBLIGATORIOS` | general | Faltan campos obligatorios para completar la operación. |
| 50032 | `RESENA_YA_APROBADA` | reseñas | La reseña ya está aprobada. |
| 50033 | `RESENA_YA_DESCARTADA` | reseñas | La reseña ya fue descartada. |
| 50034 | `DEVOLUCION_PEDIDO_INVALIDO` | devoluciones | El pedido no admite devoluciones en su estado actual. |
| 50035 | `DEVOLUCION_LINEA_INVALIDA` | devoluciones | Una línea de la devolución no corresponde al pedido. |
| 50036 | `DEVOLUCION_CANTIDAD_EXCEDIDA` | devoluciones | La cantidad supera lo comprado o lo ya devuelto. |
| 50037 | `DEVOLUCION_YA_RESUELTA` | devoluciones | La devolución ya fue resuelta. |
| 50038 | `DEVOLUCION_ESTADO_INVALIDO` | devoluciones | El estado de la devolución no es válido. |

---

## 5. Contrato por módulo

Las columnas devueltas son las del **primer conjunto de resultados** del
procedimiento. Los procedimientos que solo escriben no devuelven filas; su
resultado viaja por el parámetro `OUTPUT`.

### 5.1 Usuarios (`usuario_repo.py`)

| Procedimiento | Parámetros | Devuelve |
|---|---|---|
| `sp_usuarios_registrar` | `@username`, `@first_name`, `@last_name`, `@email`, `@phone_number=NULL`, `@password_hash`, `@role='client'`, `@usuario_id OUTPUT` | — |
| `sp_usuarios_obtener_por_email` | `@email` | `id, username, first_name, last_name, email, phone_number, password_hash, avatar_url, role, is_active, joined_at, last_login` |
| `sp_usuarios_obtener_por_id` | `@usuario_id` | `id, username, first_name, last_name, email, phone_number, avatar_url, role, is_active, joined_at, last_login, last_password_change` |
| `sp_usuarios_actualizar` | `@usuario_id`, `@first_name=NULL`, `@last_name=NULL`, `@email=NULL`, `@phone_number=NULL`, `@avatar_url=NULL` | — |
| `sp_usuarios_cambiar_password` | `@usuario_id`, `@password_hash` | — |
| `sp_usuarios_cambiar_rol` | `@usuario_id`, `@role` | — |
| `sp_usuarios_activar_desactivar` | `@usuario_id`, `@is_active`, `@motivo=NULL` | — |
| `sp_usuarios_registrar_ultimo_acceso` | `@usuario_id` | — |
| `sp_usuarios_listar` | `@busqueda=NULL`, `@role=NULL`, `@is_active=NULL`, `@offset=0`, `@limit=50` | `id, username, first_name, last_name, email, phone_number, avatar_url, role, is_active, joined_at, last_login` |
| `sp_usuarios_roles` | — | `role` |

`sp_ValidarCredencialesUsuario` (alias de autenticación) recibe `@email` y
`@password_hash=NULL` y devuelve `usuario_id, role, is_active, password_hash`.
Con `@password_hash` incorrecto responde `50007`.

### 5.2 Clientes (`cliente_repo.py`)

| Procedimiento | Parámetros | Devuelve |
|---|---|---|
| `sp_clientes_listar` | `@busqueda=NULL`, `@is_active=NULL`, `@offset=0`, `@limit=50` | `cliente_id, id, username, first_name, last_name, email, phone_number, is_active, joined_at, last_login, total_pedidos, total_comprado` |
| `sp_clientes_obtener_por_id` | `@cliente_id` | `cliente_id, id, username, first_name, last_name, email, phone_number, is_active, joined_at, last_login, total_pedidos, total_comprado` |
| `sp_clientes_actualizar` | `@cliente_id`, `@first_name=NULL`, `@last_name=NULL`, `@phone_number=NULL` | — |
| `sp_clientes_activar_desactivar` | `@cliente_id`, `@is_active`, `@motivo=NULL` | — |

### 5.3 Marcas (`marca_repo.py`) y categorías (`categoria_repo.py`)

| Procedimiento | Parámetros | Devuelve |
|---|---|---|
| `sp_marcas_crear` | `@name`, `@slug`, `@web_url=NULL`, `@logo_url=NULL`, `@description=NULL`, `@marca_id OUTPUT` | — |
| `sp_marcas_listar` | `@busqueda=NULL`, `@is_active=NULL`, `@offset=0`, `@limit=50` | `id, name, slug, web_url, logo_url, description, is_active, created_at, updated_at` |
| `sp_marcas_obtener_por_id` | `@marca_id` | `id, name, slug, web_url, logo_url, description, is_active, created_at, updated_at` |
| `sp_marcas_actualizar` | `@marca_id`, `@name=NULL`, `@slug=NULL`, `@web_url=NULL`, `@logo_url=NULL`, `@description=NULL` | — |
| `sp_marcas_activar_desactivar` | `@marca_id`, `@is_active` | — |
| `sp_categorias_crear` | `@name`, `@categoria_id OUTPUT` | — |
| `sp_categorias_listar` | `@busqueda=NULL`, `@is_active=NULL`, `@offset=0`, `@limit=50` | `id, name, is_active, created_at, updated_at` |
| `sp_categorias_obtener_por_id` | `@categoria_id` | `id, name, is_active, created_at, updated_at` |
| `sp_categorias_actualizar` | `@categoria_id`, `@name=NULL` | — |
| `sp_categorias_activar_desactivar` | `@categoria_id`, `@is_active` | — |

### 5.4 Productos (`producto_repo.py`)

| Procedimiento | Parámetros | Devuelve |
|---|---|---|
| `sp_productos_crear` | `@gtin`, `@name`, `@price`, `@discount=0`, `@brand`, `@description=NULL`, `@category_ids=NULL` (CSV), `@is_expansion=0`, `@base_game_id=NULL`, `@is_preorder=0`, `@release_date=NULL`, `@image_urls=NULL` (CSV), `@producto_id OUTPUT` | — |
| `sp_productos_listar` | `@busqueda=NULL`, `@marca_id=NULL`, `@categoria_id=NULL`, `@precio_min=NULL`, `@precio_max=NULL`, `@is_active=NULL`, `@orden='nombre_asc'`, `@offset=0`, `@limit=50` | `id, gtin, name, price, discount, description, brand, brand_name, category_ids, category_names, image_urls, is_active, is_expansion, base_game_id, is_preorder, release_date, stock_total, calificacion_promedio, resenas_count, created_at, updated_at` |
| `sp_productos_catalogo` | `@busqueda=NULL`, `@marca_id=NULL`, `@categoria_id=NULL`, `@precio_min=NULL`, `@precio_max=NULL`, `@orden='nombre_asc'`, `@offset=0`, `@limit=50` | idem `sp_productos_listar` |
| `sp_productos_destacados` | `@cantidad=8` | idem `sp_productos_listar` |
| `sp_productos_ofertas_vigentes` | `@cantidad=8` | idem `sp_productos_listar` |
| `sp_productos_obtener_detalle` | `@producto_id` | `id, gtin, name, price, discount, description, brand, brand_name, category_ids, category_names, image_urls, is_active, is_expansion, base_game_id, is_preorder, release_date, cost, is_featured, estado_lanzamiento, stock_total, disponibilidad, calificacion_promedio, resenas_count, created_at, updated_at` |
| `sp_productos_actualizar` | `@producto_id`, `@gtin=NULL`, `@name=NULL`, `@price=NULL`, `@discount=NULL`, `@description=NULL`, `@brand=NULL`, `@is_expansion=NULL`, `@base_game_id=NULL`, `@is_preorder=NULL`, `@release_date=NULL`, `@usuario_id=NULL` | — |
| `sp_productos_activar_desactivar` | `@producto_id`, `@is_active` | — |
| `sp_productos_agregar_categoria` | `@producto_id`, `@categoria_id` | — |
| `sp_productos_quitar_categoria` | `@producto_id`, `@categoria_id` | — |
| `sp_productos_agregar_imagen` | `@producto_id`, `@image_url`, `@number_image` | — |

`@orden` admite: `nombre_asc`, `nombre_desc`, `precio_asc`, `precio_desc`,
`recientes`, `valoracion_desc`; cualquier otro valor → `50024`.

### 5.5 Direcciones (`direccion_repo.py`)

| Procedimiento | Parámetros | Devuelve |
|---|---|---|
| `sp_direcciones_crear` | `@usuario_id`, `@province`, `@city`, `@zip_code`, `@line_1`, `@line_2=NULL`, `@latitude`, `@longitude`, `@direccion_id OUTPUT` | — |
| `sp_direcciones_listar` | `@usuario_id` | `id, user_id, province, city, zip_code, line_1, line_2, latitude, longitude, created_at, updated_at` |
| `sp_direcciones_obtener_por_id` | `@direccion_id`, `@usuario_id=NULL` | idem `sp_direcciones_listar` |
| `sp_direcciones_actualizar` | `@direccion_id`, `@usuario_id`, `@province=NULL`, `@city=NULL`, `@zip_code=NULL`, `@line_1=NULL`, `@line_2=NULL`, `@latitude=NULL`, `@longitude=NULL` | — |
| `sp_direcciones_eliminar` | `@direccion_id`, `@usuario_id=NULL` | — (desactivación lógica) |

### 5.6 Carrito (`carrito_repo.py`)

| Procedimiento | Parámetros | Devuelve |
|---|---|---|
| `sp_carrito_obtener` | `@usuario_id` | `id, user_id, coupon_code, valid_until, items (JSON), subtotal, discount_amount, shipping_cost, total, numero_lineas` |
| `sp_carrito_agregar` | `@usuario_id`, `@producto_id`, `@cantidad`, `@carrito_id OUTPUT` | — |
| `sp_carrito_cambiar_cantidad` | `@usuario_id`, `@producto_id`, `@cantidad` | — |
| `sp_carrito_eliminar_linea` | `@usuario_id`, `@producto_id` | — |
| `sp_carrito_vaciar` | `@usuario_id` | — |
| `sp_carrito_aplicar_cupon` | `@usuario_id`, `@codigo` | — |
| `sp_carrito_quitar_cupon` | `@usuario_id` | — |

`items` es un arreglo JSON con `product_id`, `product_name`, `quantity`,
`unit_price_at_add`, `current_price` y `subtotal` (subtotal de la línea ya
descontado).

### 5.7 Pedidos (`pedido_repo.py`)

| Procedimiento | Parámetros | Devuelve |
|---|---|---|
| `sp_pedidos_confirmar` | `@usuario_id`, `@direccion_id`, `@metodo_pago`, `@referencia`, `@codigo_cupon=NULL`, `@pedido_id OUTPUT` | — |
| `sp_pedidos_cambiar_estado` | `@pedido_id`, `@estado`, `@usuario_id` | — |
| `sp_pedidos_cancelar` | `@pedido_id`, `@usuario_id`, `@motivo=NULL` | — |
| `sp_pedidos_historial_cliente` | `@usuario_id`, `@estado=NULL`, `@desde=NULL`, `@hasta=NULL`, `@offset=0`, `@limit=50` | `id, user_id, status, total_price, discount, subtotal, discount_amount, shipping_cost, created_at, updated_at, numero_lineas` |
| `sp_pedidos_listar_todos` | `@estado=NULL`, `@cliente_id=NULL`, `@desde=NULL`, `@hasta=NULL`, `@offset=0`, `@limit=100` | `id, user_id, cliente_nombre, status, total_price, discount, subtotal, discount_amount, shipping_cost, created_at, updated_at, numero_lineas` |
| `sp_pedidos_obtener_detalle` | `@pedido_id`, `@usuario_id=NULL` | `id, user_id, status, total_price, discount, subtotal, discount_amount, shipping_cost, created_at, updated_at, details (JSON), shipping (JSON), payment (JSON), status_history (JSON)` |

`@metodo_pago` admite `credit_card`, `paypal`, `bank_transfer`,
`cash_on_delivery`; cualquier otro → `50012`. `payment.reference` es único:
repetirlo → `50008`.

### 5.8 Inventario (`inventario_repo.py`)

| Procedimiento | Parámetros | Devuelve |
|---|---|---|
| `sp_inventario_registrar_movimiento` | `@producto_id`, `@bodega_id`, `@cantidad`, `@accion`, `@motivo`, `@usuario_id=NULL`, `@movimiento_id OUTPUT` | — |
| `sp_inventario_listar_stock` | `@busqueda=NULL`, `@producto_id=NULL`, `@bodega_id=NULL`, `@offset=0`, `@limit=50` | `id, warehouse_id, warehouse_name, product_id, product_name, quantity, min_stock` |
| `sp_inventario_obtener_stock` | `@producto_id`, `@bodega_id=NULL` | idem `sp_inventario_listar_stock` |
| `sp_inventario_productos_bajo_minimo` | `@bodega_id=NULL` | `product_id, product_name, warehouse_id, warehouse_name, current_quantity, min_stock, missing_units, suggested_restock` |
| `sp_inventario_listar_movimientos` | `@producto_id=NULL`, `@bodega_id=NULL`, `@desde=NULL`, `@hasta=NULL`, `@offset=0`, `@limit=50` | `id, warehouse_id, product_id, product_name, action, reason, old_quantity, new_quantity, changed_by, created_at` |
| `sp_inventario_listar_bodegas` | — | `id, name, location` |

`@accion` ∈ `add`, `remove`, `update` (en `update`, `@cantidad` es la
existencia **absoluta** nueva). `@motivo` ∈ `restock`, `sale`, `return`,
`damage`, `theft`, `other`.

### 5.9 Reseñas (`resena_repo.py`)

| Procedimiento | Parámetros | Devuelve |
|---|---|---|
| `sp_resenas_crear` | `@producto_id`, `@usuario_id`, `@puntaje`, `@comentario=NULL`, `@resena_id OUTPUT` | — |
| `sp_resenas_listar_por_producto` | `@producto_id` | `id, product_id, user_id, user_name, score, content, created_at, updated_at` |
| `sp_resenas_listar_por_usuario` | `@usuario_id` | idem `sp_resenas_listar_por_producto` |
| `sp_resenas_obtener_por_id` | `@resena_id`, `@usuario_id=NULL` | idem `sp_resenas_listar_por_producto` |
| `sp_resenas_actualizar` | `@resena_id`, `@usuario_id`, `@puntaje=NULL`, `@comentario=NULL` | — |
| `sp_resenas_eliminar` | `@resena_id`, `@usuario_id=NULL` | — (borrado lógico) |
| `sp_resenas_listar_todas` *(V8)* | `@estado=NULL`, `@puntaje=NULL`, `@producto_id=NULL`, `@offset=0`, `@limit=50` | `id, product_id, product_name, user_id, user_name, score, content, status, is_active, created_at, updated_at` |
| `sp_resenas_obtener_moderacion` *(V8)* | `@resena_id` | idem `sp_resenas_listar_todas` (incluye las descartadas) |
| `sp_AprobarResena` *(redefinido en V8)* | `@resena_id`, `@usuario_id` | — (reactiva: `is_active = 1`) |
| `sp_Resenas_DescartarSpam` *(redefinido en V8)* | `@resena_id`, `@usuario_id` | — (desactiva: `is_active = 0`) |

`@estado` ∈ `aprobada`, `descartada`; `@puntaje` ∈ 1…5. Un valor fuera de rango
→ `50006`. Moderar dos veces la misma acción → `50032` / `50033`.

### 5.10 Promociones y cupones (`promocion_repo.py`)

| Procedimiento | Parámetros | Devuelve |
|---|---|---|
| `sp_promociones_crear` | `@categoria_id`, `@nombre`, `@descripcion=NULL`, `@descuento`, `@fecha_inicio`, `@fecha_fin`, `@promocion_id OUTPUT` | — |
| `sp_promociones_listar` | `@solo_vigentes=0`, `@categoria_id=NULL`, `@offset=0`, `@limit=50` | `id, category_id, category_name, name, description, discount, start_date, end_date, is_active, created_at, updated_at` |
| `sp_promociones_obtener_por_id` | `@promocion_id` | idem `sp_promociones_listar` |
| `sp_promociones_actualizar` | `@promocion_id`, `@categoria_id=NULL`, `@nombre=NULL`, `@descripcion=NULL`, `@descuento=NULL`, `@fecha_inicio=NULL`, `@fecha_fin=NULL` | — |
| `sp_promociones_desactivar` | `@promocion_id` | — |
| `sp_cupones_crear` | `@codigo`, `@descuento`, `@vigente_hasta`, `@cupon_id OUTPUT` | — |
| `sp_cupones_listar` | `@solo_vigentes=0` | `id, code, discount, valid_until, created_at, updated_at` |

### 5.11 Preventas

| Procedimiento | Parámetros | Devuelve |
|---|---|---|
| `sp_preventas_suscribir` | `@usuario_id`, `@producto_id`, `@canal_preferido='correo'`, `@correo=NULL`, `@telefono=NULL`, `@suscripcion_id OUTPUT` | — |
| `sp_preventas_listar_por_usuario` | `@usuario_id` | `id, user_id, product_id, producto_nombre, estado_lanzamiento, canal_preferido, correo, telefono, estado, fecha_registro, fecha_notificacion` |
| `sp_preventas_listar_por_producto` | `@producto_id` | `id, user_id, usuario_nombre, email, product_id, producto_nombre, canal_preferido, correo, telefono, estado, fecha_registro, fecha_notificacion` |
| `sp_preventas_pendientes` | `@producto_id=NULL`, `@offset=0`, `@limit=50` | `id, user_id, usuario_nombre, email, product_id, producto_nombre, canal_preferido, correo, telefono, estado, fecha_registro` |
| `sp_preventas_notificar` | `@suscripcion_id`, `@usuario_id=NULL` | — |
| `sp_preventas_cancelar` | `@suscripcion_id`, `@usuario_id=NULL` | — |

### 5.12 Envíos y auditoría

| Procedimiento | Parámetros | Devuelve |
|---|---|---|
| `sp_envios_calcular_costo` | `@provincia`, `@ciudad=NULL`, `@costo OUTPUT` | — |
| `sp_envios_zonas_listar` | — | `id, name, province, city, cost, is_active` |
| `sp_envios_actualizar_estado` | `@envio_id`, `@estado` | — |
| `sp_auditoria_registrar` | `@entidad`, `@entidad_id`, `@campo`, `@valor_anterior=NULL`, `@valor_nuevo=NULL`, `@usuario_id=NULL` | — |
| `sp_auditoria_listar` | `@entidad=NULL`, `@entidad_id=NULL`, `@desde=NULL`, `@hasta=NULL`, `@offset=0`, `@limit=100` | `id, entity_name, entity_id, field_name, old_value, new_value, changed_by, changed_at` |

### 5.13 Devoluciones *(V8)*

Dos tablas nuevas: `dbo.devolucion` (`id`, `pedido_id`, `usuario_id`, `motivo`,
`estado`, `fecha_solicitud`, `fecha_resolucion`, `resuelto_por`, `monto_total`)
y `dbo.devolucion_detalle` (`devolucion_id`, `producto_id`, `cantidad`,
`precio_unitario`, `monto`), con FK a `dbo.[order]`, `dbo.users` y
`dbo.products`, `CHECK` de estado (`solicitada`, `aprobada`, `rechazada`,
`completada`) y de cantidad positiva.

| Procedimiento | Parámetros | Devuelve |
|---|---|---|
| `sp_devoluciones_solicitar` | `@pedido_id`, `@usuario_id`, `@motivo`, `@detalle`, `@devolucion_id OUTPUT` | — |
| `sp_devoluciones_obtener_por_id` | `@devolucion_id`, `@usuario_id=NULL` | `id, order_id, user_id, user_name, reason, status, requested_at, resolved_at, resolved_by, total_amount, detail (JSON)` |
| `sp_devoluciones_listar_propias` | `@usuario_id`, `@estado=NULL`, `@offset=0`, `@limit=50` | idem `sp_devoluciones_obtener_por_id` |
| `sp_devoluciones_listar_todas` | `@estado=NULL`, `@pedido_id=NULL`, `@usuario_id=NULL`, `@desde=NULL`, `@hasta=NULL`, `@offset=0`, `@limit=50` | idem `sp_devoluciones_obtener_por_id` |
| `sp_devoluciones_resolver` | `@devolucion_id`, `@estado`, `@usuario_id` | — |

**Detalle de las líneas.** A la entrada `@detalle` es un CSV
`producto_id:cantidad` (p. ej. `14:1,21:2`) que el SP parsea con
`STRING_SPLIT(@detalle, ',', 1)`. A la salida la columna `detail` es un texto
JSON (`FOR JSON PATH`) que el backend materializa con
`materializar_devolucion` (`app/database/transformadores.py`) antes de
validarlo contra el schema.

`@estado` de las devoluciones: `solicitada`, `aprobada`, `rechazada`,
`completada`. En la resolución solo se aceptan `aprobada`, `rechazada` y
`completada` → `50038` si no.

---

## 6. Alias con el nombre del frontend

Envoltorios finos que delegan en los procedimientos canónicos, para que los
nombres citados por la interfaz existan en la base de datos.

| Alias | Delega en | Notas |
|---|---|---|
| `sp_GuardarEditorial` | `sp_marcas_crear` / `sp_marcas_actualizar` | `@resultado_marca_id OUTPUT`; sin `@marca_id` crea, con él actualiza. |
| `sp_EliminarEditorial` | `sp_marcas_activar_desactivar` | Borrado **lógico** (`is_active = 0`). |
| `sp_Admin_GuardarCategoria` | `sp_categorias_crear` / `sp_categorias_actualizar` | `@resultado_categoria_id OUTPUT`. |
| `sp_Admin_InsertarOActualizarProducto` | `sp_productos_crear` / `sp_productos_actualizar` | `@resultado_producto_id OUTPUT`. |
| `sp_Pedidos_ActualizarEstadoPedido` | `sp_pedidos_cambiar_estado` | |
| `sp_CancelarPedidoCliente` | `sp_pedidos_cancelar` | |
| `sp_RevertirReservaStock` | `sp_pedidos_cancelar` | |
| `sp_AgregarItemCarrito` | `sp_carrito_agregar` | |
| `sp_GestionarCarrito` | los 7 de carrito | `@operacion` ∈ `obtener`, `agregar`, `cambiar_cantidad`, `eliminar`, `vaciar`, `aplicar_cupon`, `quitar_cupon`; devuelve el carrito. |
| `sp_ConsultarCatalogoProductos` | `sp_productos_catalogo` | |
| `sp_CalcularCarritoDescuento` | `sp_carrito_obtener` | |
| `sp_RegistrarReservaPreventa` | `sp_preventas_suscribir` | |
| `sp_Promociones_CrearOModificar` | `sp_promociones_crear` / `sp_promociones_actualizar` | `@resultado_promocion_id OUTPUT`. |
| `sp_Inventario_RegistrarMovimiento` | `sp_inventario_registrar_movimiento` | |
| `sp_AprobarResena` | moderación de reseñas | `is_active = 1`; redefinido en V8: avisa `50032` si ya estaba aprobada y registra el cambio en `dbo.audit_log`. **Tiene endpoint**: `PUT /api/v1/resenas/admin/{id}/aprobar`. |
| `sp_Resenas_DescartarSpam` | moderación de reseñas | `is_active = 0` (borrado lógico); redefinido en V8: avisa `50033` si ya estaba descartada y registra el cambio en `dbo.audit_log`. **Tiene endpoint**: `PUT /api/v1/resenas/admin/{id}/descartar`. |
| `sp_ValidarCredencialesUsuario` | autenticación | Ver 5.1. |

> **No existe un alias `sp_Clientes_Actualizar`.** La base usa la collation
> `SQL_Latin1_General_CP1_CI_AS`, que **no distingue mayúsculas de minúsculas**:
> ese alias y el procedimiento canónico `sp_clientes_actualizar` serían *el
> mismo objeto*. El alias lo reemplazaba y su cuerpo (`EXEC
> dbo.sp_clientes_actualizar`) terminaba llamándose a sí mismo, provocando el
> error 217 y un `500` en `PUT /clientes/{id}`. Por eso se eliminó y el
> procedimiento canónico es el único que existe.

---

## 7. Reportes R1–R10 (`sp_reporte_*`)

Todos excluyen los pedidos `cancelled` y `refunded` y usan el importe
histórico congelado en `order_details.amount_total` (no el precio vigente).

| Código | Procedimiento | Parámetros | Devuelve |
|---|---|---|---|
| R1 | `sp_reporte_r1_top_clientes` | `@desde=NULL`, `@hasta=NULL` | `cliente_id, cliente_nombre, monto_comprado, cantidad_pedidos, productos_diferentes` (top 5) |
| R2 | `sp_reporte_r2_matriz_cliente_categoria` | `@desde=NULL`, `@hasta=NULL` | `cliente_id, cliente_nombre, categoria_id, categoria_nombre, total_comprado` |
| R3 | `sp_reporte_r3_ventas_mensuales_marca` | `@anio` | `anio, mes, marca_id, marca_nombre, total_vendido, cantidad_pedidos` (incluye meses sin ventas) |
| R4 | `sp_reporte_r4_evolucion_mensual` | `@anio` | `anio, mes, total_vendido, cantidad_pedidos, ticket_promedio` |
| R5 | `sp_reporte_r5_productos_mas_vendidos` | `@anio`, `@top_n=10` | `producto_id, producto_nombre, categoria_nombre, marca_nombre, unidades_vendidas, ingresos, tipo_ranking` (`unidades` / `ingresos`) |
| R6 | `sp_reporte_r6_inventario_critico` | `@bodega_id=NULL` | `product_id, producto_nombre, bodega_nombre, existencia_actual, minimo_stock, unidades_faltantes, estimacion_reposicion` |
| R7 | `sp_reporte_r7_rentabilidad` | `@anio`, `@categoria_id=NULL` | `product_id, producto_nombre, categoria_nombre, ingresos, costo_historico, utilidad_bruta, unidades_vendidas` |
| R8 | `sp_reporte_r8_clientes_sin_compras` | `@desde=NULL`, `@hasta=NULL` | `cliente_id, cliente_nombre, email, total_pedidos` |
| R9 | `sp_reporte_r9_comparacion_temporal` | `@anio` | `anio, mes, ventas, variacion_absoluta, variacion_porcentual` |
| R10 | `sp_reporte_r10_resumen_pedidos` | `@desde=NULL`, `@hasta=NULL`, `@estado=NULL`, `@cliente_id=NULL` | `pedido_id, cliente_id, cliente_nombre, estado, numero_lineas, total, fecha` |

`@anio` fuera de 2000–2100 y `@top_n` fuera de 1–100 → `50006`.

---

## 8. Vistas (V4)

| Vista | Contenido |
|---|---|
| `vw_catalogo_disponible` | Catálogo público con existencias, precio final y categorías. |
| `vw_existencias_bajas` | Productos por debajo del mínimo y reposición estimada. |
| `vw_resumen_comercial` | Un renglón por pedido (líneas, unidades y totales). |
| `vw_ventas_mensuales` | Ventas por mes, incluidos los meses sin ventas. |
| `vw_rentabilidad` | Ingresos, costo histórico y utilidad por producto. |
| `vw_productos_mas_vendidos` | Ranking por unidades y por ingresos (`RANK()`). |
| `vw_matriz_cliente_categoria` | Matriz cliente × categoría (`PIVOT`). |

## 9. Triggers (V5)

| Trigger | Tabla | Tipo | Efecto |
|---|---|---|---|
| `trg_products_auditoria_precio` | `dbo.products` | `AFTER UPDATE` | Un renglón en `audit_log` por producto cuyo `price` cambió. |
| `trg_order_auditoria_estado` | `dbo.[order]` | `AFTER UPDATE` | Un renglón en `audit_log` por pedido cuyo `status` cambió. |
| `trg_order_preventir_delete` | `dbo.[order]` | `INSTEAD OF DELETE` | Falla con `50028`: el borrado físico de pedidos está prohibido. |
| `trg_address_delete_logico` | `dbo.address` | `INSTEAD OF DELETE` | Convierte el borrado en `is_active = 0`. |

El actor del cambio se toma de `SESSION_CONTEXT`
(`ludikard_usuario_pedido`, `ludikard_usuario_producto`) y de `SUSER_SNAME()`.

---

## 10. Rol de aplicación (mínimo privilegio)

`dbo.LudikardAppRole` se crea en V3 y seinea así:

```sql
DENY SELECT, INSERT, UPDATE, DELETE, REFERENCES ON SCHEMA::dbo TO [LudikardAppRole];
GRANT EXECUTE ON OBJECT::dbo.<sp> TO [LudikardAppRole];   -- uno por procedimiento
```

- El rol **no** tiene acceso directo a tablas, vistas ni DDL.
- Los procedimientos son propiedad de `dbo`: el *ownership chaining* permite que
  el rol los ejecute sin permisos sobre las tablas subyacentes.
- El login real lo crea el administrador de la base; **no** hay credenciales en
  los scripts. `database/sql/tests/verificar_privilegios_rol.sql` comprueba los
  cuatro puntos con un login temporal de contraseña aleatoria.

---

## 11. Pruebas

### 11.1 `V7__tests.sql` (migración)

Diez casos con veredicto `PASS/FAIL`; la migración lanza `50099` si alguno falla.

| Caso | Qué comprueba |
|---|---|
| T01 | Registro de usuario, validación de credenciales y duplicado (`50008`). |
| T02 | Carrito: dos líneas, cupón vigente, cuadre de totales y regla del mayor descuento. |
| T03 | Cupón vencido (`50014`) y cupón inexistente (`50013`). |
| T04 | Checkout: pedido, pago, envío, descuento de stock y auditoría de inventario. |
| T05 | Cancelación: reintegro del stock y segunda cancelación (`50005`). |
| T06 | Anti-sobreventa: stock insuficiente (`50001`) sin alterar existencias. |
| T07 | Transición válida, transición inválida (`50003`) y auditoría del cambio. |
| T08 | Preventas: pendiente → notificado → cancelado, duplicado (`50008`) y canal inválido (`50030`). |
| T09 | Borrado lógico de dirección y borrado físico de pedido (`50028`). |
| T10 | Reseña con compra obligatoria (`50020`) y ejecución de los 10 reportes. |

Las fases positivas se ejecutan dentro de una transacción que se revierte; las
negativas, fuera de toda transacción (porque `XACT_ABORT ON` invalidaría la
transacción externa). La base queda como estaba.

### 11.2 Concurrencia (scripts manuales)

```bash
# Terminal 1
sqlcmd -S localhost -U sa -P <contraseña> -C -d LudikardDB -i database/sql/tests/sesion_1_concurrencia.sql
# Terminal 2 (mientras la 1 espera)
sqlcmd -S localhost -U sa -P <contraseña> -C -d LudikardDB -i database/sql/tests/sesion_2_concurrencia.sql
```

Escenario: el producto 10 queda con 4 unidades y las dos sesiones intentan
comprar 4. La sesión 1 bloquea la fila con `UPDLOCK, HOLDLOCK`; la sesión 2
gana el lock y la sesión 1 recibe `50001`. Resultado esperado:

```
[SESIÓN 2] PASS · Pedido 39 confirmado con el stock disponible.
[SESIÓN 1] PASS · La compra se rechazó con 50001 [STOCK_INSUFICIENTE].
[SESIÓN 1] PASS · Un solo pedido sobre el stock limitado y existencias nunca negativas.
```

La sesión 1 cancela el pedido ganador, restaura las existencias y borra los
carritos de prueba, de modo que el inventario queda como estaba.

---

## 12. Puntos que requieren un ajuste en el backend

Estos puntos no se pueden resolver desde la capa de datos (son cambios en
`backend/`, fuera del alcance de este trabajo):

1. ~~**Listas como texto.**~~ **Resuelto** en `app/database/transformadores.py`
   (`materializar_producto`, `materializar_carrito`, `materializar_pedido` y
   `materializar_devolucion`): el backend aplica `json.loads` / `split(',')`
   antes de validar contra Pydantic v2. La columna `detail` de las
   devoluciones (`FOR JSON PATH`) se materializa igual.
2. **Estados de pedido.** La base reconoce `shipped` y `delivered`; el enum
   `PedidoEstado` del backend debe incluirlos para no perder esos pedidos.
3. **Descuento del pedido.** `dbo.[order].discount` es el porcentaje del
   descuento (`NUMERIC(3,2)`), mientras `discount_amount` es el monto en
   colones; conviene no confundirlos al mapear.
4. **Precios de catálogo.** `price` es un entero en colones; el precio final
   con descuento se calcula en la base (`precio_final` en
   `vw_catalogo_disponible`).
