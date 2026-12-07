# Guía de Ludikard

Ludikard es una tienda de juegos de mesa con catálogo público, flujo de compra y panel de administración. SQL Server conserva y valida los datos de negocio. FastAPI autentica, valida y traduce solicitudes HTTP en llamadas a procedimientos almacenados. El frontend estático consume esa API.

## Índice

1. [Descripción general](#1-descripción-general)
2. [Requisitos](#2-requisitos)
3. [Instalación y variables](#3-instalación-y-variables)
4. [Ejecución y despliegue](#4-ejecución-y-despliegue)
5. [Estructura del repositorio](#5-estructura-del-repositorio)
6. [Base de datos](#6-base-de-datos)
7. [Backend y API](#7-backend-y-api)
8. [Frontend](#8-frontend)
9. [Reportes R1–R10](#9-reportes-r1r10)
10. [Pruebas](#10-pruebas)
11. [Seguridad](#11-seguridad)
12. [Solución de problemas](#12-solución-de-problemas)
13. [Anexos técnicos](#13-anexos-técnicos)

## 1. Descripción general

- **Tienda.** Catálogo con búsqueda y filtros, detalle, carrito, checkout, historial de pedidos y perfil. Las compras usan un pago simulado. Los clientes autenticados pueden gestionar direcciones, reseñas propias y lista de espera de preventas.
- **Administración.** Dashboard, Productos, Marcas, Categorías, Clientes, Pedidos, Inventario, Promociones y Cupones, Reseñas, Auditoría y Reportes.
- **Datos de demostración.** La semilla incluye 50 productos con imágenes, 32 pedidos, catálogos auxiliares, existencias, reseñas y cuentas de prueba.

## 2. Requisitos

- Git y Docker con el complemento Docker Compose. La imagen SQL Server 2022 Developer usa Linux AMD64.
- Un navegador con JavaScript. Tailwind CSS y las fuentes del frontend se cargan desde sus CDN.
- Para ejecutar Python o pytest fuera de Docker, usa Python 3.12, ODBC Driver 18 for SQL Server y un entorno virtual. El servidor y el driver vienen instalados en sus respectivas imágenes.

## 3. Instalación y variables

Desde la raíz del repositorio, copia la plantilla y sustituye las contraseñas y la clave JWT de ejemplo por valores propios.

```bash
cp .env.example .env
python -c "import secrets; print('Ldu_Admin!' + secrets.token_urlsafe(24))"
python -c "import secrets; print('Ldu_App!' + secrets.token_urlsafe(24))"
python -c "import secrets; print(secrets.token_urlsafe(48))"
```

En PowerShell, copia la plantilla con `Copy-Item .env.example .env`. Conserva este archivo en la raíz.

| Variable | Uso |
|---|---|
| `MSSQL_SA_PASSWORD` | Contraseña administrativa de SQL Server. La usan el chequeo de salud de SQL Server y el servicio que inicializa la BD. Debe cumplir la política de complejidad de SQL Server. |
| `MSSQL_APP_PASSWORD` | Contraseña de `ludikard_app`, de 12 a 128 caracteres. El inicializador la pasa a `sqlcmd` en formato hexadecimal UTF-16LE y la API se autentica con el valor original. |
| `MSSQL_DB_NAME` | Mantener `LudikardDB`, tal como lo crean los scripts. |
| `MSSQL_USER` | Mantener `ludikard_app` para la API. |
| `MSSQL_HOST` | Host para ejecución directa. Usa `127.0.0.1` para Docker local desde el host. Dentro de Compose, la API usa `LudikardDB`. |
| `MSSQL_PORT` | Puerto publicado en localhost, por defecto `1433`. Dentro de Compose, la API usa el puerto 1433 del contenedor. |
| `MSSQL_DRIVER` | Driver ODBC instalado, por defecto `ODBC Driver 18 for SQL Server`. |
| `JWT_SECRET` | Secreto de firma, obligatorio. |
| `JWT_ALGORITHM` | Algoritmo de firma, por defecto `HS256`. |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | Vigencia del token en minutos, por defecto `60`. |
| `CORS_ORIGINS` | Orígenes permitidos, como array JSON. El ejemplo incluye `http://localhost:8080` y `http://127.0.0.1:8080`. |

## 4. Ejecución y despliegue

### Desarrollo local con Docker

```bash
docker compose up --build -d
docker compose ps -a
docker compose logs migraciones
curl -fsS http://localhost:8000/health_router/health
```

SQL Server pasa primero su chequeo de salud. `migraciones` aplica los siete scripts con `sqlcmd` y la API arranca después de que finalicen correctamente. El servicio de inicialización registra el éxito tras `07_pruebas.sql`, de modo que otro `up` conserva el volumen inicializado. La salud de la API responde `{"status":"ok","service":"ludikard-backend"}`.

| Acceso local | Dirección |
|---|---|
| Tienda | <http://localhost:8080/client/html/catalogo.html> |
| Inicio de sesión | <http://localhost:8080/client/html/login.html> |
| Swagger UI | <http://localhost:8000/docs> |
| ReDoc | <http://localhost:8000/redoc> |
| OpenAPI | <http://localhost:8000/openapi.json> |

| Cuenta de la semilla | Correo |
|---|---|
| Administrador | `admin@ludikard.cr` |
| Cliente | `cliente01@correo.cr` |
| Cliente suspendido | `suspendido@correo.cr` |

La contraseña de demostración de estas cuentas es `Ludikard2026!`. La cuenta suspendida comprueba el bloqueo del inicio de sesión.

### Ejecución directa para desarrollo

Con SQL Server inicializado, detén el servicio backend de Compose si vas a usar el mismo puerto.

```powershell
docker compose stop backend
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
$env:MSSQL_HOST = '127.0.0.1'
python -m uvicorn app.main:app --reload --port 8000
```

Para servir el frontend directamente, detén el Nginx de Compose antes de usar su puerto y ejecuta `python -m http.server 8080` desde `frontend/`.

### VM y túnel SSH

La VM necesita Docker, el complemento Compose, Bash y `curl`. El [workflow de despliegue](.github/workflows/deploy-db.yml) puede ejecutarse manualmente desde `main` y también se activa con cambios que coinciden con los filtros configurados. Usa `VM_HOST`, `VM_USER`, `VM_SSH_KEY` y `VM_KNOWN_HOSTS` para transferir el repositorio y ejecutar [deploy.sh](deploy.sh). El script de la entrega académica borra el volumen y copia `.env.example` sobre `.env` cuando `RESET_DB` y `SYNC_ENV` están en `true`. Para levantar desde un archivo `.env` ya configurado en la VM, ejecuta Compose desde la raíz.

```bash
docker compose -f docker-compose.yml up --build -d
```

El filtro automático del YAML actual usa `Backend/**` con mayúscula inicial, mientras que el directorio real se llama `backend/`. Para un cambio solo en ese directorio, el disparo disponible es manual.

Los puertos se publican en loopback. Desde el equipo cliente, deja abierto este túnel y sustituye el usuario, el host y la ruta de la llave.

```powershell
ssh -i "$env:USERPROFILE\.ssh\ludikard" -N -L 8000:127.0.0.1:8000 -L 8080:127.0.0.1:8080 -L 14330:127.0.0.1:1433 usuario@host
```

El túnel usa las mismas URL web de desarrollo. En SSMS o DBeaver, conecta a `127.0.0.1,14330`, base `LudikardDB`, con autenticación SQL Server. Para diagnósticos administrativos usa la credencial de la VM y habilita la confianza en el certificado local cuando corresponda. Cierra el túnel con Ctrl+C.

## 5. Estructura del repositorio

| Ruta | Contenido |
|---|---|
| [backend/app](backend/app) | FastAPI, routers, esquemas, servicios, repositorios y conexión ODBC. |
| [backend/tests](backend/tests) | Pruebas de API y reglas de negocio contra SQL Server. |
| [database/sql](database/sql) | Siete scripts numerados. |
| [database/tests](database/tests) | Pruebas manuales de concurrencia y permisos. |
| [frontend/client](frontend/client) y [frontend/admin](frontend/admin) | HTML, estilos y JavaScript propios por pantalla. |
| [frontend/shared](frontend/shared) | Configuración, API, sesión, formato, paginación, UI, navegación y componentes comunes. |
| [frontend/MAPEO.md](frontend/MAPEO.md) | Contrato de las pantallas y su relación con la API. |
| [tools](tools) | Utilidades de comprobación de contrato, SQL y huella de esquema y datos. |
| [CAMBIOS_REVISION.md](CAMBIOS_REVISION.md) | Bitácora de cambios y verificaciones. |

## 6. Base de datos

### Scripts SQL numerados

| Orden | Archivo | Contenido |
|---|---|---|
| 1 | [01_esquema.sql](database/sql/01_esquema.sql) | Base, tablas, PK, FK, CHECK, UNIQUE, defaults, índices y seguridad estructural. Cierra el ciclo de FK entre usuarios y avatares. |
| 2 | [02_datos.sql](database/sql/02_datos.sql) | Catálogos y semillas con los valores finales. |
| 3 | [03_procedimientos.sql](database/sql/03_procedimientos.sql) | Funciones y procedimientos operativos con sus permisos de ejecución. |
| 4 | [04_vistas.sql](database/sql/04_vistas.sql) | Vistas operativas de catálogo y existencias. |
| 5 | [05_triggers.sql](database/sql/05_triggers.sql) | Triggers de integridad y auditoría. |
| 6 | [06_reportes.sql](database/sql/06_reportes.sql) | Vistas estadísticas, reportes y consultas de auditoría con sus permisos. |
| 7 | [07_pruebas.sql](database/sql/07_pruebas.sql) | Catorce pruebas de aceptación. Se ejecuta en su propia sesión para que los rollbacks no afecten al inicializador. |

Edita el archivo correspondiente a cada cambio. Para aplicar cambios sobre una base local descartable, recrea el volumen.

```bash
docker compose down -v
docker compose up --build -d
```

### Modelo y reglas

| Área | Entidades principales |
|---|---|
| Cuentas y archivos | `users`, `address`, `avatars`, `files`, `filetypes` |
| Catálogo | `products`, `product_images`, `brands`, `categories`, `product_categories`, `reviews` |
| Existencias y compra | `warehouses`, `stock`, `audit_inventory`, `shopping_cart`, `shopping_cart_details`, `coupons`, `promotions` |
| Pedidos | `order`, `order_details`, `order_status_history`, `order_status_transitions`, `payment`, `shipping` |
| Soporte | `shipping_rule`, `shipping_zones`, `preventa_suscripcion`, `devolucion`, `devolucion_detalle`, `audit_log`, `error_catalog` |

- **Dinero y envíos.** Colones enteros sin IVA. `fn_envio_costo` aplica el 8 % al subtotal bruto antes de descuentos y redondea a colones. Las zonas determinan cobertura. En el carrito y el checkout, SQL calcula los importes. El pedido conserva valores históricos.
- **Descuentos.** Por línea se toma el mayor entre el descuento del producto y la campaña vigente de su categoría. El cupón se aplica a líneas sin promoción de categoría.
- **Checkout e inventario.** `sp_pedidos_confirmar` registra pedido, pago simulado, envío y movimiento de stock en la misma transacción. El procedimiento bloquea filas de stock en orden de producto, valida la cantidad disponible y vende desde la bodega activa con menor ID.
- **Estados y devoluciones.** `order_status_transitions` controla las transiciones. Cancelar o reembolsar todo reintegra existencias con protección de una sola ejecución. La devolución parcial corresponde a líneas compradas, se solicita tras la entrega o finalización y reintegra las cantidades aprobadas. El reembolso económico del pedido sigue su transición de estado.
- **Reseñas y preventas.** Las reseñas requieren compra elegible y son únicas por cliente y producto. La auditoría registra edición, baja y moderación. La preventa se asocia a un producto pendiente de lanzamiento y la suscripción identifica al titular.
- **Integridad.** Se conserva el historial de estados. Direcciones y otras entidades con desactivación ejecutan bajas lógicas y el trigger de pedidos impide el borrado físico.

## 7. Backend y API

FastAPI sigue la ruta **router → servicio → repositorio → procedimiento almacenado**. Pydantic valida el contrato HTTP. El repositorio llama procedimientos y el servicio traduce sus errores mediante `translating_sql_errors()`. Consulta el OpenAPI en ejecución para ver parámetros y modelos vigentes.

| Ruta o familia | Uso |
|---|---|
| `GET /health_router/health` | Salud pública de la API. |
| `POST /api/v1/usuarios/login`, `POST /api/v1/usuarios/registro` | Obtener JWT y registrar un cliente. |
| `GET /api/v1/usuarios/perfil` | Leer perfil autenticado. |
| `GET /api/v1/productos` | Catálogo público con búsqueda y filtros. |
| `GET /api/v1/carrito`, `GET /api/v1/pedidos` | Carrito e historial propios. |
| `GET /api/v1/envios/regla` | Regla vigente de envío. |
| `GET /api/v1/inventario/bajo-minimo` | Existencias bajo mínimo para el administrador. |
| `GET /api/v1/reportes/...` | Reportes y exportaciones para administrador. |

El login devuelve `access_token`, el usuario y su rol. Envía el token con `Authorization: Bearer <token>`. El backend valida rol, titularidad y estado activo al autorizar. Cambiar la contraseña desde el perfil preserva la sesión si la contraseña actual es incorrecta y la operación devuelve 401. Las colecciones pueden incluir `offset` y `limit` según el endpoint. El catálogo devuelve `items`, `pagina`, `total` y `total_paginas` cuando se incluye `pagina`. Las consultas con `offset` y `limit` conservan la respuesta de lista.

| HTTP | Interpretación |
|---|---|
| 401 | Autenticación necesaria o credenciales inválidas. |
| 403 | Rol o titularidad insuficientes, o cuenta suspendida. |
| 404 | El objeto solicitado no existe o está fuera del alcance de la operación. |
| 409 | Conflicto de negocio, como un duplicado o una transición inválida. |
| 422 | Parámetros o campos inválidos. |
| 500 | Error interno. Consulta los logs del backend. |

Los errores de negocio se declaran en `dbo.error_catalog` con semilla en [02_datos.sql](database/sql/02_datos.sql). La API los traduce en [exceptions.py](backend/app/core/exceptions.py). Los repositorios usan parámetros ODBC. Las operaciones que reciben listas CSV separan sus valores con `STRING_SPLIT`, mientras el backend materializa las colecciones en CSV o JSON que devuelve SQL. Los procedimientos lanzan errores con el número del catálogo y el código simbólico entre corchetes. [call_procedure](backend/app/database/session.py) declara variables SQL para parámetros `OUTPUT` y las lee con un `SELECT` final, ya que el `EXEC` directo del driver no los devuelve al llamador.

## 8. Frontend

Las páginas son HTML, CSS y JavaScript clásico sin build. Todas publican las utilidades mediante `window.Ludikard`. Carga con `defer` en este orden y deja el JS de pantalla al final.

```html
<script src="/shared/js/config.js" defer></script>
<script src="/shared/js/api.js" defer></script>
<script src="/shared/js/auth.js" defer></script>
<script src="/shared/js/format.js" defer></script>
<script src="/shared/js/paginacion.js" defer></script>
<script src="/shared/js/ui.js" defer></script>
<script src="/shared/js/header-admin.js" defer></script>
```

Las pantallas de cliente usan `header-cliente.js` y cargan `politicas-cliente.js` cuando corresponde. Declara `window.LUDIKARD_API_BASE` antes de `config.js` si cambia la base por defecto, `http://localhost:8000/api/v1`. Si cambia el origen de la tienda, actualiza `CORS_ORIGINS`.

| Componente | Convención |
|---|---|
| API | `Ludikard.api.request(método, ruta, {query, body})`. Usa `auth: false` para llamadas públicas cuando corresponda y `timeoutMs` para tiempos límite. `descargar(ruta, nombre, {query})` conserva filtros. |
| Sesión | El guard de rol va en el JS de cada pantalla protegida. El cliente usa el claim `exp` del JWT y `expires_in` en minutos como respaldo. El logout limpia la sesión local. |
| Formato | Dinero con `format.dinero`, códigos con `format.codigo` solo para mostrar y IDs reales en las peticiones. `fraccionAPorcentaje` y `porcentajeAFraccion` traducen descuentos. `fechaHora` presenta instantes en Costa Rica y `fechaCalendario` conserva fechas como lanzamiento. |
| Paginación | `paginacion.crear({clave, tamano})` prepara `offset` y `limit`. Solicita una fila adicional para detectar la siguiente página y recorta con `aplicar`. |
| UI | Renderiza texto de API con `textContent` o `ui.escapar`. Incluye carga, vacío, error y toasts. Marca el 422 con `ui.pintarErroresValidacion(error, campos)` y confirma acciones destructivas. |
| Administración | `header-admin.js` monta la barra y cabecera compartidas. La ruta activa el enlace. El badge consulta productos distintos bajo mínimo. El estado superior consulta salud con límite de 2,5 segundos y reintento cada 15 segundos mientras la pestaña está visible. |
| Cliente | La cabecera actualiza carrito y sesión. El buscador del catálogo sincroniza filtros y páginas con la URL. Al entrar desde administración, el menú permite volver al dashboard. |

El [mapeo de pantallas](frontend/MAPEO.md) relaciona los controles y campos con rutas reales. Conserva las clases de Tailwind y la distribución compartida al modificar una pantalla.

## 9. Reportes R1–R10

Abre **Reportes** en administración. Cada código tiene una pestaña propia con sus filtros y tabla. R4 incluye un gráfico de barras de ventas mensuales. R5 muestra rankings por unidades e ingresos y usa diez entradas por ranking de forma predeterminada.

| Código | Informe | GET bajo `/api/v1/reportes` | Filtros |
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

CSV y Excel usan `GET /api/v1/reportes/{codigo}/csv` y `GET /api/v1/reportes/{codigo}/excel`, con los filtros de la consulta visible. La pestaña adicional Devoluciones usa `GET /api/v1/devoluciones/admin/listar` con paginación.

## 10. Pruebas

### Pytest

La suite usa SQL Server real y la credencial limitada de la API. Los fixtures de integración usan conexiones con rollback.

```bash
cd backend
python -m pip install -r requirements-dev.txt
python -m pytest -W error
```

### SQL y permisos

La inicialización ejecuta [07_pruebas.sql](database/sql/07_pruebas.sql) automáticamente. Los casos comprueban registro, carrito, cupones, checkout, reintegro, sobreventa, transiciones, preventa, borrado lógico, reseñas, reportes e imágenes.

Para las pruebas manuales, conecta como administrador al SQL Server de desarrollo con `SQLCMDPASSWORD` configurada en la sesión. Ejecuta primero la sesión de concurrencia 1 y, mientras espera, la sesión 2 desde otra terminal. El script de privilegios usa un login temporal para verificar ejecución permitida y operaciones directas denegadas.

```bash
sqlcmd -S 127.0.0.1,1433 -U sa -C -b -d LudikardDB -i database/tests/sesion_1_concurrencia.sql
sqlcmd -S 127.0.0.1,1433 -U sa -C -b -d LudikardDB -i database/tests/sesion_2_concurrencia.sql
sqlcmd -S 127.0.0.1,1433 -U sa -C -b -d LudikardDB -i database/tests/verificar_privilegios_rol.sql
```

Para revisar una reconstrucción, `python tools/huella_esquema.py huella.txt` genera una huella de objetos, permisos y datos. Ejecuta `dbo.sp_envios_auditar_regla` para comprobar pedidos, envíos y pagos contra la regla vigente.

### Navegador real

Abre las pantallas modificadas en escritorio y móvil. Comprueba los estados de carga, vacío y error, los filtros y la consola. En administración, revisa el menú activo, el badge, la sesión y el estado de la API. Tras las pruebas que escriben datos, reconstruye la base local para volver a la semilla.

## 11. Seguridad

| Identidad | Alcance |
|---|---|
| `sa` | Administración e inicialización de SQL Server. |
| `ludikard_app` | Conexión de la API. Pertenece a `LudikardAppRole`. |
| `admin` / `client` | Roles de usuario del negocio, validados por JWT y por las reglas de cada operación. |

`01_esquema.sql` deniega al rol la lectura y escritura directas sobre `dbo`, incluidas referencias. Los scripts `03` y `06` conceden `EXECUTE` por objeto. Los procedimientos acceden a las tablas mediante la cadena de propiedad de `dbo`. Los auxiliares internos se llaman desde otros procedimientos. La API guarda en SQL Server el hash bcrypt de la cuenta y los secretos de conexión se entregan en el entorno. Los puertos de Compose se publican únicamente en `127.0.0.1`.

## 12. Solución de problemas

| Síntoma | Comprobación |
|---|---|
| La API no inicia | Ejecuta `docker compose ps -a` y `docker compose logs LudikardDB migraciones backend`. Comprueba configuración, política de contraseña y el primer error SQL. |
| Inicialización incompleta o esquema anterior | En una base local descartable, restaura el volumen con `docker compose down -v` y levanta de nuevo. |
| ODBC falla fuera de Docker | Verifica el nombre del driver, `127.0.0.1`, el puerto publicado o reenviado, las credenciales y la confianza en el certificado local. |
| Solicitudes bloqueadas desde el frontend | Revisa `LUDIKARD_API_BASE`, el origen exacto en `CORS_ORIGINS` y que el sitio se sirva por HTTP desde la raíz de `frontend/`. |
| La cabecera marca API sin conexión | Consulta `/health_router/health` desde el mismo equipo y revisa los logs del backend. |
| No aparecen datos en un informe | Confirma que el año o rango incluye la semilla y que los filtros corresponden al informe activo. |
| Al ejecutar una prueba manual no existe una tabla temporal | Ejecuta cada archivo SQL completo en la misma sesión de `sqlcmd` y respeta las dos sesiones de la prueba de concurrencia. |

## 13. Anexos técnicos

- [Documento de diseño relacional](docs/modelo-relacional.pdf) y [matriz de cumplimiento](docs/cumplimiento.md).
- [Especificación original](Proyecto_II_Bases_de_Datos_SQL_Server_Especificacion.pdf).
- [Auditoría histórica del contrato](database/AUDITORIA_CONTRATO.md) y [bitácora](CAMBIOS_REVISION.md).
- [Licencia MIT](LICENSE).

### 13.1 Procedimientos operativos por módulo

Las firmas se toman de [03_procedimientos.sql](database/sql/03_procedimientos.sql) y [06_reportes.sql](database/sql/06_reportes.sql). Las columnas describen el resultado principal. Para los campos completos y las variantes según parámetros, consulta el `SELECT` del procedimiento. Los identificadores generados pueden devolverse por `OUTPUT`.

#### 13.1.1 Usuarios (`usuario_repo.py`)

| Procedimiento | Parámetros | Devuelve |
|---|---|---|
| `sp_usuarios_registrar` | `@username NVARCHAR(30)`, `@first_name NVARCHAR(100)`, `@last_name NVARCHAR(100)`, `@email NVARCHAR(255)`, `@phone_number NVARCHAR(20) = NULL`, `@password_hash NVARCHAR(100)`, `@role NVARCHAR(10) = N'client'`, `@usuario_id BIGINT OUTPUT` | — |
| `sp_usuarios_obtener_por_email` | `@email NVARCHAR(255)` | `id, username, first_name, last_name, email, phone_number, password_hash, avatar_url, role, is_active, joined_at, last_login` |
| `sp_usuarios_obtener_por_id` | `@usuario_id BIGINT` | `id, username, first_name, last_name, email, phone_number, avatar_url, role, is_active, joined_at, last_login, last_password_change` |
| `sp_usuarios_actualizar` | `@usuario_id BIGINT`, `@first_name NVARCHAR(100) = NULL`, `@last_name NVARCHAR(100) = NULL`, `@email NVARCHAR(255) = NULL`, `@phone_number NVARCHAR(20) = NULL` | — |
| `sp_usuarios_cambiar_password` | `@usuario_id BIGINT`, `@password_hash NVARCHAR(100)` | — |
| `sp_usuarios_cambiar_rol` | `@usuario_id BIGINT`, `@role NVARCHAR(10)` | — |
| `sp_usuarios_activar_desactivar` | `@usuario_id BIGINT`, `@is_active BIT`, `@motivo NVARCHAR(500) = NULL` | — |
| `sp_usuarios_registrar_ultimo_acceso` | `@usuario_id BIGINT` | — |
| `sp_usuarios_listar` | `@busqueda NVARCHAR(100) = NULL`, `@role NVARCHAR(10) = NULL`, `@is_active BIT = NULL`, `@offset INT = 0`, `@limit INT = 50` | `id, username, first_name, last_name, email, phone_number, avatar_url, role, is_active, joined_at, last_login` |
| `sp_usuarios_roles` | — | `role` |

`sp_ValidarCredencialesUsuario` (alias de autenticación) recibe `@email` y
`@password_hash=NULL` y devuelve `usuario_id, role, is_active, password_hash`.
Con `@password_hash` incorrecto responde `50007`.

#### 13.1.2 Clientes (`cliente_repo.py`)

| Procedimiento | Parámetros | Devuelve |
|---|---|---|
| `sp_clientes_listar` | `@busqueda NVARCHAR(100) = NULL`, `@is_active BIT = NULL`, `@offset INT = 0`, `@limit INT = 50` | `cliente_id, id, username, first_name, last_name, email, phone_number, is_active, joined_at, last_login, total_pedidos, total_comprado` |
| `sp_clientes_obtener_por_id` | `@cliente_id BIGINT` | `cliente_id, id, username, first_name, last_name, email, phone_number, is_active, joined_at, last_login, total_pedidos, total_comprado` |
| `sp_clientes_actualizar` | `@cliente_id BIGINT`, `@first_name NVARCHAR(100) = NULL`, `@last_name NVARCHAR(100) = NULL`, `@phone_number NVARCHAR(20) = NULL` | — |
| `sp_clientes_activar_desactivar` | `@cliente_id BIGINT`, `@is_active BIT`, `@motivo NVARCHAR(500) = NULL` | — |

#### 13.1.3 Marcas (`marca_repo.py`) y categorías (`categoria_repo.py`)

| Procedimiento | Parámetros | Devuelve |
|---|---|---|
| `sp_marcas_crear` | `@name NVARCHAR(100)`, `@slug NVARCHAR(100)`, `@web_url NVARCHAR(500) = NULL`, `@logo_url NVARCHAR(500) = NULL`, `@description NVARCHAR(500) = NULL`, `@marca_id BIGINT OUTPUT` | — |
| `sp_marcas_listar` | `@busqueda NVARCHAR(100) = NULL`, `@is_active BIT = NULL`, `@offset INT = 0`, `@limit INT = 50` | `id, name, slug, web_url, logo_url, description, is_active, created_at, updated_at` |
| `sp_marcas_obtener_por_id` | `@marca_id BIGINT` | `id, name, slug, web_url, logo_url, description, is_active, created_at, updated_at` |
| `sp_marcas_actualizar` | `@marca_id BIGINT`, `@name NVARCHAR(100) = NULL`, `@slug NVARCHAR(100) = NULL`, `@web_url NVARCHAR(500) = NULL`, `@logo_url NVARCHAR(500) = NULL`, `@description NVARCHAR(500) = NULL` | — |
| `sp_marcas_activar_desactivar` | `@marca_id BIGINT`, `@is_active BIT` | — |
| `sp_categorias_crear` | `@name NVARCHAR(100)`, `@categoria_id BIGINT OUTPUT` | — |
| `sp_categorias_listar` | `@busqueda NVARCHAR(100) = NULL`, `@is_active BIT = NULL`, `@offset INT = 0`, `@limit INT = 50` | `id, name, is_active, created_at, updated_at` |
| `sp_categorias_obtener_por_id` | `@categoria_id BIGINT` | `id, name, is_active, created_at, updated_at` |
| `sp_categorias_actualizar` | `@categoria_id BIGINT`, `@name NVARCHAR(100) = NULL` | — |
| `sp_categorias_activar_desactivar` | `@categoria_id BIGINT`, `@is_active BIT` | — |

#### 13.1.4 Productos (`producto_repo.py`)

| Procedimiento | Parámetros | Devuelve |
|---|---|---|
| `sp_productos_crear` | `@gtin NVARCHAR(20)`, `@name NVARCHAR(255)`, `@price INT`, `@discount NUMERIC(3, 2) = 0`, `@brand BIGINT`, `@description NVARCHAR(500) = NULL`, `@category_ids NVARCHAR(1000) = NULL`, `@is_expansion BIT = 0`, `@base_game_id BIGINT = NULL`, `@is_preorder BIT = 0`, `@release_date DATETIME2 = NULL`, `@image_urls NVARCHAR(MAX) = NULL`, `@producto_id BIGINT OUTPUT` | — |
| `sp_productos_listar` | `@busqueda NVARCHAR(100) = NULL`, `@marca_id BIGINT = NULL`, `@categoria_id BIGINT = NULL`, `@precio_min INT = NULL`, `@precio_max INT = NULL`, `@is_active BIT = NULL`, `@orden NVARCHAR(20) = N'nombre_asc'`, `@offset INT = 0`, `@limit INT = 50` | `id, gtin, name, price, discount, description, brand, brand_name, category_ids, category_names, image_urls, is_active, is_expansion, base_game_id, is_preorder, release_date, stock_total, calificacion_promedio, resenas_count, created_at, updated_at` |
| `sp_productos_catalogo` | `@q NVARCHAR(100) = NULL`, `@marca_id BIGINT = NULL`, `@categoria_id BIGINT = NULL`, `@precio_min INT = NULL`, `@precio_max INT = NULL`, `@orden NVARCHAR(20) = N'nombre_asc'`, `@offset INT = 0`, `@limit INT = 50`, `@tipo VARCHAR(12) = NULL`, `@pagina INT = NULL` | idem `sp_productos_listar`; con `@pagina`, segundo conjunto con `total`, `total_paginas`, `pagina` |
| `sp_productos_destacados` | `@cantidad INT = 8` | idem `sp_productos_listar` |
| `sp_productos_ofertas_vigentes` | `@cantidad INT = 8` | idem `sp_productos_listar` |
| `sp_productos_obtener_detalle` | `@producto_id BIGINT` | `id, gtin, name, price, discount, description, brand, brand_name, category_ids, category_names, image_urls, is_active, is_expansion, base_game_id, is_preorder, release_date, cost, is_featured, estado_lanzamiento, stock_total, disponibilidad, calificacion_promedio, resenas_count, created_at, updated_at` |
| `sp_productos_actualizar` | `@producto_id BIGINT`, `@gtin NVARCHAR(20) = NULL`, `@name NVARCHAR(255) = NULL`, `@price INT = NULL`, `@discount NUMERIC(3, 2) = NULL`, `@description NVARCHAR(500) = NULL`, `@brand BIGINT = NULL`, `@is_expansion BIT = NULL`, `@base_game_id BIGINT = NULL`, `@is_preorder BIT = NULL`, `@release_date DATETIME2 = NULL`, `@usuario_id BIGINT = NULL` | — |
| `sp_productos_activar_desactivar` | `@producto_id BIGINT`, `@is_active BIT` | — |
| `sp_productos_agregar_categoria` | `@producto_id BIGINT`, `@categoria_id BIGINT` | — |
| `sp_productos_quitar_categoria` | `@producto_id BIGINT`, `@categoria_id BIGINT` | — |
| `sp_productos_agregar_imagen` | `@producto_id BIGINT`, `@image_url NVARCHAR(500)`, `@number_image SMALLINT` | — |

`@orden` admite: `nombre_asc`, `nombre_desc`, `precio_asc`, `precio_desc`,
`recientes`, `valoracion_desc`; cualquier otro valor → `50024`.

#### 13.1.5 Direcciones (`direccion_repo.py`)

| Procedimiento | Parámetros | Devuelve |
|---|---|---|
| `sp_direcciones_crear` | `@usuario_id BIGINT`, `@province NVARCHAR(100)`, `@city NVARCHAR(100)`, `@zip_code NVARCHAR(20)`, `@line_1 NVARCHAR(255)`, `@line_2 NVARCHAR(255) = NULL`, `@latitude DECIMAL(9, 6)`, `@longitude DECIMAL(9, 6)`, `@direccion_id BIGINT OUTPUT` | — |
| `sp_direcciones_listar` | `@usuario_id BIGINT` | `id, user_id, province, city, zip_code, line_1, line_2, latitude, longitude, created_at, updated_at` |
| `sp_direcciones_obtener_por_id` | `@direccion_id BIGINT`, `@usuario_id BIGINT = NULL` | idem `sp_direcciones_listar` |
| `sp_direcciones_actualizar` | `@direccion_id BIGINT`, `@usuario_id BIGINT`, `@province NVARCHAR(100) = NULL`, `@city NVARCHAR(100) = NULL`, `@zip_code NVARCHAR(20) = NULL`, `@line_1 NVARCHAR(255) = NULL`, `@line_2 NVARCHAR(255) = NULL`, `@latitude DECIMAL(9, 6) = NULL`, `@longitude DECIMAL(9, 6) = NULL` | — |
| `sp_direcciones_eliminar` | `@direccion_id BIGINT`, `@usuario_id BIGINT = NULL` | — (desactivación lógica) |

#### 13.1.6 Carrito (`carrito_repo.py`)

| Procedimiento | Parámetros | Devuelve |
|---|---|---|
| `sp_carrito_obtener` | `@usuario_id BIGINT` | `id, user_id, coupon_code, valid_until, items (JSON), subtotal, discount_amount, shipping_cost, total, numero_lineas` |
| `sp_carrito_agregar` | `@usuario_id BIGINT`, `@producto_id BIGINT`, `@cantidad INT`, `@carrito_id BIGINT OUTPUT` | — |
| `sp_carrito_cambiar_cantidad` | `@usuario_id BIGINT`, `@producto_id BIGINT`, `@cantidad INT` | — |
| `sp_carrito_eliminar_linea` | `@usuario_id BIGINT`, `@producto_id BIGINT` | — |
| `sp_carrito_vaciar` | `@usuario_id BIGINT` | — |
| `sp_carrito_aplicar_cupon` | `@usuario_id BIGINT`, `@codigo NVARCHAR(50)` | — |
| `sp_carrito_quitar_cupon` | `@usuario_id BIGINT` | — |

`items` es un arreglo JSON con `product_id`, `product_name`, `quantity`,
`unit_price_at_add`, `current_price` y `subtotal` (subtotal de la línea ya
descontado).

#### 13.1.7 Pedidos (`pedido_repo.py`)

| Procedimiento | Parámetros | Devuelve |
|---|---|---|
| `sp_pedidos_confirmar` | `@usuario_id BIGINT`, `@direccion_id BIGINT`, `@metodo_pago NVARCHAR(25)`, `@referencia NVARCHAR(100)`, `@codigo_cupon NVARCHAR(50) = NULL`, `@pedido_id BIGINT OUTPUT` | — |
| `sp_pedidos_cambiar_estado` | `@pedido_id BIGINT`, `@estado NVARCHAR(25)`, `@usuario_id BIGINT` | — |
| `sp_pedidos_cancelar` | `@pedido_id BIGINT`, `@usuario_id BIGINT`, `@motivo NVARCHAR(500) = NULL` | — |
| `sp_pedidos_historial_cliente` | `@usuario_id BIGINT`, `@estado NVARCHAR(25) = NULL`, `@desde DATE = NULL`, `@hasta DATE = NULL`, `@offset INT = 0`, `@limit INT = 50` | `id, user_id, status, total_price, discount, subtotal, discount_amount, shipping_cost, created_at, updated_at, numero_lineas` |
| `sp_pedidos_listar_todos` | `@estado NVARCHAR(25) = NULL`, `@cliente_id BIGINT = NULL`, `@desde DATE = NULL`, `@hasta DATE = NULL`, `@offset INT = 0`, `@limit INT = 100` | `id, user_id, cliente_nombre, status, total_price, discount, subtotal, discount_amount, shipping_cost, created_at, updated_at, numero_lineas` |
| `sp_pedidos_obtener_detalle` | `@pedido_id BIGINT`, `@usuario_id BIGINT = NULL` | `id, user_id, status, total_price, discount, subtotal, discount_amount, shipping_cost, created_at, updated_at, details (JSON), shipping (JSON), payment (JSON), status_history (JSON)` |

`@metodo_pago` admite `credit_card`, `paypal`, `bank_transfer`,
`cash_on_delivery`; cualquier otro → `50012`. `payment.reference` es único:
repetirlo → `50008`.

#### 13.1.8 Inventario (`inventario_repo.py`)

| Procedimiento | Parámetros | Devuelve |
|---|---|---|
| `sp_inventario_registrar_movimiento` | `@producto_id BIGINT`, `@bodega_id BIGINT`, `@cantidad INT`, `@accion NVARCHAR(20)`, `@motivo NVARCHAR(20)`, `@usuario_id BIGINT = NULL`, `@movimiento_id BIGINT OUTPUT` | — |
| `sp_inventario_listar_stock` | `@busqueda NVARCHAR(100) = NULL`, `@producto_id BIGINT = NULL`, `@bodega_id BIGINT = NULL`, `@offset INT = 0`, `@limit INT = 50` | `id, warehouse_id, warehouse_name, product_id, product_name, quantity, min_stock` |
| `sp_inventario_obtener_stock` | `@producto_id BIGINT`, `@bodega_id BIGINT = NULL` | idem `sp_inventario_listar_stock` |
| `sp_inventario_productos_bajo_minimo` | `@bodega_id BIGINT = NULL` | `product_id, product_name, warehouse_id, warehouse_name, current_quantity, min_stock, missing_units, suggested_restock` |
| `sp_inventario_listar_movimientos` | `@producto_id BIGINT = NULL`, `@bodega_id BIGINT = NULL`, `@pedido_id BIGINT = NULL`, `@desde DATE = NULL`, `@hasta DATE = NULL`, `@offset INT = 0`, `@limit INT = 50` | `id, warehouse_id, product_id, product_name, action, reason, old_quantity, new_quantity, changed_by, created_at` |
| `sp_inventario_listar_bodegas` | — | `id, name, location` |

`@accion` ∈ `add`, `remove`, `update` (en `update`, `@cantidad` es la
existencia **absoluta** nueva). `@motivo` ∈ `restock`, `sale`, `return`,
`damage`, `theft`, `other`.

#### 13.1.9 Reseñas (`resena_repo.py`)

| Procedimiento | Parámetros | Devuelve |
|---|---|---|
| `sp_resenas_crear` | `@producto_id BIGINT`, `@usuario_id BIGINT`, `@puntaje SMALLINT`, `@comentario NVARCHAR(500) = NULL`, `@resena_id BIGINT OUTPUT` | — |
| `sp_resenas_listar_por_producto` | `@producto_id BIGINT` | `id, product_id, user_id, user_name, score, content, created_at, updated_at` |
| `sp_resenas_listar_por_usuario` | `@usuario_id BIGINT`, `@offset INT = 0`, `@limit INT = 50` | idem `sp_resenas_listar_por_producto` |
| `sp_resenas_obtener_por_id` | `@resena_id BIGINT`, `@usuario_id BIGINT = NULL` | idem `sp_resenas_listar_por_producto` |
| `sp_resenas_actualizar` | `@resena_id BIGINT`, `@usuario_id BIGINT`, `@puntaje SMALLINT = NULL`, `@comentario NVARCHAR(500) = NULL` | — |
| `sp_resenas_eliminar` | `@resena_id BIGINT`, `@usuario_id BIGINT = NULL` | — (borrado lógico) |
| `sp_resenas_listar_todas` | `@estado NVARCHAR(20) = NULL`, `@puntaje SMALLINT = NULL`, `@producto_id BIGINT = NULL`, `@offset INT = 0`, `@limit INT = 50` | `id, product_id, product_name, user_id, user_name, score, content, status, is_active, created_at, updated_at` |
| `sp_resenas_obtener_moderacion` | `@resena_id BIGINT` | idem `sp_resenas_listar_todas` (incluye las descartadas) |
| `sp_AprobarResena` | `@resena_id BIGINT`, `@usuario_id BIGINT = NULL` | — (reactiva: `is_active = 1`) |
| `sp_Resenas_DescartarSpam` | `@resena_id BIGINT`, `@usuario_id BIGINT = NULL` | — (desactiva: `is_active = 0`) |

`@estado` ∈ `aprobada`, `descartada`; `@puntaje` ∈ 1…5. Un valor fuera de rango
→ `50006`. Moderar dos veces la misma acción → `50032` / `50033`.

#### 13.1.10 Promociones y cupones (`promocion_repo.py`)

| Procedimiento | Parámetros | Devuelve |
|---|---|---|
| `sp_promociones_crear` | `@categoria_id BIGINT`, `@nombre NVARCHAR(100)`, `@descripcion NVARCHAR(500) = NULL`, `@descuento NUMERIC(3, 2)`, `@fecha_inicio DATETIME2`, `@fecha_fin DATETIME2`, `@promocion_id BIGINT OUTPUT` | — |
| `sp_promociones_listar` | `@solo_vigentes BIT = 0`, `@categoria_id BIGINT = NULL`, `@offset INT = 0`, `@limit INT = 50` | `id, category_id, category_name, name, description, discount, start_date, end_date, is_active, created_at, updated_at` |
| `sp_promociones_obtener_por_id` | `@promocion_id BIGINT` | idem `sp_promociones_listar` |
| `sp_promociones_actualizar` | `@promocion_id BIGINT`, `@categoria_id BIGINT = NULL`, `@nombre NVARCHAR(100) = NULL`, `@descripcion NVARCHAR(500) = NULL`, `@descuento NUMERIC(3, 2) = NULL`, `@fecha_inicio DATETIME2 = NULL`, `@fecha_fin DATETIME2 = NULL` | — |
| `sp_promociones_cambiar_estado` | `@promocion_id BIGINT`, `@is_active BIT` | —. Reactivar una campaña vencida devuelve 50003. |
| `sp_cupones_crear` | `@codigo NVARCHAR(50)`, `@descuento NUMERIC(3, 2)`, `@vigente_hasta DATETIME2`, `@cupon_id BIGINT OUTPUT` | — |
| `sp_cupones_listar` | `@solo_vigentes BIT = 0` | `id, code, discount, valid_until, created_at, updated_at` |

#### 13.1.11 Preventas

| Procedimiento | Parámetros | Devuelve |
|---|---|---|
| `sp_preventas_suscribir` | `@usuario_id BIGINT`, `@producto_id BIGINT`, `@canal_preferido NVARCHAR(20) = N'correo'`, `@correo NVARCHAR(255) = NULL`, `@telefono NVARCHAR(20) = NULL`, `@suscripcion_id BIGINT OUTPUT` | — |
| `sp_preventas_listar_por_usuario` | `@usuario_id BIGINT`, `@solo_en_espera BIT = 0`, `@producto_id BIGINT = NULL` | `id, user_id, product_id, producto_nombre, estado_lanzamiento, release_date, precio_vigente, image_url, canal_preferido, correo, telefono, estado, fecha_registro, fecha_notificacion` |
| `sp_preventas_listar_por_producto` | `@producto_id BIGINT` | `id, user_id, usuario_nombre, email, product_id, producto_nombre, canal_preferido, correo, telefono, estado, fecha_registro, fecha_notificacion` |
| `sp_preventas_pendientes` | `@producto_id BIGINT = NULL`, `@offset INT = 0`, `@limit INT = 50` | `id, user_id, usuario_nombre, email, product_id, producto_nombre, canal_preferido, correo, telefono, estado, fecha_registro` |
| `sp_preventas_notificar` | `@suscripcion_id BIGINT`, `@usuario_id BIGINT = NULL` | — |
| `sp_preventas_cancelar` | `@suscripcion_id BIGINT`, `@usuario_id BIGINT` | — |

#### 13.1.12 Envíos y auditoría

| Procedimiento | Parámetros | Devuelve |
|---|---|---|
| `sp_envios_calcular_costo` | `@provincia NVARCHAR(100)`, `@ciudad NVARCHAR(100) = NULL`, `@subtotal BIGINT = 0`, `@costo BIGINT OUTPUT` | — |
| `sp_envios_zonas_listar` | — | `id, name, province, city, cost, is_active` |
| `sp_envios_actualizar_estado` | `@envio_id BIGINT`, `@estado NVARCHAR(25)` | — |
| `sp_auditoria_registrar` | `@entidad NVARCHAR(50)`, `@entidad_id BIGINT`, `@campo NVARCHAR(50)`, `@valor_anterior NVARCHAR(255) = NULL`, `@valor_nuevo NVARCHAR(255) = NULL`, `@usuario_id BIGINT = NULL` | — |
| `sp_auditoria_listar` | `@entidad NVARCHAR(50) = NULL`, `@entidad_id BIGINT = NULL`, `@desde DATE = NULL`, `@hasta DATE = NULL`, `@offset INT = 0`, `@limit INT = 100` | `id, entity_name, entity_id, field_name, old_value, new_value, changed_by, changed_at` |

#### 13.1.13 Devoluciones

Dos tablas nuevas: `dbo.devolucion` (`id`, `pedido_id`, `usuario_id`, `motivo`,
`estado`, `fecha_solicitud`, `fecha_resolucion`, `resuelto_por`, `monto_total`)
y `dbo.devolucion_detalle` (`devolucion_id`, `producto_id`, `cantidad`,
`precio_unitario`, `monto`), con FK a `dbo.[order]`, `dbo.users` y
`dbo.products`, `CHECK` de estado (`solicitada`, `aprobada`, `rechazada`,
`completada`) y de cantidad positiva.

| Procedimiento | Parámetros | Devuelve |
|---|---|---|
| `sp_devoluciones_solicitar` | `@pedido_id BIGINT`, `@usuario_id BIGINT`, `@motivo NVARCHAR(500)`, `@detalle NVARCHAR(2000)`, `@devolucion_id BIGINT OUTPUT` | — |
| `sp_devoluciones_obtener_por_id` | `@devolucion_id BIGINT`, `@usuario_id BIGINT = NULL` | `id, order_id, user_id, user_name, reason, status, requested_at, resolved_at, resolved_by, total_amount, detail (JSON)` |
| `sp_devoluciones_listar_propias` | `@usuario_id BIGINT`, `@estado NVARCHAR(20) = NULL`, `@offset INT = 0`, `@limit INT = 50` | idem `sp_devoluciones_obtener_por_id` |
| `sp_devoluciones_listar_todas` | `@estado NVARCHAR(20) = NULL`, `@pedido_id BIGINT = NULL`, `@usuario_id BIGINT = NULL`, `@desde DATE = NULL`, `@hasta DATE = NULL`, `@offset INT = 0`, `@limit INT = 50` | idem `sp_devoluciones_obtener_por_id` |
| `sp_devoluciones_resolver` | `@devolucion_id BIGINT`, `@estado NVARCHAR(20)`, `@usuario_id BIGINT` | — |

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

### 13.2 Alias de compatibilidad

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
| `sp_AprobarResena` | moderación de reseñas | `is_active = 1`; avisa `50032` si ya estaba aprobada y registra el cambio en `dbo.audit_log`. **Tiene endpoint**: `PUT /api/v1/resenas/admin/{resena_id}/aprobar`. |
| `sp_Resenas_DescartarSpam` | moderación de reseñas | `is_active = 0` (borrado lógico); avisa `50033` si ya estaba descartada y registra el cambio en `dbo.audit_log`. **Tiene endpoint**: `PUT /api/v1/resenas/admin/{resena_id}/descartar`. |
| `sp_ValidarCredencialesUsuario` | autenticación | Ver el módulo de usuarios. |

> Usa `sp_clientes_actualizar` como nombre canónico. La base usa la collation
> `SQL_Latin1_General_CP1_CI_AS`, que **no distingue mayúsculas de minúsculas**:
> ese alias y el procedimiento canónico `sp_clientes_actualizar` serían *el
> mismo objeto*. El alias lo reemplazaba y su cuerpo (`EXEC
> dbo.sp_clientes_actualizar`) terminaba llamándose a sí mismo, provocando el
> error 217 y un `500` en `PUT /api/v1/clientes/{cliente_id}`. Por eso se eliminó y el
> procedimiento canónico es el único que existe.

### 13.3 Vistas y triggers

#### Vistas

| Vista | Contenido |
|---|---|
| `vw_catalogo_disponible` | Catálogo público con existencias, precio final y categorías. |
| `vw_existencias_bajas` | Productos por debajo del mínimo y reposición estimada. |
| `vw_resumen_comercial` | Un renglón por pedido (líneas, unidades y totales). |
| `vw_ventas_mensuales` | Ventas por mes, incluidos los meses sin ventas. |
| `vw_rentabilidad` | Ingresos, costo histórico y utilidad por producto. |
| `vw_productos_mas_vendidos` | Ranking por unidades y por ingresos (`RANK()`). |
| `vw_matriz_cliente_categoria` | Matriz cliente × categoría (`PIVOT`). |

#### Triggers

| Trigger | Tabla | Tipo | Efecto |
|---|---|---|---|
| `trg_products_auditoria_precio` | `dbo.products` | `AFTER UPDATE` | Un renglón en `audit_log` por producto cuyo `price` cambió. |
| `trg_order_auditoria_estado` | `dbo.[order]` | `AFTER UPDATE` | Un renglón en `audit_log` por pedido cuyo `status` cambió. |
| `trg_order_preventir_delete` | `dbo.[order]` | `INSTEAD OF DELETE` | Falla con `50028`: el borrado físico de pedidos está prohibido. |
| `trg_address_delete_logico` | `dbo.address` | `INSTEAD OF DELETE` | Convierte el borrado en `is_active = 0`. |

El actor del cambio se toma de `SESSION_CONTEXT`
(`ludikard_usuario_pedido`, `ludikard_usuario_producto`) y de `SUSER_SNAME()`.
