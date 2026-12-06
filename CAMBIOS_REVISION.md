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

## Tarea 4 · Footer de políticas, términos y regla única de envío

### Qué cambió

**Base de datos (`V11__regla_envio_porcentaje.sql`)**

- Se creó `dbo.shipping_rule` (una sola fila: `envio_subtotal`, `rate = 0.0800`, `base = subtotal`, `rounding = entero`) y la función `dbo.fn_envio_costo(@subtotal)`, que es la **autoridad única** del cálculo: `ROUND(subtotal × tasa, 0)` convertido a `BIGINT` (colones enteros; cuando el resultado queda en .5, el redondeo es hacia arriba, comportamiento de `ROUND` en SQL Server).
- `sp_carrito_obtener`, `sp_pedidos_confirmar` y `sp_envios_calcular_costo` se redefinen para usar esa función. `sp_envios_calcular_costo` ahora recibe `@subtotal` y valida la cobertura del destino; la zona ya no define precio.
- Se eliminó la columna `shipping_zones.cost` (y su `CHECK`): la tabla queda solo como cobertura geográfica y **no existe una segunda fuente de tarifa**.
- Se corrigieron **los 32 pedidos sembrados** de V2 (`shipping_cost`, `total_price`), y en cascada la copia de `dbo.shipping` y el importe de `dbo.payment`. Los estados de pedido, pago y envío no se tocaron.
- Nuevos procedimientos para el rol limitado: `sp_envios_regla_obtener` (tasa, base, redondeo y ejemplos calculados por la misma función) y `sp_envios_auditar_regla` (conteos de inconsistencias). Todos con `GRANT EXECUTE` a `LudikardAppRole`.

**Backend**

- `GET /api/v1/envios/regla` (nuevo, **público**): devuelve `tasa`, `base`, `redondeo` y `ejemplos[]` calculados por la BD.
- `GET /api/v1/envios/costo` ahora recibe `subtotal` y devuelve `subtotal` + `costo`; sigue respondiendo **409 `ENVIO_SIN_ZONA`** cuando el destino no tiene cobertura.
- `GET /api/v1/envios/zonas` ya **no** devuelve `cost` (`ZonaEnvioRespuesta` actualizado).
- El backend no replica la fórmula: solo consulta el resultado de la BD.

**Frontend**

- Se eliminaron de las 7 pantallas del cliente «Garantía de Componentes», «Preguntas Frecuentes» y «Canales de Soporte» (21 enlaces).
- «Tiempos y Tarifas de Envío» y «Términos del Servicio» quedan como enlaces reales (`href="#politicas-envio"` / `#terminos-servicio`) que abren un modal real servido por el nuevo script compartido `frontend/shared/js/politicas-cliente.js` (cargado en las 7 páginas).
- El modal de términos redacta los términos del proyecto (uso del sitio, cuentas, precios en colones con IVA incluido, pedidos y pagos, cancelaciones, preventas, privacidad y modificaciones).
- El modal de tarifas muestra la tasa que llega de `GET /envios/regla` (nunca un `8` escrito a mano), los ejemplos numéricos calculados por la BD y los plazos de entrega. Todo texto de la API entra con `textContent`.
- Carrito y checkout muestran el envío que devuelve la API; el checkout ahora manda el `subtotal` del carrito a `/envios/costo` y vuelve a consultarlo cuando el carrito termina de cargar (antes se consultaba en paralelo y podía quedar en ₡0).
- «Expansiones Oficiales» y «Preventas y Reservas» (que también eran `href="#"`) apuntan a `catalogo.html`, que es donde la API muestra expansiones y preventas: no quedan enlaces muertos en el pie.

### Decisiones

- **La regla vive en la BD y en un solo lugar**: `dbo.fn_envio_costo`. El frontend y el backend la consumen; ninguno la reimplementa. Por eso se borró `shipping_zones.cost` en vez de dejarla como tarifa «legacy».
- **La base del envío es el subtotal bruto** (antes de descuentos): el cupón reduce lo que se paga, no la base del envío. La regla queda documentada en `CAMBIOS_REVISION.md`, en el modal y en `frontend/MAPEO.md`.
- **La zona sigue validando cobertura**: un destino sin zona sigue bloqueando el checkout con 409 `ENVIO_SIN_ZONA`; la tarifa ya no depende de la zona.
- **`GET /envios/regla` es público** porque el footer (y por tanto el modal de tarifas) aparece también en login, catálogo y detalle de producto, sin sesión.
- **No se editaron V1…V10**: la corrección va en una migración nueva, como exige Flyway.

### Verificación

- `docker compose up -d --build`: Flyway aplicó **11 migraciones** (V1…V11) sin errores; la migración V11 es idempotente y su guard aborta si algún pedido, envío o pago queda fuera de la regla.
- Auditoría en la BD: 32 pedidos, 0 inconsistencias de envío, 0 de total, 0 de copia de envío, 0 de pagos; regla configurada = 1.
- `python -m pytest -q -W error`: **240 passed**, 0 warnings (231 previos + 9 nuevos).
- API viva: `/envios/regla` → tasa 0.08 con ejemplos 12 347→988, 39 000→3 120, 58 000→4 640; `/envios/costo?subtotal=39000` → 3 120; carrito vacío → envío 0 y total 0.
- Navegador real (Edge headless + CDP) en `catalogo.html` y `login.html`: el footer no muestra los tres enlaces eliminados, el modal de tarifas muestra el 8 % y los ejemplos de la API, el modal de términos muestra los ocho apartados y la consola solo reporta el 404 del favicon.

### Pendiente

Ninguno de la tarea 4.

## Tarea 5 · Avatar por enlace

- Perfil y API validan HTTP/HTTPS y extensiones JPG, JPEG, PNG, WebP y GIF por la ruta. El query string se conserva en el enlace.
- V12 guarda el nombre, enlace, tamaño y tipo en `files`. El procedimiento reemplaza el avatar bajo un bloqueo de la fila del usuario. Un índice filtrado garantiza un solo avatar activo y la migración concilia los registros existentes con `users.avatar_id`.
- Se intenta HEAD en direcciones públicas con un límite de dos segundos para la conexión y lectura, sin seguir redirecciones. Se guarda `file_size = 0` si el tamaño es desconocido.
- Pytest cubre URL válida, URL malformada, extensión inválida y reemplazo. Edge mostró el avatar guardado y SQL confirmó cero usuarios con múltiples avatares activos.

## Tarea 6 · Detalle de producto

- Se conservó el diseño de la referencia y se eliminó el ancho fijo de exportación. El detalle usa el ID real de catálogo, con estados de carga y error. El precio vigente y las expansiones provienen de SQL Server mediante V14.
- El selector admite edición y botones con límite de stock, y «Comprar ahora» abre el checkout tras agregar la cantidad. La preventa usa el estado de lanzamiento de la BD.
- El resumen y la lista muestran reseñas con compra verificada. El permiso para publicar consulta las reglas de compra y duplicado de la BD.
- Edge comprobó imagen, enlace de expansión a juego base, lista de expansiones, límite de stock, producto inexistente y acceso al checkout. Pytest cubre relación y precio de expansión, permiso y publicación verificada.
- El catálogo admite enlaces por ID. La BD carece de slug de producto y de campos de SKU, jugadores, duración y edad, por lo que esos datos quedan fuera de la ficha.

## Tarea 7 · Cancelación y restitución de inventario

- V13 consulta el catálogo de transiciones y conserva el estado canónico `cancelled`. El reembolso total y la cancelación cambian únicamente pagos `approved` a `refunded`. Una devolución parcial mantiene el estado del pago del pedido.
- El reintegro toma las unidades vendidas menos las ya devueltas, por producto y bodega de origen. La cabecera serializa las operaciones del mismo pedido y el stock se bloquea con `UPDLOCK/HOLDLOCK` en orden de producto y bodega. La trazabilidad incoherente aborta con 50026.
- Mis pedidos vuelve a cargar el listado tras el éxito y deja visible el mensaje de un 409 dentro de la confirmación.
- Se reprodujo LDK-0018 con María Vargas, dos líneas de 2 y 3 unidades, pago aprobado y envío pendiente. SQL y pytest verificaron el reintegro en las bodegas de venta. Edge confirmó la cancelación y la actualización del listado. Pytest también comprobó los rechazos de pedidos ya cancelados, enviados y entregados. Una prueba SQL con rollback confirmó los cuatro estados de pago y la reversión completa al provocar 50026.

## Tarea 8 · Cupón y checkout

- Carrito presenta un campo adaptable con el error al lado, muestra el cupón aplicado y vuelve a habilitar «Remover» si la API todavía devuelve un cupón.
- Checkout separa la confirmación del pedido del refresco posterior. Si falla el refresco, conserva la confirmación y el carrito previo queda invalidado para impedir reenvíos.
- Las pruebas de integración registraron pedidos con y sin cupón. Edge recorrió la aplicación, el rechazo y la remoción del cupón y confirmó ambos pedidos en la API.

## Tarea 9 · Cuenta suspendida

- El login comprueba bcrypt antes del estado. Las credenciales incorrectas y los correos desconocidos reciben el mismo 401. Una cuenta suspendida con credenciales correctas recibe 403 `ACCOUNT_SUSPENDED`.
- La dependencia de autenticación comprueba el estado vigente con el procedimiento de usuario por ID. Si se suspende una cuenta con sesión, la siguiente petición autenticada recibe el mismo 403 y el frontend la devuelve al login con el aviso.
- `suspension_reason` y `suspended_by` son datos internos. V15 añade una cuenta suspendida de prueba después de V7.
- Pytest cubre credenciales correctas e incorrectas, correo desconocido, cuenta activa y suspensión posterior al login. Edge comprobó ambos avisos de suspensión.

## Verificación de cierre

- Línea base restaurada con V1 a V11 y 240 pruebas aprobadas. El perfil restringido de Windows no pudo usar TLS de ODBC ni la caché de pytest. Con el perfil de ejecución autorizado, la misma suite pasó sin advertencias.
- Después del recorrido en Edge, la base se restauró a la semilla y Flyway aplicó V1 a V15. La suite de cierre aprobó 254 pruebas con advertencias tratadas como errores. Las verificaciones de navegador registraron cero excepciones JavaScript.
- Se conservó el usuario SQL de mínimo privilegio. La auditoría en la suite valida cero inconsistencias en el envío de los 32 pedidos sembrados.

## Pendientes

- El slug, SKU, jugadores, duración y edad pueden mostrarse cuando existan datos y contrato de catálogo.
