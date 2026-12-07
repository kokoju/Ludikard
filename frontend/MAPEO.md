# MAPEO — Frontend ↔ Backend Ludikard

Mapeo por pantalla de los **datos quemados** y las **acciones** del frontend exportado de Stitch
contra el **contrato real** del backend FastAPI.

- **Fuente de verdad del contrato:** `http://localhost:8000/openapi.json` (Ludikard API v1.0.0,
  **85 paths / 106 operaciones**, descargado el 2026-12-03) y el contrato BD↔backend en
  `database/AUDITORIA_CONTRATO.md` y [la guía de procedimientos](../guide.md#13-anexos-técnicos).
- **Fuente de verdad del frontend:** `frontend/client/html/*.html` (7 pantallas) y
  `frontend/admin/html/*.html` (11 pantallas), más su JS propio en `frontend/{client,admin}/js/`.
- **Base de la API:** prefijo `/api/v1` (`backend/app/main.py:70-83`). Únicas rutas fuera del prefijo:
  `GET /` y `GET /health_router/health` (ambas públicas).
- **Regla de este documento:** solo se citan rutas que existen literalmente en `openapi.json`.
  Cuando una pantalla necesita algo que la API no expone, se marca en **Faltantes**; no se inventan rutas.

> **Estado actual del frontend:** las **18 pantallas (7 de cliente + 11 de admin) ya
> hablan con la API real**. Cada pantalla tiene su JS propio (18 en total) que pide
> los datos con `Ludikard.api` y los pinta sobre el HTML de Stitch, conservando el
> diseño; la capa común (`frontend/shared/js/`) resuelve sesión, token, formato,
> paginación, estados de carga/vacío/error y cabecera.
>
> Este documento conserva, para cada pantalla, la tabla «dato quemado → endpoint»
> como **trazabilidad** de lo que se ocultó o se mapeó, y cierra cada bloque de
> admin con una sección **«Estado actual (frontend conectado a la API)»** que
> dice qué muestra hoy la pantalla, qué se ocultó (porque el contrato no lo
> respalda) y qué queda pendiente.

---

## 1. Autenticación actual

### 1.1 Login

| | |
|---|---|
| **Endpoint** | `POST /api/v1/usuarios/login` — **público** (sin `security` en OpenAPI) |
| **Body** | `UsuarioLogin`: `email` *(string, email, requerido)*, `password` *(string, requerido)* |
| **Respuesta 200** | `TokenRespuesta`: `access_token` *(string, requerido)*, `token_type` *(string, default `"bearer"`)*, `expires_in` *(integer, requerido)*, `usuario` *(objeto `UsuarioRespuesta`, requerido)* |

`UsuarioRespuesta` = `id`, `username`, `first_name`, `last_name`, `email`, `phone_number`, `avatar_url`,
`role` (`admin` | `client`), `is_active`, `joined_at`, `last_login`.

**Verificado en runtime** (backend en `localhost:8000`):

```jsonc
// POST /api/v1/usuarios/login  {"email":"admin@ludikard.cr","password":"Ludikard2026!"}  → 200
{
  "access_token": "<JWT>",
  "token_type": "bearer",
  "expires_in": 60,                       // access_token_expire_minutes (backend/app/core/config.py:50)
  "usuario": { "id": 1, "username": "admin", "first_name": "Administrador",
               "last_name": "Ludikard", "email": "admin@ludikard.cr",
               "phone_number": "+50622000000", "avatar_url": null, "role": "admin",
               "is_active": true, "joined_at": "2024-01-15T08:00:00",
               "last_login": "2026-12-03T21:27:26.701792" }
}
```

El JWT se firma con HS256 (`backend/app/core/security.py:36-48`) y lleva el payload
`{sub, role, iat, exp}`; `sub` es el `id` del usuario. **El hash de la contraseña nunca sale de la API**
(`database/AUDITORIA_CONTRATO.md` §6.2).

### 1.2 Cómo se envía el token

Todas las rutas con `security: HTTPBearer` (o sea, todas salvo las públicas) exigen:

```http
Authorization: Bearer <access_token>
```

`backend/app/core/dependencies.py`:

- `get_token_payload` (línea 38): sin cabecera `Authorization` → **401**
  `"Debe autenticarse para acceder a este recurso."` + `WWW-Authenticate: Bearer`.
  Token inválido/expirado → **401**. *No* abre conexión a SQL Server en esta etapa.
- `get_current_user` (línea 55): carga la ficha del usuario y exige `is_active = true`
  (inactivo → **403** `PermisosInsuficientesError`).
- `require_admin` (línea 71): `role != "admin"` → **403**.
- `require_cliente` (línea 80): `role != "client"` → **403**.

### 1.3 Endpoints públicos (sin token)

`GET /`, `GET /health_router/health`, `POST /api/v1/usuarios/login`, `POST /api/v1/usuarios/registro`,
`GET /api/v1/productos`, `GET /api/v1/productos/{producto_id}`, `GET /api/v1/productos/destacados`,
`GET /api/v1/productos/ofertas`, `GET /api/v1/categorias`, `GET /api/v1/categorias/{categoria_id}`,
`GET /api/v1/marcas`, `GET /api/v1/marcas/{marca_id}`, `GET /api/v1/promociones`,
`GET /api/v1/promociones/{promocion_id}`, `GET /api/v1/resenas/producto/{producto_id}`.

> `GET /api/v1/promociones/cupones/listar` **no** es público: desde la ronda 3b
> exige token de administrador (`security: HTTPBearer` en `openapi.json`), igual que
> el resto del módulo de promociones.

> **Capa común del frontend.** No hay lista de rutas "públicas" en el
> cliente HTTP: `Ludikard.api` manda `Authorization: Bearer <token>` en **toda**
> petición que tenga sesión vigente (el backend ignora la cabecera en estas rutas
> públicas) y solo se exceptúa el login y el registro, que se llaman con
> `auth: false`. El cliente HTTP normaliza los errores del backend (404/409/…) y
> los 422 de validación a un solo formato (`ApiError` con `status`, `code`,
> `mensaje`, `detalle`, `errores` y `campos`). Ver
> [capa común en la guía](../guide.md#8-frontend).

### 1.4 Registro

| | |
|---|---|
| **Endpoint** | `POST /api/v1/usuarios/registro` — **público** |
| **Body** | `UsuarioCrear`: `username` *(3-30, `^[A-Za-z0-9_.-]+$`)*, `first_name` *(≤100)*, `last_name` *(≤100)*, `email` *(email)*, `password` *(8-72 chars; bcrypt trunca a 72 bytes)*, `phone_number` *(≤20, opcional)* — **sin `role`**: el schema tiene `extra="forbid"`, así que mandar `role` en el cuerpo devuelve **422** |
| **Respuesta 201** | `UsuarioRespuesta` |

> **El registro público solo crea clientes.** Para crear un administrador, un
> administrador lo registra (nace como cliente) y luego llama a
> `PUT /api/v1/usuarios/{usuario_id}/rol` con el cuerpo JSON plano `"admin"`.

### 1.5 Perfil y contraseña

| Acción | Endpoint | Body / notas |
|---|---|---|
| Ver perfil | `GET /api/v1/usuarios/perfil` | `UsuarioRespuesta` |
| Editar perfil | `PUT /api/v1/usuarios/perfil` | `UsuarioActualizar`: `first_name`, `last_name`, `email`, `phone_number`, `avatar_url` (todos opcionales) |
| Cambiar contraseña | `POST /api/v1/usuarios/perfil/password` | `CambioPassword`: `password_actual`*, `password_nuevo`* → **204** sin cuerpo; clave actual incorrecta → **401** |

### 1.6 Roles disponibles

`GET /api/v1/usuarios/roles` (admin) → `list[object]`. El `CHECK` de `users.role` es
`'admin' | 'client'` (`backend/app/core/dependencies.py:28-30`).

---

## 2. Paginación

Todos los listados usan **offset/limit**, sin metadatos de página:

| Parámetro | Tipo | Default | Notas |
|---|---|---|---|
| `offset` | integer | `0` | Desplazamiento de filas. |
| `limit` | integer | `50` | En `GET /api/v1/categorias`, `/marcas`, `/promociones`, `/inventario/stock`, `/inventario/movimientos` el default es **100**. `GET /api/v1/pedidos/admin/listar` también usa **100**. |

- **Máximo duro: 500** (`sp_*_listar` validan `@limit` fuera de 1..500 → **422** `50006 [PARAMETRO_INVALIDO]`).
- **La respuesta es una lista plana**: `list[X]`, **sin** `total`, `page`, `next_cursor` ni cabecera de conteo.
  Para pintar *"Mostrando 1–5 de 38"* hay que pedir `limit+1` (o `limit*2`) y deduucir, o hacer un
  `COUNT` aparte — la API no lo expone.
- [paginación en la guía](../guide.md#8-frontend) — «`@offset` (por omisión 0) y `@limit` (por omisión 50;
  máximo 500, salvo `sp_pedidos_listar_todos` con 100)».
- **Listados paginados en la API:** `/categorias`, `/marcas`, `/clientes`, `/usuarios`, `/productos`,
  `/productos/admin/listar`, `/pedidos`, `/pedidos/admin/listar`, `/promociones`, `/inventario/stock`,
  `/inventario/movimientos`, `/preventas/pendientes`, `/resenas/admin/listar`, `/auditoria`,
  `/devoluciones`, `/devoluciones/admin/listar`.
- **Listados NO paginados (traen todo):** `/carrito`, `/direcciones`, `/resenas/mias`,
  `/resenas/producto/{id}`, `/preventas/mias`, `/preventas/productos/{id}`,
  `/promociones/cupones/listar`, `/inventario/bodegas`, `/inventario/bajo-minimo`, `/inventario/stock/{producto_id}`,
  `/productos/destacados`, `/productos/ofertas`, `/envios/zonas`, y los 10 `/reportes/rN/...`.

> Nota: `GET /api/v1/pedidos/admin/listar` devuelve `PedidoRespuesta` (campos `id`, `user_id`, `status`,
> `total_price`, `discount`, `created_at`, `updated_at`). El SP `sp_pedidos_listar_todos` sí calcula
> `cliente_nombre`, `subtotal`, `discount_amount`, `shipping_cost` y `numero_lineas`, pero **el schema
> los descarta**: no hay campo de nombre de cliente en la respuesta de la API.

---

## 3. Política de precios

- **Colones sin céntimos.** Todo el dinero es entero en CRC. `products.price` `INT`,
> `order.total_price` `INT`, `order_details.price` `INT`, `payment.amount` `INT`,
> `shipping.shipping_cost` `BIGINT`, `order.subtotal` / `order.discount_amount` `BIGINT`.
> En el backend: `price: int`, `total_price: int`, `amount: int`. Formato de presentación en el frontend:
> `₡58,800` (sin decimales), tal como ya usan las pantallas.
- **Sin IVA por separado.** No existe ninguna columna de IVA en la BD ni ningún SP de cálculo de
> impuestos (`sp_CalcularImpuestos` y `sp_CalcularImpuestosCR` **no existen**; ver
  `database/AUDITORIA_CONTRATO.md` §6.3). Los precios ya lo incluyen. El frontend lo refleja así:
  - `admin/html/pedidos.html:541` → «Impuestos incluidos en el precio (sin IVA por separado)» → `—`.
  - `admin/html/promociones-y-cupones.html:678` → «Impuestos incluidos en el precio (sin IVA por separado)» → `Incluido`.
  - `admin/js/promociones-y-cupones.js:138-146` → el simulador **no** calcula IVA; total = subtotal − descuento + envío.
  - **Regla para el mapeo:** ninguna pantalla debe sumar una línea de IVA; si aparece, es dato quemado sin respaldo.
- **`discount` es una fracción, no un monto.** `products.discount`, `order.discount`,
  `promotions.discount` y `coupons.discount` son `NUMERIC(3,2)` = fracción 0..1 (`0.10` = 10 %).
  El **monto** del descuento es `order.discount_amount` (y `carrito.discount_amount`).
  En OpenAPI `discount` se declara `anyOf(number|string)` y la API lo devuelve como **string** (`"0.10"`).
  → Para pintar «10 % OFF» hay que multiplicar por 100; para «−₡5,000» hay que usar `discount_amount`
  o calcular sobre `price` × fracción.
- **Tope a vigilar:** `order.total_price` y `payment.amount` son `INT` → tope ≈ ₡2 147 483 647
  (`database/AUDITORIA_CONTRATO.md` §6.1).

---

## 4. Roles y permisos por familia de endpoints

| Familia | Rol | Endpoints |
|---|---|---|
| Catálogo de lectura | **público** | `/productos`, `/productos/{id}`, `/productos/destacados`, `/productos/ofertas`, `/categorias`, `/categorias/{id}`, `/marcas`, `/marcas/{id}`, `/promociones`, `/promociones/{id}`, `/promociones/cupones/listar`, `/resenas/producto/{id}` |
| Carrito | **cliente** | los 7 de `/carrito` |
| Direcciones | **cliente** | los 5 de `/direcciones` (siempre *las del usuario autenticado*) |
| Pedidos del cliente | **cliente** | `GET /pedidos`, `POST /pedidos/confirmar`, `PUT /pedidos/{id}/cancelar` |
| Pedidos de admin | **admin** | `GET /pedidos/admin/listar`, `PUT /pedidos/{id}/estado` |
| Pedido por id | **cualquier autenticado** | `GET /pedidos/{id}` (propio; admin puede ver cualquiera), `GET /pedidos/{id}/pdf` |
| Reseñas | **cliente** (crear/editar/borrar la propia) · **público** (listar por producto) | `/resenas` |
| Moderación de reseñas | **admin** | `GET /resenas/admin/listar`, `PUT /resenas/admin/{id}/aprobar`, `PUT /resenas/admin/{id}/descartar` |
| Auditoría | **admin** | `GET /auditoria` |
| Envíos (consulta) | **cualquier autenticado** | `GET /envios/zonas`, `GET /envios/costo` |
| Regla de envío | **público** | `GET /envios/regla` (tasa, base, redondeo y ejemplos calculados por la BD) |
| Envíos (estado) | **admin** | `PUT /envios/{id}/estado` |
| Devoluciones del cliente | **cliente** | `POST /devoluciones`, `GET /devoluciones`, `GET /devoluciones/{id}` |
| Devoluciones (admin) | **admin** | `GET /devoluciones/admin/listar`, `PUT /devoluciones/admin/{id}/resolver` |
| Preventas | **cliente** (suscribir, listar mías, cancelar) · **admin** (pendientes, por producto, notificar) | `/preventas` |
| Mantenimiento | **admin** | marcas, categorías, productos, clientes, inventario, promociones, cupones, reportes, usuarios |
| Perfil | **cualquier autenticado** | `/usuarios/perfil`, `/usuarios/perfil/password` |

`PUT /api/v1/usuarios/{usuario_id}/rol` **no recibe body**: el rol viaja como parámetro de ruta en el
backend (`routers/usuario.py:202`), no como campo del body.

---

## 5. Índice de pantallas

### Cliente (`frontend/client/`) — 7

| # | Pantalla | HTML | JS propio | Rol |
|---|---|---|---|---|
| C1 | Iniciar sesión / Registro | `client/html/login.html` | `client/js/login.js` | público |
| C2 | Catálogo | `client/html/catalogo.html` | `client/js/catalogo.js` | público |
| C3 | Detalle de producto | `client/html/detalle-producto.html` | `client/js/detalle-producto.js` | público |
| C4 | Carrito | `client/html/carrito.html` | `client/js/carrito.js` | cliente |
| C5 | Checkout | `client/html/checkout.html` | `client/js/checkout.js` | cliente |
| C6 | Mis pedidos | `client/html/mis-pedidos.html` | `client/js/mis-pedidos.js` | cliente |
| C7 | Mi perfil | `client/html/mi-perfil.html` | `client/js/mi-perfil.js` | cliente |

### Admin (`frontend/admin/`) — 11

| # | Pantalla | HTML | JS propio | Rol |
|---|---|---|---|---|
| A1 | Dashboard | `admin/html/dashboard.html` | `admin/js/dashboard.js` | admin |
| A2 | Productos | `admin/html/productos.html` | `admin/js/productos.js` | admin |
| A3 | Marcas | `admin/html/marcas.html` | `admin/js/marcas.js` | admin |
| A4 | Categorías | `admin/html/categorias.html` | `admin/js/categorias.js` | admin |
| A5 | Pedidos y despacho | `admin/html/pedidos.html` | `admin/js/pedidos.js` | admin |
| A6 | Promociones y cupones | `admin/html/promociones-y-cupones.html` | `admin/js/promociones-y-cupones.js` | admin |
| A7 | Inventario | `admin/html/inventario.html` | `admin/js/inventario.js` | admin |
| A8 | Reseñas (moderación) | `admin/html/resenas.html` | `admin/js/resenas.js` | admin |
| A9 | Clientes | `admin/html/clientes.html` | `admin/js/clientes.js` | admin |
| A10 | Auditoría | `admin/html/auditoria.html` | `admin/js/auditoria.js` | admin |
| A11 | Reportes | `admin/html/reportes.html` | `admin/js/reportes.js` | admin |

> No existe `client/html/index.html` (home): el inventario real son **18 HTML y
> 18 JS** (uno por pantalla, `frontend/AGENTS.md`). Las **7** pantallas de cliente
> cargan la capa común de `frontend/shared/js/` (config → api → auth → format →
> paginacion → ui → header-cliente) y su JS propio. Las **11** pantallas de
> admin cargan la misma capa común, pero con `header-admin.js` en vez de
> `header-cliente.js`. Las **18** pantallas están conectadas a la API real
> (rondas 3a–3c): cada JS propio empieza con su guarda de rol
> (`Ludikard.auth.requerirAdmin()` / `requerirCliente()`) y pide sus datos con
> `Ludikard.api`.

---

## 6. Faltantes transversales del contrato

Puntos que afectan a varias pantallas. Los marcados ✅ **cubierto** quedaron
resueltos por la ampliación `V8` (2026-12-03); el resto **sigue sin endpoint**:

| Falta | Detalle | Rutas existentes más cercanas |
|---|---|---|
| ~~**Auditoría / bitácora**~~ ✅ **cubierto** | `GET /api/v1/auditoria` (admin) consulta `dbo.audit_log` con filtros `entidad`, `entidad_id`, `desde`, `hasta` y paginación `offset`/`limit`. Respuesta: `id`, `entity_name`, `entity_id`, `field_name`, `old_value`, `new_value`, `changed_by`, `changed_at`. La tabla la siguen llenando los triggers y `sp_auditoria_registrar`. | `GET /api/v1/auditoria` |
| ~~**Devoluciones**~~ ✅ **cubierto** | `POST /api/v1/devoluciones` (cliente) registra el motivo y las **líneas parciales** a devolver; `GET /api/v1/devoluciones` y `GET /api/v1/devoluciones/{id}` listan/consultan las propias; `GET /api/v1/devoluciones/admin/listar` y `PUT /api/v1/devoluciones/admin/{id}/resolver` son del admin. El reintegro al inventario ocurre al **aprobar** (solo las líneas devueltas, una sola vez). Sigue vigente `PUT /api/v1/pedidos/{id}/estado` con `status = "refunded"` para el reembolso económico del pedido. | `POST /api/v1/devoluciones`, `GET /api/v1/devoluciones`, `GET /api/v1/devoluciones/admin/listar`, `PUT /api/v1/devoluciones/admin/{id}/resolver`, `PUT /api/v1/pedidos/{id}/estado` |
| ~~**Moderación de reseñas**~~ ✅ **cubierto** | `GET /api/v1/resenas/admin/listar` (admin) lista **todas** las reseñas con filtros `estado` (`aprobada`/`descartada`), `puntuacion`, `producto_id` y paginación; `PUT /api/v1/resenas/admin/{id}/aprobar` y `PUT /api/v1/resenas/admin/{id}/descartar` moderan. El estado se deriva de `reviews.is_active`. | `GET /api/v1/resenas/admin/listar`, `PUT /api/v1/resenas/admin/{id}/aprobar`, `PUT /api/v1/resenas/admin/{id}/descartar` |
| ~~**Logística de envío**~~ ✅ **cubierto** | `GET /api/v1/envios/zonas` lista la cobertura geográfica; `GET /api/v1/envios/costo?provincia=&ciudad=&subtotal=` devuelve el costo aplicando la regla de la BD (**8 % del subtotal**, redondeado al colón); `GET /api/v1/envios/regla` (público) devuelve la tasa y ejemplos; `PUT /api/v1/envios/{id}/estado` (admin) cambia el estado del envío. **Sigue sin endpoint**: courier y número de guía. | `GET /api/v1/envios/zonas`, `GET /api/v1/envios/costo`, `GET /api/v1/envios/regla`, `PUT /api/v1/envios/{id}/estado` |
| **Cupones: edición, borrado y auditoría** | `POST /api/v1/promociones/cupones` crea y `GET /api/v1/promociones/cupones/listar` lista; **no hay** `PUT`/`DELETE` de cupón, ni historial de redenciones (`dbo.CuponesUsados`), ni contadores de usos, ni límite por cédula, ni compra mínima. | `POST /api/v1/promociones/cupones`, `GET /api/v1/promociones/cupones/listar` |
| **Promociones: tipos de descuento** | `PromocionCrear` solo admite `discount` (fracción 0..1) + `category_id` + fechas. **No** hay monto fijo en CRC, ni 2x1, ni envío gratis, ni alcance por SKU, ni reglas de acumulación/VIP/exclusión TCG. | `POST /api/v1/promociones`, `PUT /api/v1/promociones/{id}`, `PUT /api/v1/promociones/{id}/desactivar` |
| **Cupos de campaña y zonas VIP** | No hay endpoints de redemption counters por cupón, ni de cupones VIP / Ludikard Club, ni de zonas de envío, ni del contador de «cupos» de las tarjetas KPI del admin de promociones. | — |
| **Factura electrónica** | Los botones «Descargar Factura Electrónica» de `mis-pedidos.html` no tienen endpoint; lo más cercano es `GET /api/v1/pedidos/{pedido_id}/pdf`. | `GET /api/v1/pedidos/{id}/pdf` |
| **Notificación por correo** | No hay ningún endpoint que envíe correo (ni de preventa, ni de pedido, ni de recuperación de contraseña). `POST /api/v1/preventas/{suscripcion_id}/notificar` **solo marca** la preventa como `notificado` (`fecha_notificacion`), sin enviar nada. | `POST /api/v1/preventas/{id}/notificar` |
| **Registro de pedido manual / B2B** | El botón «+ Registrar Pedido Manual / B2B» de `admin/html/pedidos.html` no tiene endpoint: `POST /api/v1/pedidos/confirmar` solo crea pedidos del cliente autenticado. | `POST /api/v1/pedidos/confirmar` |

---

# 7. Pantallas de administrador

## A1. Panel de Control y Métricas Ejecutivas (Dashboard)

**Archivos:** `frontend/admin/html/dashboard.html` · `frontend/admin/js/dashboard.js`
**Rol:** admin

### Datos quemados → endpoint

| Dato en pantalla (valor literal) | Endpoint | Campos exactos de la respuesta |
|---|---|---|
| KPI «Ventas del Mes (CRC) ₡18 450 000» | `GET /api/v1/reportes/r4/evolucion-mensual?anio=` (solo admite `anio`, obligatorio, 2000–2100) | **`list[object]` sin esquema en openapi**; columnas reales del SP `sp_reporte_r4_evolucion_mensual`: `anio`, `mes`, `total_vendido`, `cantidad_pedidos`, `ticket_promedio` |
| «+14.2% vs mes anterior» | `GET /api/v1/reportes/r9/comparacion-temporal?anio=` | `list[object]`: `anio`, `mes`, `ventas`, `variacion_absoluta`, `variacion_porcentual` |
| Gráfico «Histórico de Ventas» (MAY ₡12.8M · JUN ₡14.1M · JUL ₡15.6M · AGO ₡16.2M · SET ₡17.0M · OCT ₡18.45M) | idem (r4) | `mes`, `total_vendido` |
| «ACUMULADO SEMESTRE ₡94 150 000», «TASA DE CRECIMIENTO +44.1% 6M», «PROYECCIÓN CIERRE ₡19 200 000» | — | **sin endpoint**: la proyección y la tasa hay que calcularlas en cliente; no hay endpoint de metas |
| KPI «Pedidos Registrados 428 Pedidos», «+8.5%» | `GET /api/v1/reportes/r10/resumen-pedidos` (`desde`, `hasta`, `estado`, `cliente_id`) | `list[object]`: `pedido_id`, `cliente_id`, `cliente_nombre`, `estado`, `numero_lineas`, `total`, `fecha` |
| KPI «Ticket Promedio ₡43 107», «+5.1%» | `GET /api/v1/reportes/r4/evolucion-mensual` | `ticket_promedio` |
| «Últimos Pedidos Registrados» (5 filas: `#LDK-2024-8905` Mariana Villalobos 24 Oct 15:42 «En preparación» ₡58 800 · `#LDK-2024-8904` Esteban Romero «Confirmado» ₡32 500 · `#LDK-2024-8903` Sofía Morales «Enviado» ₡84 200 · `#LDK-2024-8902` Carlos Mora R. «Entregado» ₡49 800 · `#LDK-2024-8901` Kevin Araya «Cancelado» ₡22 000) | `GET /api/v1/pedidos/admin/listar` (`offset`, `limit`=100) | `PedidoRespuesta`: `id`, `user_id`, `status`, `total_price`, `discount`, `created_at`, `updated_at` — el **nombre del cliente no viene**: hay que cruzarlo con `GET /api/v1/clientes/{user_id}` |
| «Distribución por Línea» (Eurogames y Estrategia 42% ₡7.7M · Juegos Familiares & Party 26% ₡4.8M · TCG & Juegos de Cartas 18% ₡3.3M · Expansiones y Accesorios 14% ₡2.6M) | `GET /api/v1/reportes/r7/rentabilidad?anio=&categoria_id=` + `GET /api/v1/categorias` | `list[object]`: `product_id`, `producto_nombre`, `categoria_nombre`, `ingresos`, `costo_historico`, `utilidad_bruta`, `unidades_vendidas` — **no hay endpoint de ventas por categoría**: hay que agregarlo en cliente |
| KPI «Productos Bajo Mínimo 6 Ítems Críticos» + «¡Reabastecer!» | `GET /api/v1/inventario/bajo-minimo?bodega_id=` | `ProductoBajoMinimo`: `product_id`, `product_name`, `warehouse_id`, `warehouse_name`, `current_quantity`, `min_stock`, `missing_units`, `suggested_restock` |
| «Stock Crítico en Almacén» (4 ítems: `Ark Nova: Edición Fauna` 2 un./Mín 10 «Crítico»; `Duelo de Tabernas` 1/8; `Fundas Dragon Shield Clear` 0/25 «Agotado»; `Carcassonne 20 Aniv.` 3/12) con «GTIN 8437019283011» y «Almacén Central SJ» | idem + `GET /api/v1/inventario/bodegas` + `GET /api/v1/productos/{product_id}` | `current_quantity`, `min_stock`, `warehouse_name`; `BodegaRespuesta`: `id`, `name`, `location`; `gtin` viene del producto |
| «Top Rotación: Los Eurogames… incrementaron un 22% la retención de clientes frecuentes» | — | **sin endpoint**: no hay retención de clientes ni KPI de rotación por línea |
| «Admin Master», «superuser@ludikard.cr», «ADMINISTRADOR» | `GET /api/v1/usuarios/perfil` (o `GET /api/v1/usuarios/{id}`) | `UsuarioRespuesta`: `id`, `username`, `first_name`, `last_name`, `email`, `phone_number`, `avatar_url`, `role`, `is_active`, `joined_at`, `last_login` |
| «ENGINE READY», «HOST: 127.0.0.1:1433», «MSSQL v16.0 ONLINE», «TRAN ISOLATION: RC», «ACID ENGINE», «CR-UTC-6», «ACID COMMIT» | `GET /health_router/health` (público) | devuelve `{"status":"ok","service":"ludikard-backend"}` — **el resto son literales**: sin endpoint |

### Acciones → endpoint

| Control | Endpoint | Body esperado |
|---|---|---|
| «Actualizar (F5)» (`onclick="location.reload()"`) | recargar `r4`, `r10`, `pedidos/admin/listar`, `inventario/bajo-minimo` | — |
| Select de período (`Mes Actual (Octubre 2024)` / `Hoy (24 Octubre 2024)` / `Últimos 7 días` / `Año Fiscal 2024`) | `GET /api/v1/reportes/r4/evolucion-mensual?anio=` y `r10/resumen-pedidos?desde=&hasta=` | — |
| «+ Registrar Movimiento / Pedido» (`href="inventario.html"`) | navegación → `GET /api/v1/inventario/bodegas` + `POST /api/v1/inventario/movimientos` | — |
| «Ver todos (428)» (`href="pedidos.html"`) | `GET /api/v1/pedidos/admin/listar` | — |
| 5 × «Ver» (`href="pedidos.html"`) | `GET /api/v1/pedidos/{id}` · `GET /api/v1/pedidos/{id}/pdf` | — |
| «Ver Almacén» / «Ir a Inventario y Gestionar Compras» | `GET /api/v1/inventario/stock` · `GET /api/v1/inventario/bajo-minimo` | — |
| «Ir a la Tienda Client» | `GET /api/v1/productos` (público) · `GET /api/v1/productos/destacados` | — |
| 12 enlaces del menú lateral | ver el índice de §5 | — |

### Faltantes

1. **Agregados de dashboard**: proyección de cierre, meta de presupuesto, tasa de crecimiento, acumulado semestral
   y «pedidos registrados» como total: no hay endpoint de KPIs (los reportes son `list[object]` sin total).
2. **Ventas por línea/categoría**: no existe endpoint (R2 es cliente×categoría, R7 es por producto).
3. **Retención de clientes / «Top Rotación»**: sin endpoint.
4. **Estado del motor SQL** (`HOST`, `SPID`, isolation level, «ACID COMMIT»): sin endpoint; `GET /health_router/health`
   solo dice `{"status":"ok"}`.
5. **Etiquetas de estado** («En preparación», «Confirmado», «Enviado», «Entregado», «Cancelado») hay que traducirlas
   a `status` del API (`processing`, `confirmed`, `shipped`, `delivered`, `cancelled`).
6. ~~La pantalla **no tiene JS propio**~~ ✅ **resuelto**: existe `admin/js/dashboard.js` (ronda 3c).

### Estado actual (frontend conectado a la API)

**Conectado:**

- Select de período (mes actual, mes anterior, últimos 7 días, año en curso) que
  define el rango de fechas de todas las consultas.
- Ventas del período: `GET /api/v1/reportes/r4/evolucion-mensual?anio=` (serie
  mensual) y `GET /api/v1/reportes/r9/comparacion-temporal?anio=` (variación
  porcentual, en unidades de porcentaje: `variacion_porcentual`).
- Pedidos y ticket promedio: `GET /api/v1/reportes/r10/resumen-pedidos` con
  `desde`/`hasta`; el ticket se calcula **en cliente** como `ingresos / pedidos`
  (la API no trae un total de pedidos).
- Últimos pedidos: `GET /api/v1/pedidos/admin/listar` y, para el nombre del
  cliente, `GET /api/v1/clientes/{user_id}`.
- Stock crítico: `GET /api/v1/inventario/bajo-minimo` (`current_quantity`,
  `min_stock`, `missing_units`, `suggested_restock`).
- Distribución por categoría: `GET /api/v1/reportes/r7/rentabilidad?anio=`,
  sumando `ingresos` por `categoria_nombre` en cliente (no existe endpoint de
  ventas por categoría).
- Estado del backend: `GET /health_router/health` → «API en línea» /
  «API sin conexión». La cabecera común lo comprueba cada 15 segundos en las
  once pantallas de administración, con un tiempo límite de 2,5 segundos.

**Ocultado / eliminado (sin soporte en el contrato):**

- Acumulado semestral, meta de presupuesto, proyección de cierre, retención y
  «Top Rotación»; el estado interno del motor SQL (`ENGINE READY`,
  `HOST: 127.0.0.1:1433`, `MSSQL v16.0 ONLINE`, `TRAN ISOLATION: RC`,
  `ACID ENGINE`, `CR-UTC-6`). El chip de estado se sustituyó por el resultado
  real de `GET /health_router/health`.

**Pendiente:** ninguno funcional de esta pantalla.

---

## A2. Gestión de Productos y Catálogo Maestro

**Archivos:** `frontend/admin/html/productos.html` · `frontend/admin/js/productos.js`
**Rol:** admin

### Datos quemados → endpoint

| Dato en pantalla (valor literal) | Endpoint | Campos exactos de la respuesta |
|---|---|---|
| Tabla de **5 filas**: `Dune: Imperium` (`LDK-DUN-002` / `8435407632918`, «Dire Wolf / Asmodee», «ID #101», «Juego Base», «2 Expansiones → Rise of Ix, Immortality», `₡45 900` / «Neto: ₡40 619», «14 un. (Stock OK)», «Activo»); `Dune: Rise of Ix` (`LDK-DUN-EXP01`, «Expansión», «FK: Dune: Imperium (#101)», `₡27 500` / «Neto: ₡24 336», «3 un. (Mínimo: 4)»); `Isla de Monstruos: Abismo` (`DEV-IM-EXP02`, «Sin Vinculación», «NULL (Requiere Base)», «Bloqueado para venta online», `₡18 900`, «8 un. (Retenido)», «Incompleto»); `Catan: El Juego` (`LDK-CAT-001`, «4 Expansiones», `₡32 000`, «0 un. (Agotado)», «Preventa»); `Fundas Dragon Shield Matte Clear (100)` (`SLV-STD-100`, «Accesorio», «Independiente (N/A)», `₡8 500`, «42 un. (Stock OK)») | `GET /api/v1/productos/admin/listar` (`busqueda`, `marca_id`, `categoria_id`, `precio_min`, `precio_max`, `is_active`, `orden`, `offset`, `limit`=50) | `ProductoRespuesta`: `id`, `gtin`, `name`, `price`, `discount`, `description`, `brand`, `brand_name`, `category_ids[]`, `category_names[]`, `image_urls[]`, `is_active`, `is_expansion`, `base_game_id`, `is_preorder`, `release_date`, `stock_total`, `calificacion_promedio`, `resenas_count`, `created_at`, `updated_at` |
| Editorial por fila («Dire Wolf / Asmodee», «Devir Iberia», «Arcane Tinmen») | `GET /api/v1/marcas` | `MarcaRespuesta`: `id`, `name`, `web_url`, `slug`, `logo_url`, `description`, `is_active`, `created_at`, `updated_at` |
| «Relación / Dependencia FK», «2 Expansiones», «FK: Dune: Imperium (#101)», «NULL (Requiere Base)» | idem + `GET /api/v1/productos/{producto_id}` | `base_game_id`, `is_expansion` — **el conteo de hijas por base hay que calcularlo** |
| «Existencias» (14 un., 0 un., 3 un. «Mínimo: 4») | `GET /api/v1/inventario/stock` / `GET /api/v1/inventario/stock/{producto_id}` | `StockRespuesta`: `id`, `warehouse_id`, `warehouse_name`, `product_id`, `product_name`, `quantity`, `min_stock` |
| Imágenes de producto (6 URLs `lh3.googleusercontent.com/aida-public/…`) | `GET /api/v1/productos/{id}` | `image_urls[]`; alta: `POST /api/v1/productos/{producto_id}/imagenes` |
| KPI «Catálogo Total 58 (42 Base • 12 Expansiones • 4 Accesorios)» | `GET /api/v1/productos/admin/listar` | `is_expansion`, `is_preorder`, `category_ids[]` — conteo en cliente |
| KPI «Precio Promedio (PVP) ₡28 450», «Precio base: ₡25 177» | `GET /api/v1/productos/admin/listar` | `price`; el **precio base** podría salir de `cost`, que **solo existe en `GET /api/v1/productos/{id}`** (`ProductoDetalle.cost`) |
| KPI «Expansiones Mapeadas 12 en 7 Juegos Base 92%», «Alerta Relacional 1 — Expansión Huérfana / FK_JuegoBaseID IS NULL» | idem | `base_game_id` nulo + `is_expansion` |
| «Neto: ₡40 619» (precio ÷ 1.13) | — | **sin endpoint**: el «neto» se calcula en cliente y **el IVA no existe** en la BD (§3) |
| Modal: nombre, SKU, GTIN, editorial, categorías, tipo (Juego Base / Expansión / Accesorio), precio, costo, stock, reorden, jugadores, duración, edad, estado de publicación | `POST /api/v1/productos` | body `ProductoCrear`: `gtin`*, `name`*, `price`*, `description`, `brand`*, `category_ids[]`, `is_expansion`, `base_game_id`, `is_preorder`, `release_date`, `image_urls[]`, `discount` → **201** `ProductoRespuesta` |
| Edición | `PUT /api/v1/productos/{producto_id}` | body `ProductoActualizar`: `gtin`, `name`, `price`, `discount`, `description`, `brand`, `is_expansion`, `base_game_id`, `is_preorder`, `release_date` — **`category_ids` NO se admite** (`extra="forbid"` ⇒ 422 si se envía) |
| «Vincular» / «Desvincular» del juego base | `PUT /api/v1/productos/{producto_id}` | `{"base_game_id": <id>}` o `{"base_game_id": null}` |
| «Eliminar lógico» | `PUT /api/v1/productos/{producto_id}/estado` | `{ "is_active": false }` → `ProductoRespuesta` |
| «Alta Pre-Compra en Tienda» (checkbox), «Jugadores 1-4», «45-60 min», «14+ años», «Costo Adquisición (CRC) 16500», «Punto Reorden Mínimo 3» | — | **sin endpoint**: no hay campos de ficha lúdica, de alerta pre-compra ni de punto de reorden en el producto (el `min_stock` vive en el inventario, `GET /api/v1/inventario/stock`) |
| Asignación de categorías («Estrategia & Gestión de Recursos», «Eurogame Económico», «Familiar / Fiesta», «Deckbuilding / Cartas») | `GET /api/v1/categorias` (para el select) + `POST /api/v1/productos/{producto_id}/categorias/{categoria_id}` / `DELETE /api/v1/productos/{producto_id}/categorias/{categoria_id}` | `CategoriaRespuesta`: `id`, `name`, `is_active`, `created_at`, `updated_at` |
| Preventas del producto (badge «Preventa», select «En Preventa Activa») | `GET /api/v1/preventas/productos/{producto_id}` (admin) · `GET /api/v1/preventas/pendientes` (admin, `producto_id`, `offset`=0, `limit`=50) | `PreventaRespuesta`: `id`, `user_id`, `product_id`, `producto_nombre`, `usuario_nombre`, `email`, `canal_preferido`, `correo`, `telefono`, `estado`, `estado_lanzamiento`, `fecha_registro`, `fecha_notificacion` |
| «Auditoría de Cambios» | `GET /api/v1/auditoria?entidad=products` (admin) | `AuditoriaRespuesta`: `id`, `entity_name`, `entity_id`, `field_name`, `old_value`, `new_value`, `changed_by`, `changed_at` — el diff del precio sale de `old_value`/`new_value` |

### Acciones → endpoint

| Control | Endpoint | Body esperado |
|---|---|---|
| «+ Registrar Nuevo Producto» / `#btnOpenNewProduct` | abrir modal → `POST /api/v1/productos` | ver `ProductoCrear` |
| Modal `#modalNewProduct` (`onsubmit`) «Guardar Producto en SQL Server» | `POST /api/v1/productos` | `{ "gtin": …, "name": …, "price": …, "description": …, "brand": …, "category_ids": [...], "is_expansion": …, "base_game_id": …, "is_preorder": …, "release_date": …, "image_urls": [...], "discount": … }` |
| Botón «Corregir» / «Vincular» (`drawerExpansionTool`) | `PUT /api/v1/productos/{id}` | `{"base_game_id": <id>}` |
| «Desvincular (Solo Standalone)» | `PUT /api/v1/productos/{id}` | `{"base_game_id": null}` |
| Botón eliminar (fila Dune) | `PUT /api/v1/productos/{id}/estado` | `{ "is_active": false }` |
| 4 botones de fila: «Editar Producto» / «Gestionar Jerarquía» / «Reasignar Juego Base» / «Eliminar lógico» | `PUT /api/v1/productos/{id}` · `PUT /api/v1/productos/{id}/estado` | idem |
| Buscador, selects «Tipo»/«Editorial»/«Estado», pills, «Restablecer filtros» | `GET /api/v1/productos/admin/listar` | query `busqueda`, `marca_id`, `categoria_id`, `precio_min`, `precio_max`, `is_active`, `orden`, `offset`, `limit` — el filtro «Stock Crítico/Agotado» **no es parámetro**: usar `GET /api/v1/inventario/bajo-minimo` |
| Paginación «1 de 6», «Registros 1-5 de 58» | `GET /api/v1/productos/admin/listar?offset=&limit=` | la respuesta **no trae total** (§2) |
| «Exportar (CSV / SQL)» | — | **sin endpoint**: solo hay exportación para R1–R10 (`GET /api/v1/reportes/{codigo}/csv`) |
| Notificar lanzamiento de una preventa (no hay botón equivalente en la UI) | `POST /api/v1/preventas/{suscripcion_id}/notificar` | sin body → **204**; solo marca `estado="notificado"` (**no envía correo**: ver §6) |
| «Auditoría de Cambios» | `GET /api/v1/auditoria?entidad=products` (admin) | `field_name`, `old_value`, `new_value`, `changed_by`, `changed_at` |

### Faltantes

1. **«SKU»**: `ProductoRespuesta` solo tiene `gtin` (el «SKU» quemado `LDK-DUN-002` no existe como campo).
2. **«Precio Neto» e «IVA Desglosado ₡3 095»**: no hay IVA en la BD; el «neto» se calcula en cliente (§3).
3. **Exportación del catálogo (CSV/SQL)**: sin endpoint (la auditoría de cambios sí está cubierta desde V8).
4. **Ficha técnica lúdica** (jugadores, duración, edad) y **flag «Alerta Pre-Compra en Tienda»**: sin campos.
5. **Existencias por fila** requieren composición de `productos/admin/listar` + `inventario/stock`.
6. **«Punto Reorden»** en el alta del producto: `min_stock` se administra en inventario, no en el producto.
7. ~~La pantalla **no tiene JS propio**~~ ✅ **resuelto**: existe `admin/js/productos.js` (ronda 3a).

### Estado actual (frontend conectado a la API)

**Conectado:**

- Listado: `GET /api/v1/productos/admin/listar` con `busqueda`, `marca_id`,
  `categoria_id`, `is_active`, `orden`, `offset` y `limit` (paginación con
  `limit + 1`). La columna de identidad muestra el **GTIN real** y, cuando el
  diseño pide un código con formato, se deriva del id con
  `Ludikard.format.codigo()`.
- Existencias: `GET /api/v1/inventario/stock` (el semáforo de cada fila se
  compone con `quantity`/`min_stock`) y `GET /api/v1/inventario/bajo-minimo`
  para el filtro de stock y el badge del menú.
- Ficha: `GET /api/v1/productos/{id}` para el modal de edición (categorías e
  imágenes actuales).
- Alta: `POST /api/v1/productos` (`ProductoCrear`, con `category_ids` e
  `image_urls`). Edición: `PUT /api/v1/productos/{id}` (`ProductoActualizar`,
  **sin** `category_ids`: las categorías y las imágenes van por sus endpoints
  dedicados). Baja lógica: `PUT /api/v1/productos/{id}/estado`.
- Categorías del producto: `POST`/`DELETE /api/v1/productos/{id}/categorias/{categoria_id}`.
- Imágenes: `POST /api/v1/productos/{id}/imagenes`.
- Preventas: `GET /api/v1/preventas/productos/{id}` y
  `POST /api/v1/preventas/{suscripcion_id}/notificar` (204: **solo registra**
  el estado, no envía correo ni SMS; la pantalla lo advierte).
- Auditoría: `GET /api/v1/auditoria?entidad=products` en un modal (la fila la
  llena el trigger de precio, así que solo hay entradas si cambió el precio).
- Conteos de títulos por marca y por categoría: composición con
  `GET /api/v1/productos/admin/listar` (`brand`, `category_ids[]`).

**Ocultado / eliminado (sin soporte en el contrato):**

- Exportación del catálogo (CSV/SQL), «Precio Neto» e impuestos, la ficha
  lúdica (jugadores, duración, edad) y el «Punto Reorden» del producto (el
  `min_stock` real vive en el inventario). El estado de preventa del producto
  sí tiene campo: `is_preorder`.

**Pendiente:** ninguno funcional de esta pantalla.

---

## A3. Marcas y Editoriales

**Archivos:** `frontend/admin/html/marcas.html` · `frontend/admin/js/marcas.js`
**Rol:** admin

### Datos quemados → endpoint

| Dato en pantalla (valor literal) | Endpoint | Campos exactos de la respuesta |
|---|---|---|
| Tabla de **7 filas**: `Devir Iberia` (`DEVIR-ES`, España · Barcelona, 18 Títulos 31%, `distribucion.latam@devir.com`, `+34 93 226 56 86 / CR ext. 402`, ACTIVA, `https://devir.es`); `Dire Wolf Digital` (`DIREWOLF-US`, Denver, 5 Títulos 9%); `Asmodee Group` (`ASMODEE-FR`, Guyancourt, 12 Títulos 21%); `Arcane Tinmen` (`ARCANETIN-DK`, Aarhus, 4 Accesorios); `Stonemaier Games` (`STONEMAIER-US`, St. Louis, 3 Títulos 5%); `Ludikard Ediciones CR` (`LUDIKARD-CR`, San José, 2 Títulos); `Feuerland Spiele` (`FEUERLAND-DE`, Limburg, 0 Títulos «Sin Mapear», **EN PAUSA**) | `GET /api/v1/marcas` (`busqueda`, `is_active`, `offset`, `limit`=100) | `MarcaRespuesta`: `id`, `name`, `web_url`, `slug`, `logo_url`, `description`, `is_active`, `created_at`, `updated_at` |
| KPI «Total Editoriales 24 Activas», «19 Internacionales • 5 Nacionales/CR» | idem | `is_active`; el corte internacional/nacional **no existe** |
| KPI «Juegos Mapeados 58 Títulos (42 Base • 16 Expansiones)», «Mayor Distribución: Devir Iberia 18 Títulos 31%» | `GET /api/v1/productos/admin/listar` (conteo por `brand`) | `brand`, `is_expansion` — **no hay endpoint de títulos por marca**: composición |
| «Títulos en Catálogo» por fila (18/5/12/4/3/2/0) y «% Catálogo» | idem | composición |
| «País de Origen y Sede» (España · Barcelona, Cataluña / Denial…) | — | **sin endpoint**: `brands` no tiene país ni ciudad |
| «Contacto B2B Costa Rica» (email + teléfono + «CR ext. 402») | — | **sin endpoint**: solo existe `description` libre, `logo_url`, `web_url` |
| «Integridad Relacional 0 Conflictos / ON DELETE RESTRICT / ACTIVA» | — | **sin endpoint**: lo garantiza el motor |
| Modal FK «SQL SERVER EXCEPTION 547», «FK_Productos_Editoriales», «dbo.Ludikard_Prod» | — | **sin endpoint**: la API homogeneiza los errores (409/404/422), no devuelve el mensaje T-SQL |
| Drawer: `#brandName`, `#brandSlug`, `#brandCountry` (8 valores), `#brandWeb`, `#brandContact`, `#brandClientFilter`, `#brandDirectDist`, `#linkedTitlesCount` | `POST /api/v1/marcas` / `PUT /api/v1/marcas/{marca_id}` | body `MarcaCrear`: `name`*, `web_url`, `slug`*, `logo_url`, `description` → **201** `MarcaRespuesta`; `MarcaActualizar`: `name`, `web_url`, `slug`, `logo_url`, `description` — **`brandCountry`, `brandClientFilter` y `brandDirectDist` no existen** |
| «Mostrando 6 de 24 editoriales», paginación 1/2/3 | `GET /api/v1/marcas?offset=&limit=` | sin total en la respuesta |

### Acciones → endpoint

| Control | Endpoint | Body esperado |
|---|---|---|
| «+ Nueva Marca / Editorial» → `openDrawer('new')` | `POST /api/v1/marcas` | `{ "name": …, "slug": …, "web_url": …, "logo_url": …, "description": … }` |
| 7 × «Editar Marca» → `openDrawer('edit', …)` | `PUT /api/v1/marcas/{marca_id}` | `{ "name": …, "slug": …, "web_url": …, "logo_url": …, "description": … }` |
| 6 × `lock_clock` («FK protegida») → `triggerFKConstraintWarning(...)` | — | **sin endpoint**: el conteo de títulos hay que calcularlo con `GET /api/v1/productos/admin/listar` filtrando `brand` |
| `delete` (Feuerland Spiele) → `promptSoftDelete(...)` | `PUT /api/v1/marcas/{marca_id}/estado` | `{ "is_active": false }` |
| 6 × «Ver Catálogo de …» | `GET /api/v1/productos/admin/listar?marca_id=` | — |
| «Guardar Cambios (sp_GuardarEditorial)» (`#brandForm`) | `POST /api/v1/marcas` / `PUT /api/v1/marcas/{id}` | idem — el JS **solo lee `#brandName`** |
| «Aplicar Soft-Delete (Pausar)» | `PUT /api/v1/marcas/{id}/estado` | `{ "is_active": false }` |
| `#searchInput` → `filterBrands()` | `GET /api/v1/marcas?busqueda=` | — |
| `#statusFilter` (ALL/ACTIVA/PAUSA) | `GET /api/v1/marcas?is_active=` | — |
| `#countryFilter` (7 países) | — | **sin endpoint**: no hay campo de país |
| `#sortFilter` (`NAME_ASC`, `TITLES_DESC`, `POPULARITY_DESC`) | `TITLES_DESC` → composición con `productos/admin/listar`; `POPULARITY_DESC` → `GET /api/v1/reportes/r3/ventas-mensuales-marca` | — |
| «Exportar (CSV / SQL)», «Ver Auditoría» | — | **sin endpoint** |

### Faltantes

1. **País de origen y sede** por marca.
2. **Contacto B2B** (email, teléfono, extensión).
3. **Conteo de títulos por marca** y «% del catálogo»: composición, no endpoint.
4. **«0 Conflictos» / verificación ON DELETE RESTRICT**: sin endpoint.
5. **Excepción FK con mensaje T-SQL**: sin endpoint.
6. `#brandCountry`, `#brandClientFilter`, `#brandDirectDist`: no existen en el contrato.
7. Filtro por país y orden por facturación: sin soporte.
8. Exportación de marcas y auditoría: sin endpoint.

### Estado actual (frontend conectado a la API)

**Conectado:**

- Listado: `GET /api/v1/marcas` con `busqueda`, `is_active`, `offset` y
  `limit` (máximo 100, paginación con `limit + 1`).
- Alta: `POST /api/v1/marcas` (`MarcaCrear`: `name`, `slug`, `web_url`,
  `logo_url`, `description`). Edición: `PUT /api/v1/marcas/{id}`
  (`MarcaActualizar`). Baja lógica: `PUT /api/v1/marcas/{id}/estado`.
- Conteo de títulos por marca: composición en cliente con
  `GET /api/v1/productos/admin/listar` (`brand`).

**Ocultado / eliminado (sin soporte en el contrato):**

- País de origen y sede, contacto B2B, «0 Conflictos» y la verificación de
  integridad referencial, la exportación y el «Ver Auditoría».

**Pendiente:** ninguno funcional de esta pantalla.

---

## A4. Categorías y Mecánicas

**Archivos:** `frontend/admin/html/categorias.html` · `frontend/admin/js/categorias.js`
**Rol:** admin

### Datos quemados → endpoint

| Dato en pantalla (valor literal) | Endpoint | Campos exactos de la respuesta |
|---|---|---|
| Tabla de **7 filas**: `CAT-01` «Eurogames & Estrategia» (slug `eurogames-estrategia`, «EUR», «Categoría Principal / Nivel 0 • Raíz», descripción, 22 Títulos 38%); `CAT-02` «TCG & Juegos de Cartas Coleccionables» (12 Títulos); `CAT-03` «Juegos Familiares & Party» (14); `MEC-01` «Deck Building» (9, «Mecánica de Juego / Faceta Transversal»); `MEC-02` «Colocación de Trabajadores» (8); `CAT-04` «Accesorios y Protección» (4); `CAT-05` «Miniaturas & Temáticos (Ameritrash)» (0, «Inactivo / Borrador») | `GET /api/v1/categorias` (`busqueda`, `is_active`, `offset`, `limit`=100) | `CategoriaRespuesta`: `id`, `name`, `is_active`, `created_at`, `updated_at` — **solo el nombre y el booleano** |
| Código `CAT-01`/`MEC-01` y slug (`eurogames-estrategia`) | — | **sin endpoint**: `categories` no tiene código ni slug |
| Tipo y jerarquía («Nivel 0 • Raíz», «Faceta Transversal», padre, `SUBCAT-01`) | — | **sin endpoint**: no hay autorrelación |
| Descripción y «Ejemplos: Dune, Ark Nova, Carcassonne» | — | **sin endpoint**: `name` es de 100 chars, no hay `description` |
| «22 / 12 / 14 / 9 / 8 / 4 / 0 Títulos», «38% del catálogo • 16 Base • 6 Exp» | `GET /api/v1/productos/admin/listar` (conteo por `category_ids`) | `category_ids[]`, `category_names[]`, `is_expansion` — composición |
| KPI «TOTAL TAXONOMÍAS 16 Activas (10 Principales • 6 Mecánicas)» | `GET /api/v1/categorias` | conteo en cliente; el desglose Principal/Mecánica **no existe** |
| KPI «SKUS MAPEOS 58 (42 Base • 16 Expansiones)», «MAYOR CONCENTRACIÓN Eurogames 22 Títulos 38%», «0 Huérfanos» | `GET /api/v1/productos/admin/listar` | composición |
| Estados «Visible en Menú y Home» / «Filtro Activo en Catálogo» / «Inactivo / Borrador» | `GET /api/v1/categorias?is_active=` | `is_active` (booleano) — «visible en home» y «filtro» **no tienen campo** |
| Drawer: `#formCategoriaCodigo`, `#formCategoriaNombre`, `#formCategoriaSlug`, `#formCategoriaTipo`, `#formCategoriaPadre`, `#formCategoriaDesc`, `#formCheckMenu`, `#formCheckFiltro` | `POST /api/v1/categorias` / `PUT /api/v1/categorias/{id}` / `PUT /api/v1/categorias/{id}/estado` | `CategoriaCrear`: `name`* → **201**; `CategoriaActualizar`: `name`; `CategoriaEstado`: `is_active`* — **slug, tipo, padre, descripción y flags no existen** |
| Árbol del modal («CAT-01 → MEC-01, MEC-02», «CAT-02 → SUBCAT-01») | — | **sin endpoint**: `GET /api/v1/categorias` es plano |
| «Mostrando 7 de 16 taxonomías», paginación 1/2 | `GET /api/v1/categorias?offset=&limit=` | sin total |

### Acciones → endpoint

| Control | Endpoint | Body esperado |
|---|---|---|
| «+ Nueva Categoría / Mecánica» | `POST /api/v1/categorias` | `{ "name": <#formCategoriaNombre> }` |
| 7 × «Editar Categoría/Mecánica» | `PUT /api/v1/categorias/{categoria_id}` | `{ "name": … }` |
| 7 × «Ver N SKUs Asociados» | `GET /api/v1/productos/admin/listar?categoria_id=` | — |
| `delete_forever` de CAT-05 | `PUT /api/v1/categorias/{id}/estado` | `{ "is_active": false }` — **no existe `DELETE /api/v1/categorias/{id}`** |
| `#categoriaSearchInput` → `filterTable()` | `GET /api/v1/categorias?busqueda=` | — |
| `#tipoFilter` (principal/mecánica/subcategoría) | — | **sin endpoint**: no hay parámetro «tipo» |
| `#estadoFilter` | `GET /api/v1/categorias?is_active=` | parcial |
| `#ordenFilter` / reset | `GET /api/v1/categorias?offset=&limit=` | — |
| `#formCategoriaNombre` → `autoGenerateSlug(...)` | — | **el slug no tiene destino en la API**: `POST /api/v1/categorias` solo acepta `name` |
| «Guardar Transacción (COMMIT)» (`#categoryForm`) | `POST /api/v1/categorias` / `PUT /api/v1/categorias/{id}` | `{ "name": … }` |
| «Exportar (CSV / SQL)», «Ver Auditoría» | — | **sin endpoint** |

### Faltantes

1. **Código, slug, tipo, padre/jerarquía, descripción, «Ejemplos» y flags de storefront (menú/home/filtro)**:
   no existen en el contrato → casi toda la tabla y el drawer son no representables.
2. **Borrado de categoría**: no hay `DELETE`; solo baja lógica con `PUT /categorias/{id}/estado`.
3. **Conteo de títulos por categoría** y «% del catálogo»: composición.
4. **Árbol de jerarquía**: sin endpoint.
5. **Filtro por tipo**: sin parámetro.
6. Exportación y auditoría: sin endpoint.

### Estado actual (frontend conectado a la API)

**Conectado:**

- Listado: `GET /api/v1/categorias` con `busqueda`, `is_active`, `offset` y
  `limit` (máximo 100, paginación con `limit + 1`).
- Alta: `POST /api/v1/categorias` (`CategoriaCrear`: solo `name`). Edición:
  `PUT /api/v1/categorias/{id}` (`CategoriaActualizar`). Baja lógica:
  `PUT /api/v1/categorias/{id}/estado`.
- Conteo de títulos por categoría: composición en cliente con
  `GET /api/v1/productos/admin/listar` (`category_ids[]`).

**Ocultado / eliminado (sin soporte en el contrato):**

- Código, slug, tipo, padre/jerarquía, descripción, «Ejemplos» y los flags de
  storefront (menú/home/filtro). El código que se ve en la tabla se deriva del
  id real con `Ludikard.format.codigo()`.

**Pendiente:** ninguno funcional de esta pantalla.

---

## A5. Gestión de Pedidos y Despacho

**Archivos:** `frontend/admin/html/pedidos.html` · `frontend/admin/js/pedidos.js`
**Rol:** admin (salvo `PUT /pedidos/{id}/cancelar` y `GET /pedidos/{id}`, que aceptan cualquier autenticado)

### Datos quemados → endpoint

| Dato en pantalla (valor literal) | Endpoint | Campos exactos de la respuesta |
|---|---|---|
| Badge «5 registros mostrados» y filas de la tabla | `GET /api/v1/pedidos/admin/listar` (`estado`, `cliente_id`, `desde`, `hasta`, `offset`=0, `limit`=100) | `id`, `user_id`, `status`, `total_price`, `discount`, `created_at`, `updated_at` |
| «N° Pedido» `#LDK-2024-8905` | idem | `id` |
| «24 Oct, 15:42» | idem | `created_at` |
| «₡58,800» / «₡64,500» / «₡72,000» / «₡28,500» / «₡89,000» | idem | `total_price` (entero CRC) |
| «Confirmado» / «En preparación» / «Enviado» / «Entregado» / «Cancelado» | idem | `status` (`pending`\|`confirmed`\|`processing`\|`shipped`\|`delivered`\|`completed`\|`cancelled`\|`refunded`) |
| «Mariana Villalobos», «Carlos Mora Solano», «Esteban Barquero», «Valeria Chinchilla», «Andrés Monge R.» | `GET /api/v1/clientes/{cliente_id}` (admin) | `first_name`, `last_name`, `username`, `email`, `phone_number` — **ojo**: el listado de pedidos **no** trae nombre de cliente, solo `user_id` |
| «1-1582-0492» (cédula) | — | **sin endpoint**: la BD no guarda cédula; `ClienteRespuesta` no la tiene |
| «Montes de Oca, SJ» (provincia del cliente) | `GET /api/v1/pedidos/{pedido_id}` | `shipping.province`, `shipping.city`, `shipping.zip_code`, `shipping.line_1`, `shipping.line_2` |
| «Dune: Imperium + Auge Ix», «2 artículos • 1.8 kg» | `GET /api/v1/pedidos/{pedido_id}` | `details[]` → `PedidoDetalleLinea`: `id`, `product_id`, `name`, `quantity`, `price`, `discount` — el **peso en kg no existe** |
| «SINPE VERIF.» / «TARJETA (VISA)» / «TARJETA (MC)» | `GET /api/v1/pedidos/{pedido_id}` | `payment` → `PedidoPago`: `id`, `method`, `amount`, `reference`, `status`, `created_at` (`method` ∈ `credit_card`\|`paypal`\|`bank_transfer`\|`cash_on_delivery`) |
| «MOOV-CR-899182» (guía) / «Firma receptor OK» | — | **sin endpoint**: ni courier ni guía son campos de la API |
| «Subtotal ₡49,823» | `GET /api/v1/pedidos/{pedido_id}` | `subtotal` |
| «Tarifa Envío (GAM Express) ₡2,500» | idem | `shipping_cost` |
| Cobertura por provincia/ciudad (para el select de envío del despacho) | `GET /api/v1/envios/zonas` (cualquier autenticado) | `ZonaEnvioRespuesta`: `id`, `name`, `province`, `city`, `is_active` |
| Costo de envío a un destino | `GET /api/v1/envios/costo?provincia=&ciudad=&subtotal=` (cualquier autenticado) | `CostoEnvioRespuesta`: `provincia`, `ciudad`, `subtotal`, `costo` — destino sin cobertura ⇒ **409** `50023 [ENVIO_SIN_ZONA]` |
| «Impuestos incluidos en el precio (sin IVA por separado) —» | — | **sin endpoint y sin campo**: la BD no tiene IVA (política de precios, §3) |
| «Total Orden ₡52,323» | idem | `total_price` |
| «1x ₡38,000» / «1x ₡20,800» | idem | `details[].price` (precio histórico congelado por línea) |
| «SKU: DUNE-IMP-ES», «Pasillo 3-B» | idem | `details[].product_id` → se une con `GET /api/v1/productos/{producto_id}` → `gtin`, `name`; el **pasillo no existe** |
| «KARDEX DEDUCIDO» | — | **sin endpoint**: es el estado del inventario; lo más cercano es `GET /api/v1/inventario/stock/{producto_id}` (`quantity`, `min_stock`) y `GET /api/v1/inventario/movimientos` (`action`, `reason`, `old_quantity`, `new_quantity`) |
| «GAM EXPRESS», «De la Iglesia de Fátima, 250m Sur…», «Waze Pin: 9.9328° N, -84.0519° W» | `GET /api/v1/pedidos/{pedido_id}` + `GET /api/v1/direcciones/{direccion_id}` | `shipping.*` y `DireccionRespuesta`: `id`, `user_id`, `province`, `city`, `zip_code`, `line_1`, `line_2`, `latitude`, `longitude` — **el pin Waze no existe**: solo `latitude`/`longitude` |
| «Pedidos Activos del Día 38», «+14% vs ayer» | `GET /api/v1/pedidos/admin/listar` + conteo por `status` en cliente | (el API no trae el total; hay que agregarlo en el frontend) |
| «14 Prep • 12 Conf • 12 Ruta» y la barra 37%/31%/32% | idem, contando `status` | `status` |
| «Completados Hoy 46», «Todos 38», «Por Preparar 14», «Listos para Envío 12», «En Ruta Courier 12» | idem, filtrando `estado` + `desde`/`hasta` | `status`, `created_at` |
| «Tiempo Prom. Despacho 4.2 hrs», «SLA < 6 hrs» | — | **sin endpoint**: no hay tiempo de despacho ni SLA |
| «Valor en Despacho Hoy ₡2,840,500», «28 bultos procesados» | `GET /api/v1/pedidos/admin/listar` | `total_price` (suma) — el **nº de bultos no existe** |
| «Alertas de Entrega 2 Incidencias», «1 dirección Cartago • 1 reintento Alajuela» | — | **sin endpoint**: no hay incidencias de entrega |
| «8 UNIDADES EN RUTA», «RUTA 01: San Pedro - Curridabat - Cartago Centro», «PRÓXIMO DESTINO: Barrio Dent (16:35)» | — | **sin endpoint**: no hay rutas de reparto ni ETA |
| «Mostrando 1 - 5 de 38 órdenes activas», páginas 1/2/3 | `GET /api/v1/pedidos/admin/listar` con `offset`/`limit` | la respuesta **no trae total**: hay que pedir `limit+1` (ver §2) |

### Acciones → endpoint

| Acción (UI) | Endpoint | Body esperado |
|---|---|---|
| Filtro «Estado: Todos» (`PREP`/`CONF`/`SHIP`/`DELV`/`CANC`) | `GET /api/v1/pedidos/admin/listar` | query `estado=` — **los valores de la UI (`PREP`, `CONF`, `SHIP`, `DELV`, `CANC`) no son los del API**: hay que mapear `PREP→processing`, `CONF→confirmed`, `SHIP→shipped`, `DELV→delivered`, `CANC→cancelled` |
| Filtro «Provincia: Todas / SJ (GAM) / HER / ALA / CAR / RUR» | — | **sin endpoint**: `pedidos/admin/listar` no filtra por provincia |
| Filtro «Pago: SINPE / CARD / B2B» | — | **sin endpoint**: no se puede filtrar por método de pago en el listado |
| Filtro fecha «24 Oct 2024 (Hoy)» | `GET /api/v1/pedidos/admin/listar` | query `desde` / `hasta` |
| Buscador «#Pedido, Cédula, Cliente o N° Guía» | `GET /api/v1/pedidos/admin/listar` + `GET /api/v1/clientes` | `busqueda` **no existe** en `pedidos/admin/listar`; hay que filtrar en cliente o usar `GET /api/v1/clientes?busqueda=` |
| Botón `sync` (Refrescar datos) | — | recarga de la misma consulta |
| Fila / botón `tune` (Ver y Gestionar Orden) | `GET /api/v1/pedidos/{pedido_id}` | — |
| Botón `print` (Imprimir Guía Térmica) | `GET /api/v1/pedidos/{pedido_id}/pdf` | — (devuelve el PDF del **pedido**, no una guía courier) |
| «Exportar Manifiesto (PDF/CSV)» | `GET /api/v1/pedidos/{pedido_id}/pdf` (solo por pedido) | **no hay endpoint de manifiesto ni de CSV de pedidos** |
| «Auditoría (Trigger Log)» | `GET /api/v1/auditoria` | query `entidad=`, `entidad_id=`, `desde=`, `hasta=`, `offset=`, `limit=` → `id`, `entity_name`, `entity_id`, `field_name`, `old_value`, `new_value`, `changed_by`, `changed_at` |
| «+ Registrar Pedido Manual / B2B» | — | **sin endpoint** (`POST /pedidos/confirmar` es del cliente autenticado) |
| Select `#select-estado` (onchange `validateGuideRequirement`) | `PUT /api/v1/pedidos/{pedido_id}/estado` | `{ "status": "<pending\|confirmed\|processing\|shipped\|delivered\|completed\|cancelled\|refunded>" }` — el SP valida la transición contra `dbo.order_status_transitions`; una transición inválida → **409** |
| Select `#select-courier` (`MOOVIN`/`CCR`/`LUDI`) | — | **sin endpoint**: `PedidoEstado` solo acepta `status` |
| Input `#input-guia` (tracking) | — | **sin endpoint** |
| «Guardar y Emitir Guía (COMMIT TRAN)» (`onsubmit`) | `PUT /api/v1/pedidos/{pedido_id}/estado` | `{ "status": "<estado del select>" }` |
| Estado del envío de un pedido (columna «En Ruta» / «Entregado») | `PUT /api/v1/envios/{envio_id}/estado` (admin) | body `EnvioEstado`: `{ "status": "<pending\|preparing\|shipped\|delivered\|failed\|returned>" }` → **200** `{"id": <envio_id>, "status": "<estado>"}` — el `envio_id` sale de `GET /api/v1/pedidos/{id}` → `shipping.id` |
| «Cancelar Pedido (sp_RevertirReservaStock)» (`confirmCancelOrder`) | `PUT /api/v1/pedidos/{pedido_id}/cancelar` **o** `PUT /api/v1/pedidos/{pedido_id}/estado` con `status="cancelled"` | `PedidoCancelar`: `{ "motivo": "..." }` — la cancelación reintegra stock **una sola vez**; la 2.ª ⇒ **409** `50005 [CANCELACION_YA_APLICADA]` |
| Devoluciones del pedido (motivo, líneas y resolución) | `GET /api/v1/devoluciones/admin/listar?pedido_id=` (admin) · `PUT /api/v1/devoluciones/admin/{devolucion_id}/resolver` (admin) | `DevolucionRespuesta`: `id`, `order_id`, `user_id`, `user_name`, `reason`, `status`, `requested_at`, `resolved_at`, `resolved_by`, `total_amount`, `detail[]` (`product_id`, `product_name`, `quantity`, `unit_price`, `amount`). Resolver: `{ "status": "<aprobada\|rechazada\|completada>" }` |

### Faltantes

1. **Campos de courier y guía** (`#select-courier`, `#input-guia`, «MOOV-CR-899182»): `PedidoEstado` no los admite y `PedidoEnvio` no los tiene (`id`, `address_id`, `province`, `city`, `zip_code`, `line_1`, `line_2`, `status`, `shipping_cost`).
2. **Cédula del cliente**: no existe en `ClienteRespuesta` ni en la BD.
3. **Peso de los artículos** («1.8 kg») y **nº de bultos**: no hay campo.
4. **Pasillo de bodega** («Pasillo 3-B») y **estado «KARDEX DEDUCIDO»**: no hay campo; se podría aproximar con `GET /api/v1/inventario/movimientos`.
5. **Pin Waze**: la BD solo guarda `latitude`/`longitude` decimales.
6. **Filtro por provincia y por método de pago** en el listado de pedidos.
7. **KPIs de despacho**: tiempo promedio, SLA, bultos, incidencias, rutas y ETAs.
8. **Manifiesto (PDF/CSV)** y **alta manual de pedido**.
9. ~~**Devoluciones**~~ ✅ **cubierto desde V8**: la fila #5 muestra «REEMBOLSADO» con `status = cancelled`. Ahora hay motivo y **líneas parciales**:
   `POST /api/v1/devoluciones` (cliente) → `GET /api/v1/devoluciones/admin/listar` (admin) →
   `PUT /api/v1/devoluciones/admin/{id}/resolver` (admin). **Ojo**: el estado del pedido sigue siendo
   `cancelled`/`refunded` según `PUT /api/v1/pedidos/{id}/estado`; la devolución **no** cambia el estado
   del pedido (el reembolso económico se marca aparte).

### Estado actual (frontend conectado a la API)

**Conectado:**

- Listado: `GET /api/v1/pedidos/admin/listar` con `estado`, `cliente_id`, `desde`,
  `hasta`, `offset` y `limit` (máximo 100, paginación con `limit + 1`).
- Detalle: `GET /api/v1/pedidos/{id}` → líneas (`details[]`), envío (`shipping`), pago
  (`payment`), historial (`status_history[]`), `subtotal`, `discount_amount` y
  `shipping_cost`.
- Estado del pedido: `PUT /api/v1/pedidos/{id}/estado` con `{ "status": … }`. El
  selector de destino ofrece **solo** los estados válidos según
  `dbo.order_status_transitions` (el mismo catálogo que valida
  `sp_pedidos_cambiar_estado`): una transición no permitida responde **409** y se
  muestra el mensaje del backend.
- Comprobante: `GET /api/v1/pedidos/{id}/pdf` con `Ludikard.api.descargar` (manda el
  token; un `<a href>` no serviría porque el PDF exige la cabecera `Authorization`).
- Estado del envío: `PUT /api/v1/envios/{id}/estado` con
  `{ "status": "pending|preparing|shipped|delivered|failed|returned" }`.
- Devoluciones: `GET /api/v1/devoluciones/admin/listar` y
  `PUT /api/v1/devoluciones/admin/{id}/resolver` con
  `{ "status": "aprobada|rechazada|completada" }`.
- Nombre del cliente: `GET /api/v1/clientes/{id}` (el listado de pedidos solo trae
  `user_id`).
- Búsqueda: `GET /api/v1/clientes?busqueda=` → `cliente_id`; un texto numérico se
  filtra sobre la página cargada (el listado de pedidos **no** admite `busqueda`).

**Ocultado / eliminado (sin soporte en el contrato):**

- Alta manual/B2B de pedidos, courier y número de guía, KPIs de despacho (tiempo
  promedio, SLA, bultos, incidencias), rutas y ETAs, peso en kg, cédula del
  cliente, «KARDEX DEDUCIDO», pasillo de bodega, pin Waze y manifiesto de pedidos.
- El número de pedido que se ve en la tabla se deriva del id real con
  `Ludikard.format.codigo()` (`LDK-0032`); no existe `#LDK-…` en la base.

**Pendiente:** ninguno funcional de esta pantalla.

---

## A6. Gestión de Promociones y Cupones

**Archivos:** `frontend/admin/html/promociones-y-cupones.html` · `frontend/admin/js/promociones-y-cupones.js`
**Rol:** admin (las lecturas del catálogo de promociones son públicas; **el catálogo de cupones es solo de admin** desde la ronda 3b)

El interruptor usa `PUT /api/v1/promociones/{id}/estado` con `{"is_active": true|false}`.
Si la campaña está vencida, la API devuelve 409 al intentar activarla y el
interruptor recupera su estado anterior.

### Datos quemados → endpoint

| Dato en pantalla (valor literal) | Endpoint | Campos exactos de la respuesta |
|---|---|---|
| Código de campaña `BIENVENIDA-LDK`, `DUNE20`, `ENVIOGRATIS-GAM`, `DEVIR-FIESTA`, `BLACK-FRIDAY-24`, `EXPANSION-BOOST`, `HALLOWEEN24` | `GET /api/v1/promociones/cupones/listar` (`solo_vigentes`, default `true`) — **solo admin** (ronda 3b) | `CuponRespuesta`: `id`, `code`, `discount`, `valid_until`, `created_at`, `updated_at` — **el `code` solo existe en los cupones, no en las promociones** |
| Descripción «Bono 1ª Compra Nuevo Jugador», «Colección Dune: Imperium», «Logística GAM Exclusiva», … | `GET /api/v1/promociones` | `PromocionRespuesta`: `id`, `category_id`, `category_name`, `name`, `description`, `discount`, `start_date`, `end_date`, `is_active`, `created_at`, `updated_at` |
| «10% OFF», «20% OFF», «15% OFF», «30% OFF», «25% OFF» | idem / `cupones/listar` | `discount` — **fracción 0..1** (`"0.10"` = 10 %); hay que ×100 para pintar el % |
| «ENVÍO ₡0», «-₡5,000 CRC» | — | **sin endpoint**: el API solo admite una fracción de descuento; el monto fijo y el envío gratis no se pueden representar (el SP guarda `NUMERIC(3,2)`) |
| «Min: ₡20,000», «Min: ₡35,000», «Min: ₡15,000» | — | **sin endpoint**: no hay compra mínima |
| «1 canje p/cédula» | — | **sin endpoint** |
| «Cat: Eurogames», «Cat: Terror / Ameritrash», «Línea Dune + Exp», «Selección Especial» | `GET /api/v1/promociones` | `category_id`, `category_name` — el **alcance por SKU** y el **“excluye TCG”** no existen |
| «01 Ene - Indefinido», «10 Oct - 30 Nov», «29 Nov - 02 Dic», «20 Oct - 31 Oct» | idem | `start_date`, `end_date` (ISO `date-time`) |
| «182 / 500», «36% consumido», «94 / 100», «45 / 150», «0 / 1,000», «28 / 50», «80 / 80» | — | **sin endpoint**: no hay contador de usos ni cupo máximo en `coupons` ni en `promotions` |
| «66 usos / Sin Límite», «Capacidad Ilimitada» | — | **sin endpoint** |
| Estado «Activo» / «Programado» / «Expirado» / «Agotado» | `GET /api/v1/promociones` | `is_active` (booleano) — **«Programado» se deduce de `start_date` futura y «Expirado» de `end_date` pasada**; «Agotado» (cupo agotado) **no se puede saber** |
| KPI «Campañas Activas 8» / «4 Cupones • 2 Auto-Categoría • 2 VIP» | `GET /api/v1/promociones` + `GET /api/v1/promociones/cupones/listar` | `is_active` / `solo_vigentes` — **«Auto-Categoría» y «VIP» no existen** |
| KPI «Total Descontado (Mes) ₡1,425,800», «+18.4% vs mes anterior» | — | **sin endpoint**: no hay agregación de descuentos; lo más cercano es `GET /api/v1/pedidos/admin/listar` → `discount` + `total_price` |
| KPI «Redenciones Exitosas 342 Canjes», «84.6% efectividad en checkout» | — | **sin endpoint** |
| KPI «Alertas de Límite/Cupo 2 Próximos», «Cupón DUNE20 al 94% de 100 usos» | — | **sin endpoint** |
| Pie «MOSTRANDO 7 DE 14 REGLAS REGISTRADAS EN dbo.Promociones» | `GET /api/v1/promociones` | la respuesta no trae total; hay que pedir `limit+1` y paginar (`offset`, `limit`=100) |
| Simulador: «Subtotal Carrito ₡45,000 CRC» | `GET /api/v1/carrito` | `subtotal`, `discount_amount`, `shipping_cost`, `total`, `items[]` (`product_id`, `product_name`, `quantity`, `unit_price_at_add`, `current_price`, `subtotal`) — el simulador del admin **usa 45000 y 3500 hardcodeados** (`js:124`, `js:134`) |
| Simulador: «Descuento Estimado (15%): -₡6 750 CRC» | `POST /api/v1/carrito/cupon` | devuelve el carrito recalculado → `discount_amount` (monto) y `total` |
| Simulador: «Impuestos incluidos en el precio (sin IVA por separado) → Incluido» | — | **sin campo**: política de la BD, el texto es correcto (§3) |
| Simulador: «Total Estimado: ₡43 223 CRC» | idem | `total` |
| Inspector: «Código de Cupón (UNIQUE)» `LDK-TIKTOK-15` | `GET/POST /api/v1/promociones/cupones` | `code` (≤50; la UI dice máx 25) |
| Inspector: «Valor» (15) | idem | `discount` (fracción 0..1 → enviar `0.15`, no `15`) |
| Inspector: «Fecha Expiración» | idem | `valid_until` (`date-time`) |
| Inspector: «Fecha Inicio» `2024-11-01` | `POST/PUT /api/v1/promociones` | `start_date` + `end_date` (en promociones, no en cupones) |
| Inspector: «Mínimo (CRC)» 25000, «Límite Usos» 200 | — | **sin endpoint** |
| Inspector: «Tipo» (Porcentaje % / Monto Fijo ₡ / Envío Gratis GAM) | — | **sin endpoint**: no hay discriminador de tipo de descuento |
| Checkboxes «No acumulable», «1 uso por Cédula», «Excluir TCG», «Solo Clientes VIP» | — | **sin endpoint**: no hay reglas de cupón en la API |
| «Validaciones de Servidor» (trigger `TRG_Cupones_AuditoriaUso`, `dbo.CuponesUsados`) | — | **sin endpoint**: `dbo.CuponesUsados` no se expone |

### Acciones → endpoint

| Acción (UI) | Endpoint | Body esperado |
|---|---|---|
| Tabs `setActiveTab(this,'all'/'activos'/'programados'/'agotados')` | `GET /api/v1/promociones` (`solo_vigentes`, `categoria_id`, `offset`, `limit`) | filtrado local por `is_active` + `start_date`/`end_date`; «agotados» no es filtrable |
| Buscador `filterCouponsTable(this.value)` | `GET /api/v1/promociones/cupones/listar` | filtrado local por `code` |
| `filterByType(this.value)` (Porcentaje/Monto Fijo/Envío Gratis/Combo) | — | **sin endpoint**: el API no distingue tipo |
| `filterByScope(this.value)` (Catálogo/Categoría/SKU) | `GET /api/v1/promociones?categoria_id=` | el alcance por SKU **no** es filtrable |
| Botón `edit` → `populateInspector(code, value, type, min, limit)` | — | el **cupón no se puede editar**: no hay `PUT /cupones` (ver Faltantes) |
| Botón `group` (Ver Clientes Redimidos) | — | **sin endpoint** |
| Botón `schedule` / `inventory` (historial de canjes) | — | **sin endpoint** |
| `content_copy` → `copyToClipboard(code)` | — | acción local |
| `generateRandomCoupon()` (prefijo `LDK`/`EXP`/`MEEPLE`/`DICE`/`CRI`/`GAME` + `-WINS-` + 2 dígitos) | — | generador local; el valor debe enviarse como `code` |
| «+ Crear Nueva Promoción» → `focusCouponForm()` | `POST /api/v1/promociones/cupones` | `{ "code": "LDK-TIKTOK-15", "discount": 0.15, "valid_until": "2024-12-31T00:00:00" }` → **201** `CuponRespuesta`. Crear una **promoción** (con categoría y ventana de fechas) sería `POST /api/v1/promociones`: `{ "category_id": 8, "name": "...", "description": "...", "discount": 0.15, "start_date": "2024-11-01T00:00:00", "end_date": "2024-12-31T00:00:00" }` |
| «Guardar y Publicar Cupón (COMMIT TRAN)» → `commitCouponTransaction()` | `POST /api/v1/promociones/cupones` (crear) | idem cuerpo de arriba; **no hay endpoint de “crear o modificar”**: para editar promoción es `PUT /api/v1/promociones/{promocion_id}` |
| «Restablecer Parámetros» → `resetInspectorForm()` | — | local (`LDK-PROMO-NUEVA`, 10, 20000, 100, Porcentaje) |
| «Auditoría de Cupones (Log)» | — | **sin endpoint** |
| «Exportar Reporte (CSV)» | `GET /api/v1/reportes/{codigo}/csv` | solo para los 10 reportes R1–R10; **no hay exportación de promociones/cupones** |
| Desactivar promoción | `PUT /api/v1/promociones/{promocion_id}/desactivar` | sin body → `PromocionRespuesta` con `is_active=false` |

### Faltantes

1. **Editar cupón**: no existe `PUT /api/v1/promociones/cupones/{id}` ni `PATCH`; solo `POST` (crear) y `GET .../cupones/listar` (listar). El botón «Editar Cupón» de las 7 filas no tiene destino.
2. **Desactivar / eliminar cupón**: no existe ruta.
3. **Historial de redenciones** (`dbo.CuponesUsados`), «Ver Clientes Redimidos», «Auditoría de Cupones», trigger `TRG_Cupones_AuditoriaUso`.
4. **Contadores de uso y cupo máximo** (`182/500`, `94/100`, «¡Solo 6 disponibles!») y **compra mínima**.
5. **Tipos de descuento**: porcentaje, monto fijo CRC, envío gratis GAM y 2x1/Combo. El modelo es una sola fracción `discount` + `category_id`.
6. **Alcance por SKU** y **exclusión de TCG**; **reglas** de no acumulación, 1 uso por cédula y solo VIP.
7. **KPI de descuentos/redenciones**: «Total Descontado (Mes)», «Redenciones Exitosas», «efectividad en checkout», «Alertas de Límite/Cupo».
8. **Simulador**: los valores `45000` (subtotal) y `3500` (envío) están **hardcodeados** en `js:124` y `js:134`; el carrito real se obtiene con `GET /api/v1/carrito` (su `shipping_cost` real fue `2000`).
9. **Nombres de SP mostrados en la UI que no existen**: `sp_Promociones_CrearOModificar` (`js:183`) y `sp_CalcularCarritoDescuento` (`html:657`) — el segundo es un alias sin endpoint; el primero corresponde a `sp_promociones_crear` / `sp_promociones_actualizar`.
10. **Precios**: la UI mezcla un valor **porcentual** (`15`) con el modelo de fracción (`0.15`); hay que convertir al enviar.

### Estado actual (frontend conectado a la API)

**Conectado:**

- Campañas: `GET /api/v1/promociones` (`categoria_id`, `offset`, `limit`=100, paginación
  con `limit + 1`). Alta `POST /api/v1/promociones`, edición
  `PUT /api/v1/promociones/{id}` y baja lógica `PUT /api/v1/promociones/{id}/desactivar`
  (sin body).
- Cupones: `GET /api/v1/promociones/cupones/listar?solo_vigentes=false` (**solo de
  administración**) y alta `POST /api/v1/promociones/cupones`
  (`code`, `discount`, `valid_until`).
- Categorías del formulario y del filtro: `GET /api/v1/categorias`.
- Descuentos: la API guarda una **fracción** `0..1`; la pantalla trabaja en porcentaje y
  convierte con `Ludikard.format.porcentajeAFraccion()` y
  `Ludikard.format.fraccionAPorcentaje()`.
- Fechas: `start_date`, `end_date` y `valid_until` son fronteras de calendario (la base
  las guarda a medianoche) y se muestran con `Ludikard.format.fechaCalendario()`, que no
  mueve el día al convertir de zona horaria.
- Estados deducidos de los datos reales: una campaña es **vigente** (`is_active` y dentro
  de su período), **programada** (`start_date` futura), **vencida** (`end_date` pasada) o
  **desactivada** (`is_active = false`); un cupón es **vigente** mientras `valid_until` no
  haya pasado.

**Ocultado / eliminado (sin soporte en el contrato):**

- Edición y desactivación de cupones, redenciones, contadores de uso y cupos, compra
  mínima, tipos de descuento distintos de fracción (monto fijo, envío gratis) y reglas de
  acumulación / 1 uso por cédula / solo VIP.
- El simulador de canje: el checkout del cliente valida su cupón con
  `POST /api/v1/carrito/cupon` y el carrito del admin no existe, así que la pantalla no
  puede calcular un descuento real.
- KPIs de descuentos, redenciones, efectividad y alertas de cupo; exportación de
  promociones/cupones y auditoría de cupones.

**Pendiente:** ninguno funcional de esta pantalla.

---

## A7. Control de Inventario y Movimientos

**Archivos:** `frontend/admin/html/inventario.html` · `frontend/admin/js/inventario.js`
**Rol:** admin

### Datos quemados → endpoint

| Dato en pantalla (valor literal) | Endpoint | Campos exactos de la respuesta |
|---|---|---|
| Tabla de **6 filas**: `Dune: Imperium - Levantamiento` (`LDK-DUN-002`, «GTIN 84365743», «Eurogame») en «Central GAM» `P3-R2-N4`, físico 8 / reservado 5 / disponible 3 / «Mín: 10» «CRÍTICO (3 < 10)»; `Ark Nova (Edición Español)` (`LDK-ARK-101`) `P1-R4-N2` 42/2/40 «Mín: 8» «ÓPTIMO»; `Catan: El Juego (Devir Base)` (`LDK-CAT-001`) «Satélite Escazú» `P2-R1-N1` 0/0/0 «Mín: 15» «AGOTADO (0 un.)»; `MTG: Modern Horizons III Collector` (`LDK-MTG-MH3`) `BÓVEDA-A1` 74/18/56 «Mín: 24»; `Dragon Shield Matte Emerald (100)` (`LDK-SLV-019`) «Alajuela Hub» `P4-R3-N1` 190/12/178 «Mín: 30»; `Isla de Monstruos: Abismo` (`LDK-ISL-044`) `P2-R3-N3` 4/2/2 «Mín: 6» «CRÍTICO (2 < 6)» | `GET /api/v1/inventario/stock` (`busqueda`, `producto_id`, `bodega_id`, `offset`=0, `limit`=100) | `StockRespuesta`: `id`, `warehouse_id`, `warehouse_name`, `product_id`, `product_name`, `quantity`, `min_stock` — **«Reservado» no existe** (la existencia real es un solo `quantity`); «Disponible» y el semáforo hay que calcularlos |
| SKU (`LDK-DUN-002`) y GTIN (`84365743`, truncado) | `GET /api/v1/productos/{producto_id}` | `gtin`, `name` — el **SKU no es campo del producto**: solo `gtin` y `id` |
| Bodega por fila («Central GAM», «Satélite Escazú», «Alajuela Hub») | `GET /api/v1/inventario/bodegas` | `BodegaRespuesta`: `id`, `name`, `location` |
| Ubicación física (`P3-R2-N4`, `P1-R4-N2`, `P2-R1-N1`, `BÓVEDA-A1`, `P4-R3-N1`, `P2-R3-N3`) | — | **sin endpoint**: `location` es texto libre de la bodega, no un pasillo |
| Categoría del SKU («Eurogame», «Estrategia», «Familiar», «TCG», «Sleeves», «Expansión») | `GET /api/v1/productos/{producto_id}` | `category_names[]` |
| KPI «Total Unidades en Stock 1,420 unidades», «Capacidad Bodegas 78% Ocupado» | `GET /api/v1/inventario/stock` (suma de `quantity`) | el **% de capacidad no tiene campo** |
| KPI «Stock Disponible Neto 1,364 listas» («Físico (1,420) - Reservado (56)») | — | **sin endpoint**: no hay reservas |
| KPI «Stock Reservado Checkout 56 bloqueadas», «TTL 15 min activo (Redis Sync)», «Carritos concurrentes activos: 18» | — | **sin endpoint**: no hay reservas ni TTL en el contrato |
| KPI «Alertas Reabastecimiento 6 SKUs · 2 AGOTADOS · 4 CRÍTICOS» | `GET /api/v1/inventario/bajo-minimo?bodega_id=` | `ProductoBajoMinimo`: `product_id`, `product_name`, `warehouse_id`, `warehouse_name`, `current_quantity`, `min_stock`, `missing_units`, `suggested_restock` |
| KPI «Valuación Inventario ₡34,850,000», «Base Imponible CR ₡30,840,707», «Costo Mayorista FIFO Activo» | — | **sin endpoint**: no hay valuación ni FIFO; `cost` solo existe en `GET /api/v1/productos/{id}` |
| «Kardex Reciente» (4 entradas: `#MOV-9823` «+24 un.» `LDK-ARK-101` «Entrada B2B • Saldo Post: 42 un. • Hoy 14:38» «Admin Master»; `#MOV-9822` «-2 un.» `LDK-DUN-002` «Venta Tienda #LDK-8920 • Saldo Post: 8 un.» «Checkout Engine»; `#MOV-9821` «-1 un.» `LDK-ISL-044` «Merma Empaque Roto • Saldo Post: 4 un.» «Auditor Calidad»; `#MOV-9820` «⇄ 10 un.» `LDK-SLV-019` «Traspaso SP -> ALA • Saldo Post: 190 un.») | `GET /api/v1/inventario/movimientos` (`producto_id`, `bodega_id`, `desde`, `hasta`, `offset`=0, `limit`=100) | `MovimientoRespuesta`: `id`, `warehouse_id`, `product_id`, `product_name`, `action`, `reason`, `old_quantity`, `new_quantity`, `changed_by`, `created_at` — el **«saldo post» es `new_quantity`** y el «actor» es `changed_by` (id, no nombre) |
| Formulario «Registrar Movimiento»: `#form-sku` (`LDK-DUN-002`…), `#form-warehouse-orig` (`SP`/`ESC`/`ALA`/`B2B`), `#form-warehouse-dest` (`SP`/`ESC`/`ALA`/`CLIENTE`/`BAJA`), `#form-qty` = 10, `#form-cost` = `₡24,500`, `#form-doc` = `FAC-PROV-DEVIR-4912`, radios `ENTRADA`/`SALIDA`/`MERMA`/`TRASPASO` | `POST /api/v1/inventario/movimientos` | body `MovimientoCrear`: `product_id`*, `warehouse_id`*, `quantity`*, `action`*, `reason`* → **201 `object`** (sin campos declarados) |

### Acciones → endpoint

| Control | Endpoint | Body esperado |
|---|---|---|
| 6 × «tune» (Ajuste Rápido de Stock) → `fillQuickForm(sku, title, warehouse)` | precarga local → `POST /api/v1/inventario/movimientos` | ver `MovimientoCrear` |
| 6 × «receipt_long» (Ver Histórico Kardex) → `filterKardex(sku)` | `GET /api/v1/inventario/movimientos?producto_id=` | — |
| `#open-movement-btn` | local (scroll + foco) | — |
| «Confirmar Movimiento (COMMIT TRAN)» (`#movement-form` → `submitMovement()`) | `POST /api/v1/inventario/movimientos` | `{ "product_id": <id>, "warehouse_id": <id>, "quantity": <#form-qty>, "action": "add"\|"remove"\|"update", "reason": "restock"\|"sale"\|"return"\|"damage"\|"theft"\|"other" }` |
| `#sku-search-input` (filtra la tabla ya pintada en el DOM) | `GET /api/v1/inventario/stock?busqueda=` | — |
| `#warehouse-filter` (`ALL`/`SP`/`ESC`/`ALA`) | `GET /api/v1/inventario/stock?bodega_id=` | — (los valores `SP`/`ESC`/`ALA` son códigos, no los `id` de bodega) |
| `#status-filter` (`OPTIMO`/`CRITICO`/`AGOTADO`) | `GET /api/v1/inventario/bajo-minimo?bodega_id=` | parcial: `current_quantity` vs `min_stock` |
| Select «Categoría» (`EURO`/`TCG`/`FAM`/`ACC`) | — | **sin endpoint**: el stock no se filtra por categoría |
| «Exportar Kardex (CSV / Excel)» | — | **sin endpoint**: la exportación solo existe para R1–R10 (`GET /api/v1/reportes/{codigo}/csv`) |
| «Auditoría Triggers» | — | **sin endpoint** |
| «Abrir Auditoría Completa de Kardex (Filtro por Rango)» | `GET /api/v1/inventario/movimientos?desde=&hasta=` | — |
| Paginación 1/2/3 | `GET /api/v1/inventario/stock?offset=&limit=` | la respuesta **no trae total** (§2) |

### Faltantes

1. **SKU**: no existe como campo; el API expone `product_id` numérico y `gtin`, y la UI envía `LDK-DUN-002`.
2. **Bodegas del formulario**: `B2B`, `CLIENTE` y `BAJA` **no son bodegas** (`GET /api/v1/inventario/bodegas` solo devuelve las reales) y `warehouse_id` exige el `id` numérico.
3. **`action` y `reason` no admiten los valores de la UI**: el SP `sp_inventario_registrar_movimiento` exige `@accion ∈ {add, remove, update}` y `@motivo ∈ {restock, sale, return, damage, theft, other}`; los radios `ENTRADA/SALIDA/MERMA/TRASPASO` ⇒ **409 `50021 [MOVIMIENTO_INVALIDO]`**.
4. **Traspaso entre bodegas** (`TRASPASO`, `#form-warehouse-dest`): el movimiento es de **una sola bodega** (`warehouse_id` único) ⇒ no hay traspaso ni doble bodega.
5. **Stock reservado / TTL Redis / carritos concurrentes**: sin endpoint.
6. **Ubicación física** (pasillo `P3-R2-N4`, `BÓVEDA-A1`): sin campo.
7. **Valuación FIFO, base imponible y % de capacidad**: sin endpoint.
8. **Costo unitario del movimiento** (`#form-cost`): `MovimientoCrear` no tiene campo de costo.
9. `submitMovement()` **no lee** `#form-warehouse-orig`, `#form-warehouse-dest`, `#form-cost` ni `#form-doc`: hoy solo muestra un banner local.
10. Semáforo («ÓPTIMO/CRÍTICO/AGOTADO»), el conteo «6 SKUs» y «Mostrando 6 de 142 SKUs» son composición de cliente; **la API no devuelve el total**.

### Estado actual (frontend conectado a la API)

**Conectado:**

- Existencias: `GET /api/v1/inventario/stock` (con `busqueda`, `bodega_id`,
  `offset` y `limit`; máximo 100) y `GET /api/v1/inventario/stock/{producto_id}`
  para el kardex de un producto.
- Bodegas: `GET /api/v1/inventario/bodegas` (las del formulario y las del
  filtro). Bajo mínimo: `GET /api/v1/inventario/bajo-minimo`.
- Historial: `GET /api/v1/inventario/movimientos` (con `producto_id`,
  `warehouse_id`, `desde`, `hasta`, `offset` y `limit`).
- Movimiento: `POST /api/v1/inventario/movimientos` con `product_id`,
  `warehouse_id`, `quantity`, `action` (`add`/`remove`) y `reason`
  (`restock`/`sale`/`return`/`damage`/`theft`/`other`). La tabla de la UI
  mapea **ENTRADA → add/restock**, **SALIDA → remove/sale** y
  **MERMA → remove/damage**. Un 409 (stock insuficiente) se muestra con el
  mensaje del backend.
- El semáforo (ÓPTIMO/CRÍTICO/AGOTADO) y el filtro de situación se componen en
  cliente con `quantity`/`min_stock`: la API no tiene ese parámetro.

**Ocultado / eliminado (sin soporte en el contrato):**

- **Traspaso entre bodegas** (no existe: el movimiento es de una sola
  bodega), bodega destino, stock reservado, TTL de Redis, ubicación física,
  valuación FIFO, costo unitario, documento y referencia del movimiento, y la
  exportación del kardex.

**Pendiente:** ninguno funcional de esta pantalla.

---

## A8. Reseñas — moderación editorial

**Archivos:** `frontend/admin/html/resenas.html` · `frontend/admin/js/resenas.js`
**Rol:** admin

> **Veredicto: la pantalla tiene contrato de moderación desde V8 (2026-12-03).** Antes el tag
> `Reseñas` del OpenAPI exponía 5 rutas y **ninguna** era de administración. Ahora hay **3 rutas de
> admin** (`GET /api/v1/resenas/admin/listar`, `PUT /api/v1/resenas/admin/{resena_id}/aprobar`,
> `PUT /api/v1/resenas/admin/{resena_id}/descartar`) sobre `sp_resenas_listar_todas`,
> `sp_resenas_obtener_moderacion`, `sp_AprobarResena` y `sp_Resenas_DescartarSpam`.
> El estado de moderación se **deriva** de `reviews.is_active`: `1` → `aprobada`, `0` → `descartada`;
> la BD **no** tiene estado «pendiente».

### Datos quemados → endpoint

| Dato en pantalla (valor literal) | Endpoint | Campos exactos de la respuesta |
|---|---|---|
| «ID: #REV-2024-1049», «#REV-2024-1048», «#REV-2024-1047», «#REV-2024-1045» | `GET /api/v1/resenas/producto/{producto_id}` (público) | `ResenaRespuesta`: `id`, `product_id`, `user_id`, `user_name`, `score`, `content`, `created_at`, `updated_at` |
| «Andrés Monge R.», «Valeria Chinchilla», «Esteban Barquero», «Usuario Invitado (guest_9182@mail.com)» | idem | `user_name` (el API devuelve el `username`, no nombre + correo) |
| «5.0 / 5.0 (CHECK OK)», «4.0 / 5.0», «1.0 / 5.0 (Voto Malicioso Sospechoso)» | idem | `score` (entero 1..5) |
| Texto de la reseña («Una obra maestra que supera a su predecesor…») | idem | `content` |
| «Hace 2 horas», «Hace 5 horas», «Hace 1 día», «Aprobada ayer» | idem | `created_at` / `updated_at` |
| «Dune: Imperium – Levantamiento», «Isla de Monstruos: Abismo (Expansión)», «Ark Nova (Edición Español)», «Catan: El Maletín 25 Años» | `GET /api/v1/productos/{producto_id}` (público) | `name`, `image_urls[]`, `brand_name`, `category_names[]`, `gtin`, `calificacion_promedio`, `resenas_count` |
| «SKU: LDK-DUN-002», «LDK-ISL-044», «LDK-ARK-101», «LDK-CAT-001» | idem | `gtin` — **la UI usa otro formato de SKU** |
| Imágenes de portada de cada tarjeta | idem | `image_urls[]` |
| «Compra Verificada (Pedido #LDK-2024-8889 / 8898 / 8902)» | — | **sin endpoint**: la relación reseña↔pedido no se expone (`ResenaRespuesta` no tiene `order_id`) |
| «Sin Compra Verificada (IP Externa)», «IP: 190.113.88.24 (Heredia, CR)» | — | **sin endpoint**: no hay IP ni verificación de compra |
| «Cédula 1-1920-0112», «a.monge@gamingcr.com», «ID: #USR-7721» | `GET /api/v1/clientes/{cliente_id}` (admin) | `username`, `email`, `first_name`, `last_name` — la **cédula no existe** |
| «3 Pedidos Entregados (Historial Impecable)» | `GET /api/v1/clientes/{cliente_id}` | `total_pedidos`, `total_comprado` |
| «Ticket Transacción: LDK-2024-8889-CR» | — | **sin endpoint**: el identificador de ticket del pedido es `payment.reference` de `GET /pedidos/{id}`, no un campo de la reseña |
| «Pendiente de Aprobación», «Alerta Spoiler IA», «Flagged: Spam / Enlace externo», «Publicada en Tienda» | `GET /api/v1/resenas/admin/listar` (admin) | `ResenaModeracionRespuesta`: `id`, `product_id`, `product_name`, `user_id`, `user_name`, `score`, `content`, `status` (`aprobada`\|`descartada`), `is_active`, `created_at`, `updated_at` — **«Pendiente» y «Spoiler» no existen** en el modelo: solo `aprobada`/`descartada` |
| KPI «Total Reseñas 482», «+12 esta semana», «94% aprobadas históricamente» | `GET /api/v1/resenas/admin/listar` (admin, con `limit`) | `id`, `created_at`, `status` — **no hay endpoint de conteo global**: el conteo es en cliente |
| KPI «Pendientes 7», «Tiempo resp: ~18 min» | — | **sin endpoint**: no existe el estado «pendiente» ni el tiempo de respuesta |
| KPI «Rating Global 4.82 / 5.0», «455 opiniones activas en tienda» | `GET /api/v1/resenas/admin/listar?estado=aprobada` (admin) · `GET /api/v1/productos/{id}` | `score`, `status` (agregado en cliente); por producto, `calificacion_promedio`, `resenas_count` |
| KPI «Compra Verificada 88.5%», «FK Pedido válido: 398 / 455» | — | **sin endpoint** |
| KPI «Alertas & Spoilers 3 reportes», «2 spoilers / 1 link spam» | — | **sin endpoint** |
| Tabs «Pendientes 7 / Aprobadas 448 / Rechazadas / Spam 27 / Reportadas 3 / Todas 482» | `GET /api/v1/resenas/admin/listar?estado=aprobada` / `?estado=descartada` / sin `estado` | `status` — **solo hay dos estados**: «Rechazadas», «Spam», «Reportadas» y «Pendientes» colapsan en `descartada` |
| Filtros «Calificación: ★1..★5», «Compra: Solo Verificada / Sin Verificar», «Editorial: Devir / Dire Wolf / Feuerland Spiele / Asmodee / KOSMOS» | `GET /api/v1/resenas/admin/listar?puntuacion=&producto_id=` | `score`, `product_id` — **«Compra verificada» y el filtro por editorial no existen** (la editorial se cruza con `GET /api/v1/productos/{id}` → `brand_name`) |
| «Distribución de Calificaciones» 5★72% 4★18% 3★6% 2★2% 1★2%, «AVG: 4.82 ★» | `GET /api/v1/resenas/producto/{producto_id}` | `score` — el histograma hay que calcularlo en cliente |
| «[POSIBLE SPOILER DETECTADO POR IA: …]», «Regla Regex 'Caja 3 / Revela que / Jefe final'», «Motivo Trigger: Detección de URL & Repetitive Bot pattern» | — | **sin endpoint**: no hay moderación automática ni NLP |
| Botones de las tarjetas | — | ver tabla de acciones |

### Acciones → endpoint

| Acción (UI) | Endpoint | Body esperado |
|---|---|---|
| «Aprobar (COMMIT)» / «Confirmar Aprobación (EXEC sp_AprobarResena)» | `PUT /api/v1/resenas/admin/{resena_id}/aprobar` (admin) | sin body → **200** `ResenaModeracionRespuesta` con `status = "aprobada"` e `is_active = true`. Si ya estaba aprobada ⇒ **409** `50032 [RESENA_YA_APROBADA]` |
| «Aprobar con etiqueta Spoiler» | — | **sin endpoint** (la moderación no guarda etiquetas) |
| «Rechazar» / «Rechazar y Notificar por Correo al Cliente» / «Rechazar y Bloquear IP» | `PUT /api/v1/resenas/admin/{resena_id}/descartar` (admin) — **descartar** es el «rechazar» disponible | sin body → **200** `ResenaModeracionRespuesta` con `status = "descartada"` e `is_active = false`. Si ya estaba descartada ⇒ **409** `50033 [RESENA_YA_DESCARTADA]`. **Sin motivo persistido, sin correo y sin bloqueo de IP** |
| «Descartar» (spam, «Purgar con EXEC sp_Resenas_DescartarSpam») | `PUT /api/v1/resenas/admin/{resena_id}/descartar` (admin) | sin body → **200** `ResenaModeracionRespuesta` |
| «Editar / Ocultar Spoiler» | — | **sin endpoint** |
| «Ver detalle» | `GET /api/v1/resenas/admin/listar?producto_id=` (admin) · `GET /api/v1/resenas/producto/{producto_id}` (público) | — |
| «Destacar en Página de Producto (Showcase)» (checkbox) | `PUT /api/v1/productos/{producto_id}` (`is_featured` no es campo del body) | — **sin endpoint**: `ProductoActualizar` acepta `gtin`, `name`, `price`, `discount`, `description`, `brand`, `is_expansion`, `base_game_id`, `is_preorder`, `release_date` — **`is_featured` no es actualizable** (solo se lee en `ProductoDetalle`) |
| «Marcar como Compra Verificada» (checkbox) | — | **sin endpoint**: no se puede escribir la FK a `dbo.DetallePedidos` |
| «Advertencia de Spoiler visible en Storefront» (checkbox) | — | **sin endpoint** |
| Selector «Motivo de Rechazo / Descarte» (5 opciones) | — | **sin endpoint**: no hay campo de motivo en el modelo de reseña |
| «+ Configurar Reglas de Filtro» | — | **sin endpoint** |

### Faltantes (los que siguen abiertos)

> ~~**Faltantes de esta pantalla: todos**~~ → **resueltos parcialmente desde V8** (listar, aprobar y
> descartar reseñas). Lo que sigue sin endpoint:

1. **Filtro por compra verificada** y **vinculación de la reseña con el pedido** (`dbo.DetallePedidos`).
2. **Motivo de rechazo** persistido (la moderación no guarda por qué se descartó).
3. **Spoiler**: etiqueta/ocultamiento y detección automática.
4. **Destacar en la ficha** (`is_featured` no es escribible).
5. **Reportes de reseñas y bloqueo de IP**.
6. **Estadísticas de moderación**: contadores por estado, tiempos de respuesta, distribución de estrellas, % de compra verificada, alertas.
7. **Notificación por correo** al cliente.
8. **Estado «pendiente»**: la BD solo tiene `is_active`, así que una reseña recién creada aparece
   como `aprobada` en la moderación; el conteo de «Pendientes 7» no tiene backing.

### Estado actual (frontend conectado a la API)

**Conectado:**

- Listado para moderar: `GET /api/v1/resenas/admin/listar` con `estado` (`aprobada` |
  `descartada`), `puntuacion` (1..5), `producto_id`, `offset` y `limit` (50 por omisión,
  paginación con `limit + 1`).
- Aprobar: `PUT /api/v1/resenas/admin/{id}/aprobar` (sin body) → **200** con
  `status = "aprobada"`. Si ya estaba aprobada → **409** `50032 [RESENA_YA_APROBADA]` y se
  muestra el mensaje del backend.
- Descartar: `PUT /api/v1/resenas/admin/{id}/descartar` (sin body) → **200** con
  `status = "descartada"`. Si ya estaba descartada → **409** `50033 [RESENA_YA_DESCARTADA]`.
- Ficha del cliente de la reseña seleccionada: `GET /api/v1/clientes/{user_id}` → `first_name`,
  `last_name`, `email`, `total_pedidos` y `total_comprado`.
- Todos los textos de las reseñas entran escapados (`Ludikard.ui.escapar`).

**Ocultado / eliminado (sin soporte en el contrato):**

- La pestaña y el contador de **«Pendientes»**: la BD solo tiene `reviews.is_active`, así que
  solo existen `aprobada` y `descartada`.
- Compra verificada y su filtro, el motivo de rechazo persistido, la etiqueta y la detección
  de spoilers, el bloqueo de IP, «destacar en la ficha», la exportación y el «Configurar Reglas
  de Filtro».
- Las estadísticas de moderación que no tienen respaldo (tiempo de respuesta, reportes, % de
  compra verificada). El único indicador que se conserva es el **histograma de calificaciones
  de la página cargada**, que se calcula en cliente con los `score` reales.

**Pendiente:** ninguno funcional de esta pantalla.

---

## A9. Gestión y Mantenimiento de Clientes

**Archivos:** `frontend/admin/html/clientes.html` · `frontend/admin/js/clientes.js` (directorio de clientes + usuarios y roles contra la API)
**Rol:** admin

### Datos quemados → endpoint

| Dato en pantalla (valor literal) | Endpoint | Campos exactos de la respuesta |
|---|---|---|
| Tabla de **5 filas**: `Mariana Villalobos A.` (`#CLI-8492`, `mariana.va@gmail.com`, «Reg: 14/03/2023», `1-1582-0492`, `+506 8841-2901`, «San Pedro, Montes de Oca», «ORO», «12,450 pts», «8 pedidos», «₡482,500 CRC», «Últ: Hace 2h», Activo); `Carlos Mora Solano` (`#CLI-8310`, «PLATA», «5,120 pts», «3 pedidos», «₡142,000 CRC»); `Andrés Monge R.` (`#CLI-8120`, «DIAMANTE», «29,800 pts», «19 pedidos», «₡984,300 CRC»); `Esteban Barquero` (`#CLI-7954`, «BRONCE», «1,400 pts», «1 pedido», «₡34,000 CRC»); `Valeria Chinchilla` (`#CLI-7609`, «PLATA», «4,200 pts», «4 pedidos», «₡168,900 CRC», «Disputa abierta», **Bloqueado**) | `GET /api/v1/clientes` (`busqueda`, `is_active`, `offset`=0, `limit`=50) | `ClienteRespuesta`: `id`, `username`, `first_name`, `last_name`, `email`, `phone_number`, `is_active`, `joined_at`, `last_login`, `total_pedidos`, `total_comprado` |
| Identificador de cliente `#CLI-8492` | idem | `id` es **numérico**; el código `#CLI-xxxx` no existe |
| «Reg: 14/03/2023» | idem | `joined_at` |
| Cédula/DIMEX (`1-1582-0492`, `3-0391-0812`, `5-0219-0941`, `4-0182-0544`, `1-1890-0321`) | — | **sin endpoint**: `users` no tiene cédula |
| «Tier & Fidelización» (ORO/PLATA/DIAMANTE/BRONCE), «12,450 pts», «1pt=₡10», «LTV Acumulado ₡482.5k» | — | **sin endpoint**: no hay loyalty/puntos ni segmentación RFM |
| «8 pedidos», «₡482,500 CRC», «Últ: Hace 2h» | idem | `total_pedidos`, `total_comprado`, `last_login` — la **última compra** sale de `GET /api/v1/pedidos` (`created_at`) |
| «Últimos Pedidos Vinculados» (`#LDK-2024-8905` — Dune: Imperium + Auge de Ix — `₡58,800 CRC` — ENVIADO; `#LDK-2024-8210` — Ark Nova (Edición Español) — `₡64,500 CRC` — ENTREGADO) | `GET /api/v1/pedidos/admin/listar` · `GET /api/v1/pedidos/{pedido_id}` | `PedidoRespuesta`: `id`, `user_id`, `status`, `total_price`, `discount`, `created_at`, `updated_at`; en el detalle `details[].name` |
| Estado «Activo» / «Bloqueado» / «Cuentas Suspendidas 3» / «ACTIVA (IsActivo = 1)» | `GET /api/v1/clientes?is_active=` · `PUT /api/v1/clientes/{cliente_id}/estado` | `is_active` (booleano) — **no existe un estado «suspendido»** aparte |
| KPI «Total Clientes 1,248», «+14.2%», «96.4% Activos», «Página 1 de 63» | `GET /api/v1/clientes` | conteo en cliente: **la respuesta no trae total** (§2) |
| KPI «Clientes VIP 184 (> ₡150k CRC)», «Nuevos (Últimos 30 días) 96», «Inactivos (+90 días) 112» | parcial: `GET /api/v1/reportes/r1/top-clientes` (top por monto) y `GET /api/v1/clientes?is_active=false` | `list[object]`: `cliente_id`, `cliente_nombre`, `monto_comprado`, `cantidad_pedidos`, `productos_diferentes` |
| KPI «Ludipuntos 348.2k · ≈ ₡3.48M canje», «Reputación & Score 98.5% · 0 contracargos», «Seguridad & Logs 3 Alertas (2 Lockouts, 1 disputa)» | — | **sin endpoint**: no hay score, contracargos, lockouts ni disputas |
| Pestañas de segmentación («Todos los Clientes 1,248», «Clientes VIP / Frecuentes 184», «Nuevos (Últimos 30 días) 96», «Inactivos (+90 días) 112», «Cuentas Suspendidas 3») | `GET /api/v1/clientes` (`is_active`, `offset`, `limit`=50) | conteo en cliente; el criterio «VIP» no está en el contrato |
| Ficha «Direcciones (2)» («Condominio Los Arcos, Casa #14B» · «San Pedro de Montes de Oca, San José (GAM Express - CP: 11501)» · «Waze Ref: 9.9328° N, -84.0519° W» · «Verificada» · «PREDETERMINADA»; «Oficina Torre Roble Piso 4» · «Escazú, frente a Multiplaza Escazú» · «Laboral») | `GET /api/v1/direcciones` | `DireccionRespuesta`: `id`, `user_id`, `province`, `city`, `zip_code`, `line_1`, `line_2`, `latitude`, `longitude`, `created_at`, `updated_at` — **⚠️ las 5 rutas de `/direcciones` son «mis direcciones»** (del usuario autenticado): un admin **no** puede leer las direcciones de otro cliente |
| Pestaña «Seguridad» del inspector | — | **sin endpoint** |
| Inputs del inspector («Cédula CR / ID», «Teléfono Móvil», «Correo Electrónico (Login Auth)») | `PUT /api/v1/clientes/{cliente_id}` | body `ClienteActualizar`: `first_name`, `last_name`, `phone_number` — **el correo no se puede editar aquí** y la cédula no existe |
| Listado administrativo de usuarios (alternativa a `/clientes`, con filtro por `role` y `avatar_url`) | `GET /api/v1/usuarios` (`busqueda`, `role`, `is_active`, `offset`=0, `limit`=50) | `UsuarioRespuesta`: `id`, `username`, `first_name`, `last_name`, `email`, `phone_number`, `avatar_url`, `role`, `is_active`, `joined_at`, `last_login` |
| Cambio de rol / bloqueo de la cuenta desde el panel de usuario (pestaña «Seguridad») | `PUT /api/v1/usuarios/{usuario_id}/rol` (**cuerpo JSON plano**: `"admin"` o `"client"` — **no** es `{"role": …}`; mandar el objeto es un **422**) · `PUT /api/v1/usuarios/{usuario_id}/estado` (body `UsuarioEstado`: `is_active`*, `motivo`) · `GET /api/v1/usuarios/roles` (`list[object]`) | `UsuarioRespuesta` |

### Acciones → endpoint

| Control | Endpoint | Body esperado |
|---|---|---|
| Buscador («Buscar por Nombre, Cédula/DIMEX, Correo, Teléfono o ID…») | `GET /api/v1/clientes?busqueda=` | — (la cédula no es campo) |
| 5 pestañas de segmentación | `GET /api/v1/clientes?is_active=&offset=&limit=50` | — |
| 4 pestañas del inspector (Datos / Direcciones (2) / Pedidos / Seguridad) | `GET /api/v1/clientes/{id}` · `GET /api/v1/direcciones` · `GET /api/v1/pedidos` · — | «Seguridad» sin endpoint |
| 5 × «Ver Perfil Completo» | `GET /api/v1/clientes/{cliente_id}` | — |
| 5 × «Editar Registro» / «Guardar Cambios (sp_clientes_actualizar)» | `PUT /api/v1/clientes/{cliente_id}` | `{ "first_name": …, "last_name": …, "phone_number": … }` |
| 5 × «Ver Historial Pedidos» | `GET /api/v1/pedidos/admin/listar?cliente_id=` | — |
| «lock_reset» (fila Bloqueada) / «Soft-Delete» | `PUT /api/v1/clientes/{cliente_id}/estado` | `{ "is_active": false, "motivo": … }` |
| «Ajustar Puntos» | — | **sin endpoint** |
| «+ Registrar Nuevo Cliente» (×2) | `POST /api/v1/usuarios/registro` | body `UsuarioCrear`: `username`*, `first_name`*, `last_name`*, `email`*, `password`*, `phone_number` → **201** `UsuarioRespuesta`. **El registro público solo crea clientes**: mandar `role` es un **422** y la cuenta no se crea. Para crear un **administrador**: se registra (nace cliente) y luego `PUT /api/v1/usuarios/{id}/rol` con el cuerpo JSON plano `"admin"` |
| Bloqueo/desbloqueo de la cuenta (equivalente de administración de usuarios) | `PUT /api/v1/usuarios/{usuario_id}/estado` | `{ "is_active": false, "motivo": … }` |
| «+ Agregar Dirección» | `POST /api/v1/direcciones` | body `DireccionCrear`: `province`*, `city`*, `zip_code`*, `line_1`*, `line_2`, `latitude`*, `longitude`* — **siempre es para el usuario autenticado** |
| «Descargar Directorio (CSV / Excel)» (×2) | — | **sin endpoint**: solo hay exportación para R1–R10 (`GET /api/v1/reportes/{codigo}/csv`) |
| «Auditoría de Actividad (Log)» (×2) | — | **sin endpoint** |
| Paginación 1/2/3/63 | `GET /api/v1/clientes?offset=&limit=50` | sin total |

### Faltantes

1. **Cédula/DIMEX**: sin campo y sin endpoint (y por tanto el buscador «por Cédula/DIMEX» tampoco).
2. **Ludipuntos, tiers (Oro/Plata/Bronce/Diamante), «1pt=₡10», «Membresía/Experta»**: sin endpoint.
3. **Reputación/contracargos, lockouts, disputa**: sin endpoint.
4. **«Cuentas Suspendidas»**: solo existe `is_active` booleano + `motivo`.
5. **Direcciones de otro cliente**: las 5 rutas `/direcciones` son «mis direcciones» ⇒ **falta un endpoint admin** de direcciones por `user_id`.
6. **Exportar directorio de clientes y auditoría de actividad**: sin endpoint.
7. **Ajustar puntos**: sin endpoint.
8. **Segmentación «VIP»**: no hay endpoint (parcial con `GET /api/v1/reportes/r1/top-clientes`).
9. **Editar el correo del cliente**: `ClienteActualizar` solo admite `first_name`, `last_name` y `phone_number` (`PUT /api/v1/usuarios/{usuario_id}` sí acepta `email`, pero es de administración de usuarios, no de clientes).
10. ~~La pantalla **no tiene JS de datos**~~ ✅ **resuelto**: `clientes.js` se conectó a la API en la ronda 3b (directorio, panel de usuarios y roles).

### Estado actual (frontend conectado a la API)

**Directorio de clientes (dos fuentes distintas, a propósito):**

- Listado: `GET /api/v1/clientes` con `busqueda` (nombre, `username` o correo), `is_active`,
  `offset` y `limit` (paginación con `limit + 1`). La búsqueda del backend **no** cubre el
  teléfono ni el id, y el collation de SQL Server distingue acentos (`María` sí coincide,
  `Maria` no).
- Ficha: `GET /api/v1/clientes/{id}` → `id`, `username`, `first_name`, `last_name`, `email`,
  `phone_number`, `is_active`, `joined_at`, `last_login`, `total_pedidos`, `total_comprado`.
- Editar: `PUT /api/v1/clientes/{id}` con `{first_name, last_name, phone_number}`; un **422**
  se pinta campo a campo con `Ludikard.ui.pintarErroresValidacion`.
- Activar / desactivar: `PUT /api/v1/clientes/{id}/estado` con `{is_active, motivo?}`
  (el `motivo` es opcional y solo se manda al desactivar), con confirmación previa.
- Pedidos del cliente: `GET /api/v1/pedidos/admin/listar?cliente_id={id}`.
- **Ojo**: `sp_clientes_listar` y `sp_clientes_obtener_por_id` filtran por
  `role = 'client'`, así que un cliente promovido a administrador **sale del directorio**
  (y su ficha pasa a dar 404).

**Usuarios y roles (panel aparte):**

- Listado: `GET /api/v1/usuarios` con `busqueda`, `role`, `is_active`, `offset` y `limit`
  (aquí sí aparecen los administradores, con su `role`).
- Rol de un usuario: `GET /api/v1/usuarios/{id}`; cambiarlo:
  `PUT /api/v1/usuarios/{id}/rol` con el cuerpo JSON **plano** `"admin"` o `"client"`
  (mandar `{"role": …}` es un **422**).
- Alta: `POST /api/v1/usuarios/registro` (nace **cliente**). La pantalla tiene una casilla
  «Crear como administrador»: si se marca, después del 201 se promueve la cuenta con
  `PUT /api/v1/usuarios/{id}/rol` (dos llamadas; si la segunda falla se avisa). Un correo
  repetido es un **409** con el mensaje del backend; un dato inválido, un **422** pintado
  campo a campo.

**Top de clientes:** `GET /api/v1/reportes/r1/top-clientes` → `cliente_id`, `cliente_nombre`,
`monto_comprado`, `cantidad_pedidos`, `productos_diferentes` (alimenta el KPI «Top cliente (R1)»
y la lista «Top Clientes por Monto»).

**Ocultado / eliminado (sin soporte en el contrato):**

- La **cédula/DIMEX** (el campo no existe) y la búsqueda «por Cédula/DIMEX».
- Los **Ludipuntos**, los **tiers** (Oro/Plata/Bronce/Diamante), «1pt=₡10» y «Membresía/Experta».
- La **reputación**, los contracargos, los *lockouts* y las disputas.
- La **auditoría por cliente** y la **exportación del directorio** (CSV/Excel): el botón
  «Auditoría» quedó como enlace a la pantalla global de auditoría (`auditoria.html`).
- Las **direcciones de otro cliente**: las cinco rutas de `/direcciones` son «mis direcciones»,
  así que la pestaña «Direcciones» se quitó.
- La pestaña «Seguridad» (sin endpoint): su lugar lo ocupa la pestaña «Estado»
  (`is_active` + `motivo`), que sí tiene contrato.
- «Últ: Hace 2h» (última **compra**): `ClienteRespuesta` solo trae `last_login`; la tabla
  muestra «Últ. acceso» y los pedidos reales van en la pestaña «Pedidos».

**Pendiente:** ninguno funcional de esta pantalla.

---

## A10. Auditoría Transaccional y Triggers

**Archivos:** `frontend/admin/html/auditoria.html` · `frontend/admin/js/auditoria.js`
**Rol:** admin (y por naturaleza sería un rol DBA/SRE)

Las ediciones propias de reseñas generan un registro por campo cambiado
(`score` o `content`). La baja lógica registra `is_active`. Los tres eventos
se consultan con `entidad=reviews` y devuelven `product_id` y `action` junto
con el actor, la fecha y los valores anterior y nuevo.

> **Veredicto: la pantalla tiene bitácora desde V8 (2026-12-03).** Antes el OpenAPI exponía 73 rutas y
> **ninguna** era de auditoría. Ahora `GET /api/v1/auditoria` (admin) consulta `dbo.audit_log`
> —la bitácora que escriben los triggers y `sp_auditoria_registrar`— con filtros y paginación.
> **Lo que sigue sin endpoint**: estados ACID, hash, diff, SPID y árbol de triggers.

### Datos quemados → endpoint

| Dato en pantalla (valor literal) | Endpoint | Campos exactos de la respuesta |
|---|---|---|
| Tabla de **5 filas**: `#TXN-90241` (16:13:02) `dbo.MovimientosInventario` **INSERT** «SKU: LDK-DUN-002» · «Dune Imperium Levantamiento (+8 un. B2B)» · `superuser@ludikard.cr` · «Admin Master • 190.113.88.24» · «COMMIT (0.6ms)» · `TRG_Kardex_ActualizarExistencias`; `#TXN-90240` `dbo.Pedidos` **UPDATE** «Pedido: #LDK-2024-8905» · «'Confirmado' → 'Enviado'» · `checkout.daemon` · «Worker Daemon • 10.0.4.12»; `#TXN-90239` `dbo.CuponesUsados` **ROLLBACK** «Cupón: DUNE20» · «Cliente ID: 1-1920-0112» · `storefront.api` · «ROLLBACK: Err 2627» · `UQ_Cliente_Cupon_Violation`; `#TXN-90238` `dbo.Productos` **UPDATE** «SKU: LDK-CAT-001» · «Catan: Precio ₡24,500 → ₡22,900»; `#TXN-90237` `dbo.Resenas` **INSERT** «Reseña: #REV-2024-1049» · «5★ Calificación Dune • Compra Verif.» | `GET /api/v1/auditoria` (admin) | `AuditoriaRespuesta`: `id`, `entity_name`, `entity_id`, `field_name`, `old_value`, `new_value`, `changed_by`, `changed_at` — **cubre el diff de valor** (`old_value` → `new_value`) y la entidad; **no** cubre el id de transacción, la IP, el resultado ACID ni el trigger |
| KPIs «EVENTOS DML HOY 2,845», «TRIGGERS DISPARADOS 6,120», «ROLLBACKS CAPTURADOS 3», «SESIONES & USUARIOS 12 Activos», «PESO BITÁCORA CDC 142.8 MB» | `GET /api/v1/auditoria?desde=&hasta=` (conteo en cliente) | `changed_at`, `changed_by` — **no hay endpoint de KPIs ni de conteos agregados** |
| Pestañas «Todos los Eventos 2,845» / «Inventario y Kardex 1,240» / «Pedidos y Pagos 820» / «Precios y Catálogo 415» / «Seguridad y Errores 14» | `GET /api/v1/auditoria?entidad=` | `entity_name` — el nombre real de la entidad es el de la tabla (`products`, `order`, `reviews`, …), no el alias decorativo de la UI (`dbo.Productos`, `dbo.Pedidos`) |
| Filtros «Operación» (INSERT/UPDATE/DELETE/EXEC), «Tabla» (`dbo.MovimientosInventario`, `dbo.Pedidos`, `dbo.CuponesUsados`, `dbo.Productos`, `dbo.Resenas`), «Resultado ACID» (COMMIT/ROLLBACK/DEADLOCK 1205), «Últimas 24h», «LIVE STREAM: ON» | `GET /api/v1/auditoria?entidad=&desde=&hasta=` | `entity_name`, `changed_at` — **no hay filtro por tipo de operación ni por resultado ACID**, y no hay streaming |
| Inspector: «TRANSACCIÓN #TXN-90241», «SP Origen dbo.sp_Inventario_RegistrarMovimiento», «SPID 74 • Pool Activo #18», «XACT_STATE(): 1 (COMMITTED & CLOSED)», «Bloqueo Clustered: Keylock Exclusivo (0.4ms)», «Hash SHA-256: 0x7F8B2E…44C19A», árbol de triggers (`TRG_Kardex_ActualizarExistencias`, `TRG_Auditoria_RegistrarDML`, `TRG_Alertas_PuntoReorden») | — | **sin endpoint**: es diagnóstico del motor |
| Marca de tiempo relativa de cada fila («Hace 2 min (16:13:02)», …) | `GET /api/v1/auditoria` | `changed_at` (el «Hace X min» se calcula en cliente) |
| «Paginación: Página 1 de 570 • Total 2,845 registros» | `GET /api/v1/auditoria?offset=&limit=` | la respuesta **no trae total** (§2): hay que pedir `limit+1` |

### Acciones → endpoint

| Control | Endpoint | Body esperado |
|---|---|---|
| «Descargar Log (CSV / SQL)» | — | **sin endpoint**: la exportación solo existe para R1–R10 (`GET /api/v1/reportes/{codigo}/csv`), no para la bitácora |
| «Verificar Hash SHA-256» | — | **sin endpoint** |
| «+ Configurar Evento» | — | **sin endpoint**: no hay gestión de triggers ni suscripciones |
| Input de búsqueda («Transacción ID, GUID, Tabla, Usuario o IP») | `GET /api/v1/auditoria?entidad=&entidad_id=` | — (la IP y el GUID no existen) |
| 3 selects (Operación / Tabla / Resultado ACID) | `GET /api/v1/auditoria?entidad=&desde=&hasta=` | — (solo «Tabla» y el rango de fechas tienen backing) |
| «Últimas 24h» | — | **sin endpoint** |
| «Inspeccionar Diff» (×3), «Inspeccionar Error», «Inspeccionando» | — | **sin endpoint**: no hay diff JSON ni detalle de error |
| «Exportar Evidencia Forense (JSON Firmado)» | — | **sin endpoint** |
| «Simular Replay Transaccional (Sandbox)» | — | **sin endpoint** |
| Paginación «Anterior / 1 / 2 / 3 / Siguiente» | — | **sin endpoint** |

### Faltantes (los que siguen abiertos)

> ~~**Faltantes de esta pantalla: todos**~~ → **resueltos parcialmente desde V8** (la bitácora DML con
> diff de valor). Lo que sigue sin endpoint:

1. **Bitácora enriquecida**: id de transacción, GUID, IP, estado ACID, latencia y trigger que disparó.
2. **KPIs y conteos agregados** de auditoría (eventos, triggers, rollbacks, sesiones, peso de la bitácora/CDC, retención).
3. **Inspección del motor**: SPID, pool de conexiones, `XACT_STATE()`, tipo de bloqueo, hash SHA-256, árbol de triggers, replay/sandbox.
4. **Descarga de log, verificación de hash, configuración de eventos, exportación forense JSON**.
5. **Streaming** («LIVE STREAM: ON») y **filtro por tipo de operación** o por resultado ACID.
6. **Historial de cambios de precio**: `GET /api/v1/productos/{id}` solo da el precio actual; el diff está en `GET /api/v1/auditoria?entidad=products`.
7. **Redención de cupones** (`dbo.CuponesUsados`): no hay endpoint (solo el catálogo de cupones).
8. **Cédula del cliente en la bitácora** (`1-1920-0112`): no existe ese campo.
9. ~~La pantalla **es 100 % estática**~~ ✅ **resuelto**: existe `admin/js/auditoria.js` (ronda 3c).

### Estado actual (frontend conectado a la API)

**Conectado:**

- Bitácora real: `GET /api/v1/auditoria` con los filtros `entidad`, `entidad_id`,
  `desde` y `hasta`, y paginación por `offset`/`limit` (**limit + 1**: se pide una
  fila extra para saber si hay página siguiente).
- Pestañas de entidad con los nombres canónicos de la BD (`products`, `order`,
  `reviews`); las entidades que aparecen en los registros se agregan solas al
  selector. Las pestañas **no muestran conteos** (la API no los agrega).
- Tabla con `entity_name`, `entity_id`, `field_name`, `old_value`, `new_value`,
  `changed_by` y `changed_at`, e inspector con el detalle del registro.
- Estados de carga, vacío y error con `Ludikard.ui`; los filtros inválidos se
  marcan con `aria-invalid` y un mensaje bajo el campo.

**Ocultado / eliminado (sin soporte en el contrato):**

- KPIs de auditoría (eventos, triggers, rollbacks, sesiones, peso de la bitácora),
  estado ACID, `SPID`, hash SHA-256, árbol de triggers, replay/sandbox,
  streaming («LIVE STREAM»), IP/GUID, descarga del log, verificación de hash,
  configuración de eventos y exportación forense JSON.

**Pendiente:** ninguno funcional de esta pantalla.

---

## A11. Reportes Analíticos y Financieros

**Archivos:** `frontend/admin/html/reportes.html` · `frontend/admin/js/reportes.js`
**Rol:** admin

> **Nota de contrato**: los 10 reportes devuelven `list[object]` — el OpenAPI **no declara los campos**.
> Las columnas reales están fijadas por los procedimientos almacenados (`database/AUDITORIA_CONTRATO.md` §3.13)
> y son las que se listan abajo.

### Catálogo de los 10 informes de la UI → endpoint

| Informe de la pantalla | Endpoint | Campos exactos (según el SP) |
|---|---|---|
| «1. Ventas y Facturación» | `GET /api/v1/reportes/r10/resumen-pedidos` (`desde`, `hasta`, `estado`, `cliente_id`) | `pedido_id`, `cliente_id`, `cliente_nombre`, `estado`, `numero_lineas`, `total`, `fecha` |
| idem (serie mensual) | `GET /api/v1/reportes/r4/evolucion-mensual?anio=` (`anio` **obligatorio**, 2000–2100) | `anio`, `mes`, `total_vendido`, `cantidad_pedidos`, `ticket_promedio` |
| idem (variación mensual) | `GET /api/v1/reportes/r9/comparacion-temporal?anio=` | `anio`, `mes`, `ventas`, `variacion_absoluta`, `variacion_porcentual` |
| «2. Rentabilidad por Editorial» | `GET /api/v1/reportes/r7/rentabilidad?anio=&categoria_id=` | `product_id`, `producto_nombre`, `categoria_nombre`, `ingresos`, `costo_historico`, `utilidad_bruta`, `unidades_vendidas` — es **por producto**, no por editorial |
| idem (facturación por marca) | `GET /api/v1/reportes/r3/ventas-mensuales-marca?anio=` | `anio`, `mes`, `marca_id`, `marca_nombre`, `total_vendido`, `cantidad_pedidos` |
| «3. Rotación de Inventario (Kardex)» | `GET /api/v1/reportes/r6/inventario-critico?bodega_id=` | `product_id`, `producto_nombre`, `bodega_nombre`, `existencia_actual`, `minimo_stock`, `unidades_faltantes`, `estimacion_reposicion` — **no calcula rotación en días** |
| «4. Desglose Fiscal e IVA» | — | **sin endpoint**: no hay IVA ni reportes fiscales |
| «5. Eficacia de Promociones» | parcial: `GET /api/v1/promociones` · `GET /api/v1/promociones/cupones/listar` | `PromocionRespuesta`: `id`, `name`, `description`, `discount`, `start_date`, `end_date`, `is_active`; `CuponRespuesta`: `id`, `code`, `discount`, `valid_until`, `created_at`, `updated_at` — **no hay reporte de eficacia** (redenciones, uplift) |
| «6. LTV y RFM Clientes» | `GET /api/v1/reportes/r1/top-clientes?desde=&hasta=` · `GET /api/v1/reportes/r8/clientes-sin-compras?desde=&hasta=` · `GET /api/v1/reportes/r2/matriz-cliente-categoria?desde=&hasta=` | R1: `cliente_id`, `cliente_nombre`, `monto_comprado`, `cantidad_pedidos`, `productos_diferentes`; R8: `cliente_id`, `cliente_nombre`, `email`, `total_pedidos`; R2: `cliente_id`, `cliente_nombre`, `categoria_id`, `categoria_nombre`, `total_comprado` — **no hay RFM propiamente dicho** |
| «7. Carritos Abandonados» | — | **sin endpoint**: `GET /api/v1/carrito` es el carrito del usuario autenticado, no un análisis de abandono |
| «8. Logística GAM vs Regional» | — | **sin endpoint**: no hay rutas de envíos, zonas ni transportadoras |
| «9. Rating y Reseñas» | parcial: `GET /api/v1/resenas/producto/{producto_id}` (público) | `ResenaRespuesta`: `id`, `product_id`, `user_id`, `user_name`, `score`, `content`, `created_at`, `updated_at` — **no hay reporte de reseñas ni moderación admin** |
| «10. Reembolsos y Pérdidas» | `GET /api/v1/devoluciones/admin/listar` (admin) · `PUT /api/v1/pedidos/{pedido_id}/estado` con `status="refunded"` | `DevolucionRespuesta`: `id`, `order_id`, `user_id`, `motivo`, `estado`, `monto_total`, `solicitado_at`, `resuelto_at`, `resuelto_por`, `detalle[]` — **las devoluciones existen desde V8**; lo que no hay es el reporte de «pérdidas» |

### Datos quemados → endpoint

| Dato en pantalla (valor literal) | Endpoint | Campos exactos de la respuesta |
|---|---|---|
| KPI «Ingresos Brutos Totales ₡18,450,200 CRC», «+24.8%», «1,420 órdenes cerradas (dbo.Pedidos)» | `GET /api/v1/reportes/r10/resumen-pedidos` (suma de `total`) | `total`, `estado`, `numero_lineas` — **no hay endpoint de KPI**: hay que sumar la lista en cliente |
| KPI «Margen Bruto Promedio 41.6% (Saludable)», «Utilidad ₡7,675,283», «COGS ₡10,774,917» | `GET /api/v1/reportes/r7/rentabilidad?anio=` | `ingresos`, `costo_historico`, `utilidad_bruta` |
| KPI «Ticket Promedio (AOV) ₡48,500 CRC», «3.2 artículos / orden» | `GET /api/v1/reportes/r4/evolucion-mensual?anio=` | `ticket_promedio`, `cantidad_pedidos`; `GET /api/v1/reportes/r10/resumen-pedidos` → `numero_lineas` |
| KPI «Recaudación IVA (13%) ₡2,398,526 CRC», «DGT Hacienda CR», «1,420 Electrónicas XML» | — | **sin endpoint**: la BD no aplica IVA (§3) y no hay facturación electrónica |
| Tabla «Desglose de Ventas por Producto y Margen» (5 filas: `Dune: Imperium + Auge de Ix` · Devir Iberia · 184 · `₡10,819,200` · `₡5,950,560` · `45.0%` · `12 días` · «+32%»; `Ark Nova (Edición Español)` · Maldito Games · 112 · `₡7,224,000` · `₡4,406,640` · 39.0% · 18 días; `Catan: El Maletín 25 Años` · Devir · 68 · `₡4,896,000` · `₡2,790,720` · 43.0% · 24 días; `Terraforming Mars Big Box` · Maldito Games · 42 · `₡3,738,000` · `₡2,317,560` · 38.0% · 31 días; `Dragon Shield Matte Sleeves (Pack x10)` · Arcane Tinmen · 395 · `₡3,752,500` · `₡1,801,200` · 52.0% · 8 días) | `GET /api/v1/reportes/r7/rentabilidad?anio=` + `GET /api/v1/reportes/r5/productos-mas-vendidos?anio=&top_n=` | R7: `product_id`, `producto_nombre`, `categoria_nombre`, `ingresos`, `costo_historico`, `utilidad_bruta`, `unidades_vendidas`; R5: `producto_id`, `producto_nombre`, `categoria_nombre`, `marca_nombre`, `unidades_vendidas`, `ingresos`, `tipo_ranking` — **«Rotación» (días) y «Tendencia» (%) no tienen endpoint**: `variacion_porcentual` de R9 es **mensual global**, no por producto |
| `tfoot` «TOTAL CONSOLIDADO 801 uds · ₡30,429,700 · ₡17,266,680 · 43.2% AVG · 18.6 d · +21.4%» | idem | suma en cliente; la **rotación media (18.6 d)** no existe |
| «Participación por Editorial» (Devir Iberia 48% `₡8,856,096`; Maldito Games 26%; Asmodee 18%; Otras 8%) | `GET /api/v1/reportes/r3/ventas-mensuales-marca?anio=` | `marca_id`, `marca_nombre`, `total_vendido`, `cantidad_pedidos` |
| «Ventas Semanales Octubre» (Sem 1 `₡3.4M` · Sem 2 `₡4.2M` · Sem 3 `₡4.9M` · Sem 4 `₡5.9M`, «+24.8% MTD») | `GET /api/v1/reportes/r4/evolucion-mensual?anio=` (grano **mensual**, no semanal) | `mes`, `total_vendido` — **no hay agregación semanal** |
| «Margen por Línea de Producto» (Juegos Base 42% · Expansiones 48% · Accesorios 55%) | `GET /api/v1/reportes/r7/rentabilidad?anio=&categoria_id=` + `GET /api/v1/categorias` | `categoria_nombre`, `ingresos`, `costo_historico`, `utilidad_bruta` — el agrupamiento «Juego Base / Expansión / Accesorio» se arma con `GET /api/v1/productos/admin/listar` (`is_expansion`) |
| «Metadatos de Ejecución» (`RPT-FIN-001`, `dbo.sp_Reportes_VentasYMargen`, `dbo.vw_ResumenVentasDiarias`, «Query Cost 0.00342», «2.1 ms (Cache Hit 98%)», «Index Seek (Clustered)», «Generado 24/10/2024 16:30:12») | — | **sin endpoint**: no hay metadatos de ejecución. Los objetos reales son `sp_reporte_r1…r10` y las vistas `dbo.vw_ventas_mensuales`, `dbo.vw_rentabilidad`, `dbo.vw_resumen_comercial` |
| «Insights Automatizados» (2 textos sobre Black Friday y Dragon Shield) | — | **sin endpoint**: no hay motor de insights |
| Selects de filtros: «Período Fiscal» (Mes Actual / Q3 / YTD / Personalizado), «Editorial / Proveedor», «Categoría / Mecánica», «Canal de Venta» | `GET /api/v1/reportes/r1/top-clientes` … `GET /api/v1/reportes/r10/resumen-pedidos` (los 10 reportes) con `desde`, `hasta`, `anio`, `top_n`, `bodega_id`, `categoria_id`, `estado`, `cliente_id` | el **filtro «Canal de Venta» no existe** en el contrato; «Editorial» no es parámetro de los reportes (usar R3) |

### Acciones → endpoint

| Control | Endpoint | Body esperado |
|---|---|---|
| «Exportar Paquete Fiscal (PDF / Excel / XML)» | `GET /api/v1/reportes/{codigo}/excel` · `GET /api/v1/reportes/{codigo}/csv` | sin body; `codigo` = `r1`…`r10`; **PDF y XML no tienen endpoint** (el único PDF es `GET /api/v1/pedidos/{pedido_id}/pdf`) |
| «Programar Envío Automatizado (SQL Agent)» | — | **sin endpoint** |
| «+ Generar Reporte Personalizado» | — | **sin endpoint** |
| 4 selects de filtros | `GET /api/v1/reportes/r1/top-clientes` … `GET /api/v1/reportes/r10/resumen-pedidos` (los 10 reportes) | — |
| «Refrescar vista» | repetir los GET de reportes | — |
| 10 pestañas del catálogo de informes | ver la tabla de arriba | — |
| «Descargar Informe (PDF Certificado)» | — | **sin endpoint**: no existe `/reportes/{codigo}/pdf` |
| «Exportar Crudos (CSV / XLSX / JSON)» | `GET /api/v1/reportes/{codigo}/csv` · `GET /api/v1/reportes/{codigo}/excel` | **JSON sin endpoint** |
| «Conectar con Power BI (OData Feed)» | — | **sin endpoint**: no hay OData (hay CSV/XLSX) |

### Faltantes

1. **3 de los 10 informes no tienen endpoint**: «4. Desglose Fiscal e IVA», «7. Carritos Abandonados» y
   «8. Logística GAM vs Regional»; «5. Eficacia de Promociones» solo tiene el
   catálogo de promociones/cupones, sin effectiveness. «10. Reembolsos» ya se
   apoya en `GET /api/v1/devoluciones/admin/listar` (V8).
2. **Recaudación de IVA**: la BD no aplica IVA (§3) y no hay facturación electrónica.
3. **Metadatos de ejecución** (código de reporte, SP, vista, query cost, plan, caché, timestamp): sin endpoint.
4. **Insights automatizados**: sin endpoint.
5. **Exportación**: sin PDF de reportes, sin XML, sin JSON, sin OData/Power BI, sin «paquete fiscal».
6. **Programación de envíos / SQL Agent** y **reporte personalizado**: sin endpoint.
7. **Filtro «Canal de Venta»**: no es parámetro del contrato.
8. **Rotación en días** (12/18/24/31/8 días y «18.6 d»): sin endpoint (R6 da inventario crítico, no rotación).
9. **Granularidad semanal**: los reportes son mensuales; las barras semanales no tienen backing.
10. Los **10 reportes devuelven `list[object]`**: los nombres de campo no están en el OpenAPI, sino en los
    procedimientos almacenados; conviene fijarlos con un `response_model` por reporte.

### Estado actual (frontend conectado a la API)

La navegación usa los códigos R1–R10 de la especificación y deja Devoluciones
como pestaña adicional sin código R. Los nombres numerados de la maqueta
descritos arriba corresponden al catálogo histórico de diseño.

| Código | Pantalla | GET bajo `/api/v1/reportes` | Filtros |
|---|---|---|---|
| R1 | Top 5 clientes | `/r1/top-clientes` | `desde`, `hasta` |
| R2 | Matriz cliente × categoría | `/r2/matriz-cliente-categoria` | `desde`, `hasta` |
| R3 | Ventas mensuales por marca | `/r3/ventas-mensuales-marca` | `anio` |
| R4 | Evolución mensual, tabla y gráfico de ventas | `/r4/evolucion-mensual` | `anio` |
| R5 | Productos más vendidos, ranking por unidades y por ingresos | `/r5/productos-mas-vendidos` | `anio`, `top_n` |
| R6 | Inventario crítico | `/r6/inventario-critico` | `bodega_id` |
| R7 | Rentabilidad | `/r7/rentabilidad` | `anio`, `categoria_id` |
| R8 | Clientes sin compras | `/r8/clientes-sin-compras` | `desde`, `hasta` |
| R9 | Comparación temporal | `/r9/comparacion-temporal` | `anio` |
| R10 | Resumen de pedidos | `/r10/resumen-pedidos` | `desde`, `hasta`, `estado`, `cliente_id` |

- Los códigos R1–R10 comparten el manejo de carga, vacío, error y las descargas CSV y Excel por código con los filtros aplicados.
- Devoluciones usa `GET /api/v1/devoluciones/admin/listar`, con fechas, estado y paginación `limit+1`.

**Ocultado / eliminado (sin soporte en el contrato):**

- Los informes 4 (fiscal/IVA), 5 (eficacia de promociones), 7 (carritos
  abandonados), 8 (logística) y 9 (rating), la recaudación de IVA/DGT, los
  metadatos de ejecución, los «insights automatizados», la rotación en días,
  la granularidad semanal, el PDF/XML/JSON de reportes, OData/Power BI, SQL
  Agent, el reporte personalizado y el filtro «Canal de Venta».

**Pendiente:** ninguno funcional de esta pantalla.

---

# 8. Pantallas de cliente

> No existe `client/html/index.html`: el «home» de facto es `catalogo.html` (el logo de las 7 pantallas
> enlaza a `catalogo.html`, `data-path="catalogo"`). No hay landing en el contrato.

## C1. Iniciar sesión / Registro

**Archivos:** `frontend/client/html/login.html` · `frontend/client/js/login.js`
**Rol:** público

### Datos quemados → endpoint

| Dato en pantalla (valor literal) | Endpoint | Campos exactos de la respuesta |
|---|---|---|
| «USUARIO O CORREO ELECTRÓNICO» (`#login-email`, placeholder `ej. carlos.mora@ludikard.cr`) | `POST /api/v1/usuarios/login` | body `UsuarioLogin`: `email`*, `password`* → `TokenRespuesta`: `access_token`*, `token_type`, `expires_in`*, `usuario`* |
| «CONTRASEÑA» (`#login-password`) | idem | `password`* |
| Banner «COMMIT TRAN: Credenciales validadas para … Sesión iniciada.» | idem | el mensaje real debe construirse con `usuario.email` y `usuario.role` |
| Banner «@Email = '…', @HashExpected = 0x8F90… [Rol: client]» / «[Rol: admin]» | idem | `usuario.role` (`admin`\|`client`) — el hash **no** se expone |
| Formulario de registro: «NOMBRE COMPLETO» (`#reg-nombre` = `Mariana Quesada`), «TELÉFONO (SINPE / CONTACTO)» (`#reg-telefono`), «CORREO ELECTRÓNICO» (`#reg-email` = `mquesada@ejemplo.cr`), «CONTRASEÑA NUEVA» (`#reg-pwd`), «CONFIRMAR CONTRASEÑA» (`#reg-pwd-confirm`) | `POST /api/v1/usuarios/registro` | body `UsuarioCrear`: `username`*, `first_name`*, `last_name`*, `email`*, `password`*, `phone_number` → `UsuarioRespuesta`. **Sin `role`**: el registro público solo crea clientes (mandar `role` es un **422**) |
| «Rol asignado por default: VARCHAR(15) 'client'» | idem | `role` = `client` (fijo: el registro no acepta `role`) |
| KPIs «500+ Juegos en Catálogo», «120+ Expansiones Oficiales», «45+ Próximos Lanzamientos» | `GET /api/v1/productos?limit=50` (el total hay que calcularlo) | `id`, `is_expansion`, `is_preorder`, `release_date` — **no hay endpoint de conteo por tipo** |
| «Más de 500 títulos con inventario relacional sincronizado en tiempo real» | idem | `stock_total` |
| «Catan», «Ticket to Ride» (texto de marketing) | `GET /api/v1/productos?busqueda=Catan` | `name`, `gtin`, `price`, `image_urls[]` |
| «San José, Heredia, Alajuela, Cartago», «Comunidad Ludikard CR» | — | **sin endpoint** (no hay zonas de cobertura) |
| «¿Olvidó su contraseña?» | — | **sin endpoint**: no hay recuperación de contraseña |
| «Mantener sesión en este equipo» (`#remember-device`) | — | **sin endpoint**: la persistencia del token es decisión del frontend (`localStorage`), no del API |
| «Validación VARCHAR(120)», «SSL/TLS 256-bit», «EXEC dbo.sp_ValidarCredencialesUsuario» | — | **sin endpoint**: `sp_ValidarCredencialesUsuario` existe en la BD pero **no tiene endpoint** y el backend autentica con `bcrypt` en Python |
| Logos (×2) | — | asset remoto |

### Acciones → endpoint

| Control | Endpoint | Body esperado |
|---|---|---|
| `#form-login` (`onsubmit`) + `#btn-submit-login` | `POST /api/v1/usuarios/login` | `{ "email": <#login-email>, "password": <#login-password> }` → guardar `access_token` y mandar `Authorization: Bearer <access_token>` |
| `#form-register` (`onsubmit`) + `#btn-submit-register` | `POST /api/v1/usuarios/registro` | `{ "username": …, "first_name": …, "last_name": …, "email": …, "password": …, "phone_number": … }` (**sin `role`**) |
| `#tab-login`, `#tab-register` | — | UI |
| `#toggle-password` / `#eye-icon` | — | UI |
| `#reg-pwd-confirm` | — | local: no hay campo de confirmación en el contrato |
| Enlace «Iniciar sesión» (`data-path="login"`) | — | navegación |
| Buscador del header | `GET /api/v1/productos?busqueda=…` | público |
| Nav «Ofertas y Promociones» / «Preventas» / «Expansiones» (`href="#"`) | `GET /api/v1/productos/ofertas?cantidad=8` + `GET /api/v1/promociones` / `GET /api/v1/preventas/mias` / `GET /api/v1/productos?categoria_id=…` | público / cliente |

### Faltantes

1. **Bug verificable**: `login.js:13-14` busca `#btn-demo-client` y `#btn-demo-admin`, ids que **no existen**
   en ningún HTML → `TypeError` al cargar y **el listener de `#form-login` (l.71-75) nunca se registra**:
   el mensaje «COMMIT TRAN: Credenciales validadas…» no aparece nunca.
2. El registro **no puede construir el body**: el API exige `username*`, `first_name*` y `last_name*`
   separados; la UI solo tiene un campo «NOMBRE COMPLETO» y ninguno de usuario.
3. Sin endpoint para recuperar contraseña, métricas de comunidad (`500+`, `120+`, `45+`) y cobertura geográfica.
4. El input es `type="text"` con la etiqueta «USUARIO O CORREO», pero el API exige **`email`** (formato email).
5. Sin estado vacío ni estado de error: el login nunca muestra «credenciales inválidas» (el API responde **401**).

### Estado actual (frontend conectado a la API)

**Conectado:**

- Login con `Ludikard.auth.login` (`POST /api/v1/usuarios/login`): guarda
  `access_token` + `usuario` y llama a `redirigirSegunRol()` (`client` →
  `catalogo.html`, `admin` → `admin/html/dashboard.html`). Si al abrir la pantalla
  ya hay sesión vigente, redirige de inmediato.
- Una credencial incorrecta recibe 401 genérico. Una credencial correcta de
  una cuenta suspendida recibe 403 `ACCOUNT_SUSPENDED` con `message`. Si una
  petición autenticada recibe ese mismo código, se borra la sesión y el login
  muestra el aviso. El motivo y la identidad del administrador son internos.
- Registro con `Ludikard.auth.registro` (`POST /api/v1/usuarios/registro`): la UI
  pide «NOMBRE COMPLETO» y el JS deriva `first_name`/`last_name` (partiendo el
  nombre) y `username` (sanitizando el local-part del correo); `role` no se manda
  (el API lo fija en `client`).
- Errores **422 por campo** con `Ludikard.ui.pintarErroresValidacion` (el API manda
  `campo` = `body.email`, `body.password`… y se normaliza quitando `body.`) y
  toasts de éxito/error.
- KPIs del pie y los dos títulos destacados: `GET /api/v1/productos?limit=500`
  (`id`, `name`, `is_expansion`, `is_preorder`, `release_date`). El total es el
  número de filas recibidas porque el API no devuelve un `count`.
- Banner de sesión con el `usuario.email` y el `usuario.role` reales.
- Buscador del header → `catalogo.html?busqueda=…`.

**Ocultado / eliminado (sin soporte en el contrato):**

- «¿Olvidó su contraseña?», «Mantener sesión en este equipo», «SSL/TLS 256-bit»,
  «San José, Heredia, Alajuela, Cartago», «Validación VARCHAR(120)» y los textos
  `EXEC dbo…`, `@Email = '…'`, `COMMIT TRAN…`.
- Los botones de demo (`#btn-demo-client` / `#btn-demo-admin`) ya no existen: eran
  la causa del `TypeError` al cargar.

**Pendiente:** nada de esta pantalla; el cierre de sesión vive en las pantallas con
control de sesión (catálogo y detalle).

---

## C2. Catálogo (home de facto)

`q` es el parámetro del buscador compartido, de `catalogo.html`, de `GET /api/v1/productos`
y de `dbo.sp_productos_catalogo` (`@q`). La API pública también acepta `busqueda`
como alias en desuso para enlaces e integraciones anteriores. El término se aplica
mientras se escribe y se muestra en la cabecera y en el chip «Búsqueda».
SQL busca texto literal por nombre, descripción, GTIN o marca sin distinguir
mayúsculas ni tildes. Editoriales y tipo son de selección única.

La URL guarda `q`, `marca` (la API recibe `marca_id`), `tipo=preventas|expansiones`,
`categoria_id`, `precio_min`, `precio_max`, `orden` y `pagina`. Al cambiar un filtro,
el catálogo vuelve a la página 1. Atrás y Adelante restauran filtros, controles y
página desde la URL. Con `pagina`, la respuesta es
`{items, total, total_paginas, pagina}` y la API ajusta una página fuera de
rango. Las consultas sin `pagina` conservan el listado de `offset` y `limit`.

**Archivos:** `frontend/client/html/catalogo.html` · `frontend/client/js/catalogo.js`
**Rol:** público (el carrito y las preventas son de cliente)

### Datos quemados → endpoint

| Dato en pantalla (valor literal) | Endpoint | Campos exactos de la respuesta |
|---|---|---|
| Grid de **8 tarjetas**: `Ark Nova: Edición Fauna` (Maldito Games, `GTIN: 8437019283011`, 4.9, 128, `₡45 900`, `Disponible`, `Destacado`), `Isla de Monstruos: Expansión Abismo` (Devir, `8436017204912`, 4.7, 42, `₡20 800` de `₡26 000`, `-20%`, `Expansión`, `Requiere juego base`), `Duelo de Tabernas: Fantasy Brawl` (Asmodee, `8435123490182`, 4.5, 65, `₡18 500`, `¡Solo 2 disponibles!`), `Terraforming Mars: Colonias Espaciales` (Stonemaier Games, `8439901238472`, 4.8, 94, `₡32 000`, `Preventa`, `Reserva`, `Lanzamiento: 10 Dic 2024`), `Gatitos Explosivos: Edición Caos` (Asmodee, `8438102938471`, 4.6, 210, `₡14 900`), `Raíces del Bosque` (Ludonova, `8431102938475`, 4.9, 88, `₡38 500`, `Agotado`, `Sin inventario`), `Sombras sobre Camelot` (Fantasy Flight, `8436602938109`, 4.4, 31, `₡28 800` de `₡36 000`), `Carcassonne: Niebla en las Murallas` (Devir, `8437701928374`, 4.8, 77, `₡24 900`) | `GET /api/v1/productos` (`q`, `marca_id`, `categoria_id`, `precio_min`, `precio_max`, `orden`, `tipo`, `pagina`, `limit`=8) | `id`, `gtin`, `name`, `price`, `discount`, `description`, `brand`, `brand_name`, `category_ids[]`, `category_names[]`, `image_urls[]`, `is_active`, `is_expansion`, `base_game_id`, `is_preorder`, `release_date`, `stock_total`, `calificacion_promedio`, `resenas_count`, `created_at`, `updated_at` |
| Raiting `4.9` y `(128)` | idem | `calificacion_promedio`, `resenas_count` |
| «Disponible» / «En Stock» / «Agotado» / «Sin inventario» / «¡Solo 2 disponibles!» / «Bajo stock» | idem | `stock_total` (y `is_active`) |
| «-20%» | idem | `discount` (fracción 0..1, p. ej. `"0.20"`) |
| «Expansión» / «Preventa» / «Reserva» / «Lanzamiento: 10 Dic 2024» | idem | `is_expansion`, `is_preorder`, `release_date` |
| «Party Game» | idem | `category_names[]` |
| «Requiere juego base» | idem | `is_expansion` + `base_game_id` |
| Fotos de producto (8 URLs `lh3.googleusercontent.com/aida-public/…`) | idem | `image_urls[]` |
| Chips de categoría (10): `Todos`, `Estrategia`, `Party Games`, `Juegos de Cartas`, `Cooperativos`, `Eurogames`, `Para 2 Jugadores`, `Familiar`, `Expansiones`, `Preventas` | `GET /api/v1/categorias` | `CategoriaRespuesta`: `id`, `name`, `is_active`, `created_at`, `updated_at` |
| «Editoriales & Marcas» (6): `Devir`, `Asmodee`, `Fantasy Flight Games`, `Ludonova`, `Ravensburger`, `Stonemaier Games` | `GET /api/v1/marcas` | `MarcaRespuesta`: `id`, `name`, `web_url`, `slug`, `logo_url`, `description`, `is_active`, `created_at`, `updated_at` |
| Conteos por faceta: tipo (`142`, `48`, `12`), marca (`34`, `52`, `28`, `16`, `21`, `19`), temática (`64`, `39`, `41`, `23`) | — | **sin endpoint**: ni marcas ni categorías exponen un `count` |
| Rango visible, total y páginas | `GET /api/v1/productos?pagina=…&limit=8` | `items`, `total`, `total_paginas`, `pagina` |
| Rango de precio `₡5 000`–`₡85 000` (`#priceSlider`, inputs `Mínimo`/`Máximo`, `Aplicar rango`) | `GET /api/v1/productos?precio_min=…&precio_max=…` | `precio_min`, `precio_max` |
| Orden `Novedades`, `Precio: Menor a Mayor`, `Precio: Mayor a Menor`, `Mejor Calificados`, `Más Vendidos` (`#sortSelect`) | `GET /api/v1/productos?orden=…` | `orden` (default `nombre_asc`; el SP acepta `precio_asc`, `precio_desc`, `nombre_asc`, `nombre_desc`) — **`Novedades`, `Mejor Calificados` y `Más Vendidos` no tienen valor válido** |
| Banner «Descuentos de Temporada», «hasta un 25% de descuento», «Envíos gratis a todo el GAM.», `PROMO_FAMILIA_2024` | `GET /api/v1/productos/ofertas?cantidad=8` (público) | `discount`, `price`, `name`, `image_urls[]`; y `GET /api/v1/promociones` → `name`, `description`, `discount`, `start_date`, `end_date`, `is_active` |
| Banner «Preventa Exclusiva / Reinos Olvidados / ₡39 500 / Reservar Ya» | `GET /api/v1/productos?is_preorder` implícito vía `categoria_id` + `GET /api/v1/preventas/mias` | `is_preorder`, `release_date`; `PreventaRespuesta`: `id`, `user_id`, `product_id`, `producto_nombre`, `usuario_nombre`, `email`, `canal_preferido`, `correo`, `telefono`, `estado`, `estado_lanzamiento`, `fecha_registro`, `fecha_notificacion` |
| Badge del carrito `3` y total `₡58 800` | `GET /api/v1/carrito` | `items[]` (`product_id`, `product_name`, `quantity`, `unit_price_at_add`, `current_price`, `subtotal`), `subtotal`, `discount_amount`, `shipping_cost`, `total`, `coupon_code`, `valid_until` |
| «Carlos Mora», «Rol: Cliente» | `GET /api/v1/usuarios/perfil` | `UsuarioRespuesta`: `id`, `username`, `first_name`, `last_name`, `email`, `phone_number`, `avatar_url`, `role`, `is_active`, `joined_at`, `last_login` |
| Filtros «1 jugador…5+ jugadores», «< 30 min…120+ min», «Solo en stock», «Solo promociones vigentes», «Filtros Activos 2» | — | **sin endpoint**: `GET /api/v1/productos` admite los filtros descritos arriba |

### Acciones → endpoint

| Control | Endpoint | Body esperado |
|---|---|---|
| 5 × `.add-to-cart-btn` | `POST /api/v1/carrito/items` | `{ "product_id": <id>, "quantity": 1 }` — **`data-sku="ARK-FAUNA"` no es el `product_id` numérico** |
| `.preorder-btn` / «Reservar Ya» (`data-sku="TM-COLONIAS"`) | `POST /api/v1/preventas` | `{ "product_id": <id>, "canal_preferido": "correo", "correo": …, "telefono": … }` (`canal_preferido` ∈ `correo`\|`telefono`\|`ambos`) |
| Cancelar una preventa del cliente (no hay botón equivalente en la UI) | `DELETE /api/v1/preventas/{suscripcion_id}` | sin body → **204** |
| 10 × `.category-chip` | `GET /api/v1/productos?categoria_id=<id>` | los `data-filter` (`estrategia`, `party`, …) **no son ids**: hay que resolverlos contra `GET /api/v1/categorias` |
| `#priceSlider`, inputs `Mínimo`/`Máximo`, «Aplicar rango» | `GET /api/v1/productos?precio_min=…&precio_max=…` | — |
| `#clearFiltersBtn` | `GET /api/v1/productos` (sin filtros) | — |
| «Aplicar filtros (8 productos)» | `GET /api/v1/productos?marca_id=…&categoria_id=…&precio_min=…&precio_max=…&orden=…&offset=…&limit=…` | — |
| `#sortSelect` | `GET /api/v1/productos?orden=precio_asc\|precio_desc\|nombre_asc\|nombre_desc` | — |
| Checkboxes «Tipo de Producto» / «Editoriales & Marcas» / «Categoría Temática» | `marca_id`, `categoria_id` | los de stock/promociones/jugadores/tiempo **no tienen equivalente** |
| «Vista Cuadrícula» / «Vista Lista» | — | local |
| Paginación `Anterior`/`Siguiente`/`1..5` | `GET /api/v1/productos?offset=…&limit=…` | — |
| «Explorar Ofertas Especiales» | `GET /api/v1/productos/ofertas?cantidad=8` | — |
| Nav «Ofertas y Promociones» / «Preventas» / «Expansiones» | `GET /api/v1/productos/ofertas` + `GET /api/v1/promociones` / `GET /api/v1/preventas/mias` / `GET /api/v1/productos?categoria_id=…` | — |
| «Cerrar Sesión» (`data-path="login"`) | — | **sin endpoint**: no hay logout (es cliente: borrar el token) |
| «Mis Pedidos» / «Mi Perfil» / «Direcciones Guardadas» | `GET /api/v1/pedidos` / `GET /api/v1/usuarios/perfil` / `GET /api/v1/direcciones` | — |

### Faltantes

1. **Conteos por faceta** (142/48/12, 34/52/…, 64/39/…) — sin endpoint.
2. **Filtros** por nº de jugadores, tiempo de juego, «solo en stock» y «solo promociones vigentes».
3. **Valores de orden** «Novedades», «Mejor Calificados», «Más Vendidos» no existen en `orden`.
4. **Logout** (no hay endpoint; es cliente).
5. **KPI «de 56 juegos de mesa»** — la API no devuelve el total.
6. **`data-sku` → `product_id`**: el `data-sku` (`ARK-FAUNA`, `ISLA-ABISMO`, `DUELO-TAB`, `TM-COLONIAS`, `GATITOS-CAOS`, `CAMELOT-RED`, `CARC-NIEBLA`) no es el id numérico que exigen `POST /carrito/items` y `POST /preventas`.
7. **Inconsistencias de datos quemados**: `₡58 800` (header) vs `₡78 760` (carrito/checkout); «Mostrando 1-8» vs «de 56 juegos» vs «Aplicar filtros (8 productos)».
8. **No hay estado vacío** («sin resultados de búsqueda» / «sin productos en esta categoría»).

### Estado actual (frontend conectado a la API)

**Conectado:**

- Grid: `GET /api/v1/productos` con `busqueda`, `marca_id`, `categoria_id`,
  `precio_min`, `precio_max`, `orden` (`precio_asc`, `precio_desc`, `nombre_asc`,
  `nombre_desc`), `offset` y `limit`; paginación con `Ludikard.paginacion` (limit+1).
- Chips de categoría: `GET /api/v1/categorias`; checkboxes de marca:
  `GET /api/v1/marcas` (se renderizan con `<template>`).
- Banner de ofertas: `GET /api/v1/productos/ofertas?cantidad=8` — el precio final es
  `price * (1 - discount)`, con `price` = precio **regular** y `discount` = fracción.
  Promoción: `GET /api/v1/promociones`; preventa: `GET /api/v1/preventas/mias`.
- Carrito: `GET /api/v1/carrito` (badge y total) y `POST /api/v1/carrito/items`
  (`product_id` numérico + `quantity`), con toasts y el aviso «Inicia sesión…».
- Sesión en el header: `GET /api/v1/usuarios/perfil` (nombre y rol) + logout local
  (`Ludikard.auth.logout`, no hay endpoint de logout).
- Estados de carga / vacío / error por lista (`data-ludikard-estado`).

**Ocultado / eliminado:**

- Filtros sin equivalente en el contrato: nº de jugadores, tiempo de juego,
  «solo en stock», «solo promociones vigentes», «Tipo de Producto» y
  «Categoría Temática» (y sus conteos por faceta).
- Opciones de orden sin valor válido: «Novedades», «Mejor Calificados», «Más Vendidos».
- El `data-sku` (`ARK-FAUNA`…) y los `LDK-…` como código de producto: ahora se usa
  el `product_id` real; el código visible sale de `Ludikard.format.codigo`.
- «Mostrando 1-8 de 56 juegos» → «Mostrando 1-8» (el API no devuelve total).

**Pendiente:** «Reservar Ya» (`POST /api/v1/preventas`) y «Mis pedidos»
(`GET /api/v1/pedidos`) no están en esta pantalla.

---

## C3. Detalle de producto

El detalle usa el ID de catálogo en `?id=`. También devuelve `precio_vigente`,
`descuento_vigente` y `expansion_ids`. La disponibilidad corresponde a bodegas
activas y limita la cantidad editable. «Comprar ahora» agrega la cantidad con
`POST /carrito/items` y abre el checkout tras el 201.
`GET /resenas/producto/{id}/permiso` requiere sesión de cliente y devuelve
`puede_resenar` y `ya_reseno`. El resumen y la lista verificadas usan el
campo `compra_verificada` de `resenas[]` en el detalle. El campo también está
publicado en `GET /resenas/producto/{id}`. Los controles de la tarjeta propia
usan `PUT /resenas/{resena_id}` con `score` y `content` y `DELETE /resenas/{resena_id}`
tras confirmar en la tarjeta. La respuesta actualiza el resumen y la lista.

**Archivos:** `frontend/client/html/detalle-producto.html` · `frontend/client/js/detalle-producto.js`
**Rol:** público para ver / cliente para comprar y reseñar

**Cómo se abre la pantalla:** `detalle-producto.html?id=<product_id>` (el `id`
es el `id` real del producto, el mismo que devuelve `GET /api/v1/productos`).
Si el parámetro falta o no es numérico, la pantalla muestra su estado de
error; el catálogo enlaza a la tarjeta con ese mismo parámetro.

### Datos quemados → endpoint

| Dato en pantalla (valor literal) | Endpoint | Campos exactos de la respuesta |
|---|---|---|
| «Isla de Monstruos: Expansión Abismo», «Editorial: Devir Games», `GTIN: 8436017204912`, `SKU: DEV-IM-EXP02`, precio `₡20 800` (de `₡26 000`), ahorro `₡5 200`, botón «Agregar al Carrito (₡20 800)» | `GET /api/v1/productos/{producto_id}` (público) | `ProductoDetalle`: `id`, `gtin`, `name`, `price`, `discount`, `description`, `brand`, `brand_name`, `category_ids[]`, `category_names[]`, `image_urls[]`, `is_active`, `is_expansion`, `base_game_id`, `is_preorder`, `release_date`, `stock_total`, `calificacion_promedio`, `resenas_count`, `created_at`, `updated_at`, `disponibilidad`, `cost`, `is_featured`, `estado_lanzamiento`, `resenas[]` |
| Galería: 1 principal + 4 thumbs (`Caja Frontal`, `Componentes de Juego`, `Tablero Modular`, `Cartas de Artefactos`) | idem | `image_urls[]` (5 URLs `lh3.googleusercontent.com/aida-public/…`) |
| «En Stock: 14 unidades disponibles», «Límite stock: 14 máx.» | idem | `stock_total`, `disponibilidad` |
| «EXPANSIÓN OFICIAL», «-20% DESCUENTO», «Requiere juego base para jugar» | idem | `is_expansion`, `discount`, `base_game_id` |
| Rating «4.7 / 5 estrellas», «42 valoraciones verificadas», «95% de los jugadores… recomiendan», barras `5→75%`, `4→20%`, `3→5%`, `2→0%`, `1→0%` | idem + `GET /api/v1/resenas/producto/{producto_id}` | `calificacion_promedio`, `resenas_count`; `ResenaRespuesta`: `id`, `product_id`, `user_id`, `user_name`, `score`, `content`, `created_at`, `updated_at` — el **histograma por estrellas y el % de recomendación no están en la respuesta**: hay que calcularlos |
| Las 2 reseñas (`Esteban R.` 5★ «Excelente expansión…», `Mariana V.` 4★ «El arte de las cartas…», con fecha y «Compra verificada (San José/Heredia, CR)») | `GET /api/v1/resenas/producto/{producto_id}` (público) o `resenas[]` | `user_name`, `score`, `content`, `created_at` — la **ubicación y el badge de compra verificada no existen** |
| «Compraste este producto», «Entregado el 14/10/2024» | `GET /api/v1/pedidos` + `GET /api/v1/pedidos/{id}` | `PedidoRespuesta`: `id`, `user_id`, `status`, `total_price`, `discount`, `created_at`, `updated_at`; en el detalle, `details[].product_id` y `status_history[].status`/`date` — hay que cruzarlos en cliente |
| Cross-sell 1 y 2 (`Isla de Monstruos (Juego Base)` `₡34 900` `STOCK: 8 UNID.`, `Expansión: Ruinas de Cristal` `₡19 500` `STOCK: 5 UNID.`) | `GET /api/v1/productos?busqueda=…` o `?categoria_id=…` | `name`, `price`, `stock_total`, `is_expansion`, `base_game_id` |
| Combo «Lévate la Trilogía de la Isla» `₡66 900` (de `₡75 200`) | — | **sin endpoint**: no hay bundles ni SKU de combo |
| Specs «Jugadores 2 - 5», «Tiempo 45 - 90 min», «Edad 12+ años», «Complejidad Media (2.8/5)» | — | **sin endpoint**: `ProductoRespuesta`/`ProductoDetalle` no tienen jugadores, duración, edad ni complejidad |
| «Envío a todo Costa Rica (GAM 24-48 hrs)», «Garantía de Componentes / Reemplazo gratis de piezas faltantes en CR», `DEV-2024-QC` | — | **sin endpoint**: no hay endpoints de envío, zonas ni garantía |
| «4 nuevos jefes colosales», «184 / máx. 500 caracteres», badge del carrito `3` | idem | `description`; `GET /api/v1/carrito` → `items[]`, `total` |

### Acciones → endpoint

| Control | Endpoint | Body esperado |
|---|---|---|
| 4 × `.gallery-thumb` → `changeGallery(this, '<texto>')` | — | local (el JS solo cambia `data-alt`, **no** el `src` de `#mainGalleryImg`) |
| `#btnDecrease` / `#btnIncrease` → `updateQty(±1)` | `PUT /api/v1/carrito/items/{producto_id}` | `{ "quantity": <n> }` (1..999) |
| «Agregar al Carrito» → `triggerAddToCart()` | `POST /api/v1/carrito/items` | `{ "product_id": <id>, "quantity": <n> }` → **201** `CarritoRespuesta` |
| «Comprar Ahora» → `triggerFastBuy()` | `POST /api/v1/carrito/items` + `POST /api/v1/pedidos/confirmar` | `{ "address_id": …, "method": …, "reference": …, "coupon_code": … }` (`method` ∈ `credit_card`\|`paypal`\|`bank_transfer`\|`cash_on_delivery`) |
| 3 × cross-sell → `triggerCrossSellAdd('…', 34900\|19500\|66900)` | los 2 primeros → `POST /api/v1/carrito/items`; el combo (66900) | — **sin endpoint** (no hay bundle) |
| `#reviewForm` (`onsubmit="submitReview(event)"`) + `#submitReviewBtn` | `POST /api/v1/resenas` | `{ "score": <1..5>, "content": <#reviewText>, "product_id": <id> }` → **201** `ResenaRespuesta`. **Regla del SP:** solo una reseña por cliente y producto comprado; sin compra ⇒ **409** `50020 [RESENA_SIN_COMPRA]`; repetida ⇒ **409** `50019 [RESENA_DUPLICADA]` |
| 5 × `.star-btn` → `setRating(1..5)` | alimenta `score` | — |
| `#reviewText` (`maxlength=500`) → `updateCharCounter` | alimenta `content` | — (el JS **no lo lee** hoy) |
| «42 valoraciones verificadas» (`href="#resenas-section"`) | `GET /api/v1/resenas/producto/{id}` | — |
| «Ver Juego Base (₡34 900)», «Editorial: Devir Games», «Ver colección de Devir» | `GET /api/v1/productos?busqueda=…` / `GET /api/v1/marcas` / `GET /api/v1/productos?marca_id=…` | — |

### Faltantes

1. **Combos/bundles** (trilogía `₡66 900` vs `₡75 200`).
2. **Specs del producto**: jugadores, tiempo, edad, complejidad — no están en el schema.
3. **Histograma de estrellas y % de recomendación** (`75/20/5/0/0`, `95%`): hay que calcularlos desde `resenas[]`.
4. **Badges de «Compra verificada» y ubicación** de la reseña.
5. **Tiempos de envío, garantía de componentes, código de garantía**: sin endpoint.
6. **Prompts de la galería**: sin endpoint (contenido editorial).
7. `POST /api/v1/carrito/items` exige `product_id` numérico: el JS no lo tiene.
8. `submitReview()` **no lee `#reviewText`** → la reseña se publicaría sin `content`.
9. **Sin estado vacío**: «todavía no hay reseñas», «sin imágenes», «sin stock».

### Estado actual (frontend conectado a la API)

**Conectado:**

- Detalle: `GET /api/v1/productos/{id}` con el `id` de la query (`?id=`), con estados
  de carga / vacío / error (si falta el parámetro o no es numérico, pantalla de error).
- Galería con `image_urls[]` y miniaturas; stock con `stock_total`; GTIN con
  `Ludikard.format.codigo`; precio final = `price * (1 - discount)`, con el precio
  regular tachado y el ahorro en colones y porcentaje.
- Reseñas: `GET /api/v1/resenas/producto/{id}`; el histograma por estrellas se
  calcula en cliente a partir del `score` de cada reseña.
- Cross-sell: `GET /api/v1/productos?categoria_id=…` (categorías del propio producto).
- «Agregar al carrito»: `POST /api/v1/carrito/items`; publicar reseña:
  `POST /api/v1/resenas` (`score`, `content`, `product_id`) — ambos solo con sesión
  de cliente; sin sesión se invita a iniciar sesión. El **409**
  (`RESENA_SIN_COMPRA` / `RESENA_DUPLICADA`) se muestra como toast.

**Ocultado / eliminado (sin soporte en el contrato):**

- «Comprar Ahora» (no hay checkout en esta pantalla), specs de jugadores / tiempo /
  edad / complejidad, envío y GAM, garantía de componentes (`DEV-2024-QC`), badge
  «Compra verificada» con ubicación, combo/bundle y prompts de la galería.
- Las 2 reseñas y los 3 cross-sell de ejemplo: ahora los pintan las plantillas
  (`<template>`) con los datos de la API.

**Pendiente:** el resumen de la compra verificada (`GET /api/v1/pedidos`) no se
implementó; su card quedó oculta.

---

## C4. Carrito

**Archivos:** `frontend/client/html/carrito.html` · `frontend/client/js/carrito.js`
**Rol:** cliente

### Datos quemados → endpoint

| Dato en pantalla (valor literal) | Endpoint | Campos exactos de la respuesta |
|---|---|---|
| **3 líneas**: `Ark Nova: Edición Fauna` (Maldito Games, `GTIN: 8437019283011`, `Disponible (Stock: 8)`, `2-4 Jugadores \| 120-150 min`, `₡45 900` ×1 = `₡45 900`); `Isla de Monstruos: Expansión Abismo` (Devir, `Expansión`, `-20% Devir`, `₡20 800` de `₡26 000`, ×1, `Ahorro: ₡5 200`); `Duelo de Tabernas` (Asmodee, `SKU: ASM-FNT-991`, `¡Solo quedan 2 en inventario!`, `₡18 500` ×1) | `GET /api/v1/carrito` | `CarritoRespuesta`: `id`, `user_id`, `coupon_code`, `valid_until`, `items[]`, `subtotal`, `discount_amount`, `shipping_cost`, `total`; `CarritoItemRespuesta`: `product_id`, `product_name`, `quantity`, `unit_price_at_add`, `current_price`, `subtotal` — **el GTIN/SKU y el stock por línea no están**: hay que cruzarlos con `GET /api/v1/productos/{product_id}` (`gtin`, `stock_total`, `brand_name`, `is_expansion`, `discount`) |
| «Subtotal bruto (3 artículos) ₡90 400» | idem | `subtotal` |
| «Promo Devir (-20% Expansión) −₡5 200» | idem | `discount_amount` (monto) y `current_price` vs `unit_price_at_add` (la diferencia por línea) — el **motivo textual del descuento no está en el API** |
| «Cupón 'LUDI10' (-10%) −₡6 440» | `POST /api/v1/carrito/cupon` / `DELETE /api/v1/carrito/cupon` + `GET /api/v1/promociones/cupones/listar` | `coupon_code`, `discount_amount`; `CuponRespuesta`: `id`, `code`, `discount`, `valid_until`, `created_at`, `updated_at` |
| «Costo de Envío (GAM) ₡0 (Gratis)», «¡Envío gratis por compra > ₡35 000!» | idem | `shipping_cost` — el **umbral de envío gratis no está en el API** |
| «Impuesto de Ventas (IVA 13% incluido) ₡9 060» | — | **sin endpoint y sin campo**: la BD no aplica IVA (§3). **Dato quemado contradictorio con la política de la BD** |
| «Total a Pagar ₡78 760», «Ahorro Total: ₡11 640», badge «3 Ítems» | idem | `total`; ahorro = `subtotal - total` |
| «Stock reservado (14:38 min)» | — | **sin endpoint**: no hay reserva con temporizador |
| Medios de pago «SINPE Móvil», «BAC Credomatic», «Visa / MC» | — | **sin endpoint**: no hay catálogo de medios de pago (solo el enum de `method` del checkout) |
| Cross-sell de 4 accesorios (`Fundas Premium Chimera ₡3 200`, `Bandeja Plegable ₡6 500`, `Set de Tokens Acrílicos ₡8 900`, `Inserto Organizador ₡16 500`) | `GET /api/v1/productos?categoria_id=…` / `GET /api/v1/productos/destacados?cantidad=8` | `name`, `price`, `brand_name`, `image_urls[]` |
| Badge del header `3` y `₡58 800` | `GET /api/v1/carrito` | `items[]`, `total` — **contradice el `₡78 760` del resumen** |

### Acciones → endpoint

| Control | Endpoint | Body esperado |
|---|---|---|
| 3 × `−` / `+` | `PUT /api/v1/carrito/items/{producto_id}` | `{ "quantity": <n> }` (1..999) → `CarritoRespuesta` |
| 3 × `delete` («Eliminar del carrito») | `DELETE /api/v1/carrito/items/{producto_id}` | — → `CarritoRespuesta` |
| «Remover» (cupón) | `DELETE /api/v1/carrito/cupon` | — → `CarritoRespuesta` |
| Input del cupón (`readonly`, `value="LUDI10"`, **sin id**) | `POST /api/v1/carrito/cupon` | **body JSON plano (string)**, no objeto: `"LUDI10"` (esquema `Codigo`, 1..50) |
| «Vaciar Carrito» | `DELETE /api/v1/carrito` | — → `CarritoRespuesta` |
| «Proceder al Checkout (Paso 1 de 3)» | `GET /api/v1/carrito` → `POST /api/v1/pedidos/confirmar` | `{ "address_id": …, "method": …, "reference": …, "coupon_code": … }` |
| 4 × «Agregar» (accesorios) | `POST /api/v1/carrito/items` | `{ "product_id": <id>, "quantity": 1 }` |
| «Continuar Comprando», «Ver todos los accesorios» | `GET /api/v1/productos` / `?categoria_id=…` | — |
| Nav «Mis Pedidos» / «Mi Perfil» / «Direcciones Guardadas» / «Cerrar Sesión» | `GET /api/v1/pedidos` / `GET /api/v1/usuarios/perfil` / `GET /api/v1/direcciones` / — | logout sin endpoint |

### Faltantes

1. **La pantalla no tiene JS propio ⇒ todas las acciones son inertes hoy** (0 llamadas HTTP en todo el repo).
2. **Falta el estado vacío «carrito vacío»**: es el destino natural de `DELETE /api/v1/carrito` → `GET /api/v1/carrito` con `items: []`.
3. **Temporizador de stock reservado**, **umbral/tarifa de envío** y **catálogo de medios de pago**: sin endpoint.
4. **Motivo textual del descuento** («Promo Devir (-20% Expansión)»): sin endpoint.
5. **La línea de IVA `₡9 060` contradice la política de la BD** (no hay IVA); el carrito real devuelve solo `subtotal`, `discount_amount`, `shipping_cost`, `total`.
6. `GTIN`/`SKU` no están en `CarritoItemRespuesta`: hay que resolverlos por `product_id`.
7. **Inconsistencias**: `₡58 800` (header) vs `₡78 760` (total); `Subtotal ₡90 400` vs `₡85 200` en checkout.

### Estado actual (frontend conectado a la API)

**Conectado:**

- Carrito: `GET /api/v1/carrito`; cada línea se pinta desde una `<template>` con
  `items[].product_name`, `quantity`, `current_price` y `subtotal`. Como
  `CarritoItemRespuesta` **no trae imágenes, GTIN ni stock**, por cada línea se
  pide `GET /api/v1/productos/{product_id}` y, si falla, se muestra el
  marcador de imagen (`Ludikard.ui.imagenRespaldo`).
- Cantidades: `PUT /api/v1/carrito/items/{producto_id}` con `{ "quantity": <1..999> }`
  (el `−` en 1 elimina la línea). Eliminar línea:
  `DELETE /api/v1/carrito/items/{producto_id}`. Vaciar:
  `DELETE /api/v1/carrito` (con confirmación previa).
- Cupón: `POST /api/v1/carrito/cupon` con **cuerpo JSON plano** (`"BIENVENIDA10"`)
  y `DELETE /api/v1/carrito/cupon` para quitarlo. **No** se usa
  `GET /api/v1/promociones/cupones/listar`: el descuento lo calcula el backend.
  El error de aplicación se muestra junto al campo y el resumen identifica el
  código aplicado.
- Resumen: `subtotal`, `discount_amount`, `shipping_cost` y `total` **siempre**
  del backend; el cliente no recalcula ni suma nada. El envío es la regla de la
  BD (8 % del subtotal, redondeado al colón) y con el carrito vacío vale ₡0.
- Cross-sell: `GET /api/v1/productos/destacados` + `POST /api/v1/carrito/items`.
- «Proceder al checkout»: lleva a `checkout.html`. Estados de carga / vacío /
  error; el vacío ofrece un enlace al catálogo.

**Ocultado / eliminado (sin soporte en el contrato):**

- Línea de **IVA** (la BD no aplica IVA), «Stock reservado (14:38 min)»,
  «Ahorro Total», «Envío gratis por compra > ₡35 000», el motivo textual del
  descuento, los **medios de pago** y el «Paso 1 de 3».

**Pendiente:** ninguno funcional; queda fuera de esta ronda la Reason Key
(pasarela real) y la reserva de stock con temporizador.

---

## C5. Checkout

**Archivos:** `frontend/client/html/checkout.html` · `frontend/client/js/checkout.js`
**Rol:** cliente

### Datos quemados → endpoint

| Dato en pantalla (valor literal) | Endpoint | Campos exactos de la respuesta |
|---|---|---|
| 2 direcciones: «Casa - San José, San Pedro (Predeterminada)» (`Condominio Los Sauces, Casa 14B`), «Oficina - Heredia, San Francisco» (`Torre Empresarial Sigma, Piso 4, Oficina 402`) | `GET /api/v1/direcciones` | `DireccionRespuesta`: `id`, `user_id`, `province`, `city`, `zip_code`, `line_1`, `line_2`, `latitude`, `longitude`, `created_at`, `updated_at` — **«predeterminada» no es un campo**: hay que deducirla (p. ej. la primera) |
| «Postal: 11501», «San José, Montes de Oca, San Pedro» | idem | `zip_code`, `province`, `city`, `line_1` |
| «Cobertura GAM Inmediata (Correos de CR)», «24 a 48 hrs» | `GET /api/v1/envios/zonas` (cualquier autenticado) | `ZonaEnvioRespuesta`: `id`, `name`, `province`, `city`, `is_active` — **el tiempo de entrega («24 a 48 hrs») no existe** |
| 3 artículos (`Ark Nova: Edición Fauna` `Stock: 8 disp.` `₡45 900`; `Isla de Monstruos` `Stock: 4 disp.` `₡20 800`; `Duelo de Tabernas` `¡Solo 1 unidad!` `₡18 500`) | `GET /api/v1/carrito` + `GET /api/v1/productos/{product_id}` | `items[].product_name`, `items[].quantity`, `items[].current_price`; `stock_total` |
| «Subtotal Artículos (3) ₡85 200», «Descuentos Aplicados −₡11 640», «Envío GAM (Correos de CR) ₡0 (Gratis)», «Total Final a Pagar ₡78 760» | `GET /api/v1/carrito` | `subtotal`, `discount_amount`, `shipping_cost`, `total` — los montos y el envío (8 % del subtotal) los calcula la BD |
| «IVA Incluido (13% DGT-CR) ₡9 060» | — | **sin endpoint y sin campo** (política de la BD: sin IVA) |
| «Visa •••• 4242», «Número Simulado Enmascarado •••• •••• •••• 4242», «Referencia de Sandbox #TX-SIM-89301-CR», «AUTH_TOKEN: OK», «MOCK_GATEWAY_V2» | — | **sin endpoint**: no hay pasarela ni tarjetas. `POST /api/v1/pedidos/confirmar` solo recibe `method` y `reference` |
| Stepper: Paso 1 «Guardado», Paso 2 «Aprobado», Paso 3 «Activo» (`sp_ConfirmarPedido`) | idem | `method`, `reference`, `status` del `PedidoPago` (`id`, `method`, `amount`, `reference`, `status`, `created_at`) |
| Modal COMMIT: «Identificador Único #LK-2024-9102», «Estado en Base de Datos: Confirmado», «Total Cargado (Demo) ₡78 760», «✓ Se registraron 3 líneas», «✓ Se descontaron 3 ítems» | `POST /api/v1/pedidos/confirmar` → **201** `PedidoDetalle` | `id`, `status`, `total_price`, `details[]` (`id`, `product_id`, `name`, `quantity`, `price`, `discount`), `subtotal`, `discount_amount`, `shipping_cost`, `shipping{}` (`id`, `address_id`, `province`, `city`, `zip_code`, `line_1`, `line_2`, `status`, `shipping_cost`), `payment{}`, `status_history[]` (`id`, `status`, `date`, `changed_by`) |
| Modal ROLLBACK («Conflicto de Concurrencia de Stock», «solo tiene 1 unidad… solicitaste 2») | `POST /api/v1/pedidos/confirmar` | **no hay un 409 documentado con ese shape**: el API responde **409** (`50008 [DUPLICADO]` / reglas de negocio del SP) con `detail`; hay que mapear el error a la UI |
| «trg_AuditoriaPedido_Insert ejecutado satisfactoriamente» | — | **sin endpoint**: nombre de trigger decorativo (el real es `trg_order_auditoria_estado`) |
| «₡58 800» (header) | `GET /api/v1/carrito` | `total` — contradice `₡78 760` |

### Acciones → endpoint

| Control | Endpoint | Body esperado |
|---|---|---|
| `#toggle-address-selector` («Cambiar dirección») | `GET /api/v1/direcciones` | — |
| Select de envío (provincia/ciudad) | `GET /api/v1/envios/zonas` + `GET /api/v1/envios/costo?provincia=&ciudad=&subtotal=` | — (cualquier autenticado; sin cobertura ⇒ **409** `50023 [ENVIO_SIN_ZONA]`) |
| Radios `name="delivery_address"` (2) | `POST /api/v1/pedidos/confirmar` | `{ "address_id": <id del radio>, "method": <valor del enum>, "reference": <string>, "coupon_code": <string\|null> }` |
| «+ Agregar nueva dirección de entrega» | `POST /api/v1/direcciones` | `{ "province": …, "city": …, "zip_code": …, "line_1": …, "line_2": …, "latitude": …, "longitude": … }` — **`latitude` y `longitude` son obligatorios y la UI no los captura** |
| `#btn-primary-checkout` («Confirmar Pedido y Procesar Transacción») | `POST /api/v1/pedidos/confirmar` | idem cuerpo de arriba; **201** `PedidoDetalle` |
| «SINPE Móvil Demo» / «PayPal Sandbox» / «Contra Entrega CR» | idem | `method` ∈ `credit_card`\|`paypal`\|`bank_transfer`\|`cash_on_delivery` — **la UI no mapea sus nombres a esos valores** |
| «Aceptar y Continua» / «Cerrar Simulación» / `X` de los modales | — | UI |
| «Ver en Mis Pedidos» | `GET /api/v1/pedidos` | — |
| «Volver al Carrito y Ajustar Cantidades» | `GET /api/v1/carrito` + `PUT /api/v1/carrito/items/{producto_id}` | `{ "quantity": … }` |

### Faltantes

1. **Bug verificable**: `checkout.js:5-6` busca `#btn-trigger-commit` y `#btn-trigger-rollback`, ids **inexistentes**
   → el **modal ROLLBACK es inalcanzable** desde la UI.
2. `POST /api/v1/pedidos/confirmar` exige `address_id*`, `method*` y `reference*`: la UI **no pide referencia**
   ni mapea el método de pago al enum.
3. `POST /api/v1/direcciones` exige `latitude*` y `longitude*`: la UI **no captura coordenadas**.
4. **Pasarela de pago**: `MOCK_GATEWAY_V2`, `AUTH_TOKEN: OK`, tarjeta `4242`, referencia de sandbox → sin endpoint.
5. **Tiempo estimado de entrega** («24 a 48 hrs») → sin endpoint; la **cobertura** y la
   **regla de envío** se consultan mediante la API (`GET /api/v1/envios/zonas`,
   `GET /api/v1/envios/costo`, `GET /api/v1/envios/regla`).
6. **La aritmética no cuadra**: `85 200 − 11 640 + 9 060 = 82 620 ≠ 78 760`.
7. **Conflictos de stock entre pantallas**: «Stock: 4 disp.» (checkout) vs «En Stock: 14 unidades» (detalle) vs «STOCK: 8 UNID.» (cross-sell); «¡Solo 1 unidad!» vs «¡Solo 2 disponibles!».
8. **Formato de id de pedido incompatible**: el modal muestra `#LK-2024-9102` y mis-pedidos `#LDK-2024-XXXX`, pero el API devuelve un `id` numérico.
9. **Sin estado vacío** de «carrito vacío» ni de «sin dirección registrada».

### Estado actual (frontend conectado a la API)

**Conectado:**

- Resumen del pedido: `GET /api/v1/carrito`; `subtotal`, `discount_amount`,
  `shipping_cost` y `total` son **los del backend** (no hay aritmética en
  cliente). Las líneas se completan con `GET /api/v1/productos/{product_id}`
  (imagen y stock); si fallan, marcador de imagen. Con el carrito vacío se
  pinta el estado vacío «Tu carrito está vacío» (con enlace al carrito) y el
  envío y el total se muestran en ₡0 (la regla de envío da 0 sobre subtotal 0).
- Direcciones: `GET /api/v1/direcciones`. **«Predeterminada» = la primera** de la
  lista (el contrato no tiene ese campo). Alta en línea con
  `POST /api/v1/direcciones` (`province`, `city`, `zip_code`, `line_1`,
  `line_2`, `latitude`, `longitude`); estado vacío «sin direcciones».
- Costo de envío: `GET /api/v1/envios/costo?provincia=&ciudad=&subtotal=`
  (el subtotal es el del carrito). La tarifa la aplica la BD (8 % del subtotal,
  redondeada al colón); el frontend no replica la fórmula. Un **409**
  (`ENVIO_SIN_ZONA`) se muestra en un aviso y **bloquea** la confirmación del
  pedido.
- Pago **simulado**: la sección se rotula «Pago simulado» y el radio de método
  se mapea al enum del backend (`SINPE Móvil→bank_transfer`, `PayPal→paypal`,
  `Contra entrega→cash_on_delivery`, `Tarjeta→credit_card`). La referencia la
  genera el cliente con el formato `SIM-<AAAAMMDD>-<aleatorio>`.
- Confirmación: `POST /api/v1/pedidos/confirmar` con
  `{ "address_id", "method", "reference", "coupon_code" }` → **201**: modal de
  éxito con los datos reales del `PedidoDetalle` (`id` formateado con
  `Ludikard.format.codigo`, `status`, `total_price` y número de `details[]`) y
  refresco del badge del carrito. Un **409** abre el modal de conflicto con
  `error.mensaje` y el enlace «Volver al carrito».

**Ocultado / eliminado (sin soporte en el contrato):**

- **IVA**, el **stepper** («Guardado / Aprobado / Activo»), la pasarela real
  («MOCK_GATEWAY_V2», «AUTH_TOKEN: OK», tarjeta `4242`), los **tiempos de
  entrega** y las zonas de envío con nombre. El «Pago simulado» se rotula así
  para no simular una pasarela que no existe.

**Pendiente:** la integración real de pagos (no hay endpoint de pasarela) y el
tiempo estimado de entrega (no hay campo).

---

## C6. Mis pedidos

Mi lista de espera usa `GET /preventas/mias?solo_en_espera=true` y quita una
suscripción propia con `DELETE /preventas/{id}`. SQL omite los juegos lanzados
y las suscripciones canceladas. El detalle agrega `producto_id` a esa consulta
para resolver el estado del botón. Repetir `POST /preventas` para una suscripción
vigente devuelve la misma fila; quitarla permite volver a inscribirse.

Al cancelar, la API devuelve el estado `cancelled` y la pantalla actualiza
el detalle y el listado. Si el filtro excluye el pedido, se selecciona Cancelados.
La solicitud de cancelación tiene un límite de 12 segundos. Un 409 muestra el
motivo junto al campo de cancelación.

**Archivos:** `frontend/client/html/mis-pedidos.html` · `frontend/client/js/mis-pedidos.js`
**Rol:** cliente

### Datos quemados → endpoint

| Dato en pantalla (valor literal) | Endpoint | Campos exactos de la respuesta |
|---|---|---|
| Tabla de **3 pedidos**: `#LDK-2024-8902` (`24 May 2024`, `14:32:19 CST`, `En preparación`, `2 artículos`, `₡49 800`), `#LDK-2024-8740` (`11 Abr 2024`, `Confirmado`, `1 artículo`, `₡38 500`), `#LDK-2024-8115` (`18 Feb 2024`, `Entregado`, `3 artículos`, `₡64 200`) | `GET /api/v1/pedidos` (`estado`, `desde`, `hasta`, `offset`=0, `limit`=50) | `PedidoRespuesta`: `id`, `user_id`, `status`, `total_price`, `discount`, `created_at`, `updated_at` — **el nº de artículos no está en el resumen**: sale de `GET /api/v1/pedidos/{id}` → `details[].quantity` |
| Chips «Todos (3)», «Pendiente (0)», «Confirmado (1)», «En preparación (1)», «Enviado (0)», «Entregado (1)», «Cancelado (0)» | `GET /api/v1/pedidos?estado=…` (conteo en cliente) | `status` — **traducción UI→API**: `Pendiente→pending`, `Confirmado→confirmed`, `En preparación→processing`, `Enviado→shipped`, `Entregado→delivered`, `Cancelado→cancelled` |
| Detalle: 2 renglones (`Dune: Imperium`, `GTIN: 8435407632918`, `Cantidad: 1 unidad`, `₡29 000`, `Precio unit. congelado`; `Fundas Dragon Shield Matte Standard (Pack x100)`, `GTIN: 5706569110016`, `Cantidad: 2 unidades (₡5 200 c/u)`, `₡10 400`) | `GET /api/v1/pedidos/{pedido_id}` | `details[]` → `PedidoDetalleLinea`: `id`, `product_id`, `name`, `quantity`, `price`, `discount` — el GTIN sale de `GET /api/v1/productos/{product_id}` → `gtin` |
| «Subtotal Neto ₡44 070,80», «IVA 13% (Ley 9635) ₡5 729,20», «Envío Especial GAM GRATIS», «Total Facturado ₡49 800», «2 renglones registrados» | idem | `subtotal`, `discount_amount`, `shipping_cost`, `total_price` — **el IVA no existe** en el contrato y los valores **tienen decimales**, lo que contradice la política de colones sin céntimos (§3) |
| «Carlos Mora Valverde», «ID: #40219», «RUT / Céd: 1-1492-0382», «Consumidor Frecuente», «Facturación: DGT Electrónica Activa» | `GET /api/v1/usuarios/perfil` | `id`, `username`, `first_name`, `last_name`, `email`, `phone_number`, `role`, `is_active`, `joined_at`, `last_login` — **cédula/RUT, segmentación y facturación no existen** |
| «Regla de Negocio de Cancelación (RN-LDK-08)»: cancelable en Pendiente/Confirmado/En preparación | `PUT /api/v1/pedidos/{pedido_id}/cancelar` | el SP valida la transición; una cancelación no permitida ⇒ **409** `50005 [CANCELACION_YA_APLICADA]` / `50003 [TRANSICION_INVALIDA]` |
| Botón «Solicitar devolución» de un pedido `delivered`/`completed` | `POST /api/v1/devoluciones` (cliente) | body `DevolucionSolicitar`: `{ "order_id": <id>, "reason": "<motivo, 3-500 caracteres>", "detail": [ { "product_id": <id>, "quantity": <n> } ] }` → **201** `DevolucionRespuesta`: `id`, `order_id`, `user_id`, `user_name`, `reason`, `status` (`solicitada`), `requested_at`, `resolved_at` (`null`), `resolved_by` (`null`), `total_amount`, `detail[]` (`product_id`, `product_name`, `quantity`, `unit_price`, `amount`) |
| Estado de la devolución en la fila del pedido | `GET /api/v1/devoluciones?estado=` · `GET /api/v1/devoluciones/{devolucion_id}` (cliente) | `status` (`solicitada`\|`aprobada`\|`rechazada`\|`completada`), `requested_at`, `resolved_at`, `resolved_by` |
| Modal «EXEC sp_CancelarPedidoCliente @PedidoID='LDK-2024-8902'» | idem | `PedidoCancelar`: `{ "motivo": … }` → `PedidoDetalle` — **`motivo` es opcional en el schema, pero la UI no lo pide** |
| «Registrado mediante Transacción ACID en Servidor de San José», «Moneda Oficial Costa Rica (CRC)» | — | decorativo |

### Acciones → endpoint

| Control | Endpoint | Body esperado |
|---|---|---|
| 7 × `.status-filter-btn` → `filterByState('…')` | `GET /api/v1/pedidos?estado=<valor API>` | — |
| «Aplicar Filtro SQL» → `triggerSqlExecution()` | `GET /api/v1/pedidos?desde=<#fechaInicio>&hasta=<#fechaFin>` | — (el JS **no lee** los inputs) |
| `#fechaInicio` (2024-01-01), `#fechaFin` (2025-05-31) | idem | `desde`, `hasta` |
| «Ver Detalle» (fila 1) → `scrollToDetail()` | `GET /api/v1/pedidos/{pedido_id}` | — |
| 2 × «Ver Detalle» (filas 2 y 3) | idem | (sin handler) |
| 3 × botón `receipt_long` («Descargar Factura Electrónica» / «Descargar Factura») | `GET /api/v1/pedidos/{pedido_id}/pdf` | — (devuelve el PDF del pedido) |
| `#btnOpenCancelModal` → `openCancellationModal()` | `PUT /api/v1/pedidos/{pedido_id}/cancelar` | `{ "motivo": … }` |
| «Confirmar Anulación» → `confirmOrderCancellation()` | idem | `{ "motivo": … }` — reintegra el stock **una sola vez** |
| «Solicitar Devolución» (pedido `delivered`/`completed`) | `POST /api/v1/devoluciones` | `{ "order_id": …, "reason": …, "detail": [ { "product_id": …, "quantity": … } ] }` — el motivo es obligatorio y las líneas deben corresponder al pedido |
| «Ver mi devolución» | `GET /api/v1/devoluciones` · `GET /api/v1/devoluciones/{devolucion_id}` | — |
| «Mantener Pedido», `X` del toast | — | UI |

### Faltantes

1. **Sin endpoint** para: RUT/cédula, «Facturación: DGT Electrónica Activa», badge «Consumidor Frecuente»,
   tiempos/garantías de entrega, la leyenda de colores de estado y los contadores por estado (no hay agregación).
2. **«13% IVA Incl.» y «₡44 070,80» / «₡5 729,20» contradicen la política de la BD**: no hay IVA y el dinero
   es entero sin céntimos. El API devolvería `subtotal` y `total_price` enteros.
3. `PUT /api/v1/pedidos/{id}/cancelar` pide `motivo` y la UI **no lo pide**.
4. El JS **no lee** `#fechaInicio`/`#fechaFin` → el filtro por fecha no aplica.
5. `confirmOrderCancellation()` **no refresca** la fila ni los contadores: la UI queda inconsistente.
6. **No hay estado vacío** («no tenés pedidos», «sin resultados para este filtro»).
7. ~~**Devoluciones**~~ ✅ **cubierto desde V8**: el cliente ya puede pedir una devolución con motivo y
   líneas parciales (`POST /api/v1/devoluciones`) y consultar las suyas (`GET /api/v1/devoluciones`,
   `GET /api/v1/devoluciones/{id}`). **La pantalla no tiene el botón**: falta cablear la UI.
   El admin resuelve con `PUT /api/v1/devoluciones/admin/{id}/resolver` y el reembolso económico del
   pedido se marca aparte con `PUT /api/v1/pedidos/{id}/estado` (`status="refunded"`).

### Estado actual (frontend conectado a la API)

**Conectado:**

- Listado: `GET /api/v1/pedidos` con filtro de estado
  (`Pendiente→pending`, `Confirmado→confirmed`, `En preparación→processing`,
  `Enviado→shipped`, `Entregado→delivered`, `Cancelado→cancelled`) y rango
  `desde`/`hasta` **leído de los inputs**. Paginación con `limit + 1` (la API
  no devuelve el total). Estado vacío por filtro. Los contadores se rotulan
  como cálculo sobre lo cargado.
- Detalle: `GET /api/v1/pedidos/{id}` → líneas (`details[]`), envío, pago,
  historial (`status_history[]`) y resumen (`subtotal`, `discount_amount`,
  `shipping_cost`, `total_price`). El GTIN de cada línea sale de
  `GET /api/v1/productos/{product_id}`; si no está, «GTIN: no disponible». La
  columna «Líneas» del listado queda «—» hasta que se carga el detalle.
- Cancelar: `PUT /api/v1/pedidos/{id}/cancelar` con `{ "motivo": … }` desde un
  modal con campo de motivo (el SP lo acepta vacío, pero la UI lo pide). Al
  confirmar se repinta el detalle y se recarga el listado; el **409**
  (`CANCELACION_YA_APLICADA` / transición inválida) se muestra con
  `error.mensaje`.
- Devoluciones: `POST /api/v1/devoluciones` con
  `{ "order_id", "reason" (3..500), "detail": [{ "product_id", "quantity" }] }`
  desde un modal que permite elegir líneas y cantidades (solo en pedidos
  `delivered`/`completed`). El estado se muestra con `GET /api/v1/devoluciones`.
- Comprobante: `GET /api/v1/pedidos/{id}/pdf` se descarga con
  `Ludikard.api.descargar` (el PDF exige cabecera `Authorization`; un `<a href>`
  no la envía).

**Ocultado / eliminado (sin soporte en el contrato):**

- **IVA 13%** y los **decimales** (`₡44 070,80`): la BD no aplica IVA y el
  dinero es entero en colones.
- RUT/cédula, «Consumidor Frecuente», «Facturación: DGT Electrónica Activa»,
  «Regla de Negocio RN-LDK-08», el «COMMIT TRAN» decorativo y el modal que
  nombraba el procedimiento almacenado.

**Pendiente:** el contador real de pedidos por estado (la API no agrega) y el
seguimiento del envío (no hay courier ni número de guía).

---

## C7. Mi perfil

Mis avatares reúne la URL, la vista previa y el historial de
`GET /usuarios/perfil/avatares`. Guardar con `PUT /usuarios/perfil` actualiza
el avatar activo y la cabecera de sesión.

La cabecera usa `avatar_url` de la ficha autenticada. El campo de avatar
muestra una vista previa independiente antes de guardar.

Mis reseñas usa `GET /resenas/mias` con `offset` y `limit`, orden por actividad
reciente y solo filas activas propias. Incluye imagen y ficha del producto.
Los enlaces abren `detalle-producto.html?id=…#resena-…`.

**Archivos:** `frontend/client/html/mi-perfil.html` · `frontend/client/js/mi-perfil.js`
**Rol:** cliente

### Datos quemados → endpoint

| Dato en pantalla (valor literal) | Endpoint | Campos exactos de la respuesta |
|---|---|---|
| «Carlos Mora Rodríguez», badge «Cliente», «Último ingreso: 24 Oct, 2024 · 14:38:12 CST» | `GET /api/v1/usuarios/perfil` | `UsuarioRespuesta`: `id`, `username`, `first_name`, `last_name`, `email`, `phone_number`, `avatar_url`, `role`, `is_active`, `joined_at`, `last_login` |
| `#inputNombre` = `Carlos`, `#inputApellidos` = `Mora Rodríguez`, `#inputEmail` = `carlos.mora@correo.cr`, `#inputTelefono` = `8834-1290` (+ prefijo `+506`), `#avatarInputUrl` | `PUT /api/v1/usuarios/perfil` | body `UsuarioActualizar`: `first_name`, `last_name`, `email`, `phone_number`, `avatar_url` (todos opcionales) → `UsuarioRespuesta` |
| `#inputUsername` = `carlos.mora` (readonly) | `GET /api/v1/usuarios/perfil` | `username` — **no es editable** (no está en `UsuarioActualizar`; solo el admin puede tocar roles) |
| Avatar `#avatarDisplay` | `GET /api/v1/usuarios/perfil` | `avatar_url` |
| 2 direcciones: «Casa Principal (San Pedro)» `PREDETERMINADA` (`CP 11501`, `DireccionId: 44109`), «Oficina Corporativa (Escazú)» `SECUNDARIA` (`CP 10203`, `DireccionId: 44882`) | `GET /api/v1/direcciones` | `DireccionRespuesta`: `id`, `user_id`, `province`, `city`, `zip_code`, `line_1`, `line_2`, `latitude`, `longitude`, `created_at`, `updated_at` — **«predeterminada» no es un campo** |
| «2 Destinos frecuentes configurados» (badge de la pestaña) | `GET /api/v1/direcciones` | `len(lista)` |
| Pestaña «Seguridad y Contraseña / 2FA & Llaves criptográficas» | `POST /api/v1/usuarios/perfil/password` | body `CambioPassword`: `password_actual`*, `password_nuevo`* → **204** sin cuerpo; clave actual incorrecta ⇒ **401** |
| «Membresía Lúdikard San José» | — | **sin endpoint** |
| «Entrega GAM Correos de Costa Rica: 24 - 48h», «Mensajería Privada Ludikard Express» | — | **sin endpoint**: no hay tiempos ni canales de envío |
| «COMMIT TRAN \| Trigger tr_AuditoriaUsuarios_UPD ejecutado en 4.2ms» | — | decorativo |
| «₡58 800» (header) | `GET /api/v1/carrito` | `total` |

### Acciones → endpoint

| Control | Endpoint | Body esperado |
|---|---|---|
| `#profileForm` (`onsubmit="handleFormSubmit(event)"`) + `#btnSubmit` («Guardar Cambios») | `PUT /api/v1/usuarios/perfil` | `{ "first_name": <#inputNombre>, "last_name": <#inputApellidos>, "email": <#inputEmail>, "phone_number": "+506"+<#inputTelefono>, "avatar_url": <#avatarInputUrl> }` — **hoy `handleFormSubmit()` no lee ningún valor** |
| «Vista Previa» → `previewAvatar()` | — | local |
| «Descartar» (`type="reset"`) | — | local |
| Pestaña «Direcciones de Envío» | `GET /api/v1/direcciones` | — |
| Pestaña «Seguridad y Contraseña» (`href="#"`) | `POST /api/v1/usuarios/perfil/password` | `{ "password_actual": …, "password_nuevo": … }` — **no hay UI de campos** |
| «Nueva Dirección» (`href="#"`) | `POST /api/v1/direcciones` | `{ "province": …, "city": …, "zip_code": …, "line_1": …, "line_2": …, "latitude": …, "longitude": … }` — **`latitude`/`longitude` obligatorios, sin captura** |
| 2 × «Editar» (direcciones) | `PUT /api/v1/direcciones/{direccion_id}` | `DireccionActualizar`: `province`, `city`, `zip_code`, `line_1`, `line_2`, `latitude`, `longitude` (todos opcionales) → `DireccionRespuesta` |
| (no existe botón, pero el API sí lo tiene) eliminar dirección | `DELETE /api/v1/direcciones/{direccion_id}` | → **204**; borrado lógico (`trg_address_delete_logico`); falla si el envío la referencia |
| Nav «Mis Pedidos» / «Direcciones Guardadas» / «Cerrar Sesión» | `GET /api/v1/pedidos` / `GET /api/v1/direcciones` / — | logout sin endpoint |

### Faltantes

1. **No hay UI de cambio de contraseña** pese a que el endpoint existe; la pestaña es un `href="#"` inerte.
2. **No hay UI real de alta/edición de dirección**: «Nueva Dirección» es `href="#"` y «Editar» no tiene handler;
   además `POST /api/v1/direcciones` exige `latitude*`/`longitude*`.
3. **Dirección «predeterminada»**: no existe el campo; hay que derivarla.
4. Sin endpoint para: «Membresía Lúdikard San José», RUT/cédula, facturación DGT-CR, tiempos de entrega, canal de envío, badge de usuario verificado.
5. `handleFormSubmit()` **no lee ningún campo** → el guardado es una simulación.
6. **Identidad inconsistente entre pantallas**: `Carlos Mora` (header), `Carlos Mora Rodríguez` (perfil/checkout),
   `Carlos Mora Valverde` (mis-pedidos); correos `carlos.mora@correo.cr` vs `carlos.mora@ludikard.cr`.
7. **Sin estado vacío** («aún no tenés direcciones guardadas», «sin foto de perfil»).

### Estado actual (frontend conectado a la API)

**Conectado:**

- Perfil: `GET /api/v1/usuarios/perfil` rellena los campos; `username` es de
  **solo lectura** (no está en `UsuarioActualizar`).
- Guardar: `PUT /api/v1/usuarios/perfil` con `{ "first_name", "last_name",
  "email", "phone_number", "avatar_url" }`. El teléfono se muestra **sin
  prefijo** con la insignia `+506` y se recompone a `+506<dígitos>` al guardar
  (la BD lo guarda con prefijo). Si cambia el correo se avisa que ese pasa a
  ser el de inicio de sesión; la sesión y la cabecera se actualizan con
  `Ludikard.auth.actualizarUsuario()` + `Ludikard.headerCliente.pintarUsuario()`.
- Avatar: `avatar_url` admite HTTP/HTTPS y rutas terminadas en JPG, JPEG, PNG,
  WebP o GIF. La extensión se valida sin la consulta de la URL. Una URL inválida
  produce 422 en `body.avatar_url`; la respuesta del guardado trae el avatar activo.
- Contraseña: `POST /api/v1/usuarios/perfil/password` con
  `Ludikard.auth.cambiarPassword(actual, nuevo)` (204). La UI pide **actual,
  nueva y confirmación**. Un **401** (clave actual incorrecta) se marca en el
  campo **sin cerrar la sesión** (`manejar401: false`).
- Direcciones: `GET /api/v1/direcciones` (listado; la primera se rotula
  «PREDETERMINADA»), `POST /api/v1/direcciones` (alta),
  `PUT /api/v1/direcciones/{id}` (edición) y `DELETE /api/v1/direcciones/{id}`
  (baja, 204). Un **409** (la dirección está referenciada por un envío) se
  muestra con `error.mensaje`.
- `latitude` y `longitude` son **NOT NULL** en la BD (`database/sql/01_esquema.sql`),
  así que el formulario los captura con el valor por defecto de San José
  (`9.9281`, `-84.0907`), editable.

**Ocultado / eliminado (sin soporte en el contrato):**

- «Membresía Lúdikard San José», los **tiempos de entrega** («24 - 48h») y el
  canal de envío, el «COMMIT TRAN» decorativo y el badge de usuario
  verificado.

**Pendiente:** la cédula/RUT y la facturación DGT-CR (no hay endpoint).

---

# 9. Resumen de cobertura por pantalla

| # | Pantalla | Cobertura | Frontend | Endpoints que la atienden | Faltante principal |
|---|---|---|---|---|---|
| A1 | Dashboard | media-alta | conectada (3c) | `GET /api/v1/reportes/r4/evolucion-mensual`, `r9/comparacion-temporal`, `r10/resumen-pedidos`, `r7/rentabilidad`, `GET /api/v1/pedidos/admin/listar`, `GET /api/v1/clientes/{id}`, `GET /api/v1/inventario/bajo-minimo`, `GET /health_router/health` | Sin endpoint de metas, proyección ni ventas por categoría (se ocultaron); los reportes son `list[object]` |
| A2 | Productos | buena | conectada (3a) | `GET/POST /api/v1/productos…`, `PUT /api/v1/productos/{id}`, `PUT /api/v1/productos/{id}/estado`, `POST/DELETE /api/v1/productos/{id}/categorias/{categoria_id}`, `POST /api/v1/productos/{id}/imagenes`, `GET /api/v1/inventario/stock` | SKU, ficha lúdica, precio neto/IVA, flag de alerta y exportación |
| A3 | Marcas | media | conectada (3a) | `GET/POST /api/v1/marcas`, `PUT /api/v1/marcas/{id}`, `PUT /api/v1/marcas/{id}/estado` | País/sede, contacto B2B, títulos por marca, exportación y auditoría |
| A4 | Categorías | baja | conectada (3a) | `GET/POST /api/v1/categorias`, `PUT /api/v1/categorias/{id}`, `PUT /api/v1/categorias/{id}/estado` | Código, slug, tipo, jerarquía, descripción, flags de storefront y `DELETE` |
| A5 | Pedidos | alta | conectada (3b) | `GET /api/v1/pedidos/admin/listar`, `GET /api/v1/pedidos/{id}`, `PUT /api/v1/pedidos/{id}/estado`, `GET /api/v1/pedidos/{id}/pdf`, `PUT /api/v1/envios/{id}/estado`, `GET /api/v1/envios/zonas`, `GET /api/v1/envios/costo`, `GET /api/v1/envios/regla`, `GET /api/v1/devoluciones/admin/listar`, `PUT /api/v1/devoluciones/admin/{id}/resolver`, `GET /api/v1/auditoria` | Alta manual/B2B, courier y número de guía, KPIs de despacho |
| A6 | Promociones y cupones | media | conectada (3b) | `GET/POST /api/v1/promociones`, `PUT /api/v1/promociones/{id}`, `PUT /api/v1/promociones/{id}/desactivar`, `GET/POST /api/v1/promociones/cupones…` | Editar/desactivar cupón, redenciones, cupos, tipos de descuento y auditoría |
| A7 | Inventario | media-alta | conectada (3a) | `GET /api/v1/inventario/stock`, `/stock/{producto_id}`, `/bodegas`, `/bajo-minimo`, `GET/POST /api/v1/inventario/movimientos` | SKU, reservado, ubicación, valuación FIFO, capacidad y exportación |
| A8 | Reseñas | media (API) / **nula (UI)** | conectada (3b) | `GET /api/v1/resenas/admin/listar`, `PUT /api/v1/resenas/admin/{id}/aprobar`, `PUT /api/v1/resenas/admin/{id}/descartar`, `GET /api/v1/resenas/producto/{id}` | Compra verificada, motivo de rechazo, spoiler, estado «pendiente», estadísticas y bloqueo de IP |
| A9 | Clientes | media | conectada (3b) | `GET /api/v1/clientes`, `GET/PUT /api/v1/clientes/{id}`, `PUT /api/v1/clientes/{id}/estado`, `GET/POST /api/v1/usuarios…`, `GET /api/v1/reportes/r1/top-clientes` | Cédula, loyalty/puntos, reputación, direcciones de otro cliente, exportación y auditoría |
| A10 | Auditoría | baja (API) / **alta (UI)** | conectada (3c) | `GET /api/v1/auditoria` | KPIs, ACID, hash, diff avanzado, streaming y exportación forense (sin endpoint: se ocultaron) |
| A11 | Reportes | media | conectada (3c) | `GET /api/v1/reportes/r1/top-clientes` … `GET /api/v1/reportes/r10/resumen-pedidos`, `GET /api/v1/devoluciones/admin/listar`, `GET /api/v1/reportes/{codigo}/csv`, `GET /api/v1/reportes/{codigo}/excel` | R1–R10 de la especificación, más Devoluciones. Sin metadatos de ejecución ni exportación PDF/XML/JSON/OData |
| C1 | Login / Registro | alta | conectada | `POST /api/v1/usuarios/login`, `POST /api/v1/usuarios/registro` | Recuperación de contraseña, «olvidé mi contraseña» y banner de commit (bug de ids) |
| C2 | Catálogo | media-alta | conectada | `GET /api/v1/productos`, `/destacados`, `/ofertas`, `GET /api/v1/categorias`, `/marcas`, `GET /api/v1/carrito`, `POST /api/v1/carrito/items`, `POST /api/v1/preventas` | Filtros de jugadores/tiempo/stock, conteos por faceta, logout y `data-sku`→`product_id` |
| C3 | Detalle de producto | media-alta | conectada | `GET /api/v1/productos/{id}`, `GET /api/v1/resenas/producto/{id}`, `POST /api/v1/resenas`, `POST/PUT /api/v1/carrito/items` | Combos, specs lúdicas, histograma de estrellas, compra verificada y garantía |
| C4 | Carrito | **alta** | conectada | `GET /api/v1/carrito`, `POST/PUT/DELETE /api/v1/carrito/items/{id}`, `POST/DELETE /api/v1/carrito/cupon`, `DELETE /api/v1/carrito`, `GET /api/v1/productos/destacados` | Sin pasarela real ni reserva de stock con temporizador (ocultos) |
| C5 | Checkout | **alta** | conectada | `GET /api/v1/carrito`, `GET/POST /api/v1/direcciones`, `GET /api/v1/envios/costo`, `POST /api/v1/pedidos/confirmar` | El pago es **simulado** (no hay pasarela) y no hay tiempo de entrega |
| C6 | Mis pedidos | **alta** | conectada | `GET /api/v1/pedidos`, `GET /api/v1/pedidos/{id}`, `PUT /api/v1/pedidos/{id}/cancelar`, `GET /api/v1/pedidos/{id}/pdf`, `POST /api/v1/devoluciones`, `GET /api/v1/devoluciones` | El contador real por estado (la API no agrega) y el seguimiento del envío |
| C7 | Mi perfil | **alta** | conectada | `GET/PUT /api/v1/usuarios/perfil`, `POST /api/v1/usuarios/perfil/password`, `GET/POST/PUT/DELETE /api/v1/direcciones` | Cédula/RUT y facturación DGT-CR (sin endpoint) |

## 9.1 Los 5 bloqueos que más pesan

> **Actualizado tras la ronda 3c del frontend de admin (2026-12-05).** Las **18**
> pantallas (7 de cliente + 11 de admin) ya hablan con la API real: cada una
> tiene su JS propio con su guarda de rol y pide sus datos con `Ludikard.api`.
> Lo que queda abierto son **huecos del contrato**, no pantallas sin conectar.

1. ~~**Las 3 pantallas admin sin JS propio**~~ ✅ **resuelto**: `dashboard.js`,
   `auditoria.js` y `reportes.js` se escribieron en la ronda 3c y las tres
   pantallas quedaron conectadas (A1, A10, A11).
2. ~~**Reseñas**~~ ✅ **resuelto**: listar, aprobar y descartar reseñas ya tienen endpoint
   (`GET /api/v1/resenas/admin/listar`, `PUT /api/v1/resenas/admin/{id}/aprobar|descartar`)
   y A8 los usa (el motivo de rechazo se pide en un modal).
3. ~~**Auditoría**~~ ✅ **resuelto**: `GET /api/v1/auditoria` devuelve la bitácora con diff de valor
   y A10 la pinta con filtros, paginación e inspector. Lo que no existe (ACID, hash,
   SPID, KPIs, streaming) se **ocultó**.
4. ~~**Devoluciones**~~ ✅ **resuelto y cableado**: cliente (`POST /api/v1/devoluciones`, `GET /api/v1/devoluciones`,
   `GET /api/v1/devoluciones/{id}`) y admin (`GET /api/v1/devoluciones/admin/listar`,
   `PUT /api/v1/devoluciones/admin/{id}/resolver`). «Mis pedidos» ya tiene el botón
   con selección de líneas, cantidades y motivo, y A11 las muestra en el informe 10.
5. ~~**Identificadores**~~ ✅ **resuelto**: el frontend usa `product_id`/`id` numéricos y
   `Ludikard.format.codigo` para mostrar los códigos; ya no quedan `data-sku` ni
   `#LDK-2024-XXXX` quemados en el área de admin.
6. **Envíos**: zonas (cobertura), regla de envío y estado ya tienen endpoint; faltan **courier y número de guía**
   (ni el modelo ni la BD los tienen).
7. **Pagos**: no hay pasarela. El checkout rotula la sección «Pago simulado» y
   genera una referencia `SIM-<fecha>-<aleatorio>`.
8. **Faltantes de contrato que ya no tienen endpoint**: metas y proyección (A1),
   KPIs/ACID/hash de auditoría (A10), informes 4, 7 y 8 y metadatos de ejecución
   (A11), cupones editables, tipos de descuento que no sean fracción, factura
   electrónica, correo y alta manual de pedidos.

## 9.2 Cómo usar este documento

- Para cada botón: buscar en la sección de su pantalla la fila del control → endpoint + body exacto.
- Para cada dato: la fila del dato → endpoint + campos exactos de la respuesta.
- Si un dato no tiene fila o dice «sin endpoint», está en **Faltantes**: no existe forma de obtenerlo con la API actual.
- Los cuerpos son los de `openapi.json`; los errores citados (`409 50021`, `50006`, etc.) son los que lanzan
  los procedimientos almacenados y están documentados en `database/AUDITORIA_CONTRATO.md`.
- Las **12 rutas nuevas** de la ampliación `V8` (2026-12-03) y sus cuerpos exactos están en
  `database/AUDITORIA_CONTRATO.md` §3.11, §3.14–§3.16 y §8.4.

