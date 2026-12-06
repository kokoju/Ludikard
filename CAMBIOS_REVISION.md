# Cambios de revisión

Rama: `revision/tareas-1-9`

## Tarea 1 · Corrección de V7 y datos reales de V2

### Qué cambió

- Se corrigió la asociación `product_images` de `V2__data.sql`: la URLs reales ya estaban en `files`, pero la semilla aún intentaba unirlas contra `cdn.ludikard.cr`, por lo que ningún producto quedaba con imagen.
- Se agregó un mapa explícito producto → archivo para los 50 productos, incluidas las tres expansiones.
- `V7__tests.sql` dejó de depender de identificadores numéricos que cambiaron al reordenar el catálogo. Las referencias de Catan, Cascadia, Pandemic, Azul y preventa se resuelven por nombre real y estado de preventa.
- Se ajustaron las comprobaciones de stock y auditoría para usar el producto seleccionado.
- Se añadió T11, que verifica que cada producto activo tenga una imagen principal y que los productos/stock usados por las pruebas existan con los precios actuales.

### Decisión

La BD es la fuente de verdad. La aplicación de imágenes se corrigió en V2, que es la semilla reproducible; no se alteraron datos desde la aplicación. Los identificadores de producto no se biodetectaron: se consultaron por nombre para que una reordenación futura del catálogo no vuelva a invalidar V7.

### Verificación

- `docker compose down -v` + `docker compose up --build -d`: V1..V9 aplican correctamente; las 11 pruebas de V7 pasan.
- Inventario comprobado en la BD migrada: 50 productos, 50 imágenes principales asociadas y stock real para todas las referencias usadas.
- `python -m pytest -q -W error`: **229 passed**, 0 warnings.

### Pendiente

Ninguno de la tarea 1.

## Tarea 2 · Mínimo privilegio de la API

### Qué cambió

- Se creó `V10__usuario_aplicacion_minimo_privilegio.sql`, que crea el LOGIN y USER `ludikard_app`, lo agrega a `LudikardAppRole`, reitera el `DENY` sobre el esquema `dbo` y concede únicamente `EXECUTE` sobre los procedimientos de aplicación. La contraseña llega a Flyway como placeholder `${appPassword}` desde `MSSQL_APP_PASSWORD`; no está en el código ni en la migración.
- El backend ahora usa `MSSQL_USER=ludikard_app` y `MSSQL_APP_PASSWORD`. Flyway conserva `sa` exclusivamente para migrar; `docker-compose.yml`, `docker-compose.override.yml` y `.env.example` quedaron separados por cuenta.
- La configuración rechaza contraseñas de aplicación ausentes o menores de 12 caracteres. El `.env` local recibió una contraseña aleatoria; `.env.example` exige generar dos contraseñas independientes.
- Las comprobaciones de pytest que antesaban tablas directamente se migraron a procedimientos permitidos. `sp_inventario_listar_movimientos` recibió de forma aditiva `order_id` y el filtro opcional `@pedido_id`, para conservar la trazabilidad de devoluciones sin abrir `SELECT` al rol de aplicación.
- Se añadió `backend/tests/test_seguridad_aplicacion.py`: comprueba que la API no sea `sa`, que no pertenezca a `db_owner` ni a `sysadmin`, que sí pertenezca a `LudikardAppRole` y que un `SELECT` directo sobre `dbo.products` sea rechazado.

### Decisión

La API no recibe permisos directos sobre tablas. Todo acceso sigue el patrón existente de *ownership chaining*: el rol limitado ejecuta procedimientos propiedad de `dbo`. No fue necesario conceder lectura sobre vistas porque ningún endpoint accede directamente a ellas. Para mantener el aislamiento transaccional de la suite, las aserciones se hicieron con procedimientos en vez de abrir una segunda conexión administrativa.

### Verificación

- `docker compose down -v` + `docker compose up --build -d`: V1..V10 aplican correctamente; las 11 pruebas de V7 pasan.
- El backend en Docker respondió `health=ok`, el login de cliente funcionó y el catálogo se consultó con la cuenta limitada.
- `python -m pytest -q -W error`: **231 passed**, 0 warnings.

### Pendiente

Ninguno de la tarea 2.

## Tarea 3 · Wordmark del cliente sin placeholder de logo

### Qué cambió

- Se eliminaron los 14 elementos `<img alt="Ludikard Logo">` de las siete pantallas del cliente: dos por página (cabecera y pie).
- Se conservaron intactos el wordmark `LUDIKARD`, el subtítulo de la cabecera, las clases Tailwind y el resto del diseño.
- No se encontraron imágenes de logo equivalentes en `frontend/shared` ni otros placeholders `img` en `frontend/client`.

### Decisión

La marca del cliente se representa únicamente con texto. Se eliminó la imagen remota que Stitch exportó porque el requisito pide dejar solo el wordmark y esa URL ya no es un recurso estable del proyecto.

### Verificación

- Búsqueda exhaustiva en `frontend/client` y `frontend/shared`: cero coincidencias de `alt="Ludikard Logo"`, `>img<` o `>IMG<`.
- Las siete páginas servidas por Docker incluyen `LUDIKARD` y no incluyen el placeholder.

### Pendiente

Ninguno de la tarea 3.
