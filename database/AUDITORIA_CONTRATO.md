# Auditoría del contrato Backend ↔ Base de datos

**Proyecto:** Ludikard (e-commerce de juegos de mesa)
**Primera auditoría:** 2026-12-02 · **Estado tras las correcciones:** 2026-12-03
**Alcance:** backend FastAPI (`backend/app/`) ↔ SQL Server 2022 (`database/sql/migrations/V1…V7`).

> **Estado actual: contrato alineado.** La primera pasada (2026-12-02) detectó 49 diferencias en 82
> llamadas a procedimientos almacenados: 9 de columnas, 39 de traducción de errores y 1 de firma.
> Todas están corregidas y verificadas con la suite `backend/tests/` (**69 pruebas, todas en verde,
> 0 warnings**) ejecutada contra la base en ejecución dentro de Docker.

**Restricciones respetadas:** las correcciones de la base de datos se aplicaron **dentro de las
migraciones existentes**, no como parches aparte. La serie de migraciones quedó consolidada y con
numeración continua `V1…V7` (§8.1). La corrección principal se hizo en el backend, porque **la base de
datos es la fuente de verdad**.

---

## 1. Entorno y método de verificación

| Dato | Valor |
|---|---|
| Motor | SQL Server 2022 (`mcr.microsoft.com/mssql/server:2022-latest`), contenedor `LudikardDB` |
| Conexión de prueba | `127.0.0.1:1433` (en esta máquina `localhost` resuelve a IPv6 y falla) |
| Base | `LudikardDB` |
| Esquema | Flyway **V7 al día** (`Current version of schema [dbo]: 7`) |
| Collation | `SQL_Latin1_General_CP1_CI_AS` (**no distingue mayúsculas/minúsculas**) |
| Objetos | 110 procedimientos, 7 vistas, 4 triggers, 31 códigos en `dbo.error_catalog` |
| Backend | FastAPI 0.165 · Pydantic 2.14 · pyodbc 5.5 · Python 3.13 |

Método empleado, en tres capas:

1. **Estática (AST).** Un script recorrió `backend/app/routers/*.py` → `services/*.py` →
   `repositories/*.py` y extrajo automáticamente las **92 rutas HTTP**, los **88 procedimientos**
   invocados, sus parámetros de entrada, sus parámetros `OUTPUT` y el `response_model` de cada ruta.
2. **Catálogo de la BD.** `sys.procedures` + `sys.parameters` (firma real), `sys.dm_exec_describe_first_result_set_for_object`
   (columnas del primer resultado) y `sys.views`/`sys.columns` (vistas).
3. **Dinámica (runtime).** Se importó el código real del backend (`app.database.session.call_procedure`,
   los repositorios y los modelos Pydantic) y se ejecutaron **las 88 llamadas** con datos semilla
   (`usuarios`, `productos`, `pedidos`, `carritos`, `stock`, `reseñas`, `cupones`, `promociones`,
   `preventas`), capturando columnas, filas, valores `OUTPUT`, códigos de error SQL y el resultado de
   `model_validate` del esquema Pydantic correspondiente. Todo se revirtió con `ROLLBACK`
   (conteos finales idénticos a los iniciales: 21 usuarios, 32 pedidos, 50 productos, 0 carritos, etc.).

### 1.1 Leyenda de estados

| Estado | Significado |
|---|---|
| `OK` | El objeto existe, la firma coincide, las columnas satisfacen el `response_model` y los códigos que emite se traducen a un HTTP coherente. **Sin cambios respecto de la primera auditoría.** |
| `CORREGIDO` | La primera auditoría detectó una diferencia (columnas, parámetros o traducción de errores) y **ya está resuelta y verificada**. |
| `NO EXISTE` | El procedimiento que el backend invoca no está en la base de datos. |
| `PARÁMETROS DISTINTOS` | La firma real difiere de la que envía el backend (falta o sobra un parámetro). |
| `COLUMNAS DISTINTAS` | Lo que devuelve la BD no satisface el tipo o el nombre de columna que el backend espera (validación Pydantic fallida). |
| `ERRORES DISTINTOS` | El SP emite códigos que el backend no traduce, o emite un error de motor donde se esperaba un código de negocio. |
| `NUEVO` | Endpoint y procedimiento añadidos en la fase de corrección (no existían en la primera auditoría). |

> Los tres estados de problema (`NO EXISTE`, `PARÁMETROS DISTINTOS`, `COLUMNAS DISTINTAS`,
> `ERRORES DISTINTOS`) están **vacíos** en esta versión: no queda ninguna diferencia conocida.

### 1.2 Resumen numérico

| Métrica | 1ª auditoría (V8) | Estado actual (V7 consolidado) |
|---|---|---|
| Rutas HTTP de la API | 86 | **92** (91 bajo `/api/v1` + `GET /health_router/health`) |
| Llamadas a BD (`call_procedure`) | 82 | **88** |
| Procedimientos en la BD | 110 | 110 |
| Objetos de la BD con endpoint | 82 SP | **88 SP** |
| Objetos de la BD **sin** endpoint | 28 SP + 7 vistas + 4 triggers = **39** | **22 SP + 7 vistas + 4 triggers = 33** |
| Endpoints **sin** objeto de BD | 1 (`GET /health_router/health`, por diseño) | 1 (el mismo) |
| Llamadas con diferencias de estructura (parámetros/columnas) | 10 (9 de columnas + 1 de parámetros) | **0** |
| Códigos de negocio del catálogo sin traducción en el backend | 22 de 31 | **0 de 31** |
| Pruebas automatizadas | 0 | **69** (`backend/tests/`, todas en verde) |

---

## 2. Hallazgos: estado tras la corrección

| # | Severidad | Hallazgo | Dónde | Estado |
|---|---|---|---|---|
| **H1** | 🔴 Crítico | **Login y cambio de contraseña siempre fallaban (401).** El SP devuelve la columna `password_hash`; el servicio leía `usuario.get("password", "")`, así que `verify_password` recibía `""` y devolvía siempre `False`. | `usuario_service.py` | ✅ **CORREGIDO** — se lee `password_hash` (`:70`) y para el cambio de contraseña se resuelve el hash vía `sp_usuarios_obtener_por_email` (`:129-132`). El hash nunca sale de la API (se elimina de la respuesta en `:77`). Verificado en runtime: login con `Ludikard2026!` → **200**. |
| **H2** | 🔴 Crítico | **`sp_clientes_actualizar` estaba roto por recursión infinita.** El alias `sp_Clientes_Actualizar` *reemplazaba* al procedimiento canónico porque la collation `CI_AS` los considera el mismo objeto; el alias llamaba a `dbo.sp_clientes_actualizar`, es decir, a sí mismo → error 217 y `PUT /clientes/{id}` en 500. | `V3__procedures.sql:464` (procedimiento canónico) | ✅ **CORREGIDO** — la consolidación de migraciones (§8.1) elimina el alias que colisiona y deja el cuerpo canónico como único `sp_clientes_actualizar`. Verificado en runtime: `PUT /clientes/3` → **200**. |
| **H3** | 🔴 Crítico | **14 endpoints devolvían 500 por validación Pydantic (9 llamadas afectadas).** `category_ids`, `category_names`, `image_urls` (productos), `items` (carrito) y `details`, `shipping`, `payment`, `status_history` (pedidos) llegan como texto JSON y los esquemas esperan `list[...]` / modelos. | `producto_schema.py`, `carrito_schema.py`, `pedido_schema.py` | ✅ **CORREGIDO** — nuevo módulo `app/database/transformadores.py` con `lista_json`, `objeto_json` y materializadores por dominio, aplicados en `producto_repo` (5 métodos), `carrito_repo.obtener` y `pedido_repo.obtener_detalle`. Verificado en runtime: `GET /productos` → **200** con listas reales. |
| **H4** | 🟠 Alto | **22 de los 31 códigos de error de negocio caían en HTTP 500 genérico.** | `core/exceptions.py` | ✅ **CORREGIDO** — `core/exceptions.py` es ahora el **único lugar** de traducción SP→HTTP: tabla `ReglaError(numero, etiqueta, excepcion)` con los **31 códigos** de `dbo.error_catalog`, resueltos primero por número ODBC y luego por etiqueta `[CODIGO]`. Verificado: los 31 códigos de la BD tienen regla (0 sin traducir). |
| **H5** | 🟠 Alto | **Dos estados de pedido inalcanzables por API** (`shipped`, `delivered`). | `pedido_schema.py:29` | ✅ **CORREGIDO** — `PedidoEstado` acepta los 8 estados de `dbo.order_status_transitions`. Verificado en runtime: `PUT /pedidos/4/estado {"status":"shipped"}` → **200**. |
| **H6** | 🟠 Alto | **`sp_productos_actualizar` exige `@usuario_id` que el backend nunca enviaba** ⇒ `audit_log.changed_by` quedaba `NULL`. | `producto_repo.py` | ✅ **CORREGIDO** — el repositorio acepta `usuario_id`, el servicio lo propaga y el router lo obtiene del administrador autenticado (`routers/producto.py`). |
| **H7** | 🟡 Medio | **La función completa de preventas no tenía endpoint** (6 SP canónicos huérfanos). | `sp_preventas_*` | ✅ **CORREGIDO** — nuevo módulo `preventa` (repositorio, servicio, schemas, router) con 6 endpoints que reutilizan los SP existentes. **No hizo falta ninguna migración adicional.** |
| **H8** | 🟡 Medio | **No existía flujo de devoluciones post-entrega:** `refunded` no reintegraba el stock ni registraba movimiento de inventario. | `V3__procedures.sql:2452-2563` | ✅ **CORREGIDO** — `V3__procedures.sql` reescribe `sp_pedidos_cambiar_estado` para reintegrar existencias al pasar a `refunded`, con el patrón `@devoluciones` de `sp_pedidos_cancelar` y protección `NOT EXISTS` sobre `audit_inventory` (`action='add', reason='return'`). Verificado en runtime: el stock de Scrabble pasó de 58 a 61 y quedó el movimiento `add`/`return`; una segunda llamada **no** reintegra de nuevo. |
| **H9** | 🟡 Medio | **39 objetos de BD sin endpoint** (28 SP alias/administrativos, 7 vistas, 4 triggers). | §4 | 🟡 **PARCIAL** — baja de 39 a **33**: los 6 SP de preventas tienen endpoint y `sp_Clientes_Actualizar` desapareció (colisión resuelta al consolidar las migraciones, §8.1). Quedan 22 SP alias/administrativos, 7 vistas y 4 triggers: son código muerto **por diseño** (el frontend real consume la API REST, no esos alias). |
| **H10** | 🟡 Medio | **Los 12 repositorios seguían con el comentario obsoleto** «procedimientos almacenados pendientes de crear… que AÚN NO EXISTEN en la base de datos». | `backend/app/repositories/*.py` | ✅ **CORREGIDO** — los 12 cabeceros se reemplazaron por el contrato real (firma de cada SP). |
| **H11** | 🟡 Medio | **El frontend mostraba texto decorativo con nombres de SP inexistentes y con IVA**, en contradicción con la política de la BD. | `frontend/admin/html/*.html` | ✅ **CORREGIDO** — se retiraron `sp_CalcularImpuestos` y `sp_CalcularImpuestosCR` y todo el cálculo de IVA del simulador de promociones. |

---

## 3. Tabla por llamada a la base de datos

Formato de cada fila:

- **Backend** — archivo:línea y función del repositorio.
- **Objeto de BD** — procedimiento invocado.
- **Estado** — según la leyenda de §1.1.
- **Detalle** — diferencia concreta detectada en la 1ª auditoría y cómo quedó.
- **Errores** — cómo el SP reporta el error (`THROW`/`RAISERROR` + código) y a qué HTTP se traduce hoy.

> Nota: todos los SP se invocan con `EXEC dbo.<sp>` estático y parámetros posicionales (`?`) desde
> `backend/app/database/session.py::call_procedure`. Los `OUTPUT` se leen con el patrón
> `DECLARE @__out_0 … ; SELECT @__out_0 AS …`. Ese patrón funciona: **las 11 llamadas con `OUTPUT`
> devolvieron el valor correcto** en runtime (`usuario_id`, `categoria_id`, `marca_id`, `producto_id`,
> `direccion_id`, `carrito_id`, `pedido_id`, `movimiento_id`, `promocion_id`, `cupon_id`, `resena_id`),
> más `suscripcion_id` en preventas.

### 3.1 Usuarios — `backend/app/repositories/usuario_repo.py`

| # | Backend | Objeto de BD | Estado | Detalle | Errores (SP → backend) |
|---|---|---|---|---|---|
| U1 | `usuario_repo.py:30` `registrar` | `dbo.sp_usuarios_registrar` | `CORREGIDO` | `@username, @first_name, @last_name, @email, @phone_number, @password_hash, @role` + `@usuario_id OUTPUT` coinciden. El SP no devuelve filas; el repo lee el `OUTPUT` y luego llama a `obtener_por_id`. Sin diferencias de columnas. | `50006 [PARAMETRO_INVALIDO]` → **422** `ParametroInvalidoError` (antes 500). `50008 [DUPLICADO]` → **409**. Captura: `UsuarioService.registrar` envuelve la llamada en `translating_sql_errors()`. |
| U2 | `usuario_repo.py:59` `obtener_por_email` | `dbo.sp_usuarios_obtener_por_email` | `CORREGIDO` | `@email` coincide. Devuelve `id, username, first_name, last_name, email, phone_number, **password_hash**, avatar_url, role, is_active, joined_at, last_login, last_password_change`. **H1 corregido**: el servicio lee `usuario.get("password_hash", "")` (`usuario_service.py:70`) y elimina el hash de la respuesta antes de devolverla (`:77`). | El SP no emite `THROW`; con correo inexistente devuelve 0 filas y el servicio lanza `CredencialesInvalidasError` **401**. |
| U3 | `usuario_repo.py:66` `obtener_por_id` | `dbo.sp_usuarios_obtener_por_id` | `OK` | `@usuario_id` coincide. Columnas `id, username, first_name, last_name, email, phone_number, avatar_url, role, is_active, joined_at, last_login, last_password_change` → validan contra `UsuarioRespuesta` (**OK**). Contrasta con U2: **este SP no expone `password_hash`**. | Sin `THROW`. El servicio lo convierte en `NotFoundError` **404** si no hay fila. |
| U4 | `usuario_repo.py:98` `cambiar_password` | `dbo.sp_usuarios_cambiar_password` | `CORREGIDO` | `@usuario_id, @password_hash` coinciden; el SP no devuelve filas. **H1 corregido**: como `sp_usuarios_obtener_por_id` no expone el hash, el servicio obtiene primero la ficha del usuario, lee su correo y pide la fila con `sp_usuarios_obtener_por_email` (`usuario_service.py:120-132`) para verificar la contraseña actual. | `50006 [PARAMETRO_INVALIDO]` → **422**; `50017 [USUARIO_NO_ENCONTRADO]` → **404** (antes 500). Verificado: `POST /usuarios/perfil/password` con la clave correcta → **204**; con clave incorrecta → **401**. |
| U5 | `usuario_repo.py:73` `actualizar` | `dbo.sp_usuarios_actualizar` | `CORREGIDO` | `@usuario_id, @first_name, @last_name, @email, @phone_number, @avatar_url` coinciden; sin conjunto de resultados. | `50017 [USUARIO_NO_ENCONTRADO]` → **404** (antes 500). `50008 [DUPLICADO]` → **409**. |
| U6 | `usuario_repo.py:108` `cambiar_rol` | `dbo.sp_usuarios_cambiar_rol` | `CORREGIDO` | `@usuario_id, @role` coinciden; sin conjunto de resultados. El `role` se valida en Pydantic (`client|admin`) y también en el SP. | `50006` → **422**; `50017` → **404** (antes 500). |
| U7 | `usuario_repo.py:116` `activar_desactivar` | `dbo.sp_usuarios_activar_desactivar` | `CORREGIDO` | `@usuario_id, @is_active, @motivo` coinciden; sin conjunto de resultados. | `50017 [USUARIO_NO_ENCONTRADO]` → **404** (antes 500). |
| U8 | `usuario_repo.py:130` `registrar_ultimo_acceso` | `dbo.sp_usuarios_registrar_ultimo_acceso` | `OK` | `@usuario_id` coincide; sin conjunto de resultados. Llamada interna del login. | Sin `THROW`. |
| U9 | `usuario_repo.py:136` `listar` | `dbo.sp_usuarios_listar` | `CORREGIDO` | `@busqueda, @role, @is_active, @offset, @limit` coinciden. Columnas `id, username, first_name, last_name, email, phone_number, avatar_url, role, is_active, joined_at, last_login` → validan contra `UsuarioRespuesta` (**OK**). | `50006 [PARAMETRO_INVALIDO]` (`@limit` fuera de rango) → **422** (antes 500). |
| U10 | `usuario_repo.py:160` `roles_disponibles` | `dbo.sp_usuarios_roles` | `OK` | Sin parámetros; devuelve `role` (`admin`, `client`). El router no declara `response_model`. | Sin `THROW`. |

### 3.2 Clientes — `backend/app/repositories/cliente_repo.py`

| # | Backend | Objeto de BD | Estado | Detalle | Errores (SP → backend) |
|---|---|---|---|---|---|
| CL1 | `cliente_repo.py:24` `listar` | `dbo.sp_clientes_listar` | `CORREGIDO` | `@busqueda, @is_active, @offset, @limit` coinciden. Devuelve `cliente_id, **id**, username, first_name, last_name, email, phone_number, is_active, joined_at, last_login, total_pedidos, total_comprado`. `ClienteRespuesta` valida **OK** (el campo `id` duplica a `cliente_id`). | `50006 [PARAMETRO_INVALIDO]` → **422** (antes 500). |
| CL2 | `cliente_repo.py:46` `obtener_por_id` | `dbo.sp_clientes_obtener_por_id` | `OK` | `@cliente_id` coincide. Mismas columnas que CL1; `ClienteRespuesta` valida **OK**. | Sin `THROW`. |
| CL3 | `cliente_repo.py:55` `actualizar` | `dbo.sp_clientes_actualizar` | `CORREGIDO` | **H2 corregido al consolidar las migraciones (§8.1).** `@cliente_id, @first_name, @last_name, @phone_number` coinciden. `V3__procedures.sql` elimina el alias `sp_Clientes_Actualizar` (mismo `object_id` que el canónico bajo la collation `CI_AS`) y deja el cuerpo canónico: ya no hay recursión ni error 217. Verificado en runtime: `PUT /clientes/3` → **200**. | `50007 [NO_ENCONTRADO]` → **404**. Verificado: `PUT /clientes/999999` → **404**. |
| CL4 | `cliente_repo.py:76` `activar_desactivar` | `dbo.sp_clientes_activar_desactivar` | `OK` | `@cliente_id, @is_active, @motivo` coinciden; sin conjunto de resultados. | `50007 [NO_ENCONTRADO]` → `NotFoundError` **404**. |

### 3.3 Marcas — `backend/app/repositories/marca_repo.py`

| # | Backend | Objeto de BD | Estado | Detalle | Errores (SP → backend) |
|---|---|---|---|---|---|
| M1 | `marca_repo.py:25` `crear` | `dbo.sp_marcas_crear` | `CORREGIDO` | `@name, @slug, @web_url, @logo_url, @description` + `@marca_id OUTPUT` coinciden. Sin conjunto de resultados. | `50006 [PARAMETRO_INVALIDO]` (×2) → **422** (antes 500). `50008 [DUPLICADO]` (×2) → **409**. |
| M2 | `marca_repo.py:50` `listar` | `dbo.sp_marcas_listar` | `CORREGIDO` | `@busqueda, @is_active, @offset, @limit` coinciden. Columnas `id, name, slug, web_url, logo_url, description, is_active, created_at, updated_at` → `MarcaRespuesta` valida **OK**. | `50006 [PARAMETRO_INVALIDO]` → **422** (antes 500). |
| M3 | `marca_repo.py:72` `obtener_por_id` | `dbo.sp_marcas_obtener_por_id` | `OK` | `@marca_id` coincide. Columnas idénticas a M2; valida **OK**. | Sin `THROW`. |
| M4 | `marca_repo.py:81` `actualizar` | `dbo.sp_marcas_actualizar` | `CORREGIDO` | `@marca_id, @name, @slug, @web_url, @logo_url, @description` coinciden; sin conjunto de resultados. | `50007 [NO_ENCONTRADO]` → **404**. `50008 [DUPLICADO]` (×2) → **409**. |
| M5 | `marca_repo.py:106` `activar_desactivar` | `dbo.sp_marcas_activar_desactivar` | `OK` | `@marca_id, @is_active` coinciden; sin conjunto de resultados. | `50007 [NO_ENCONTRADO]` → **404**. |

### 3.4 Categorías — `backend/app/repositories/categoria_repo.py`

| # | Backend | Objeto de BD | Estado | Detalle | Errores (SP → backend) |
|---|---|---|---|---|---|
| C1 | `categoria_repo.py:25` `crear` | `dbo.sp_categorias_crear` | `CORREGIDO` | `@name` + `@categoria_id OUTPUT` coinciden. Sin conjunto de resultados. | `50006 [PARAMETRO_INVALIDO]` → **422** (antes 500). `50008 [DUPLICADO]` → **409**. |
| C2 | `categoria_repo.py:32` `listar` | `dbo.sp_categorias_listar` | `CORREGIDO` | `@busqueda, @is_active, @offset, @limit` coinciden. Columnas `id, name, is_active, created_at, updated_at` → `CategoriaRespuesta` valida **OK**. | `50006 [PARAMETRO_INVALIDO]` → **422** (antes 500). |
| C3 | `categoria_repo.py:54` `obtener_por_id` | `dbo.sp_categorias_obtener_por_id` | `OK` | `@categoria_id` coincide; mismas columnas que C2; valida **OK**. | `50007 [NO_ENCONTRADO]` → `NotFoundError` **404**. |
| C4 | `categoria_repo.py:63` `actualizar` | `dbo.sp_categorias_actualizar` | `CORREGIDO` | `@categoria_id, @name` coinciden; sin conjunto de resultados. | `50007 [NO_ENCONTRADO]` → **404**. `50008 [DUPLICADO]` → **409**. |
| C5 | `categoria_repo.py:73` `activar_desactivar` | `dbo.sp_categorias_activar_desactivar` | `OK` | `@categoria_id, @is_active` coinciden; sin conjunto de resultados. | `50007 [NO_ENCONTRADO]` → **404**. |

### 3.5 Productos — `backend/app/repositories/producto_repo.py`

| # | Backend | Objeto de BD | Estado | Detalle | Errores (SP → backend) |
|---|---|---|---|---|---|
| P1 | `producto_repo.py:82` `listar` | `dbo.sp_productos_listar` | `CORREGIDO` | Los 9 parámetros (`@busqueda, @marca_id, @categoria_id, @precio_min, @precio_max, @is_active, @orden, @offset, @limit`) coinciden. Columnas: `id, gtin, name, price, discount, description, brand, brand_name, **category_ids**, **category_names**, **image_urls**, is_active, is_expansion, base_game_id, is_preorder, release_date, stock_total, calificacion_promedio, resenas_count, created_at, updated_at`. **H3 corregido**: `materializar_producto` convierte los tres textos JSON (`'[8]'`, `'["Accesorios"]'`, `'["https://…"]'`) en listas reales antes de validar. | `50024 [ORDEN_ESTADO_INVALIDO]` → **422**; `50006 [PARAMETRO_INVALIDO]` → **422** (ambos antes 500). |
| P2 | `producto_repo.py:114` `buscar_catalogo` | `dbo.sp_productos_catalogo` | `CORREGIDO` | Los 8 parámetros coinciden; **mismas 21 columnas que P1**, materializadas igual ⇒ `GET /productos` → **200**. | `50024` → **422**; `50006` → **422**. |
| P3 | `producto_repo.py:144` `destacados` | `dbo.sp_productos_destacados` | `CORREGIDO` | `@cantidad` coincide; mismas 21 columnas que P1 ⇒ `GET /productos/destacados` → **200**. | `50006` → **422**. |
| P4 | `producto_repo.py:153` `ofertas_vigentes` | `dbo.sp_productos_ofertas_vigentes` | `CORREGIDO` | `@cantidad` coincide; mismas 21 columnas que P1 ⇒ `GET /productos/ofertas` → **200**. | `50006` → **422**. |
| P5 | `producto_repo.py:162` `obtener_detalle` | `dbo.sp_productos_obtener_detalle` | `CORREGIDO` | `@producto_id` coincide. Columnas = las 21 de P1 **+ `cost, is_featured, estado_lanzamiento, disponibilidad`** (25 en total), materializadas. `ProductoDetalle` declara además `resenas: list[ResenaRespuesta]`, que **el SP no devuelve** (el servicio lo rellena aparte con `resena_repo.listar_por_producto`). El schema se amplió con `cost`, `is_featured` y `estado_lanzamiento` para que las columnas reales se expongan. | Sin `THROW` (devuelve 0 filas si no existe); el servicio responde 404. |
| P6 | `producto_repo.py:43` `crear` | `dbo.sp_productos_crear` | `CORREGIDO` | Los 12 parámetros coinciden (`@category_ids` e `@image_urls` viajan como CSV `'1,2'`). `@producto_id OUTPUT` leído correctamente (runtime: `producto_id = 51`). Sin conjunto de resultados. | `50006 [PARAMETRO_INVALIDO]` (×5: precio ≤ 0, descuento fuera de 0..1, GTIN duplicado…) → **422** (antes 500). `50007 [NO_ENCONTRADO]` (×2) → **404**. `50008 [DUPLICADO]` → **409**. |
| P7 | `producto_repo.py:173` `actualizar` | `dbo.sp_productos_actualizar` | `CORREGIDO` | **H6 corregido**: el repositorio envía ahora los **12** parámetros, incluido `@usuario_id BIGINT = NULL`, que toma del administrador autenticado (`routers/producto.py` → `servicio.actualizar(..., usuario_id=…)` → `repo.actualizar`). Así `SESSION_CONTEXT('ludikard_usuario_producto')` queda poblado y el trigger `trg_products_auditoria_precio` registra el actor. Además `ProductoActualizar` **ya no acepta `category_ids`** (el SP no lo admite) y usa `extra="forbid"`: un campo no soportado se rechaza con 422 en lugar de descartarse en silencio. | `50007 [NO_ENCONTRADO]` (×3) → **404**. `50008 [DUPLICADO]` → **409**. `50006 [PARAMETRO_INVALIDO]` (×3) → **422** (antes 500). |
| P8 | `producto_repo.py:215` `activar_desactivar` | `dbo.sp_productos_activar_desactivar` | `OK` | `@producto_id, @is_active` coinciden; sin conjunto de resultados. | `50007 [NO_ENCONTRADO]` → `NotFoundError` **404**. |
| P9 | `producto_repo.py:225` `agregar_categoria` | `dbo.sp_productos_agregar_categoria` | `OK` | `@producto_id, @categoria_id` coinciden; sin conjunto de resultados. | `50007 [NO_ENCONTRADO]` (×2: producto o categoría) → **404**. |
| P10 | `producto_repo.py:235` `quitar_categoria` | `dbo.sp_productos_quitar_categoria` | `OK` | `@producto_id, @categoria_id` coinciden; sin conjunto de resultados. | `50007 [NO_ENCONTRUNDADO]` → **404**. |
| P11 | `producto_repo.py:245` `agregar_imagen` | `dbo.sp_productos_agregar_imagen` | `CORREGIDO` | `@producto_id, @image_url, @number_image` coinciden (`@number_image` es `smallint` en la BD y `int` en el schema: compatible). Sin conjunto de resultados. | `50007 [NO_ENCONTRADO]` → **404**. `50006 [PARAMETRO_INVALIDO]` (×2) → **422** (antes 500). `50008 [DUPLICADO]` → **409**. |

### 3.6 Direcciones — `backend/app/repositories/direccion_repo.py`

| # | Backend | Objeto de BD | Estado | Detalle | Errores (SP → backend) |
|---|---|---|---|---|---|
| D1 | `direccion_repo.py:26` `crear` | `dbo.sp_direcciones_crear` | `CORREGIDO` | Los 8 parámetros coinciden (`@latitude`/`@longitude` `decimal(9,6)` en la BD; el backend usa `Decimal` ⇒ coincide). `@direccion_id OUTPUT` leído correctamente (runtime: `direccion_id = 22`). | `50017 [USUARIO_NO_ENCONTRADO]` → **404** (antes 500). `50031 [CAMPOS_OBLIGATORIOS]` → **422** (antes 500). |
| D2 | `direccion_repo.py:57` `listar` | `dbo.sp_direcciones_listar` | `OK` | `@usuario_id` coincide. Columnas `id, user_id, province, city, zip_code, line_1, line_2, latitude, longitude, created_at, updated_at` → `DireccionRespuesta` valida **OK**. | Sin `THROW`. |
| D3 | `direccion_repo.py:66` `obtener_por_id` | `dbo.sp_direcciones_obtener_por_id` | `OK` | `@direccion_id, @usuario_id` coinciden; mismas columnas que D2; valida **OK**. | Sin `THROW`. |
| D4 | `direccion_repo.py:77` `actualizar` | `dbo.sp_direcciones_actualizar` | `CORREGIDO` | Los 9 parámetros coinciden; sin conjunto de resultados. | `50011 [DIRECCION_INVALIDA]` → **404** `DireccionInvalidaError` (antes 500). |
| D5 | `direccion_repo.py:108` `eliminar` | `dbo.sp_direcciones_eliminar` | `CORREGIDO` | `@direccion_id, @usuario_id` coinciden; sin conjunto de resultados. Es un **borrado lógico** (el trigger `trg_address_delete_logico` traduce el `DELETE` a `is_active = 0`). | `50007 [NO_ENCONTRADO]` → **404**. `50011 [DIRECCION_INVALIDA]` → **404** (antes 500). |

### 3.7 Carrito — `backend/app/repositories/carrito_repo.py`

| # | Backend | Objeto de BD | Estado | Detalle | Errores (SP → backend) |
|---|---|---|---|---|---|
| CA1 | `carrito_repo.py:31` `obtener` | `dbo.sp_carrito_obtener` | `CORREGIDO` | `@usuario_id` coincide. Columnas `id, user_id, coupon_code, valid_until, **items**, subtotal, discount_amount, shipping_cost, total, **numero_lineas**`. **H3 corregido**: `materializar_carrito` convierte `items` (JSON serializado) en `list[CarritoItemRespuesta]` antes de validar. `numero_lineas` es una columna extra no contemplada en el schema (Pydantic la ignora). | Sin `THROW`. |
| CA2 | `carrito_repo.py:42` `agregar` | `dbo.sp_carrito_agregar` | `CORREGIDO` | `@usuario_id, @producto_id, @cantidad` coinciden. `@carrito_id OUTPUT` leído correctamente (runtime: `carrito_id = 10005`). Sin conjunto de resultados. | `50025 [CARRITO_CANTIDAD_INVALIDA]` (×2) → **409** (antes 500). `50017 [USUARIO_NO_ENCONTRADO]` → **404** (antes 500). `50010 [PRODUCTO_INACTIVO]` → **409** (antes 500). |
| CA3 | `carrito_repo.py:58` `cambiar_cantidad` | `dbo.sp_carrito_cambiar_cantidad` | `CORREGIDO` | `@usuario_id, @producto_id, @cantidad` coinciden; sin conjunto de resultados. | `50025 [CARRITO_CANTIDAD_INVALIDA]` → **409** (antes 500). `50007 [NO_ENCONTRADO]` → **404**. |
| CA4 | `carrito_repo.py:72` `eliminar_linea` | `dbo.sp_carrito_eliminar_linea` | `OK` | `@usuario_id, @producto_id` coinciden; sin conjunto de resultados. | Sin `THROW`. |
| CA5 | `carrito_repo.py:82` `vaciar` | `dbo.sp_carrito_vaciar` | `OK` | `@usuario_id` coincide; sin conjunto de resultados. | Sin `THROW`. |
| CA6 | `carrito_repo.py:86` `aplicar_cupon` | `dbo.sp_carrito_aplicar_cupon` | `OK` | `@usuario_id, @codigo` coinciden; sin conjunto de resultados. | `50013 [CUPON_INVALIDO]` (×2) → `CouponInvalidoError` **400** (verificado en runtime con el código `NOEXISTE`). `50014 [CUPON_VENCIDO]` → **400**. |
| CA7 | `carrito_repo.py:94` `quitar_cupon` | `dbo.sp_carrito_quitar_cupon` | `OK` | `@usuario_id` coincide; sin conjunto de resultados. | Sin `THROW`. |

### 3.8 Pedidos — `backend/app/repositories/pedido_repo.py`

| # | Backend | Objeto de BD | Estado | Detalle | Errores (SP → backend) |
|---|---|---|---|---|---|
| PE1 | `pedido_repo.py:35` `confirmar` | `dbo.sp_pedidos_confirmar` | `CORREGIDO` | Los 5 parámetros coinciden (`@metodo_pago` acepta `credit_card|paypal|bank_transfer|cash_on_delivery`, idéntico al patrón del schema). `@pedido_id OUTPUT` leído correctamente (runtime: `pedido_id = 10033`). Sin conjunto de resultados. | 15 `THROW`: `50017`, `50011`, `50012`, `50006`(×2), `50008`, `50009`(×2), `50026`(×2), `50010`, `50001`, `50013`, `50014`, `50023`. **Los 15 están traducidos**: `50001`→409, `50008`→409, `50013`/`50014`→400, `50009`→409, `50010`→409, `50011`→404, `50012`→422, `50017`→404, `50023`→409, `50026`→409, `50006`→422 (antes 11 de ellos caían en **500 genérico**). |
| PE2 | `pedido_repo.py:60` `cambiar_estado` | `dbo.sp_pedidos_cambiar_estado` | `OK` | `@pedido_id, @estado, @usuario_id` coinciden; sin conjunto de resultados. **Contrato de estados**: la BD admite 8 estados y 10 transiciones (`pending→confirmed`, `confirmed→processing`, `processing→shipped`, `shipped→delivered`, `shipped→completed`, `delivered→refunded`, `completed→refunded`, `…→cancelled`) y el enum `PedidoEstado` **ya admite los 8** (H5 corregido). **H8 corregido en `V3__procedures.sql`**: la transición a `refunded` ahora reintegra el stock y deja el movimiento `add`/`return` en `audit_inventory`, con la misma protección de una sola vez que usa `sp_pedidos_cancelar`. | `50007 [NO_ENCONTRADO]` → `NotFoundError` **404**. `50003 [TRANSICION_INVALIDA]` (×3) → `TransicionInvalidaError` **409** (verificado en runtime: `completed → processing` ⇒ 409). |
| PE3 | `pedido_repo.py:70` `cancelar` | `dbo.sp_pedidos_cancelar` | `CORREGIDO` | `@pedido_id, @usuario_id, @motivo` coinciden; sin conjunto de resultados. El SP reintegra el stock **una sola vez** usando la tabla temporal `@devoluciones`. | `50007 [NO_ENCONTRADO]` → **404**. `50027 [USUARIO_NO_AUTORIZADO]` → **403** (antes 500). `50005 [CANCELACION_YA_APLICADA]` → **409**. `50004 [CANCELACION_INVALIDA]` → **409** (verificado: pedido ya enviado ⇒ 409). |
| PE4 | `pedido_repo.py:84` `historial_cliente` | `dbo.sp_pedidos_historial_cliente` | `CORREGIDO` | `@usuario_id, @estado, @desde, @hasta, @offset, @limit` coinciden. Columnas `id, user_id, status, total_price, discount, subtotal, discount_amount, shipping_cost, created_at, updated_at, numero_lineas` → `PedidoRespuesta` valida **OK** (`numero_lineas` es extra, se ignora). | `50006 [PARAMETRO_INVALIDO]` → **422** (antes 500). |
| PE5 | `pedido_repo.py:110` `listar_todos` | `dbo.sp_pedidos_listar_todos` | `CORREGIDO` | `@estado, @cliente_id, @desde, @hasta, @offset, @limit` coinciden. Columnas = las de PE4 **+ `cliente_nombre`** → `PedidoRespuesta` valida **OK**. | `50006 [PARAMETRO_INVALIDO]` → **422** (antes 500). |
| PE6 | `pedido_repo.py:136` `obtener_detalle` | `dbo.sp_pedidos_obtener_detalle` | `CORREGIDO` | `@pedido_id, @usuario_id` coinciden. Columnas `id, user_id, status, total_price, discount, subtotal, discount_amount, shipping_cost, created_at, updated_at, **details**, **shipping**, **payment**, **status_history**`. **H3 corregido**: `materializar_pedido` convierte las 4 columnas JSON (`details` con `FOR JSON PATH`; `shipping`/`payment` con `FOR JSON PATH WITHOUT_ARRAY_WRAPPER`, pueden ser `NULL`; `status_history`) en `list[PedidoDetalleLinea]`, `PedidoEnvio | None`, `PedidoPago | None` y `list[PedidoHistorialEstado]`. `GET /pedidos/{id}` **y** `GET /pedidos/{id}/pdf` → **200**. | Sin `THROW`; el servicio responde 404 si no hay fila. |

### 3.9 Inventario — `backend/app/repositories/inventario_repo.py`

| # | Backend | Objeto de BD | Estado | Detalle | Errores (SP → backend) |
|---|---|---|---|---|---|
| I1 | `inventario_repo.py:27` `registrar_movimiento` | `dbo.sp_inventario_registrar_movimiento` | `CORREGIDO` | Los 6 parámetros coinciden (`@accion` ∈ `add|remove|update` y `@motivo` ∈ `restock|sale|return|damage|theft|other`, idénticos a los CHECK de `dbo.audit_inventory`). `@movimiento_id OUTPUT` leído correctamente (runtime: `movimiento_id = 10004`). Sin conjunto de resultados. | `50021 [MOVIMIENTO_INVALIDO]` (×3) → **409** (antes 500). `50006 [PARAMETRO_INVALIDO]` → **422** (antes 500). `50007 [NO_ENCONTRADO]` (×2) → **404**. `50026 [STOCK_SIN_REGISTRO]` → **409** (antes 500). `50001 [STOCK_INSUFICIENTE]` → **409**. `50022 [EXISTENCIA_NEGATIVA]` → **409** (antes 500). |
| I2 | `inventario_repo.py:54` `listar_stock` | `dbo.sp_inventario_listar_stock` | `CORREGIDO` | `@busqueda, @producto_id, @bodega_id, @offset, @limit` coinciden. Columnas `id, warehouse_id, warehouse_name, product_id, product_name, quantity, min_stock` → `StockRespuesta` valida **OK**. | `50006 [PARAMETRO_INVALIDO]` → **422** (antes 500). |
| I3 | `inventario_repo.py:78` `obtener_stock` | `dbo.sp_inventario_obtener_stock` | `OK` | `@producto_id, @bodega_id` coinciden; mismas columnas que I2; valida **OK**. | Sin `THROW`. |
| I4 | `inventario_repo.py:92` `productos_bajo_minimo` | `dbo.sp_inventario_productos_bajo_minimo` | `OK` | `@bodega_id` coincide. Columnas `product_id, product_name, warehouse_id, warehouse_name, current_quantity, min_stock, missing_units, suggested_restock` → `ProductoBajoMinimo` valida **OK**. | Sin `THROW`. |
| I5 | `inventario_repo.py:103` `listar_movimientos` | `dbo.sp_inventario_listar_movimientos` | `CORREGIDO` | Los 6 parámetros coinciden. Columnas `id, warehouse_id, product_id, product_name, action, reason, old_quantity, new_quantity, changed_by, created_at` → `MovimientoRespuesta` valida **OK**. | `50006 [PARAMETRO_INVALIDO]` → **422** (antes 500). |
| I6 | `inventario_repo.py:129` `listar_bodegas` | `dbo.sp_inventario_listar_bodegas` | `OK` | Sin parámetros. Columnas `id, name, location` → `BodegaRespuesta` valida **OK**. | Sin `THROW`. |

### 3.10 Promociones y cupones — `backend/app/repositories/promocion_repo.py`

| # | Backend | Objeto de BD | Estado | Detalle | Errores (SP → backend) |
|---|---|---|---|---|---|
| PR1 | `promocion_repo.py:29` `crear` | `dbo.sp_promociones_crear` | `CORREGIDO` | Los 6 parámetros coinciden (`@descuento` es `NUMERIC(3,2)` en la BD y `Decimal` en el schema ⇒ coincide). `@promocion_id OUTPUT` leído correctamente (runtime: `promocion_id = 10003`). | `50015 [PROMOCION_INVALIDA]` (×2) → **409** (antes 500). `50007 [NO_ENCONTRADO]` → **404**. |
| PR2 | `promocion_repo.py:56` `listar` | `dbo.sp_promociones_listar` | `CORREGIDO` | `@solo_vigentes, @categoria_id, @offset, @limit` coinciden. Columnas `id, category_id, category_name, name, description, discount, start_date, end_date, is_active, created_at, updated_at` → `PromocionRespuesta` valida **OK**. | `50006 [PARAMETRO_INVALIDO]` → **422** (antes 500). |
| PR3 | `promocion_repo.py:78` `obtener_por_id` | `dbo.sp_promociones_obtener_por_id` | `OK` | `@promocion_id` coincide; mismas columnas que PR2; valida **OK**. | Sin `THROW`. |
| PR4 | `promocion_repo.py:87` `actualizar` | `dbo.sp_promociones_actualizar` | `CORREGIDO` | Los 7 parámetros coinciden; sin conjunto de resultados. | `50007 [NO_ENCONTRADO]` (×2) → **404**. `50015 [PROMOCION_INVALIDA]` (×2) → **409** (antes 500). |
| PR5 | `promocion_repo.py:114` `desactivar` | `dbo.sp_promociones_desactivar` | `OK` | `@promocion_id` coincide; sin conjunto de resultados. | `50007 [NO_ENCONTRADO]` → **404**. |
| PR6 | `promocion_repo.py:120` `crear_cupon` | `dbo.sp_cupones_crear` | `CORREGIDO` | `@codigo, @descuento, @vigente_hasta` coinciden. `@cupon_id OUTPUT` leído correctamente (runtime: `cupon_id = 10003`). | `50006 [PARAMETRO_INVALIDO]` → **422** (antes 500). `50031 [CAMPOS_OBLIGATORIOS]` → **422** (antes 500). `50008 [DUPLICADO]` → **409**. |
| PR7 | `promocion_repo.py:137` `listar_cupones` | `dbo.sp_cupones_listar` | `OK` | `@solo_vigentes` coincide. Columnas `id, code, discount, valid_until, created_at, updated_at` → `CuponRespuesta` valida **OK**. | Sin `THROW`. |

### 3.11 Reseñas — `backend/app/repositories/resena_repo.py`

| # | Backend | Objeto de BD | Estado | Detalle | Errores (SP → backend) |
|---|---|---|---|---|---|
| R1 | `resena_repo.py:26` `crear` | `dbo.sp_resenas_crear` | `CORREGIDO` | `@producto_id, @usuario_id, @puntaje, @comentario` coinciden (`@puntaje` es `smallint` en la BD, `int` en el schema ⇒ compatible). `@resena_id OUTPUT` verificado en runtime (`resena_id = 10002`). | `50006 [PARAMETRO_INVALIDO]` → **422** (antes 500). `50007 [NO_ENCONTRADO]` → **404**. `50017 [USUARIO_NO_ENCONTRADO]` → **404** (antes 500). `50020 [RESENA_SIN_COMPRA]` → **409** (antes 500, verificado en runtime). `50019 [RESENA_DUPLICADA]` → **409** (antes 500, verificado en runtime). |
| R2 | `resena_repo.py:49` `listar_por_producto` | `dbo.sp_resenas_listar_por_producto` | `OK` | `@producto_id` coincide. Columnas `id, product_id, user_id, user_name, score, content, created_at, updated_at` → `ResenaRespuesta` valida **OK**. | Sin `THROW`. |
| R3 | `resena_repo.py:58` `listar_por_usuario` | `dbo.sp_resenas_listar_por_usuario` | `OK` | `@usuario_id` coincide; mismas columnas que R2; valida **OK**. | Sin `THROW`. |
| R4 | `resena_repo.py:67` `obtener_por_id` | `dbo.sp_resenas_obtener_por_id` | `OK` | `@resena_id, @usuario_id` coinciden; mismas columnas que R2. En runtime con `(1, 2)` devolvió 0 filas (la reseña 1 pertenece a otro usuario) → el servicio responde 404. | Sin `THROW`. |
| R5 | `resena_repo.py:78` `actualizar` | `dbo.sp_resenas_actualizar` | `CORREGIDO` | `@resena_id, @usuario_id, @puntaje, @comentario` coinciden; sin conjunto de resultados. | `50006 [PARAMETRO_INVALIDO]` → **422** (antes 500). `50007 [NO_ENCONTRADO]` → **404** (verificado). |
| R6 | `resena_repo.py:99` `eliminar` | `dbo.sp_resenas_eliminar` | `CORREGIDO` | `@resena_id, @usuario_id` coinciden; sin conjunto de resultados. Borrado **lógico** (`is_active = 0`). | `50007 [NO_ENCONTRADO]` → **404**. `50027 [USUARIO_NO_AUTORIZADO]` → **403** (antes 500; verificado: «La reseña pertenece a otro cliente» ⇒ 403). |

### 3.12 Preventas — `backend/app/repositories/preventa_repo.py` *(nuevo)*

| # | Backend | Objeto de BD | Estado | Detalle | Errores (SP → backend) |
|---|---|---|---|---|---|
| PV1 | `preventa_repo.py:27` `suscribir` | `dbo.sp_preventas_suscribir` | `NUEVO` | `@usuario_id, @producto_id, @canal_preferido, @correo, @telefono` + `@suscripcion_id OUTPUT` coinciden. El SP valida el canal de contacto, que el producto no esté lanzado y que el usuario exista y esté activo. `@suscripcion_id OUTPUT` leído correctamente. | `50030 [CONTACTO_INVALIDO]` → **422**; `50017 [USUARIO_NO_ENCONTRADO]` → **404**; `50029 [PRODUCTO_NO_LANZADO]` → **409**; `50008 [DUPLICADO]` → **409**. |
| PV2 | `preventa_repo.py:52` `listar_por_usuario` | `dbo.sp_preventas_listar_por_usuario` | `NUEVO` | `@usuario_id` coincide. Columnas `id, user_id, product_id, producto_nombre, estado_lanzamiento, canal_preferido, correo, telefono, estado, fecha_registro, fecha_notificacion`. El schema `PreventaRespuesta` declara como opcionales las columnas que este SP **no** trae (`usuario_nombre`, `email`). | Sin `THROW`. |
| PV3 | `preventa_repo.py:61` `listar_por_producto` | `dbo.sp_preventas_listar_por_producto` | `NUEVO` | `@producto_id` coincide. Columnas `id, user_id, usuario_nombre, email, product_id, producto_nombre, canal_preferido, correo, telefono, estado, fecha_registro, fecha_notificacion`. Este SP **no** trae `estado_lanzamiento`: el schema lo declara opcional. | Sin `THROW`. |
| PV4 | `preventa_repo.py:70` `listar_pendientes` | `dbo.sp_preventas_pendientes` | `NUEVO` | `@producto_id, @offset, @limit` coinciden. Columnas `id, user_id, usuario_nombre, email, product_id, producto_nombre, canal_preferido, correo, telefono, estado, fecha_registro`. No trae `fecha_notificacion` ni `estado_lanzamiento`: opcionales en el schema. | `50006 [PARAMETRO_INVALIDO]` (`@limit` fuera de 1..500) → **422**. |
| PV5 | `preventa_repo.py:86` `notificar` | `dbo.sp_preventas_notificar` | `NUEVO` | `@suscripcion_id, @usuario_id` coinciden; sin conjunto de resultados. Marca la suscripción como `notificado` y fija `fecha_notificacion`. | `50007 [NO_ENCONTRADO]` → **404**; `50008 [DUPLICADO]` (ya notificada) → **409**. |
| PV6 | `preventa_repo.py:96` `cancelar` | `dbo.sp_preventas_cancelar` | `NUEVO` | `@suscripcion_id, @usuario_id` coinciden; sin conjunto de resultados. Marca la suscripción como `cancelado`. | `50007 [NO_ENCONTRADO]` → **404**; `50008 [DUPLICADO]` (ya cancelada) → **409**. |

### 3.13 Reportes — `backend/app/repositories/reporte_repo.py`

Los 10 reportes comparten el helper `_ejecutar` (`reporte_repo.py:31`), que llama a `call_procedure(connection, sp_name, params)`.
**Los 10 procedimientos existen, los parámetros coinciden exactamente y las columnas son coherentes.**
Los routers de reporte no declaran `response_model`, así que no hay validación Pydantic que pueda fallar.

| # | Backend | Objeto de BD | Estado | Detalle (columnas devueltas) | Errores (SP → backend) |
|---|---|---|---|---|---|
| RE1 | `reporte_repo.py:41` `r1_top_clientes` | `dbo.sp_reporte_r1_top_clientes` | `OK` | `@desde, @hasta` coinciden. Columnas `cliente_id, cliente_nombre, monto_comprado, cantidad_pedidos, productos_diferentes`. | Sin `THROW`. |
| RE2 | `reporte_repo.py:55` `r2_matriz_cliente_categoria` | `dbo.sp_reporte_r2_matriz_cliente_categoria` | `OK` | `@desde, @hasta` coinciden. Columnas `cliente_id, cliente_nombre, categoria_id, categoria_nombre, total_comprado`. | Sin `THROW`. |
| RE3 | `reporte_repo.py:69` `r3_ventas_mensuales_marca` | `dbo.sp_reporte_r3_ventas_mensuales_marca` | `CORREGIDO` | `@anio` coincide. Columnas `anio, mes, marca_id, marca_nombre, total_vendido, cantidad_pedidos`. | `50006 [PARAMETRO_INVALIDO]` (@anio fuera de 2000–2100) → **422** (antes 500). |
| RE4 | `reporte_repo.py:79` `r4_evolucion_mensual` | `dbo.sp_reporte_r4_evolucion_mensual` | `CORREGIDO` | `@anio` coincide. Columnas `anio, mes, total_vendido, cantidad_pedidos, ticket_promedio`. | `50006` → **422** (antes 500). |
| RE5 | `reporte_repo.py:89` `r5_productos_mas_vendidos` | `dbo.sp_reporte_r5_productos_mas_vendidos` | `CORREGIDO` | `@anio, @top_n` coinciden. Columnas `producto_id, producto_nombre, categoria_nombre, marca_nombre, unidades_vendidas, ingresos, tipo_ranking`. | `50006` (×2) → **422** (antes 500). |
| RE6 | `reporte_repo.py:99` `r6_inventario_critico` | `dbo.sp_reporte_r6_inventario_critico` | `OK` | `@bodega_id` coincide. Columnas `product_id, producto_nombre, bodega_nombre, existencia_actual, minimo_stock, unidades_faltantes, estimacion_reposicion`. | Sin `THROW`. |
| RE7 | `reporte_repo.py:109` `r7_rentabilidad` | `dbo.sp_reporte_r7_rentabilidad` | `CORREGIDO` | `@anio, @categoria_id` coinciden. Columnas `product_id, producto_nombre, categoria_nombre, ingresos, costo_historico, utilidad_bruta, unidades_vendidas`. | `50006` → **422** (antes 500). |
| RE8 | `reporte_repo.py:123` `r8_clientes_sin_compras` | `dbo.sp_reporte_r8_clientes_sin_compras` | `OK` | `@desde, @hasta` coinciden. Columnas `cliente_id, cliente_nombre, email, total_pedidos`. | Sin `THROW`. |
| RE9 | `reporte_repo.py:137` `r9_comparacion_temporal` | `dbo.sp_reporte_r9_comparacion_temporal` | `CORREGIDO` | `@anio` coincide. Columnas `anio, mes, ventas, variacion_absoluta, variacion_porcentual`. | `50006` → **422** (antes 500). |
| RE10 | `reporte_repo.py:147` `r10_resumen_pedidos` | `dbo.sp_reporte_r10_resumen_pedidos` | `OK` | `@desde, @hasta, @estado, @cliente_id` coinciden. Columnas `pedido_id, cliente_id, cliente_nombre, estado, numero_lineas, total, fecha`. | Sin `THROW`. |

### 3.14 Resumen de estados por llamada

| Estado | Nº de llamadas | Filas |
|---|---|---|
| `OK` | **33** | U3, U8, U10 · CL2, CL4 · M3, M5 · C3, C5 · P8, P9, P10 · D2, D3 · CA4, CA5, CA6, CA7 · PE2 · I3, I4, I6 · PR3, PR5, PR7 · R2, R3, R4 · RE1, RE2, RE6, RE8, RE10 |
| `CORREGIDO` | **49** | U1, U2, U4, U5, U6, U7, U9 · CL1, CL3 · M1, M2, M4 · C1, C2, C4 · P1, P2, P3, P4, P5, P6, P7, P11 · D1, D4, D5 · CA1, CA2, CA3 · PE1, PE3, PE4, PE5, PE6 · I1, I2, I5 · PR1, PR2, PR4, PR6 · R1, R5, R6 · RE3, RE4, RE5, RE7, RE9 |
| `NUEVO` | **6** | PV1, PV2, PV3, PV4, PV5, PV6 |
| `COLUMNAS DISTINTAS` | **0** | — |
| `ERRORES DISTINTOS` | **0** | — |
| `PARÁMETROS DISTINTOS` | **0** | — |
| `NO EXISTE` | **0** | — |

**Total: 33 + 49 + 6 = 88 llamadas.** Ningún procedimiento invocado por el backend falta en la base de datos:
el inventario de objetos es completo. **No queda ninguna diferencia de firma, de columnas ni de
traducción de errores.**

---

## 4. Objetos de la base de datos sin endpoint

### 4.1 Procedimientos de alias (nombres citados por el frontend) — 16 nombres

Existe un objeto en la BD cuyo nombre **solo** aparece en texto decorativo del frontend (toasts y etiquetas HTML);
el frontend real consume la API REST, por lo que estos alias son **código muerto desde el punto de vista del backend**.

> `sp_Clientes_Actualizar` **ya no aparece en esta tabla**: la consolidación de las migraciones lo
> eliminó (`V3__procedures.sql`). Bajo la collation `CI_AS` era *el mismo objeto* que
> `sp_clientes_actualizar` (H2), así que no puede coexistir con él.

| Objeto de BD | Parámetros | Qué delega | Estado |
|---|---|---|---|
| `sp_GuardarEditorial` | `@name, @slug, @web_url, @logo_url, @description, @marca_id, @resultado_marca_id OUT` | `sp_marcas_crear` / `sp_marcas_actualizar` | Sin endpoint |
| `sp_EliminarEditorial` | `@marca_id` | `sp_marcas_activar_desactivar` (borrado lógico) | Sin endpoint |
| `sp_Admin_GuardarCategoria` | `@nombre, @categoria_id, @resultado_categoria_id OUT` | `sp_categorias_crear` / `sp_categorias_actualizar` | Sin endpoint |
| `sp_Admin_InsertarOActualizarProducto` | `@producto_id, @gtin, @name, @price, @discount, @brand, @description, @categoria_ids, @is_expansion, @base_game_id, @is_preorder, @release_date, @resultado_producto_id OUT` | `sp_productos_crear` / `sp_productos_actualizar` | Sin endpoint |
| `sp_Pedidos_ActualizarEstadoPedido` | `@pedido_id, @estado, @usuario_id` | `sp_pedidos_cambiar_estado` | Sin endpoint |
| `sp_CancelarPedidoCliente` | `@pedido_id, @usuario_id, @motivo` | `sp_pedidos_cancelar` | Sin endpoint |
| `sp_RevertirReservaStock` | `@pedido_id, @usuario_id, @motivo` | `sp_pedidos_cancelar` | Sin endpoint |
| `sp_AgregarItemCarrito` | `@usuario_id, @producto_id, @cantidad, @carrito_id OUT` | `sp_carrito_agregar` | Sin endpoint |
| `sp_GestionarCarrito` | `@usuario_id, @operacion, @producto_id, @cantidad, @codigo_cupon` | los 7 de carrito | Sin endpoint |
| `sp_CalcularCarritoDescuento` | `@usuario_id` | `sp_carrito_obtener` | Sin endpoint |
| `sp_ConsultarCatalogoProductos` | `@busqueda, @marca_id, @categoria_id, @precio_min, @precio_max, @orden, @offset, @limit` | `sp_productos_catalogo` | Sin endpoint |
| `sp_Promociones_CrearOModificar` | `@promocion_id, @categoria_id, @nombre, @descripcion, @descuento, @fecha_inicio, @fecha_fin, @resultado_promocion_id OUT` | `sp_promociones_crear` / `sp_promociones_actualizar` | Sin endpoint |
| `sp_Inventario_RegistrarMovimiento` | `@producto_id, @bodega_id, @cantidad, @accion, @motivo, @usuario_id, @movimiento_id OUT` | `sp_inventario_registrar_movimiento` | Sin endpoint |
| `sp_AprobarResena` | `@resena_id, @usuario_id` | reactiva `dbo.reviews` (`is_active = 1`) | Sin endpoint |
| `sp_Resenas_DescartarSpam` | `@resena_id, @usuario_id` | `dbo.reviews` (`is_active = 0`) | Sin endpoint |
| `sp_ValidarCredencialesUsuario` | `@email, @password_hash` | autenticación (devuelve `usuario_id, role, is_active, password_hash`) | Sin endpoint |

### 4.2 Procedimientos de dominio sin endpoint — 6

| Objeto de BD | Parámetros | Función | Estado |
|---|---|---|---|
| `sp_RegistrarReservaPreventa` | `@usuario_id, @producto_id, @canal_preferido, @correo, @telefono, @suscripcion_id OUT` | Alias de `sp_preventas_suscribir` | Sin endpoint (alias) |
| `sp_envios_calcular_costo` | `@provincia, @ciudad, @costo OUT` | Costo de envío por zona | Sin endpoint |
| `sp_envios_zonas_listar` | — | Listar zonas de envío | Sin endpoint |
| `sp_envios_actualizar_estado` | `@envio_id, @estado` | Cambiar estado del envío | Sin endpoint |
| `sp_auditoria_listar` | `@entidad, @entidad_id, @desde, @hasta, @offset, @limit` | Consultar `dbo.audit_log` | Sin endpoint |
| `sp_auditoria_registrar` | `@entidad, @entidad_id, @campo, @valor_anterior, @valor_nuevo, @usuario_id` | Registrar un cambio en la auditoría | Sin endpoint |

> Los **6 SP de preventas** (`sp_preventas_suscribir`, `_listar_por_usuario`, `_listar_por_producto`,
> `_pendientes`, `_notificar`, `_cancelar`) **ya tienen endpoint** (§3.12) y salieron de esta tabla.

### 4.3 Vistas — 7

Ninguna la usa un procedimiento (grep sobre `V4`/vistas y `V5`/triggers: solo aparecen en comentarios) ni el backend.
Son consultas ad-hoc para análisis manual.

| Vista | Columnas | Uso |
|---|---|---|
| `vw_catalogo_disponible` | `producto_id, gtin, producto_nombre, marca_id, marca, precio, descuento, precio_final, cost, description, is_featured, is_preorder, estado_lanzamiento, release_date, existencia, minimo_stock, categorias, created_at, updated_at` | Sin endpoint |
| `vw_existencias_bajas` | `product_id, producto_nombre, gtin, warehouse_id, bodega, existencia_actual, minimo_stock, unidades_faltantes, estimacion_reposicion` | Sin endpoint |
| `vw_resumen_comercial` | `pedido_id, cliente_id, cliente, cliente_nombre, estado, fecha, numero_lineas, unidades, subtotal, discount_amount, shipping_cost, total` | Sin endpoint |
| `vw_ventas_mensuales` | `anio, mes, total_vendido, cantidad_pedidos, ticket_promedio` | Sin endpoint |
| `vw_rentabilidad` | `product_id, producto_nombre, marca, categoria, ingresos, costo_historico, utilidad_bruta, unidades_vendidas` | Sin endpoint |
| `vw_productos_mas_vendidos` | `product_id, producto_nombre, marca, categoria, unidades_vendidas, ingresos, puesto_unidades, puesto_ingresos` | Sin endpoint |
| `vw_matriz_cliente_categoria` | `cliente_id, cliente_nombre` + una columna `BIGINT` por categoría (10 pivotes) | Sin endpoint |

### 4.4 Triggers — 4

Actúan de forma implícita sobre DML; no tienen endpoint por diseño, pero **sí producen errores que el backend debe saber traducir**.

| Trigger | Tabla | Tipo | Efecto | Estado |
|---|---|---|---|---|
| `trg_products_auditoria_precio` | `dbo.products` | `AFTER UPDATE` | Inserta en `dbo.audit_log` cuando cambia `price`. El actor es `TRY_CONVERT(BIGINT, SESSION_CONTEXT('ludikard_usuario_producto'))` — **ya no queda `NULL`** porque el backend envía `@usuario_id` (H6 corregido) — y el login de SQL Server (`SUSER_SNAME()`) en `changed_by_name`. | Sin endpoint |
| `trg_order_auditoria_estado` | `dbo.[order]` | `AFTER UPDATE` | Inserta en `dbo.audit_log` cuando cambia `status`; actor desde `SESSION_CONTEXT('ludikard_usuario_pedido')`, que establece `sp_pedidos_cambiar_estado` (`V3__procedures.sql:2465`). | Sin endpoint |
| `trg_order_preventir_delete` | `dbo.[order]` | `INSTEAD OF DELETE` | **`THROW 50028 [DELETE_FISICO_PROHIBIDO]`** — el borrado físico de pedidos está prohibido. | Sin endpoint; código **traducido** → **405** `OperacionNoPermitidaError` |
| `trg_address_delete_logico` | `dbo.address` | `INSTEAD OF DELETE` | Convierte el `DELETE` en `is_active = 0`. Es lo que usa `sp_direcciones_eliminar`. | Sin endpoint |

---

## 5. Endpoints sin objeto de base de datos

| Endpoint | Router | Motivo |
|---|---|---|
| `GET /health_router/health` | `backend/app/routers/health.py` | **Único endpoint sin acceso a la BD**, por diseño: devuelve `{"status": "ok", "service": "ludikard-backend"}` y es el health check que usa `deploy.sh`. |

**No hay ningún otro endpoint sin objeto de BD.** Las 91 rutas restantes invocan uno de los 88 procedimientos
(listados en §3). Los procedimientos que **atacan más de una ruta** son:

| SP | Rutas que lo invocan |
|---|---|
| `sp_pedidos_obtener_detalle` | `GET /pedidos/{pedido_id}` y `GET /pedidos/{pedido_id}/pdf` |
| `sp_productos_obtener_detalle` | `GET /productos/{producto_id}` y, tras cada mutación, `POST /productos/{id}/categorias/{categoria_id}`, `DELETE /productos/{id}/categorias/{categoria_id}`, `POST /productos/{id}/imagenes`, `PUT /productos/{id}`, `PUT /productos/{id}/estado` (el servicio relee el producto) |
| `sp_carrito_obtener` | `GET /carrito` y las 6 rutas de mutación del carrito (el servicio relee el carrito tras cada cambio) |
| `sp_usuarios_obtener_por_id` | `GET /usuarios/{usuario_id}` y `GET /usuarios/perfil` (y la relectura posterior a registrar / actualizar / cambiar rol / cambiar estado) |
| `sp_usuarios_obtener_por_email` | `POST /usuarios/login` y `POST /usuarios/perfil/password` (el segundo lo usa para leer el hash) |
| `sp_preventas_listar_por_usuario` | `GET /preventas/mias` y la relectura posterior a `POST /preventas` |

Los 88 procedimientos se consumen desde **14 repositorios**; el resto de las rutas llama a un SP
a través del servicio correspondiente sin reutilizar el procedimiento de otra ruta.

---

## 6. Hallazgos transversales

### 6.1 Colones sin decimales — ✅ coherente

Política declarada en la extensión aditiva del esquema (hoy fusionada en `V1__structureBDLudikard.sql`): «Dinero en colones sin céntimos: BIGINT en todas las columnas nuevas».
Verificación en la BD en ejecución:

| Tabla / vista | Columna | Tipo | Observación |
|---|---|---|---|
| `products` | `price` | `INT` | Entero en colones. Coincide con `ProductoBase.price: int`. |
| `products` | `cost` | `BIGINT` | Nuevo en la extensión de esquema (hoy en `V1`). |
| `products` | `discount` | `NUMERIC(3,2)` | **Fracción** 0..1, no monto. |
| `[order]` | `total_price` | `INT` | ⚠️ Tope ≈ ₡2 147 483 647. |
| `[order]` | `subtotal`, `discount_amount`, `shipping_cost` | `BIGINT` | Nuevas en la extensión de esquema (hoy en `V1`). |
| `[order]` | `discount` | `NUMERIC(3,2)` | Porcentaje; `discount_amount` es el monto. Coherente con el backend. |
| `order_details` | `price` | `INT` | Precio histórico por línea. |
| `order_details` | `unit_cost`, `discount_amount`, `amount_total` | `BIGINT` | Congelados para reportes. |
| `payment` | `amount` | `INT` | ⚠️ Mismo tope que `total_price`. |
| `shipping` | `shipping_cost` | `BIGINT` | |
| `shopping_cart_details` | `unit_price_at_add` | `INT` | Precio congelado al agregar. |
| `coupons` / `promotions` | `discount` | `NUMERIC(3,2)` | Fracción. |
| `shipping_zones` | `cost` | `BIGINT` | Salida de `sp_envios_calcular_costo`. |
| `vw_catalogo_disponible` | `precio`, `precio_final`, `cost` | `INT` / `BIGINT` | El precio final con descuento se calcula en la BD. |

**Veredicto:** el contrato dinero↔colones es consistente en backend y BD (el backend usa `int` para
precios/totales y `Decimal` solo para fracciones de descuento). **Dos observaciones menores:**
(1) `order.total_price` y `payment.amount` siguen en `INT` mientras sus columnas hermanas migraron a `BIGINT`
— un pedido de más de ₡2 147 millones desbordaría; (2) `discount` (fracción) y `discount_amount` (monto)
conviven en la misma fila y en el mismo DTO `PedidoRespuesta`, lo que es fácil de confundir al mapear.

### 6.2 bcrypt — ✅ corregido

| Aspecto | Backend | Base de datos | Veredicto |
|---|---|---|---|
| Algoritmo | `bcrypt.hashpw` / `bcrypt.checkpw` (`app/core/security.py`) | — | ✅ |
| Límite de bytes | Trunca a **72 bytes** (`_MAX_PASSWORD_BYTES = 72`) | — | ✅ (límite real de bcrypt) |
| Formato almacenado | Hash de 60 caracteres (`$2b$…`) | `users.password_hash VARCHAR(100)` | ✅ |
| Validación en BD | — | `LEFT(@password_hash,4) NOT IN ('$2a$','$2b$','$2y$')` y longitud ≥ 20 (`V3__procedures.sql:60-61`, `:207-208`) | ✅ |
| Datos semilla | — | `$2b$10$q7DdbooKmxJ9MLYILsmS/uGMCxEXFRequ/tfaI4rwrQIbtL8n413e` (`V2__data.sql:158-159`) | ✅ (hash válido de 60 chars) |

**El defecto de nombre de columna (H1) está corregido.** `sp_usuarios_obtener_por_email` devuelve
`password_hash` y el servicio lee exactamente esa columna (`usuario_service.py:70`).
Verificado en runtime:

```
LOGIN  clave 'password' en la fila? False
LOGIN  verify con 'password_hash'  -> True
LOGIN  verify con 'password'       -> False
LOGIN  POST /api/v1/usuarios/login -> 200 (access_token emitido)
```

Además, `sp_usuarios_obtener_por_id` **no expone ninguna columna de hash**, por lo que
`POST /usuarios/perfil/password` resuelve el hash en dos pasos: `sp_usuarios_obtener_por_id` (para
saber el correo) → `sp_usuarios_obtener_por_email` (para leer el hash) → `sp_usuarios_cambiar_password`.
El hash **nunca** se devuelve en la respuesta de la API.

`sp_ValidarCredencialesUsuario` —el SP que existe para autenticar— sigue sin usarse: el backend no
puede invocarlo porque el SP no valida el hash (solo lo compara por igualdad).

### 6.3 IVA — ✅ la BD no aplica IVA / ✅ el frontend ya no lo anuncia

- «Sin IVA: los precios ya lo incluyen» (extensión aditiva del esquema, hoy fusionada en `V1__structureBDLudikard.sql`).
- **No existe ninguna columna de IVA** en ninguna tabla (`sys.columns` no devuelve `iva`, `tax`, `impuesto`).
- **No existe ningún SP de cálculo de impuestos**: `sp_CalcularImpuestos` y `sp_CalcularImpuestosCR`
  (mencionados en el HTML del frontend) **no existen** en la BD.
- `dbo.[order]` solo tiene `total_price` y `discount` (fracción), y el cálculo del total en
  `sp_pedidos_confirmar` es `subtotal − discount_amount + shipping_cost`.
- **Frontend corregido**: se retiraron «IVA 13% (sp_CalcularImpuestosCR)» de `admin/html/pedidos.html`,
  «IVA 13%»/`sp_CalcularImpuestos` de `admin/html/productos.html`, y el cálculo de IVA del simulador de
  `admin/html/promociones-y-cupones.html` + `admin/js/promociones-y-cupones.js`.

**Veredicto:** contrato de IVA coherente entre backend, BD y frontend.

### 6.4 Devoluciones — ✅ corregido (con una limitación conocida)

| Pieza | Existe | Observación |
|---|---|---|
| Estado `refunded` en `dbo.[order]` | ✅ | `CHECK` ampliado en la extensión de esquema (hoy en `V1`). |
| Estado `refunded` en `dbo.payment` | ✅ | `ck_payment_valid_status` lo admite. |
| Transiciones `delivered→refunded` y `completed→refunded` | ✅ | `dbo.order_status_transitions` (filas 9 y 10). |
| `sp_pedidos_cancelar` reintegra stock | ✅ | Usa la tabla temporal `@devoluciones`; **reintegra una sola vez** (2.ª vez ⇒ `50005 [CANCELACION_YA_APLICADA]`). |
| `sp_pedidos_cambiar_estado` a `refunded` | ✅ | **Corregido en `V3__procedures.sql`**: ahora reintegra el stock y registra el movimiento `add`/`return` en `audit_inventory`, con la misma protección de una sola vez que usa la cancelación. |
| Flujo de devolución post-entrega (motivo, notas, reingreso de producto, reembolso) | ❌ | **No existe ningún SP ni endpoint** de devolución: no hay registro de qué producto se devuelve ni en qué cantidad. La devolución devuelve **el pedido completo**, no líneas parciales. |
| Endpoint de devolución | ✅ | `PUT /pedidos/{id}/estado` con `status = "refunded"` (el enum ya incluye los 8 estados). |
| `sp_RevertirReservaStock` | ⚠️ | Existe pero está sin endpoint y delega en `sp_pedidos_cancelar` (cancelación, no devolución). |

**Veredicto:** la devolución ya es funcional (reintegra stock y deja rastro auditable). La limitación
restante es que **no admite devoluciones parciales**: se reingresa el pedido completo.

### 6.5 Preventas — ✅ completas

| Pieza | Estado |
|---|---|
| Tabla `dbo.preventa_suscripcion` | ✅ Con `UNIQUE (user_id, product_id)` (`ck_preventa_suscripcion_unique`) y estados `pendiente` / `notificado` / `cancelado`. |
| `sp_preventas_suscribir` | ✅ Valida canal preferido (`correo`/`telefono`/`ambos` → `50030 [CONTACTO_INVALIDO]`), producto no lanzado (`50029 [PRODUCTO_NO_LANZADO]`), usuario existente (`50017`) y duplicado (`50008`). |
| `sp_preventas_listar_por_usuario` / `_por_producto` / `_pendientes` | ✅ Implementados, probados en runtime y **expuestos por la API**. |
| `sp_preventas_notificar` / `sp_preventas_cancelar` | ✅ Implementados y **expuestos por la API**. |
| `sp_RegistrarReservaPreventa` (alias) | ✅ Delega en `sp_preventas_suscribir`. Sigue sin endpoint (es un alias). |
| **Endpoints** | ✅ **6 rutas nuevas**: `POST /preventas`, `GET /preventas/mias`, `GET /preventas/productos/{id}`, `GET /preventas/pendientes`, `POST /preventas/{id}/notificar`, `DELETE /preventas/{id}`. |
| Producto en preventa en el esquema | ✅ `products.estado_lanzamiento` (`lanzado` / `preventas`) y `is_preorder`; `ProductoDetalle` expone `estado_lanzamiento`. |

---

## 7. Errores: catálogo completo y traducción en el backend

`dbo.error_catalog` tiene 31 códigos. `backend/app/core/exceptions.py` es el **único lugar** del backend
donde se decide la respuesta HTTP: una tabla `ReglaError(numero, etiqueta, excepcion)` —
`CATALOGO_ERRORES` (`exceptions.py:250`) — cubre **los 31 códigos**, más 5 etiquetas heredadas que
ningún procedimiento emite.

La resolución (`translate_sql_error`, `exceptions.py:347`) sigue este orden:

1. **Número de error ODBC** (`(50007)` al final del mensaje del driver) contra `CATALOGO_ERRORES`.
2. **Etiqueta `[CODIGO_NEGOCIO]`** escrita en el mensaje del procedimiento (respaldo).
3. **Mapa de errores del motor** (`_SQL_ERROR_MAP`): 2601/2627 → 409, 547 → 422, 2812 → 503, 229/262/2714 → 500.
4. **Error genérico** de base de datos → 500.

| Código | Etiqueta | Excepción del backend | HTTP |
|---|---|---|---|
| 50001 | `STOCK_INSUFICIENTE` | `StockInsuficienteError` | 409 |
| 50002 | `STOCK_NEGATIVO` | `StockInsuficienteError` | 409 |
| 50003 | `TRANSICION_INVALIDA` | `TransicionInvalidaError` | 409 |
| 50004 | `CANCELACION_INVALIDA` | `CancelacionInvalidaError` | 409 |
| 50005 | `CANCELACION_YA_APLICADA` | `CancelacionInvalidaError` | 409 |
| 50006 | `PARAMETRO_INVALIDO` | `ParametroInvalidoError` | **422** |
| 50007 | `NO_ENCONTRADO` | `NotFoundError` | **404** |
| 50008 | `DUPLICADO` | `DuplicateResourceError` | 409 |
| 50009 | `CARRITO_VACIO` | `CarritoVacioError` | 409 |
| 50010 | `PRODUCTO_INACTIVO` | `ProductoInactivoError` | 409 |
| 50011 | `DIRECCION_INVALIDA` | `DireccionInvalidaError` | **404** |
| 50012 | `METODO_PAGO_INVALIDO` | `ParametroInvalidoError` | **422** |
| 50013 | `CUPON_INVALIDO` | `CouponInvalidoError` | **400** |
| 50014 | `CUPON_VENCIDO` | `CouponInvalidoError` | **400** |
| 50015 | `PROMOCION_INVALIDA` | `PromocionInvalidaError` | 409 |
| 50016 | `RANGO_FECHA_INVALIDO` | `ParametroInvalidoError` | **422** |
| 50017 | `USUARIO_NO_ENCONTRADO` | `NotFoundError` | **404** |
| 50018 | `USUARIO_INACTIVO` | `CredencialesInvalidasError` | **401** |
| 50019 | `RESENA_DUPLICADA` | `DuplicateResourceError` | 409 |
| 50020 | `RESENA_SIN_COMPRA` | `ResenaSinCompraError` | 409 |
| 50021 | `MOVIMIENTO_INVALIDO` | `MovimientoInvalidoError` | 409 |
| 50022 | `EXISTENCIA_NEGATIVA` | `StockInsuficienteError` | 409 |
| 50023 | `ENVIO_SIN_ZONA` | `EnvioSinZonaError` | 409 |
| 50024 | `ORDEN_ESTADO_INVALIDO` | `ParametroInvalidoError` | **422** |
| 50025 | `CARRITO_CANTIDAD_INVALIDA` | `CarritoCantidadInvalidaError` | 409 |
| 50026 | `STOCK_SIN_REGISTRO` | `StockInsuficienteError` | 409 |
| 50027 | `USUARIO_NO_AUTORIZADO` | `PermisosInsuficientesError` | **403** |
| 50028 | `DELETE_FISICO_PROHIBIDO` | `OperacionNoPermitidaError` | **405** |
| 50029 | `PRODUCTO_NO_LANZADO` | `ProductoNoLanzadoError` | 409 |
| 50030 | `CONTACTO_INVALIDO` | `ParametroInvalidoError` | **422** |
| 50031 | `CAMPOS_OBLIGATORIOS` | `ParametroInvalidoError` | **422** |

**Códigos del catálogo sin traducción: 0 de 31.** Verificado por comparación directa entre
`dbo.error_catalog` y `CATALOGO_ERRORES` (script `check_catalog.py`: 31 = 31, sin huecos ni sobrantes).

**Etiquetas heredadas que el backend reconoce pero ningún SP emite (5):** `SIN_EXISTENCIAS`,
`ESTADO_INVALIDO`, `PEDIDO_NO_CANCELABLE`, `YA_EXISTE`, `NO_ENCONTRADA`.
**Códigos del catálogo que ningún procedimiento ni trigger emite (2):** `50002` (`STOCK_NEGATIVO`) y
`50016` (`RANGO_FECHA_INVALIDO`) — están en `dbo.error_catalog` pero no aparecen en ninguna sentencia
`THROW`/`RAISERROR` de `V3`/`V5`/`V6`. Aun así están traducidos, para que no caigan en 500 si algún SP
nuevo empieza a emitirlos.

Mecanismo de captura: `call_procedure` deja escapar el `pyodbc.Error`; el servicio lo envuelve con
`translating_sql_errors()` (`exceptions.py:396`), que llama a `translate_sql_error()`. El manejador
global de `main.py` serializa la excepción a `{"detail": …, "code": …}` con el `status_code` de la clase.

---

## 8. Cambios aplicados

### 8.1 Base de datos — consolidación de migraciones en `V1…V7`

Las correcciones que la base necesitaba (H2 y H8) **no se dejaron en una migración aparte**: se
integraron en los archivos que ya las definían y el resto de la serie se renumeró para no dejar huecos.

| Antes | Ahora | Cambio |
|---|---|---|
| `V1__structureBDLudikard.sql` + `V2__schema_extensions.sql` | `V1__structureBDLudikard.sql` | La extensión aditiva se integró **dentro de los `CREATE TABLE` de `V1`**: columnas de costo/descuento, CHECK ampliados, las 5 tablas nuevas (`order_status_transitions`, `audit_log`, `shipping_zones`, `preventa_suscripcion`, `error_catalog`), sus índices, la FK `fk_audit_inventory_order_id` y las semillas de `order_status_transitions` y `error_catalog`. |
| `V3__data.sql` | `V2__data.sql` | Solo renumerado (sin cambios de contenido). |
| `V4__procedures.sql` + `V9__fix_clientes_actualizar_y_devoluciones.sql` | `V3__procedures.sql` | Se absorbieron las dos correcciones de `V9`: el alias `sp_Clientes_Actualizar` **se eliminó** (colisionaba con el canónico bajo la collation `CI_AS`, H2) y `sp_pedidos_cambiar_estado` quedó con el **reintegro de existencias** al pasar a `refunded`, con la protección `NOT EXISTS (… audit_inventory WHERE action='add' AND reason='return')` que garantiza que el stock se reintegra **una sola vez** (H8). |
| `V5__views.sql` / `V6__triggers.sql` / `V7__reports.sql` / `V8__tests.sql` | `V4` / `V5` / `V6` / `V7` | Solo renumerado (sin cambios de contenido); `V8__tests.sql.conf` pasó a `V7__tests.sql.conf`. |

Lo que **no** se hizo: no se cambió la lógica de ningún procedimiento fuera de los dos fusionados, y
no hizo falta ninguna migración adicional para los 6 SP de preventas, el hash de contraseña ni el
resto de objetos: ya existían y eran correctos.

**Verificación de que la consolidación no cambió el esquema.** Se generó una *huella* del esquema
(`tools/huella_esquema.py`: objetos y hash de su definición, columnas, constraints, índices, triggers
y conteos de filas) **antes** de editar y **después** de reconstruir la base desde cero. Las únicas
diferencias fueron:

| Diferencia | Cantidad | Justificación |
|---|---|---|
| Hash de `sp_clientes_actualizar` y `sp_pedidos_cambiar_estado` | 2 | **Esperado**: son los dos procedimientos corregidos (H2 y H8). |
| Sufijo hash de nombres autogenerados (`PK__*`, `DF__*`) | 180 líneas | SQL Server genera esos nombres con un *uniquifier* interno que depende del orden de creación de los objetos. Las columnas, constraints con nombre, CHECK, FK, UNIQUE, índices y defaults **con nombre** son idénticos: solo cambia el sufijo. |
| Conteos de filas | 7 tablas (+ el total) | La base «antes» conservaba residuos de una versión anterior de `V8__tests.sql` (el script vigente envuelve T04/T05/T07 en `BEGIN TRANSACTION … ROLLBACK`). La base reconstruida queda con la semilla pura: 32 pedidos, 144 líneas, 85 historiales, 206 movimientos, 0 renglones en `audit_log`. |

Todo lo demás (28 tablas de la aplicación + `flyway_schema_history`, 7 vistas, 110 procedimientos,
4 triggers, 31 códigos en `error_catalog`, 10 transiciones, 231 columnas, 192 constraints, 68 índices y
los 4 hashes de triggers) es **idéntico**.

> Nota de método: `sys.sql_modules.definition` incluye el bloque de comentarios que precede al
> procedimiento en el mismo lote. Por eso, durante la consolidación, tocar el comentario de la sección
> 15 cambiaba el hash de `sp_GuardarEditorial` aunque su código no hubiera cambiado: el comentario se
> devolvió a su texto original y la nota sobre el alias se puso junto al procedimiento canónico.

### 8.2 Backend

| Archivo | Cambio | Hallazgo |
|---|---|---|
| `app/core/exceptions.py` | Catálogo único `ReglaError` con los 31 códigos; `translate_sql_error` por número y por etiqueta; `BusinessRuleError` a 409; nuevas excepciones (`ParametroInvalidoError` 422, `CarritoVacioError`, `ProductoInactivoError`, `DireccionInvalidaError` 404, `ResenaSinCompraError`, `MovimientoInvalidoError`, `EnvioSinZonaError`, `PromocionInvalidaError`, `OperacionNoPermitidaError` 405, …). | H4 |
| `app/database/transformadores.py` *(nuevo)* | `lista_json`, `objeto_json` y materializadores `materializar_producto` / `materializar_carrito` / `materializar_pedido`. | H3 |
| `app/repositories/producto_repo.py` | Materializa las 3 columnas JSON en los 5 métodos que las devuelven; envía `@usuario_id`. | H3, H6 |
| `app/repositories/carrito_repo.py` | Materializa `items`. | H3 |
| `app/repositories/pedido_repo.py` | Materializa `details`, `shipping`, `payment`, `status_history`. | H3 |
| `app/services/usuario_service.py` | Lee `password_hash`; resuelve el hash vía correo en `cambiar_password`; no filtra el hash en la respuesta. | H1 |
| `app/services/producto_service.py` | Propaga `usuario_id` al repositorio. | H6 |
| `app/routers/producto.py` | Pasa el id del administrador autenticado al servicio. | H6 |
| `app/schemas/pedido_schema.py` | `PedidoEstado` acepta los 8 estados de la BD. | H5 |
| `app/schemas/producto_schema.py` | `ProductoActualizar` sin `category_ids` y con `extra="forbid"`; `ProductoDetalle` expone `cost`, `is_featured`, `estado_lanzamiento`. | H3, H6 |
| `app/repositories/preventa_repo.py`, `app/services/preventa_service.py`, `app/schemas/preventa_schema.py`, `app/routers/preventa.py` *(nuevos)* | Módulo de preventas completo (6 endpoints). | H7 |
| `app/main.py` | Registra el router de preventas y los nuevos manejakadores de excepción; el manejador de `RequestValidationError` usa `status.HTTP_422_UNPROCESSABLE_CONTENT` (Starlette 1.10.0 deprecó `HTTP_422_UNPROCESSABLE_ENTITY`): era la **causa** de los 7 warnings de pytest. | H7 |
| `app/repositories/*.py` (12) | Cabecera reemplazada: se documenta el contrato real en lugar del TODO obsoleto. | H10 |
| `pytest.ini` | Se quitó el filtro `ignore::DeprecationWarning`, para que los warnings de la suite se vean de verdad. | — |

### 8.3 Frontend

| Archivo | Cambio |
|---|---|
| `admin/html/pedidos.html` | «IVA 13% (sp_CalcularImpuestosCR)» → «Impuestos incluidos en el precio (sin IVA por separado)»; total ajustado a la fórmula real de la BD. |
| `admin/html/productos.html` | «IVA 13%» / «sp_CalcularImpuestos» → «Con impuestos incluidos» / `dbo.products.price`. |
| `admin/html/promociones-y-cupones.html` + `admin/js/promociones-y-cupones.js` | El simulador ya **no calcula IVA**: el total es `subtotal − descuento + envío`, igual que `sp_carrito_obtener`. |
| `admin/html/clientes.html` | La etiqueta del botón dice `sp_clientes_actualizar` (el alias `sp_Clientes_Actualizar` ya no existe: colisionaba con el procedimiento canónico bajo la collation `CI_AS`). |

---

## 9. Pruebas

Suite nueva en `backend/tests/` (`backend/requirements-dev.txt`, `backend/pytest.ini`).

**Diseño:** las pruebas corren contra la **base de datos real** del contenedor `LudikardDB`, no contra
simulacros: el objeto de la suite es verificar el contrato entre el backend y los procedimientos
almacenados. Cada prueba abre una conexión con `autocommit=False` y la revierte al terminar
(`conftest.py::conexion`), de modo que la base queda exactamente como estaba — los procedimientos que
abren su propia transacción interna anidan la del test y el `ROLLBACK` final deshace también sus
escrituras. `get_db` se sobrescribe con `app.dependency_overrides` para inyectar esa conexión.

**Cobertura:** cada router tiene al menos un camino feliz y un error.

| Módulo | Router | Casos |
|---|---|---|
| `test_health.py` | Salud | 2 (health + ruta inexistente) |
| `test_usuario.py` | Usuarios | 6 (login, login con clave incorrecta, correo inexistente, cambio de contraseña, clave actual incorrecta, sin token) |
| `test_cliente.py` | Clientes | 4 (actualizar, actualizar inexistente, listar, sin rol admin) |
| `test_marca.py` | Marcas | 2 (listar, inexistente) |
| `test_categoria.py` | Categorías | 2 (listar, inexistente) |
| `test_producto.py` | Productos | 5 (listar, detalle, inexistente, `category_ids` rechazado, actualizar inexistente) |
| `test_direccion.py` | Direcciones | 3 (crear, dirección ajena, sin provincia) |
| `test_carrito.py` | Carrito | 4 (agregar, consultar, cupón inexistente, cantidad 0) |
| `test_pedido.py` | Pedidos | 7 (detalle, historial, PDF, inexistente, transición inválida, `shipped`, devolución reintegra stock) |
| `test_inventario.py` | Inventario | 6 (listar stock, bodegas, registrar movimiento, producto inexistente, stock insuficiente, sin rol admin) |
| `test_promocion.py` | Promociones | 6 (listar, crear, período inválido, categoría inexistente, obtener inexistente, listar cupones) |
| `test_resena.py` | Reseñas | 6 (listar, crear, duplicada, sin compra, mis reseñas, puntaje inválido) |
| `test_reporte.py` | Reportes | 6 (R1, R6, R3, sin rol admin, sin año, año fuera de rango) |
| `test_preventa.py` | Preventas | 9 (mis preventas, suscribir, duplicada, producto lanzado, contacto inválido, listar por producto, listar pendientes, sin rol admin, notificar inexistente) |

**Resultado de la última ejecución** (Docker con `LudikardDB` saludable y Flyway en V7):

```
$ cd backend && MSSQL_HOST=127.0.0.1 python -m pytest -q
.....................................................................    [100%]
69 passed in 5.39s
```

Los **7 warnings** que emitía Starlette (`StarletteDeprecationWarning` por
`status.HTTP_422_UNPROCESSABLE_ENTITY`, deprecado en Starlette 1.10.0 en favor de
`status.HTTP_422_UNPROCESSABLE_CONTENT`) se corrigieron **en el código** (`backend/app/main.py`) y se
quitó el filtro `ignore::DeprecationWarning` de `backend/pytest.ini`: el «0 warnings» es real, no
silenciado.

Verificación posterior de que la base quedó intacta: 21 usuarios, 50 productos, 32 pedidos, 0 carritos,
20 reseñas, 22 preventas, 206 movimientos — idénticos a los valores iniciales.

**Smoke test HTTP** contra el backend en Docker (`:8000`):

| Comprobación | Resultado |
|---|---|
| `GET /health_router/health` | **200** `{"status":"ok","service":"ludikard-backend"}` |
| `POST /api/v1/usuarios/login` (admin de la semilla) | **200** (token emitido) |
| `GET /api/v1/productos` | **200**, `category_ids` ya es lista |
| `GET /api/v1/preventas/productos/28` · `GET /api/v1/preventas/pendientes` | **200** (11 suscripciones · 5 pendientes) |
| `PUT /api/v1/clientes/999999` | **404** `{"detail":"El cliente no existe.","code":"no_encontrado"}` |
| `PUT /api/v1/pedidos/1/estado` con transición inválida | **409** `{"detail":"La transición de estado solicitada no está permitida.","code":"transicion_invalida"}` |

**Reintegro único en `refunded`** (pedido 1, cliente 2, producto 11 «Scrabble» ×3, bodega 1):

| Paso | Stock | `audit_inventory` |
|---|---|---|
| Estado inicial | 58 | solo el `remove`/`sale` de la venta (66 → 63) |
| 1.ª llamada `sp_pedidos_cambiar_estado(1, 'refunded', 1)` | **61** (+3) | se agrega `add`/`return` (58 → 61) |
| 2.ª llamada (con el estado forzado de vuelta a `completed`) | **61** (sin cambio) | **ningún** movimiento nuevo |
| Reversión de la prueba (`ROLLBACK`) | 58 | vuelve a haber 206 movimientos |

---

## 10. Anexo — reproducibilidad

| Comprobación | Cómo se hizo |
|---|---|
| Inventario de llamadas | Parseo AST de `backend/app/{routers,services,repositories}` → 92 endpoints, 88 `call_procedure` (78 literales + 10 reportes por nombre). |
| Firma real de cada SP | `sys.procedures` + `sys.parameters` (nombre, tipo, `max_length`, `precision`, `scale`, `is_output`). |
| Columnas reales | Ejecución real con `call_procedure` (mismo SQL estático que el backend) y captura de `cursor.description`; el DMV `sys.dm_exec_describe_first_result_set_for_object` se usó como contraste (falla con 11520/11530 en 5 SP con `SESSION_CONTEXT`, por lo que el runtime fue la fuente primaria). |
| Validación de contrato | `model_validate` del esquema Pydantic de cada router sobre la primera fila real. |
| Errores | Provocación deliberada (cupón inexistente, reseña de otro cliente, transición inválida, cantidad 0, duplicados, usuario inexistente) leyendo el número de error SQL y aplicando `translate_sql_error`. |
| Cobertura del catálogo | Comparación directa `dbo.error_catalog` (31) ↔ `CATALOGO_ERRORES` (`check_catalog.py`): 31 reglas numeradas, 0 huecos, 0 sobrantes. |
| Aislamiento | Todo dentro de una transacción con `autocommit=False` y `ROLLBACK` final; conteos verificados idénticos a los iniciales. |
| Colisión de nombres | `OBJECT_ID` con ambas grafías + `sys.sql_modules` + prueba de creación de un SP con y sin mayúsculas (`CI_AS` confirma que son el mismo objeto). Corregido y verificado en `V3__procedures.sql`. |
| Regresión automatizada | `backend/tests/` con 69 pruebas que levantan la app con `TestClient` contra la BD real. |
| Huella del esquema antes/después | `tools/huella_esquema.py` sobre la base antes de editar y sobre la base reconstruida desde cero; comparación línea por línea (el detalle está en §8.1). |

---

*Auditoría inicial: 2026-12-02 contra la base `LudikardDB` en esquema V8. Estado tras las correcciones:
2026-12-03, esquema V7 (migraciones consolidadas y con numeración continua `V1…V7`).*
