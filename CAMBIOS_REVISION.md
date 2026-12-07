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

# Segunda ronda de revisión

## Tarea 10 · Detalle de producto

- La galería y la ficha ahora son hijas directas de la cuadrícula. El cierre ausente de la galería colocaba la ficha dentro de la primera columna, incluso a 1440 px.
- Se ajustaron separación, controles de compra y desbordamiento, conservando las secciones de relacionados y reseñas. Edge mostró ambas columnas a 1440 px y las apiló a 390 px.
- Jugadores, tiempo, edad y complejidad siguen pendientes de datos y contrato en el catálogo.

## Tarea 11 · Campo de cupón

- Dos cierres fuera de lugar dejaban el cupón en una pista de la cuadrícula y sacaban el resumen de ella. El campo ya medía 42 px de alto. La deformación aparente venía del ancho de la pista y del texto que se partía.
- La tarjeta comparte columna con las líneas del carrito y el resumen vuelve a su columna. Edge midió 490 × 42 px en escritorio y 278 × 42 px en móvil. El botón se ajusta al ancho y los mensajes van debajo. Se verificaron un código válido y uno inválido en ambos tamaños con un producto real en el carrito.

## Tarea 12 · Marca única

- Editoriales y marcas usan radios con «Todas». Se guarda una marca en `?marca=` y se conserva la lectura de `?marca_id=` para enlaces anteriores.
- Edge verificó que solo queda un radio marcado y que al cambiar el filtro el catálogo vuelve a la primera página.

## Tarea 13 · Tipo de producto

- Se retiraron los enlaces de Preventas y Expansiones de las siete cabeceras. La miga de expansiones en el detalle abre `catalogo.html?tipo=expansiones`.
- Se eligió selección única para tipo, con Todos, Solo preventas y Solo expansiones. V16 combina `tipo`, marca, categoría, precio y búsqueda en `sp_productos_catalogo`. La preventa considera la bandera y el estado de lanzamiento de la BD. El procedimiento conserva `GRANT EXECUTE` para `LudikardAppRole`.
- Pytest verificó ambos tipos, la combinación de filtros y el rechazo de tipos inválidos.

## Tarea 14 · Vista de tarjetas

- Se retiró el selector de cuadrícula y lista. Los botones carecían de manejadores asociados. El catálogo conserva la vista de tarjetas.

## Tarea 15 · Páginas reales

- V17 calcula el total sobre las mismas filas filtradas que utiliza para paginar. Con `pagina`, la respuesta incluye `items`, `total`, `total_paginas` y la página efectiva. Sin ese parámetro se conserva la respuesta anterior para los otros consumidores.
- Se conserva el estilo de la paginación. Para más de siete páginas se acorta el tramo intermedio y se incluye siempre la última. El catálogo ignora respuestas obsoletas al cambiar filtros rápidamente.
- Pytest cubrió total sin filtros, con filtros, sin coincidencias y con una página fuera de rango. Edge mostró 50 resultados y las siete páginas en la primera carga.

## Tarea 16 · Cancelación de pedidos pendientes

- Edge reprodujo un modal con `opacity: 0` que interceptaba los clics. Al pulsar la posición de su botón invisible, `PUT /api/v1/pedidos/18/cancelar` con `{}` recibió 200. La API usaba la cuenta limitada y el procedimiento de V13 completó la transacción.
- Se quitó la opacidad fija y el modal puede desplazarse si la pantalla es baja. La solicitud tiene 12 segundos de espera y rehabilita la confirmación ante errores. Tras el éxito, la ficha y el listado se actualizan. Si el filtro anterior excluye al pedido, se activa Cancelados.
- Edge reprodujo LDK-0017 con un pago pendiente preparado solo para la prueba y LDK-0018 con su pago aprobado de semilla. Ambos `PUT` devolvieron 200 y se vieron en Cancelados. LDK-0017 conservó el pago pendiente y reintegró 1 unidad. LDK-0018 reembolsó el pago y reintegró 2 y 3 unidades. SQL confirmó las cantidades y la bodega original.
- Se añadió una prueba de API que cancela LDK-0017 y comprueba su aparición en el historial filtrado por `cancelled`. Una petición retenida en Edge agotó el tiempo de espera, mostró el error, liberó el botón y dejó el pedido de control pendiente.

## Tarea 17 · Búsqueda global

- El formulario de la cabecera envía por teclado y por botón. Conserva una segunda fila en móvil. El script compartido abre `catalogo.html?q=…` o entrega el término al catálogo para aplicar la búsqueda sin recargar.
- Edge verificó la búsqueda desde las siete pantallas y la combinación de búsqueda, marca, tipo y paginación en el catálogo.

## Tarea 18 · Pie de página

- Las siete páginas conservan la descripción de la tienda y Políticas y Ayuda en dos columnas de escritorio y una en móvil. Se retiraron Categorías y sus enlaces.
- La búsqueda de texto en `frontend/client` y `frontend/shared` confirmó que no quedan esos enlaces en el pie. Se revisaron las capturas de las siete pantallas frente a Stitch.

## Cierre de la segunda ronda

- Flyway aplicó V1 a V17 desde cero. Pytest aprobó 257 pruebas con advertencias tratadas como errores. La base quedó restaurada después de las pruebas de navegador.
- Edge capturó las siete pantallas a 1440 px y 390 px. Las verificaciones registraron cero excepciones JavaScript.


# Tercera ronda de revisión

## Tarea 20 · Búsqueda del catálogo

- Edge mostró que escribir mantenía 50 resultados hasta enviar el formulario. El catálogo ahora consulta con una espera de 300 ms, reinicia a la primera página, sincroniza `q` y descarta respuestas de búsquedas anteriores.
- Antes del cambio, la API devolvía 1 para «codigo» y 0 para «código», 0 para «Devir» y 50 para cada comodín `%` y `_`.
- V18 busca nombre, descripción, GTIN y marca con collation insensible a mayúsculas y tildes. Escapa los comodines de LIKE y usa las mismas filas filtradas para calcular el total y paginar.

## Tarea 21 · Editar y eliminar reseñas propias

- Se añadieron acciones solo en tarjetas propias, con edición en la tarjeta, confirmación para eliminar y actualización del promedio y las estrellas. El texto se muestra como texto literal.
- Se reutilizaron los endpoints y procedimientos existentes. SQL comprueba titularidad, actualiza `updated_at` con `SYSDATETIME()` y desactiva la reseña en lugar de borrar su fila. La restricción única por autor y producto sigue aplicando a las reseñas desactivadas.
- Se añadió una prueba de cambios y fechas, validaciones 422, rechazo de cambios ajenos y borrado lógico comprobado desde moderación.

### Verificación en navegador

- Edge comparó el total de la interfaz con la API para nombre completo y parcial, tildes, mayúsculas, GTIN, marca y caracteres especiales. La búsqueda aplicada actualizó la URL y volvió a la primera página.
- En el detalle se probó abrir y cancelar la edición, guardar una nueva puntuación, mostrar etiquetas HTML como texto, ocultar las acciones a visitantes, cancelar la confirmación y completar el borrado. El promedio se actualizó tras ambas acciones y Edge registró cero excepciones JavaScript.
- Se restauró la semilla. Flyway aplicó V1 a V18 desde cero y pytest aprobó 261 pruebas con advertencias tratadas como errores.


## Tarea 22 · Mis reseñas

- V19 amplía `GET /resenas/mias` con paginación y datos de producto, en orden de actividad reciente. El procedimiento entrega solo filas activas del cliente autenticado con `GRANT EXECUTE` al rol de la API.
- Perfil comparte los formularios de edición y borrado lógico con el detalle. La ficha enlaza a la reseña, se desplaza hasta ella y la resalta durante unos segundos. El detalle trae todas las reseñas activas del producto, por lo que el ancla encuentra incluso las que aparecen al final.
- Una reseña eliminada conserva su fila y la restricción única por cliente y producto. Para un producto retirado del catálogo se conserva la gestión de la reseña en el perfil y el enlace se sustituye por «Producto no disponible».


## Tarea 23 · Mi lista de espera

- V20 filtra desde SQL los productos sin lanzar y las suscripciones vigentes. Se usa `GET /preventas/mias?solo_en_espera=true` para esperar y conservar el contrato anterior del listado sin el filtro.
- Quitar mueve la suscripción propia a `cancelado`. El procedimiento valida el dueño bajo bloqueo y una nueva suscripción reactiva la misma fila. La notificación de administración respeta la cancelación.
- Mis pedidos muestra los datos del juego y confirma la acción dentro de la tarjeta. Tras quitarlo se refresca la sección. Detalle y catálogo consultan el mismo filtro de espera para permitir suscribirse de nuevo.


## Tarea 24 · Avatar del cliente

- Edge comprobó que la API y la sesión guardaban la URL mientras la cabecera seguía sirviendo una imagen fija. Mis pedidos mostraba iniciales sin consultar el avatar.
- El renderizador compartido muestra `avatar_url` de la ficha autenticada y conserva iniciales o el icono cuando la imagen falla. La cabecera escucha los cambios de sesión y del almacenamiento entre pestañas. Perfil muestra una vista previa separada con estado de carga y error antes de guardar.
- V21 agrega un historial propio de avatares usando `avatars`, `files` y `users.avatar_id`. Mis pedidos distingue Activo de Anterior. Los endpoints de login y perfil conservan la URL del avatar activo que devuelve SQL.

### Cierre de la tercera ronda

- Edge verificó la gestión de reseñas en el perfil, el ancla y resaltado en la ficha, la confirmación y la reinscripción en la lista de espera, la vista previa del avatar y el respaldo con iniciales. Mis pedidos se actualizó incluso en otra pestaña abierta. Una recarga con una URL de avatar desactualizada en sesión la sustituyó por el valor vigente de la API.
- Una prueba SQL con rollback comprobó que una suscripción pendiente desaparece de la lista al cambiar el producto a `lanzado`.
- Se revisaron las siete páginas del cliente a 1440 px y 390 px. Los flujos probados no registraron excepciones JavaScript.
- Flyway aplicó V1 a V21 desde cero y pytest aprobó 266 pruebas con advertencias tratadas como errores. Se restauró la semilla después de las comprobaciones de navegador.

## Tarea 27 · Migraciones por rol

Registro de la primera reagrupación en el commit `804bcbc`. El formato vigente y el procedimiento de reconstrucción se documentan en la corrección de la tarea 27.

| Archivo vigente | Contenido |
|---|---|
| `V1__tablas.sql` | 31 tablas, restricciones e índices. Incluye `shipping_rule`, agrega al final la FK de `avatars` hacia `users` y define las zonas únicamente como cobertura geográfica. |
| `V2__datos.sql` | Catálogos, imágenes de los 50 productos, cuenta suspendida y datos semilla. Calcula los totales de los 32 pedidos al insertarlos con la tasa de `shipping_rule`; pagos, envíos y existencias también se insertan con sus importes y cantidades finales. |
| `V3__funciones_vistas_triggers.sql` | `fn_envio_costo`, 7 vistas y 4 triggers. Los triggers se instalan después de los datos semilla y antes de las operaciones de aceptación. |
| `V4__procedimientos_clientes_catalogo.sql` | Autenticación, perfil, avatares, catálogo, direcciones, carrito, pedidos, devoluciones, preventas, envíos y reseñas del cliente. El reintegro interno se declara antes de los procedimientos que lo llaman. |
| `V5__procedimientos_administracion_reportes.sql` | Administración, auditoría y reportes. Usa el auxiliar de reintegro de V4 y declara el registro de auditoría antes de los procedimientos de moderación. |
| `V6__seguridad.sql` | Usuario `ludikard_app` con `${appPassword}`, rol `LudikardAppRole`, denegaciones en `dbo` y concesiones `EXECUTE` por objeto. El auxiliar interno de reintegro conserva su acceso únicamente por la cadena de propiedad. Flyway migra con `sa`. |
| `V7__tests.sql` | 11 pruebas de aceptación. Se conserva `V7__tests.sql.conf` para ejecutar fuera de la transacción de Flyway. T08 pasa el propietario al cancelar una preventa y T10 comprueba `compra_verificada` en el listado de reseñas. |

### Mapa de archivos anteriores

| Archivo anterior | Destino vigente |
|---|---|
| `V1__structureBDLudikard.sql` | V1 (esquema) y V2 (transiciones y errores) |
| `V2__data.sql` | V2 |
| `V3__procedures.sql` | V4, V5 y V6 |
| `V4__views.sql` | V3 |
| `V5__triggers.sql` | V1 (`audit_log.changed_by_name`) y V3 (triggers) |
| `V6__reports.sql` | V5 y V6 |
| `V7__tests.sql` y `V7__tests.sql.conf` | V7 y su configuración |
| `V8__devoluciones_y_moderacion_resenas.sql` | V1, V2, V4, V5 y V6 |
| `V9__extension_archivos_producto.sql` | V5 |
| `V10__usuario_aplicacion_minimo_privilegio.sql` | V5 y V6 |
| `V11__regla_envio_porcentaje.sql` | V1 a V6, por rol. Los ajustes de importes se incorporan en la inserción de V2. |
| `V12__avatares_por_url.sql` | V1, V2, V4 y V6 |
| `V13__reintegro_stock_pedidos.sql` | V4, V5 y V6 |
| `V14__detalle_producto.sql` | V4 y V6 |
| `V15__cuenta_suspendida_de_prueba.sql` | V2 |
| `V16__tipos_catalogo.sql`, `V17__paginacion_catalogo.sql`, `V18__busqueda_literal_catalogo.sql` | V4 y V6, con la definición final del catálogo de V18 |
| `V19__mis_resenas_paginadas.sql` | V4 |
| `V20__lista_espera_preventas.sql` | V4, V5 y V6 |
| `V21__historial_avatares.sql` | V4 y V6 |

### Equivalencia de la base

- La referencia se capturó sobre V1–V21 recién aplicadas antes de ejecutar pytest. El inventario y las huellas SHA-256 se guardaron en la carpeta temporal fuera del repositorio.
- Coinciden las 31 tablas de aplicación, las columnas y defaults, las restricciones PK/FK/UNIQUE/CHECK y los índices. Se normalizaron los nombres automáticos de PK, sus índices y los defaults generados por SQL Server en cada instalación. El historial de Flyway se comprobó por separado.
- Los 135 módulos conservan sus definiciones y opciones de sesión. La comparación de `OBJECT_DEFINITION` normalizó finales de línea, espacios y comentarios de sección. Coinciden roles, usuario, login, membresías, cinco denegaciones y 123 concesiones `EXECUTE`.
- Coinciden los conteos de las 31 tablas y las 970 filas de semilla. Los checksums SHA-256 coinciden al normalizar exclusivamente las marcas de instalación de `address`, `brands`, `categories`, `product_images`, `shipping_rule`, los `updated_at` de pedidos, pagos y envíos, y `users.joined_at` del usuario suspendido. Las fechas históricas conservan sus valores. El usuario suspendido mantiene el ID 23. El contador de `users` termina en 24 porque T01 consume un ID al ejecutar y revertir el registro después de sembrar esa cuenta. En la línea base T01 se ejecutaba antes de sembrarla y el contador terminaba en 23.
- Flyway aplicó exactamente V1 a V7 y V7 aprobó 11 de 11 pruebas. Pytest aprobó 266 pruebas con cero advertencias antes y después. `sp_envios_auditar_regla` devolvió cero inconsistencias y una regla activa para los 32 pedidos en ambas instalaciones.
- Edge mostró ocho productos en la primera página del catálogo, la tarifa de envío del 8 %, el historial de pedidos del cliente y un reporte de administración con filas. El recorrido registró cero errores JavaScript. La base se reconstruyó desde cero al terminar.

## Tarea 26 · Búsqueda del catálogo e historial

### Diagnóstico antes del cambio

Se usó Edge con CDP contra el frontend y la API locales. `catan` devolvió cinco coincidencias en la carga inicial y en las acciones del buscador. El fallo reproducible apareció al cambiar la URL mediante el historial del mismo documento.

| Recorrido | URL final y controles | Petición del listado |
|---|---|---|
| Enviar desde el catálogo | `http://localhost:8080/client/html/catalogo.html?q=catan`. Campo `catan`, chip «Búsqueda: catan», contador 1, marca y tipo sin selección. | `GET http://localhost:8000/api/v1/productos?busqueda=catan&orden=nombre_asc&pagina=1&limit=8` → 200, `total=5`, `total_paginas=1`. |
| Enviar desde `login.html` | Misma URL, campo, chip y facetas. | Misma petición y resultado. El catálogo también consultó el banner de preventa mediante `GET /api/v1/productos?tipo=preventas&limit=1`. |
| Escribir en el catálogo sin enviar | Misma URL, campo, chip y facetas después de la espera de escritura. | Misma petición y resultado. |
| Cargar `catalogo.html?q=catan` | Misma URL, campo, chip y facetas. | Misma petición y resultado, más la consulta del banner. |
| Adelante en el mismo documento tras registrar una URL sin `q` | `http://localhost:8080/client/html/catalogo.html`. El campo y el chip seguían mostrando `catan` y el contador seguía en cinco resultados. | Sin consulta nueva. |

Las cinco tarjetas de la respuesta eran Azul, Catan: Ciudades y Colonias, Catan: El juego, Catan: Piratas y exploradores y Mazo de cartas. Edge registró cero errores JavaScript en estos recorridos. Se guardaron los cuerpos completos de las respuestas en `diagnostico-antes.json` junto con las capturas de verificación.

El catálogo leía la URL solo al arrancar. Cada cambio usaba `replaceState`, y faltaba un listener de `popstate` que restaurara el estado y lanzara la consulta. El serializador también omitía categoría, precios y orden. El cambio de la tarea 20 había corregido la comparación literal en SQL y la búsqueda mientras se teclea, pero la navegación del navegador seguía fuera del flujo de filtros. La traducción anterior de `q` a `busqueda` sí llegaba a SQL y el procedimiento usaba el mismo conjunto filtrado para el listado y el conteo. También se comprobó que el formulario compartido era el único listener de `submit`, que el catálogo tenía un filtro de búsqueda activo y que el contador de consultas ya protegía contra respuestas viejas.

### Corrección y verificación

- `q` recorre la cabecera, la URL, el catálogo, la API y `dbo.sp_productos_catalogo`. El router público documenta `busqueda` como alias en desuso para las integraciones anteriores. Los enlaces antiguos se leen y se normalizan a `q`. SQL conserva la comparación literal sin distinguir tildes o mayúsculas y sigue incluyendo nombre, descripción, GTIN y marca.
- El catálogo guarda una entrada de historial al cambiar filtros o página. `popstate` cancela la búsqueda pendiente, vuelve a leer todos los filtros, sincroniza los controles y consulta el listado. Se usa `replaceState` para normalizar enlaces y para ajustar una página fuera de rango devuelta por la API. La marca, el tipo, la categoría, los precios, el orden y la página se restauran junto con el término.
- Pytest comprobó el filtro por `q`, la paginación frente al listado completo, la combinación con marca, tipo, categoría y precio, la búsqueda literal, el resultado vacío con total y páginas en cero, y la compatibilidad del alias. La suite completa aprobó 267 pruebas con cero advertencias.
- Edge comprobó el envío desde catálogo y login, la URL directa, la escritura sin enviar, quitar el chip, vaciar la barra, Limpiar filtros, Atrás y Adelante, paginar y volver a la página 1 al buscar. Verificó combinaciones con marca, tipo, categoría y precio contra los cuerpos de respuesta. Se guardaron capturas PNG y `verificacion-edge.json`. El recorrido registró cero errores JavaScript.
- La firma SQL se cambió dentro de V4. Flyway aplicó V1 a V7 desde cero y V7 aprobó 11 de 11 casos. Se restauró la semilla al terminar.

## Corrección de la tarea 27 · Scripts numerados

Los siete scripts de `database/sql/` son la fuente de cambios de BD. Edita el archivo correspondiente y reconstruye la base local con `docker compose down -v` y `docker compose up --build -d`. Las comprobaciones manuales de concurrencia y permisos se conservan en `database/tests/`.

| Archivo u objeto anterior | Archivo vigente |
|---|---|
| `init/V1__createDatabase.sql` y `V1__tablas.sql` | `01_esquema.sql` crea la base, tablas, restricciones e índices, incluida la FK del ciclo de avatares. |
| `V2__datos.sql` | `02_datos.sql` conserva la semilla en su estado final. |
| `V3__funciones_vistas_triggers.sql`, función `fn_envio_costo` | `03_procedimientos.sql`, antes de sus consumidores. |
| `V3__funciones_vistas_triggers.sql`, catálogo y existencias bajas | `04_vistas.sql`. Se conserva la denegación de lectura directa del esquema al rol. |
| `V3__funciones_vistas_triggers.sql`, cuatro triggers | `05_triggers.sql`. Se instalan después de sembrar los datos. |
| `V3__funciones_vistas_triggers.sql`, cinco vistas de estadísticas | `06_reportes.sql`, antes de los procedimientos de reporte. |
| `V4__procedimientos_clientes_catalogo.sql` | `03_procedimientos.sql`. |
| `V5__procedimientos_administracion_reportes.sql` | Administración, inventario y registro de auditoría en `03_procedimientos.sql`. Reportes y consultas de auditoría, incluida la de envíos, en `06_reportes.sql`. |
| `V6__seguridad.sql` | Login, usuario, rol y denegaciones en `01_esquema.sql`. Concesiones por objeto en `03_procedimientos.sql` y `06_reportes.sql`. |
| `V7__tests.sql` y `V7__tests.sql.conf` | `07_pruebas.sql`. El ejecutor abre una sesión independiente para este archivo. |

El servicio `migraciones` usa el `sqlcmd` de la imagen de SQL Server para ejecutar los nombres exigidos como archivos de entrada directos. Se conecta como `sa` y termina con código distinto de cero ante errores SQL de severidad mayor que 10. La API solo recibe la cuenta `ludikard_app`. El inicializador transmite `MSSQL_APP_PASSWORD` como variable `appPassword` en hexadecimal UTF-16LE para que el valor no altere la sintaxis SQL. Una propiedad de base registra la instalación completa después de las pruebas y permite conservar el volumen al reiniciar Compose.

### Verificación de la corrección

- Respecto de `817cd7c` instalado en un proyecto Docker aislado, coinciden 31 tablas, 243 columnas, 215 restricciones, 75 índices, 123 procedimientos, 7 vistas, 1 función, 4 triggers, los permisos y las membresías. Los 135 módulos coinciden en definición y opciones de sesión tras normalizar el formato de lote. Coinciden los conteos y SHA-256 de 970 filas, excluidas las marcas generadas por el reloj durante la instalación.
- Respecto de la captura anterior a `804bcbc`, coinciden los datos de negocio, las claves foráneas y los checks. Las diferencias del contrato corresponden a la búsqueda de catálogo (26), preventas (28), estado de campañas (35) y auditoría de reseñas (36). En auditoría se ampliaron los valores y se añadieron `product_id` y `action`. La concesión para `sp_promociones_desactivar` pasó a `sp_promociones_cambiar_estado`. El cambio de 23 a 24 en la última identidad de `users` ya existía en `804bcbc` por el orden de la semilla y T01.
- En la reconstrucción final se ejecutaron los siete scripts en orden. SQL aprobó 11 de 11 casos, pytest aprobó 272 en ambas instalaciones con cero advertencias y la auditoría de envío arrojó cero inconsistencias para 32 pedidos y una regla activa al 8 %.
- Edge comprobó catálogo, tarifa, historial de pedidos y reportes con cero errores JavaScript. Se restauró la semilla tras el recorrido y se verificó la respuesta de salud HTTP.

## Tarea 28 · Preventas y lista de espera

`03_procedimientos.sql` valida el producto y el propietario del token al consultar una preventa del detalle. Un reintento de suscripción devuelve el ID vigente bajo el mismo bloqueo de la clave usuario/producto. El detalle muestra Suscrito, Suscribirme o Quitar según la consulta. Mis pedidos muestra el estado de contacto junto con el lanzamiento y retira la tarjeta una vez confirmada la baja por la API.

Al cambiar el indicador de preventa en Productos, `03_procedimientos.sql` actualiza también el estado de lanzamiento. Las ediciones que conservan el mismo indicador mantienen el estado existente.

## Tarea 29 · Continuidad de la administración

| Panel | Unificación |
|---|---|
| Dashboard | Contenedor, navegación e iconografía común. |
| Productos | Tabla al ancho del panel, gestor de dependencias debajo y retiro de etiquetas SQL decorativas. |
| Marcas | Contenedor, navegación e iconografía común. |
| Categorías | Fondo, márgenes y ancho iguales a Marcas. |
| Pedidos | Contenedor, navegación e iconografía común. |
| Promociones y cupones | Contenedor, navegación e iconografía común. |
| Inventario | Contenedor, navegación e iconografía común. |
| Reseñas | Cola al ancho del panel e inspector debajo; retiro de ayuda interna sobre parámetros. |
| Clientes | Contenedor, navegación e iconografía común. |
| Auditoría | Navegación común y tabla con desplazamiento horizontal local. |
| Reportes | Contenedor, navegación y tablas con desplazamiento horizontal local. |

## Tarea 30 · CRUD de categorías y marcas

Ambos paneles usan la misma tabla, búsqueda, paginación y modal de alta y edición. Ver productos conserva el vínculo al catálogo administrativo filtrado. Activar y desactivar usan la operación de estado existente, con confirmación y baja lógica. Los campos de marca se declaran en la configuración del panel.

## Tarea 31 · Aviso de inventario

La cabecera cuenta productos distintos en GET /inventario/bajo-minimo. El indicador queda a la derecha de Inventario, se oculta al llegar a cero y se actualiza al registrar un movimiento o al volver a la pestaña.

## Tarea 32 · Menú del administrador en la tienda

La cabecera de la tienda usa el rol de la sesión para ofrecer Volver al dashboard y Cerrar sesión al administrador. Mantiene las opciones del cliente para las cuentas de cliente y las guardas de acceso siguen vigentes.

## Tarea 33 · Desplazamiento de Productos y Reseñas

Edge mostró que los centros de los controles muestreados alcanzaban sus botones, sin un overlay interpuesto. En móvil, ambos documentos conservaban un ancho de 1280 px por las dimensiones inline y el overflow oculto del HTML exportado. Se retiraron las dimensiones fijas, se dejó el desplazamiento vertical al documento y se limitó el desbordamiento horizontal a las tablas. Las capas ocultas de administración quedan fuera del hit testing.

## Tarea 34 · Numeración de informes

La discontinuidad estaba en las cinco pestañas visibles, que mostraban 1, 2, 3, 6 y 10. Pestañas, encabezado y nombre de descarga usan ahora la posición 1 a 5. La ruta y el sufijo de la descarga conservan el identificador de cada fuente SQL; los datos y rankings mantienen el orden de la BD.

## Tarea 35 · Estado de campañas

PUT /promociones/{id}/estado usa una sola operación SQL en `03_procedimientos.sql` para los dos sentidos. El endpoint anterior de desactivación delega en la misma operación. La fecha de fin se valida con el reloj de SQL Server bajo el bloqueo de la fila. Para reactivar una campaña vencida primero se debe ampliar la fecha de fin. El interruptor refleja el estado solicitado mientras guarda y vuelve al anterior si la operación falla.

## Tarea 36 · Auditoría de reseñas

La edición propia guarda una entrada por cambio de puntuación o comentario dentro de la transacción de la reseña. La baja lógica añade el cambio de is_active. La bitácora conserva el actor, producto, reseña, fecha y valores completos, y la interfaz distingue edición de eliminación. Pytest verifica los datos con el usuario limitado y que una edición ajena rechazada deje intacta la bitácora.

## Cierre original de la ronda 27–36

- La rama conserva la tarea 27 validada en 804bcbc. Los cambios de esta ronda quedaron en V1, V4, V5, V6 y V7 según su rol.
- Pytest aprobó 272 pruebas con cero advertencias. Las pruebas nuevas cubren la visibilidad de preventas por usuario y el paso a lanzado, los dos sentidos del estado de campaña, el rechazo por vencimiento y el registro de ediciones y bajas de reseñas.
- Edge recorrió las 11 pantallas de administración y las 7 del cliente a 1440 y 390 px. En Productos llegó a la última fila y abrió el editor. En Reseñas seleccionó una tarjeta al final de la lista y pasó de página. En ambos paneles elementFromPoint encontró el control esperado.
- Edge verificó el alta, edición, baja y reactivación de marcas y categorías desde el CRUD compartido. Dos cuentas de cliente confirmaron distintos estados de preventa y la baja inmediata en Mis pedidos. La vista de tienda de administrador solo ofreció el regreso al dashboard y el cierre de sesión en el menú de cuenta.
- El aviso de Inventario pasó de 8 a 7 al registrar un movimiento y se ocultó con cero productos bajo mínimo. El interruptor de campañas registró la baja y la reactivación y revirtió su estado visible ante el rechazo de la API. Auditoría mostró la edición propia con sus valores.
- Las capturas y los registros de Edge se guardaron fuera del repositorio en la carpeta de verificación ronda-admin.
- Edge comprobó «4. Clientes» y el CSV informe-4-r1.csv. La exportación conservó la fuente r1, respondió 200 y entregó filas. Los recorridos de administración y tienda terminaron sin errores JavaScript.
- Tras las comprobaciones se restauró la semilla con Docker. Flyway aplicó exactamente V1 a V7, V7 aprobó 11 de 11 casos y la auditoría de envío devolvió cero inconsistencias en los 32 pedidos sembrados.

## Tarea 37 · Navegación y salud de la administración

Las once pantallas montan la misma barra lateral y cabecera desde `frontend/shared/js/header-admin.js`. Cada enlace tiene el mismo icono, orden, altura de 40 px y texto alineado a la izquierda. La ruta identifica el enlace activo. Se conservan el pie, la sesión, Ver tienda, Cerrar sesión y el badge de productos bajo mínimo.

El indicador lateral se retiró. La cabecera consulta `GET /health_router/health` al iniciar, al volver a la pestaña y cada 15 segundos mientras está visible, con un límite de 2,5 segundos. El punto pasa de ámbar a verde o rojo según el resultado.

Edge comprobó las once pantallas a 1440 y 390 px con cero errores JavaScript en el recorrido normal. Las capturas del indicador coinciden píxel a píxel y las del menú solo difieren en el resaltado del enlace activo. Al detener el contenedor del backend el indicador pasó a rojo y volvió a verde al reiniciarlo. Pytest aprobó 272 casos con cero advertencias.

## Tarea 38 · Reportes R1–R10

Se contrastó la sección 7 de la especificación original con el contrato A11, las pruebas, el OpenAPI servido y `06_reportes.sql`. La columna «Antes» distingue las fuentes que aparecían agrupadas sin una pestaña con su propio código.

| Código | Resultado exigido | Procedimiento | GET bajo `/api/v1/reportes` | Antes | Ahora |
|---|---|---|---|---|---|
| R1 | Top 5 por monto, pedidos y productos distintos | `sp_reporte_r1_top_clientes` | `/r1/top-clientes` | Parcial, en Clientes | Sí |
| R2 | Total comprado por cada cliente y categoría | `sp_reporte_r2_matriz_cliente_categoria` | `/r2/matriz-cliente-categoria` | Parcial, en Clientes | Sí |
| R3 | Ventas por mes y marca, incluidos meses sin ventas | `sp_reporte_r3_ventas_mensuales_marca` | `/r3/ventas-mensuales-marca` | Parcial, en Rentabilidad | Sí |
| R4 | Ventas, pedidos y ticket promedio mensuales, con gráfico | `sp_reporte_r4_evolucion_mensual` | `/r4/evolucion-mensual` | Parcial, tabla en Ventas | Sí |
| R5 | Top por unidades e ingresos, con marca y categoría | `sp_reporte_r5_productos_mas_vendidos` | `/r5/productos-mas-vendidos` | No | Sí |
| R6 | Existencias bajo mínimo, faltantes y reposición estimada | `sp_reporte_r6_inventario_critico` | `/r6/inventario-critico` | Parcial, sin código propio | Sí |
| R7 | Ingresos, costo histórico y utilidad bruta por producto | `sp_reporte_r7_rentabilidad` | `/r7/rentabilidad` | Parcial, en Rentabilidad | Sí |
| R8 | Clientes que nunca compraron o sin compras en el rango | `sp_reporte_r8_clientes_sin_compras` | `/r8/clientes-sin-compras` | Parcial, en Clientes | Sí |
| R9 | Ventas y variación mensual absoluta y porcentual con LAG | `sp_reporte_r9_comparacion_temporal` | `/r9/comparacion-temporal` | Parcial, en Ventas | Sí |
| R10 | Pedidos por estado, líneas, total, fecha y cliente | `sp_reporte_r10_resumen_pedidos` | `/r10/resumen-pedidos` | Parcial, sin filtro por cliente | Sí |

Cada informe tiene pestaña propia y comparte los estados de carga, vacío y error. El gráfico de barras de R4 usa las mismas ventas mensuales que la tabla. R5 ofrece los dos rankings con diez entradas de forma predeterminada. R10 admite el ID de cliente. Se conservó Devoluciones como pestaña adicional, y el Dashboard conserva sus resúmenes. CSV y Excel usan el código y los filtros del resultado mostrado.

Los diez endpoints respondieron 401 sin sesión, 403 como cliente y 200 como administrador. Cada respuesta coincidió con la ejecución directa del procedimiento como `ludikard_app`, que tiene `EXECUTE` y mantiene la denegación de lectura de las tablas. Se validaron los diez CSV con filtros y se comprobaron, entre otros valores, los meses sin ventas, la utilidad frente al costo, ambos rankings y las variaciones entre meses. Edge abrió los diez informes a 1440 y 390 px, aplicó filtros, cotejó conteos y columnas con SQL, comprobó el gráfico y el vacío de R5. El recorrido registró cero errores JavaScript.

## Tarea 39 · Guía única

| Documento inventariado | Destino |
|---|---|
| `README.md` | Secciones 1–12 de `guide.md`. El README queda como presentación y enlace. |
| `Guia.md`, `guia_frontend.md` | Ejecución, túnel SSH, documentación HTTP y acceso al frontend. |
| `guia_db.md` | Túnel SQL, configuración del cliente y diagnóstico de conexión. |
| `backend/README.md` | Requisitos, entorno, API, roles y parámetros SQL de salida. |
| `frontend/shared/README.md` | Orden de scripts, contratos de los componentes, paginación y CORS. |
| `database/CONTRACT_PROCEDURES.md` | Modelo, reglas, reportes, pruebas y anexos de procedimientos, vistas y triggers. |

Se retiraron las seis guías absorbidas y se actualizaron sus referencias. `frontend/MAPEO.md` sigue como contrato. Se conservaron `CAMBIOS_REVISION.md`, las notas de ronda y `database/AUDITORIA_CONTRATO.md` como registros históricos. Los archivos `AGENTS.md` son instrucciones operativas. También se conservan la especificación original, el diseño de Stitch, las imágenes de referencia y la licencia. Se comprobaron los enlaces locales y las anclas de la guía y de los documentos actualizados.

## Cierre de las tareas 37–39

- **37.** Once pantallas revisadas de nuevo en Edge a 1440 y 390 px. Se unificaron la barra, la cabecera, el resaltado y el badge. La prueba con el backend detenido y recuperado confirmó los cambios de color del indicador.
- **38.** R1–R10 visibles y filtrables, con cotejo contra SQL Server y el rol limitado. Se conservaron Devoluciones y los resúmenes del Dashboard. Los recorridos de Reportes y administración terminaron con cero errores JavaScript.
- **39.** Guía consolidada, README breve y referencias verificadas. Se comprobó el despliegue local. La guía documenta el túnel y el workflow remoto tal como están configurados.
- **Docker y pruebas.** Pytest aprobó 272 casos con cero advertencias. Tras el recorrido final se ejecutó `docker compose down -v` y `docker compose up --build -d`. Los siete scripts se aplicaron en orden, pasaron las 11 pruebas SQL, la API respondió con salud correcta y la auditoría indicó cero inconsistencias en 32 pedidos. La base quedó en la semilla.

## Tarea 40 · Mis avatares en Mi perfil

La URL, la vista previa y el historial ahora forman una sola sección al inicio del formulario de perfil. Se eliminaron la plantilla, la consulta y los listeners exclusivos del historial de Mis pedidos. La tarjeta de identidad de pedidos y la cabecera siguen mostrando el avatar de la sesión.

Edge verificó a 1440 y 390 px la vista previa válida, el rechazo de SVG, el guardado, el reemplazo, la actualización inmediata de cabecera e historial, un solo avatar activo y la persistencia al recargar. Mis pedidos conservó sus pedidos y su lista de espera.

## Tarea 41 · Cumplimiento de la especificación

La [matriz de cumplimiento](docs/cumplimiento.md) desglosa 128 requisitos del enunciado original. Tras las correcciones quedan 122 cumplidos, 2 parciales, 0 incumplidos y 4 no verificables. Los parciales corresponden a SKU frente a GTIN y tarifa fija o por zona frente al 8 % ya establecido. La nómina, participación individual y cita de defensa se confirman con el docente.

Se agregó el [PDF de diseño relacional](docs/modelo-relacional.pdf), con diccionario, ER, cardinalidades y comparación de cuatro planes de índices. Los casos SQL T12 a T14 verifican rollback de dos líneas, auditoría multifila con conservación del precio histórico y rechazo por UNIQUE. Se retiró el permiso directo sobre la función de envío. Los procedimientos mantienen el cálculo interno y el login limitado conserva 122 concesiones EXECUTE y los DENY de esquema.

La prueba manual de permisos dio cuatro PASS y la compra concurrente dio tres. Se cotejaron los diez reportes por HTTP y SQL directo, se verificaron 401/403 y sus CSV, y Edge recorrió las 18 pantallas a 1440 y 390 px con cero errores JavaScript. La reconstrucción final aplicó los siete scripts en orden y pasó sus 14 casos. Pytest aprobó 272 pruebas con cero advertencias. La base quedó en la semilla con cero inconsistencias para 32 pedidos.
