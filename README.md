![Ludikard](https://a.storyblok.com/f/178900/960x540/9caf787406/alya-sometimes-hides-her-feelings-in-russian.jpg/m/filters:quality(95)format(webp))
# Ludikard

Tienda en línea de juegos de mesa y cartas, pensada para Costa Rica. El proyecto incluye la base de datos en SQL Server, una API en FastAPI y las pantallas web de cliente y administración.

## Estado actual

| Componente | Estado |
|---|---|
| Base de datos | Esquema y migraciones con Flyway |
| Backend | Conexión a SQL Server y endpoint de salud |
| Frontend | Pantallas estáticas (7 de cliente, 11 de administración), aún sin conexión a la API |

![Catálogo de Ludikard](frontend/docs/screens/client/catalogo.png)

## Tecnologías

- **Base de datos:** SQL Server 2022 (Developer), Flyway
- **Backend:** Python 3.12, FastAPI, Uvicorn, pyodbc (ODBC Driver 18)
- **Frontend:** HTML5, JavaScript, Tailwind CSS v3 (CDN)
- **Infraestructura:** Docker Compose, GitHub Actions

## Estructura

```
Ludikard/
├── Backend/                 # API en FastAPI y su Dockerfile
│   └── App/
│       ├── main.py
│       ├── db.py            # Conexión a SQL Server
│       └── Routers/
├── database/sql/
│   ├── init/                # Creación de la base de datos
│   └── migrations/          # Tablas, restricciones e índices
├── frontend/
│   ├── client/              # Pantallas de la tienda
│   ├── admin/               # Panel de administración
│   ├── shared/js/           # Capa común (scripts clásicos, global `Ludikard`)
│   └── docs/screens/        # Capturas
├── .github/workflows/       # Despliegue automático
├── docker-compose.yml
├── docker-compose.override.yml   # Recarga automática del backend en desarrollo
├── deploy.sh                # Despliegue en la VM
└── Guia.md                  # Conexión a la VM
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

2. Crear el archivo `.env` y cambiar la contraseña:

   ```bash
   cp .env.example .env
   ```

   | Variable | Descripción |
   |---|---|
   | `MSSQL_SA_PASSWORD` | Contraseña del usuario `sa`. Debe cumplir la política de complejidad de SQL Server |
   | `MSSQL_PORT` | Mantener en `1433` |
   | `MSSQL_DB_NAME` | Mantener en `LudikardDB` (coincide con el nombre del servicio y del script de creación) |
   | `CORS_ORIGINS` | Orígenes del frontend permitidos por CORS, separados por comas. Por defecto `http://localhost:8080,http://127.0.0.1:8080` (los dos puertos del `python -m http.server 8080`) |

3. Levantar la base de datos, aplicar las migraciones e iniciar la API:

   ```bash
   docker compose up -d LudikardDB
   docker compose run --rm flyway
   docker compose up -d --build backend
   ```

4. Verificar:

   ```bash
   curl http://127.0.0.1:8000/health_router/health
   ```

   La respuesta debe incluir `"status": "ok"` y `"database": "LudikardDB"`.

Para detener los servicios: `docker compose down`. Con `docker compose down -v` también se **borran los datos**.

## API

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/health_router/health` | Comprueba la conexión con SQL Server |

Documentación interactiva con la API en ejecución:

- Swagger UI: <http://localhost:8000/docs>
- ReDoc: <http://localhost:8000/redoc>

## Frontend

No requiere compilación, pero sí conexión a internet (Tailwind, fuentes e imágenes remotas).

```bash
cd frontend
python -m http.server 8080
```

- Tienda: <http://localhost:8080/client/html/login.html>
- Administración: <http://localhost:8080/admin/html/dashboard.html>

Las convenciones están en [`frontend/AGENTS.md`](frontend/AGENTS.md) y el sistema de diseño en [`frontend/DESIGN.md`](frontend/DESIGN.md).

### Capa común

`frontend/shared/js/` tiene el código compartido por las 18 pantallas: son **scripts
clásicos** (sin módulos ES, para no romper los `onclick=` en línea) que publican un
único global `Ludikard` (`api`, `auth`, `format`, `paginacion`, `ui`). Se cargan
con `<script src>` en este orden, justo antes del `</body>` y antes del JS propio de
la pantalla:

```html
  <script src="/shared/js/config.js" defer></script>
  <script src="/shared/js/api.js" defer></script>
  <script src="/shared/js/auth.js" defer></script>
  <script src="/shared/js/format.js" defer></script>
  <script src="/shared/js/paginacion.js" defer></script>
  <script src="/shared/js/ui.js" defer></script>
  <script src="../js/catalogo.js" defer></script>
```

La base de la API es `http://localhost:8000/api/v1` y se puede sobrescribir con
`window.LUDIKARD_API_BASE` antes de cargar `config.js`. El detalle de la API
(firmato de errores, paginación y CORS) está en [`frontend/shared/README.md`](frontend/shared/README.md).

## Base de datos

| Área | Tablas |
|---|---|
| Usuarios | `users`, `address` |
| Catálogo | `products`, `product_images`, `categories`, `product_categories`, `brands`, `reviews` |
| Inventario | `warehouses`, `stock`, `audit_inventory` |
| Compras | `shopping_cart`, `shopping_cart_details`, `coupons`, `promotions` |
| Pedidos | `order`, `order_details`, `order_status_history`, `shipping`, `payment` |
| Devoluciones | `devolucion`, `devolucion_detalle` |
| Auditoría y soporte | `audit_log`, `audit_inventory`, `shipping_zones`, `order_status_transitions`, `preventa_suscripcion`, `error_catalog` |

Los cambios al esquema se agregan como archivos nuevos en `database/sql/migrations/` (`V9__descripcion.sql`, `V10__...`). No se deben editar las migraciones ya aplicadas. La serie vigente es `V1…V8`; su consolidación se hizo antes de desplegar el esquema (ver `database/AUDITORIA_CONTRATO.md` §8.1) y `V8__devoluciones_y_moderacion_resenas.sql` es la ampliación aditiva que agrega las devoluciones y la moderación de reseñas.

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