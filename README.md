![Ludikard](https://a.storyblok.com/f/178900/960x540/9caf787406/alya-sometimes-hides-her-feelings-in-russian.jpg/m/filters:quality(95)format(webp))
# Ludikard

Tienda en línea de juegos de mesa y cartas, pensada para Costa Rica. El proyecto incluye la base de datos en SQL Server, una API en FastAPI y las pantallas web de cliente y administración.

## Estado actual

| Componente | Estado |
|---|---|
| Base de datos | SQL Server 2022 con Flyway: esquema en `V1…V11`, **31 tablas** de aplicación, **119 procedimientos almacenados** y semilla de datos |
| Backend | FastAPI + pyodbc: **85 rutas / 106 operaciones** en `openapi.json`, JWT con roles `admin` y `client`, errores normalizados |
| Frontend | **18 de 18 pantallas conectadas a la API real** (7 de cliente + 11 de admin), cada una con su JS propio y la capa común `Ludikard` |

El contrato exacto de cada pantalla (qué dato viene de qué endpoint y qué se
ocultó porque el contrato no lo respalda) está en
[`frontend/MAPEO.md`](frontend/MAPEO.md); el contrato BD↔backend, en
[`database/AUDITORIA_CONTRATO.md`](database/AUDITORIA_CONTRATO.md).

![Catálogo de Ludikard](frontend/docs/screens/client/catalogo.png)

## Tecnologías

- **Base de datos:** SQL Server 2022 (Developer), Flyway
- **Backend:** Python 3.12, FastAPI, Uvicorn, pyodbc (ODBC Driver 18)
- **Frontend:** HTML5, JavaScript, Tailwind CSS v3 (CDN)
- **Infraestructura:** Docker Compose, GitHub Actions

## Estructura

```
Ludikard/
├── backend/                  # API en FastAPI
│   ├── app/
│   │   ├── main.py           # App, CORS y manejadores globales de excepciones
│   │   ├── core/             # config · security (JWT+bcrypt) · dependencies · exceptions
│   │   ├── database/         # conexión y call_procedure (única capa con SQL)
│   │   ├── schemas/          # Pydantic v2 (create / update / response)
│   │   ├── repositories/     # única capa que hace EXEC sp_...
│   │   ├── services/         # orquestación, hashing y traducción de errores
│   │   └── routers/          # 17 routers: validación de entrada y códigos HTTP
│   ├── tests/                # suite pytest contra la base real
│   ├── requirements.txt
│   └── Dockerfile
├── database/sql/
│   ├── init/                 # creación de la base de datos
│   └── migrations/           # V1…V9: tablas, datos, procedimientos, vistas, triggers y reportes
├── frontend/
│   ├── client/               # 7 pantallas de la tienda (html + js propio)
│   ├── admin/                # 11 pantallas del panel (html + js propio)
│   ├── shared/js/            # capa común (scripts clásicos, global `Ludikard`)
│   ├── MAPEO.md              # contrato frontend ↔ backend, pantalla por pantalla
│   └── docs/screens/         # capturas
├── tools/                    # utilidades de verificación (p. ej. recuento del contrato)
├── .github/workflows/        # despliegue automático
├── docker-compose.yml
├── docker-compose.override.yml   # recarga automática del backend en desarrollo
├── deploy.sh                 # despliegue en la VM
└── Guia.md                   # conexión a la VM
```

## Ejecución local

### Requisitos

- Git
- Docker con Docker Compose

### Pasos

1. Clonar el repositorio:

   ```bash
   git clone https://github.com/kokoju/Ludikard.git
   cd Ludikard
   ```

2. Crear el archivo `.env` y generar las dos contraseñas:

   ```bash
   cp .env.example .env
   python -c "import secrets; print('Ldu_Admin!' + secrets.token_urlsafe(24))"
   python -c "import secrets; print('Ldu_App!' + secrets.token_urlsafe(24))"
   ```

   | Variable | Descripción |
   |---|---|
   | `MSSQL_SA_PASSWORD` | Contraseña administrativa de `sa`, usada solo por Flyway. Debe cumplir la política de complejidad de SQL Server |
   | `MSSQL_APP_PASSWORD` | Contraseña de `ludikard_app`, usada por la API. Debe tener al menos 12 caracteres |
   | `MSSQL_USER` | Mantener en `ludikard_app` |
   | `MSSQL_PORT` | Mantener en `1433` |
   | `MSSQL_DB_NAME` | Mantener en `LudikardDB` (coincide con el nombre del servicio y del script de creación) |
   | `JWT_SECRET` | Clave de firma de los JWT (obligatoria) |
   | `CORS_ORIGINS` | Orígenes del frontend permitidos por CORS, separados por comas. Por defecto `http://localhost:8080,http://127.0.0.1:8080` (los dos puertos del `python -m http.server 8080`) |

3. Levantar la base de datos, aplicar las migraciones e iniciar la API y el frontend:

   ```bash
   docker compose up -d LudikardDB
   docker compose run --rm flyway
   docker compose up -d --build backend frontend
   ```

   El frontend también se puede servir sin Docker, desde `frontend/`, con
   `python -m http.server 8080`.

4. Verificar:

   ```bash
   curl http://127.0.0.1:8000/health_router/health
   ```

   La respuesta debe incluir `"status": "ok"` y `"service": "ludikard-backend"`.

Para detener los servicios: `docker compose down`. Con `docker compose down -v` también se **borran los datos**.

### Usuarios de la semilla

| Rol | Correo | Contraseña |
|---|---|---|
| Administrador | `admin@ludikard.cr` | `Ludikard2026!` |
| Cliente | `cliente01@correo.cr` | `Ludikard2026!` |

## API

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/health_router/health` | Comprueba que la API está viva (público) |
| POST | `/api/v1/usuarios/login` | Inicia sesión y devuelve el JWT |
| POST | `/api/v1/usuarios/registro` | Registra un **cliente** (el rol no se puede enviar) |
| GET | `/api/v1/productos` | Catálogo público, con filtros y paginación |
| GET/POST/PUT | `/api/v1/productos…` | Mantenimiento de productos (admin) |
| GET/POST/PUT | `/api/v1/carrito…` | Carrito del cliente autenticado |
| POST | `/api/v1/pedidos/confirmar` | Confirma el pedido del cliente |
| GET/PUT | `/api/v1/pedidos/admin…` | Pedidos y estados (admin) |
| GET/POST/PUT | `/api/v1/devoluciones…` | Devoluciones del cliente y resolución del admin |
| GET | `/api/v1/auditoria` | Bitácora de cambios de campo (admin) |
| GET | `/api/v1/reportes/{codigo}` | Reportes R1–R10 (admin) |
| GET | `/api/v1/reportes/{codigo}/csv` · `/excel` | Exportación de los reportes (admin) |

Documentación interactiva con la API en ejecución:

- Swagger UI: <http://localhost:8000/docs>
- ReDoc: <http://localhost:8000/redoc>
- Contrato completo: <http://localhost:8000/openapi.json>

## Frontend

No requiere compilación, pero sí conexión a internet (Tailwind, fuentes e imágenes remotas).

```bash
cd frontend
python -m http.server 8080
```

- Tienda: <http://localhost:8080/client/html/login.html>
- Administración: <http://localhost:8080/admin/html/dashboard.html>

Las convenciones están en [`frontend/AGENTS.md`](frontend/AGENTS.md), el sistema de diseño en [`frontend/DESIGN.md`](frontend/DESIGN.md) y el contrato por pantalla en [`frontend/MAPEO.md`](frontend/MAPEO.md).

### Capa común

`frontend/shared/js/` tiene el código compartido por las 18 pantallas: son **scripts
clásicos** (sin módulos ES, para no romper los `onclick=` en línea) que publican un
único global `Ludikard` (`config`, `api`, `auth`, `format`, `paginacion`, `ui`,
`headerCliente`, `headerAdmin`). Se cargan con `<script src>` en este orden, justo
antes del `</body>` y antes del JS propio de la pantalla:

```html
  <script src="/shared/js/config.js" defer></script>
  <script src="/shared/js/api.js" defer></script>
  <script src="/shared/js/auth.js" defer></script>
  <script src="/shared/js/format.js" defer></script>
  <script src="/shared/js/paginacion.js" defer></script>
  <script src="/shared/js/ui.js" defer></script>
  <script src="/shared/js/header-cliente.js" defer></script>
  <script src="../js/<slug>.js" defer></script>
```

La base de la API es `http://localhost:8000/api/v1` y se puede sobrescribir con
`window.LUDIKARD_API_BASE` antes de cargar `config.js`. El detalle de la API
(firmado de errores, paginación con `limit + 1`, CORS y descargas) está en
[`frontend/shared/README.md`](frontend/shared/README.md).

### Reglas que sigue el frontend

- Cada pantalla protegida empieza con su guarda de rol:
  `Ludikard.auth.requerirAdmin()` (admin) o `Ludikard.auth.requerirCliente()` (cliente).
- El texto que viene de la API entra con `textContent` o `Ludikard.ui.escapar`.
- Toda pantalla tiene estados de **carga**, **vacío** y **error**; los 422 se
  pintan campo a campo con `Ludikard.ui.pintarErroresValidacion` y los 409/404
  con el mensaje del backend.
- El dinero se muestra en **colones enteros, sin IVA ni decimales**, y los totales
  salen del backend.
- Los identificadores son los reales de la API; `Ludikard.format.codigo()` solo se
  usa para mostrar un código legible.
- Lo que el contrato no respalda se **oculta o se marca «no disponible»**: nunca
  se simulan datos.

## Base de datos

| Área | Tablas |
|---|---|
| Usuarios | `users`, `address`, `avatars` |
| Catálogo | `products`, `product_images`, `product_categories`, `categories`, `brands`, `reviews` |
| Inventario | `warehouses`, `stock`, `audit_inventory` |
| Compras | `shopping_cart`, `shopping_cart_details`, `coupons`, `promotions` |
| Pedidos | `order`, `order_details`, `order_status_history`, `order_status_transitions`, `shipping`, `payment` |
| Devoluciones | `devolucion`, `devolucion_detalle` |
| Auditoría y soporte | `audit_log`, `shipping_zones`, `preventa_suscripcion`, `error_catalog` |
| Archivos | `files`, `filetypes` |

Los cambios al esquema se agregan como archivos nuevos en `database/sql/migrations/`
(`V10__descripcion.sql`, `V11__...`). No se deben editar las migraciones ya aplicadas.
La serie vigente es `V1…V9`:

| Migración | Qué aplica |
|---|---|
| `V1__structureBDLudikard.sql` | Esquema completo: tablas, restricciones, índices y semillas de referencia |
| `V2__data.sql` | Datos iniciales (usuarios, catálogo, warehouses) |
| `V3__procedures.sql` | Procedimientos almacenados de la aplicación |
| `V4__views.sql` | Vistas de consulta |
| `V5__triggers.sql` | Triggers (incluida la bitácora `audit_log`) |
| `V6__reports.sql` | Procedimientos de reportes R1–R10 |
| `V7__tests.sql` | Objetos de prueba (fuera de transacción) |
| `V8__devoluciones_y_moderacion_resenas.sql` | Devoluciones, moderación de reseñas, auditoría, envíos y 12 rutas nuevas |
| `V9__extension_archivos_producto.sql` | Extensión de archivos/imágenes del producto |

La consolidación de la serie y sus decisiones están en `database/AUDITORIA_CONTRATO.md` §8.

## Pruebas

La suite corre **contra la base real** (no contra simulacros): cada prueba abre una
conexión, hace su `ROLLBACK` y deja la base como estaba.

```bash
cd backend
pip install -r requirements-dev.txt
pytest
```

El backend tiene que estar corriendo y la base levantada con las migraciones
aplicadas.

## Despliegue

El workflow [`deploy-db.yml`](.github/workflows/deploy-db.yml) despliega la base de datos y el backend en una VM con cada push a `main` que modifique esos componentes. También se puede ejecutar manualmente.

**Secretos requeridos en GitHub:**

| Secreto | Contenido |
|---|---|
| `VM_HOST` | Dirección de la VM |
| `VM_USER` | Usuario SSH |
| `VM_SSH_KEY` | Llave privada (`.pem`) |
| `VM_KNOWN_HOSTS` | Huella del host (salida de `ssh-keyscan`) |

**En la VM:** instalar Docker, Docker Compose y `curl`, y crear `~/ludikard/.env`.

Los puertos solo escuchan en `127.0.0.1`, por lo que el acceso remoto se hace con un túnel SSH. Ver [`Guia.md`](Guia.md).

## Licencia

[MIT](LICENSE)
