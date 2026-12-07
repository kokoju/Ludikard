# Ludikard · Capa común del frontend

Código compartido por las 18 pantallas (HTML estático + JavaScript vanilla).
Son **scripts clásicos** (no módulos ES) que se cargan con `<script src>` y
publican **un único global**:

```js
window.Ludikard = {
  config,         // configuración (config.js)
  api,            // cliente HTTP (api.js)
  auth,           // sesión, token y guardas (auth.js)
  format,         // dinero, fechas, porcentajes, códigos (format.js)
  paginacion,     // offset/limit con la técnica limit+1 (paginacion.js)
  ui,             // carga/vacío/error, toasts, errores de validación (ui.js)
  headerCliente,  // cabecera de las pantallas de cliente (header-cliente.js)
  headerAdmin,    // cabecera de las pantallas de admin (header-admin.js)
  politicasCliente // modal de políticas y ayuda del cliente (politicas-cliente.js)
};
```

No se usa `import`/`export` a propósito: las pantallas llaman funciones
globales desde atributos `onclick=` en línea y no pueden ser módulos.

## Orden de carga

El frontend se sirve con `python -m http.server 8080` **desde `frontend/`**,
así que los scripts se referencian con rutas absolutas desde esa raíz
(`/shared/js/…`). Se cargan **en este orden**, justo antes del `</body>` y
**antes** del JS propio de la pantalla:

```html
  <!-- Capa común: scripts clásicos, sin módulos ES -->
  <script src="/shared/js/config.js" defer></script>
  <script src="/shared/js/api.js" defer></script>
  <script src="/shared/js/auth.js" defer></script>
  <script src="/shared/js/format.js" defer></script>
  <script src="/shared/js/paginacion.js" defer></script>
  <script src="/shared/js/ui.js" defer></script>
  <script src="/shared/js/avatar-cliente.js" defer></script>
  <script src="/shared/js/header-cliente.js" defer></script>
  <script src="/shared/js/busqueda-cliente.js" defer></script>
  <script src="/shared/js/politicas-cliente.js" defer></script>

  <!-- JS propio de la pantalla (defer) -->
  <script src="../js/catalogo.js" defer></script>
</body>
```

Las pantallas de **admin** cargan los mismos seis scripts y, en lugar de
`header-cliente.js`, cargan `header-admin.js`:

```html
  <script src="/shared/js/config.js" defer></script>
  <script src="/shared/js/api.js" defer></script>
  <script src="/shared/js/auth.js" defer></script>
  <script src="/shared/js/format.js" defer></script>
  <script src="/shared/js/paginacion.js" defer></script>
  <script src="/shared/js/ui.js" defer></script>
  <script src="/shared/js/header-admin.js" defer></script>

  <script src="../js/productos.js" defer></script>
</body>
```

Los paneles de administración usan `shared/css/admin.css` para el contenedor,
la navegación y las acciones comunes. Marcas y Categorías cargan
`/shared/js/crud-admin.js` antes de su script de pantalla. Cada pantalla
mantiene su guarda de administración y declara la ruta y sus propios campos.

`config.js` va primero porque el resto lee `Ludikard.config`. Con `defer` el
orden de ejecución es el del documento, así que `Ludikard` ya está listo
cuando corre el JS de la pantalla.

Para cambiar la base de la API **sin tocar** `config.js`, definí la variable
antes de cargarlo:

```html
  <script>window.LUDIKARD_API_BASE = 'http://127.0.0.1:8000/api/v1';</script>
  <script src="/shared/js/config.js" defer></script>
```

> Este archivo describe la capa común. Las **siete** pantallas de cliente
> (`login`, `catalogo`, `detalle-producto`, `carrito`, `checkout`,
> `mis-pedidos` y `mi-perfil`) cargan los siete scripts en el orden de arriba.
> `header-cliente.js` solo pinta la cabecera donde los ids existen: en
> `login.html` no hay cabecera de cliente y el script no hace nada.
> Las **once** pantallas de admin cargan `header-admin.js` en su lugar; los
> ids que la pantalla no tenga simplemente se omiten. **Las 18 pantallas están
> conectadas a la API real** (rondas 3a–3c): la guard de rol
> (`Ludikard.auth.requerirAdmin()` / `requerirCliente()`) va en el JS propio de
> cada pantalla, **no** en la cabecera, para que una pantalla sin ids no se
> quede sin proteger.

## `Ludikard.config`

| clave | valor | nota |
|-------|-------|------|
| `API_BASE` | `http://localhost:8000/api/v1` | sobrescribible con `window.LUDIKARD_API_BASE` |
| `API_RAIZ` | `http://localhost:8000` | raíz del servidor (rutas fuera de `/api/v1`) |
| `RUTAS.LOGIN` | `/client/html/login.html` | login (admin y cliente) |
| `RUTAS.INICIO_CLIENTE` | `/client/html/catalogo.html` | inicio del cliente |
| `RUTAS.INICIO_ADMIN` | `/admin/html/dashboard.html` | inicio del admin |
| `STORAGE_KEY` | `ludikard.sesion` | clave de `localStorage` |

No hay lista de endpoints públicos: `api.js` manda el token en **toda**
petición que tenga sesión vigente (ver abajo).

## `Ludikard.api`

```js
const datos = await Ludikard.api.request('GET', '/productos', {
  query: {categoria_id: 3, offset: 0, limit: 51}   // undefined/null se descartan
});
```

| opción | tipo | qué hace |
|--------|------|----------|
| `query` | objeto | parámetros de consulta; se descartan `undefined`, `null` y `''` |
| `body` | objeto | cuerpo JSON (`Content-Type: application/json`) |
| `auth` | boolean | `false` = no mandar `Authorization` (por defecto `true`) |
| `manejar401` | boolean | `false` = un 401 no cierra la sesión ni redirige (por defecto `true`) |

Atajos: `api.get`, `api.post`, `api.put`, `api.delete`.

### Descargar un archivo (`api.descargar`)

```js
await Ludikard.api.descargar('/pedidos/17/pdf', 'comprobante-pedido-17.pdf');

// con los filtros de la consulta (ronda 3c, A11):
await Ludikard.api.descargar('/reportes/r10/csv', 'reporte-r10.csv', {
  query: {desde: '2026-01-01', hasta: '2026-12-31', estado: 'confirmed'}
});
```

`descargar(ruta, nombreArchivo, opciones)` hace un `GET` **con la cabecera
`Authorization`** y dispara la descarga del binario (un `Blob` con un
`URL.createObjectURL`). Hace falta porque el PDF de
`GET /pedidos/{id}/pdf` exige token: un `<a href>` no lleva la cabecera, así
que el enlace directo no funciona. Un 401 limpia la sesión y redirige al
login; los demás errores se lanzan como `ApiError`.

`opciones` es opcional y acepta las mismas claves que `request`; la que se usa
hoy es `query`, para que la exportación salga **con los filtros de la fuente**
(los reportes de A11). Si se omite, la descarga sale sin parámetros.

- **Token:** se manda `Authorization: Bearer <token>` **siempre** que haya
  sesión vigente. No hay lista de rutas "públicas": el backend ignora la
  cabecera en las rutas públicas (`frontend/MAPEO.md` §1.3) y, en las que
  exigen token, la cabecera es justo lo que hace falta. La única excepción
  es explícita: `auth: false`, que usan `POST /usuarios/login` y
  `POST /usuarios/registro`. (`manejar401: false` no tiene que ver con el
  token: solo evita que un 401 cierre la sesión y redirija.)
- **204:** devuelve `null` (sin cuerpo). **201:** devuelve el cuerpo.
- **401:** si la petición **era** autenticada (se mandó token) y no lleva
  `manejar401: false`, se limpia la sesión y se redirige al login. El login y
  `POST /usuarios/perfil/password` (clave actual incorrecta) usan
  `manejar401: false` y devuelven el error al llamador.
- **Red caída:** lanza `ApiError` con `status = 0` y un mensaje claro; no
  redirige.

### Formato del error normalizado (`ApiError`)

```js
try {
  await Ludikard.api.request('POST', '/usuarios/login', {body: {...}});
} catch (error) {
  if (error instanceof Ludikard.ApiError) {
    error.status;   // 422
    error.code;     // 'validacion'
    error.mensaje;  // 'Los datos enviados no son válidos.'
    error.detalle;  // cuerpo crudo del backend
    error.errores;  // [{campo: 'body.email', mensaje: '…', tipo: 'value_error'}]
    error.campos;   // { 'body.email': '…' }  ← mapa campo → mensaje
  }
}
```

| propiedad | tipo | qué es |
|-----------|------|--------|
| `status` | number | HTTP (0 si falló la red) |
| `code` | string | `code` del backend o el derivado del status |
| `mensaje` | string | mensaje legible para mostrar |
| `detalle` | object | cuerpo crudo del backend |
| `errores` | array | `[{campo, mensaje, tipo}]` (vacío si no es 422) |
| `campos` | object | mapa `campo → mensaje` de los campos inválidos (422) |

Los 422 del backend llegan como
`{"detail": "…", "code": "validacion", "errors": [{campo, mensaje, tipo}]}` y
los errores de dominio (404/409/…) como `{"detail": "…", "code": "…"}`;
`api.js` normaliza los dos a la misma forma.

## `Ludikard.auth`

```js
await Ludikard.auth.login('admin@ludikard.cr', 'Ludikard2026!');
Ludikard.auth.getUsuario();        // {id, username, …, role: 'admin'|'client'}
Ludikard.auth.estaAutenticado();   // false si expiró (y limpia la sesión)
Ludikard.auth.esAdmin();           // true / false
```

- **Expiración:** `expires_in` viene **en minutos** (60). La expiración real
  se calcula con el claim `exp` del JWT (decodificado en el cliente solo para
  eso) y `expires_in` queda como respaldo.
- **`registro(datos)`** nunca manda `role`: el backend siempre crea clientes.
- **`cambiarPassword(actual, nuevo)`** usa `manejar401: false`: una clave
  actual incorrecta devuelve el error sin cerrar la sesión.
- **`actualizarUsuario(datos)`** reemplaza los campos del usuario guardados en
  la sesión (por ejemplo después de `PUT /usuarios/perfil`); la cabecera se
  repinta con `Ludikard.headerCliente.pintarUsuario()`.
- **Guardas:** `requerirAdmin()` / `requerirCliente()` se llaman al inicio de
  cada pantalla protegida. Sin sesión válida o con rol incorrecto van a
  `/client/html/login.html` (un admin sin sesión también). Antes de validar
  ocultan el contenido de la pantalla (y lo vuelven a mostrar si la sesión
  sirve), para que no se vea un parpadeo de contenido protegido.
- **`redirigirSegunRol()`** es el paso después del login: admin → dashboard,
  cliente → catálogo.

## `Ludikard.format`

```js
Ludikard.format.dinero(23000);                 // '₡23 000'
Ludikard.format.porcentajeAFraccion(15);        // '0.15'  (texto, como la API)
Ludikard.format.fraccionAPorcentaje('0.15');    // 15
Ludikard.format.fecha('2026-12-03T21:27:26');   // '03/12/2026'
Ludikard.format.fechaHora('2026-12-03T21:27:26'); // '03/12/2026, 03:27 p. m.'
Ludikard.format.fechaCalendario('2026-12-03T00:00:00'); // '03/12/2026'
Ludikard.format.codigo(1049);                   // 'LDK-1049' (solo para mostrar)
```

El dinero es en colones enteros, sin céntimos, y es el que devuelve la API
(el backend no calcula IVA ni otros impuestos aparte). Todos los helpers
toleran `null`.

**Precios de la API.** `price` es el precio **regular** del producto y
`discount` es una **fracción** (0.20 = 20 %): el precio final es
`price * (1 - discount)`. Para convertir la fracción a porcentaje usa
`fraccionAPorcentaje`.

**Zona horaria.** El backend devuelve las fechas en **UTC sin sufijo**
(`2026-12-03T21:27:26`): `fecha()` y `fechaHora()` las interpretan como UTC
y las muestran en Costa Rica (`America/Costa_Rica`, UTC-6).
`fechaCalendario()` es para fechas que no son un instante del día
(`release_date`): usa solo la parte `YYYY-MM-DD`, sin mover de día.

## `Ludikard.paginacion`

```js
const pag = Ludikard.paginacion.crear({clave: 'categorias', tamano: 25});
const filas = await Ludikard.api.request('GET', '/categorias', {query: pag.query()});
const visibles = pag.aplicar(filas);   // recorta a `tamano` y actualiza el estado

pag.hayAnterior;   // boolean
pag.haySiguiente;  // boolean
pag.siguiente();   // avanza de página (false si no hay)
```

Pide `limit + 1` filas: si llegó la fila extra hay página siguiente. Máximo
por familia: 50 (por defecto), 100 (categorías, marcas, promociones,
inventario y pedidos de admin) y 500 (techo de la API).

## `Ludikard.ui`

```js
Ludikard.ui.cargando('#lista');                    // estado de carga
Ludikard.ui.vacio('#lista', {mensaje: 'Sin productos'});
Ludikard.ui.error('#lista', {mensaje: 'No se pudo cargar', reintentar: cargar});
Ludikard.ui.exito('Guardado');                     // toast de éxito
Ludikard.ui.fallo('No se pudo guardar');           // toast de error
Ludikard.ui.escapar('<b>');                       // '<b>'

Ludikard.ui.pintarErroresValidacion(error, {
  email: '#login-email',
  'body.password': '#login-password'
});
```

`pintarErroresValidacion` marca los inputs inválidos de un 422 (borde rojo,
`aria-invalid` y un mensaje debajo del campo) usando el mapa `campos` del
`ApiError`. Las clases de Tailwind son las mismas que ya usan las pantallas,
así que no hay que tocar la configuración de Tailwind.

`escapar(texto)` devuelve el texto con `& < > " '` escapados: es lo que hay
que usar para meter en `innerHTML` cualquier texto que venga de la API (los
estados de carga/vacío/error ya lo usan por dentro). Para los nodos de texto
normal basta con `textContent`.

`imagenRespaldo(img)` sustituye una imagen que no se pudo cargar por un
marcador con las mismas clases del `<img>` (fondo `surface-container-high` y
un ícono `image_not_supported`): no se inventan URLs de reemplazo, solo se
marca que no hay imagen.

## `Ludikard.headerCliente`

Cabecera compartida por las siete pantallas de cliente.

```js
Ludikard.headerCliente.iniciar();        // pinta usuario + carrito y enlaza «Cerrar Sesión»
Ludikard.headerCliente.pintarUsuario();  // repinta nombre y rol (tras editar el perfil)
Ludikard.headerCliente.pintarCarrito(c); // badge de unidades y total con un carrito ya cargado
Ludikard.headerCliente.refrescarCarrito(); // GET /carrito → vuelve a pintar el badge
```

El script se llama solo al cargarse (los scripts van con `defer`, así que el
DOM ya está listo). Pinta **solo** los ids que la pantalla tenga:

| id | qué pinta |
|----|-----------|
| `usuario-nombre`, `usuario-nombre-menu` | nombre del usuario de la sesión |
| `usuario-rol`, `usuario-rol-menu` | «Rol: Cliente» / «Sin sesión» |
| `carrito-cantidad` | unidades en el carrito (`GET /carrito`) |
| `carrito-total` | total del carrito (`GET /carrito`) |
| `cerrar-sesion` | cierra la sesión (no hay endpoint de logout) |

El badge y el total salen de `GET /carrito`: nunca de un valor quemado en el
HTML. Con el carrito vacío la API devuelve solo el costo de envío, así que se
muestra ₡0.

## `Ludikard.headerAdmin`

Cabecera compartida por las once pantallas de administración.

```js
Ludikard.headerAdmin.iniciar();           // admin + menú activo + badges + estado de la API + «Cerrar Sesión»
Ludikard.headerAdmin.pintarUsuario();     // repinta nombre y correo (tras editar el perfil)
Ludikard.headerAdmin.marcarMenuActivo();  // marca el enlace del menú de la pantalla abierta
Ludikard.headerAdmin.cargarBadges();      // contadores del menú, desde la API
Ludikard.headerAdmin.refrescarBadges();   // alias de cargarBadges()
Ludikard.headerAdmin.comprobarApi();      // GET /health_router/health → estado real de la API
```

El script se llama solo al cargarse (los scripts van con `defer`, así que el
DOM ya está listo). Pinta **solo** los ids que la pantalla tenga:

| id | qué pinta |
|----|-----------|
| `admin-nombre` | nombre del administrador de la sesión |
| `admin-correo` | correo del administrador de la sesión |
| `cerrar-sesion-admin` | cierra la sesión (no hay endpoint de logout) |
| `badge-inventario-bajo-minimo` | productos por debajo del mínimo (`GET /inventario/bajo-minimo`) |
| `admin-api-estado`, `admin-api-estado-cabecera` | «API en línea» / «API sin conexión» |
| `admin-api-detalle` | servicio que responde (`ludikard-backend`) |
| `admin-api-punto`, `admin-api-punto-cabecera` | punto de color del estado |

Las **once** pantallas de admin traen los cuatro ids de cabecera, así que la
cabecera es igual en todas: nombre y correo reales de la sesión, «Cerrar
Sesión» y el contador de bajo mínimo. El chip de estado de la API **no se
simula**: se pinta con lo que contesta `GET /health_router/health` («API en
línea» con el nombre del servicio, o «API sin conexión» si la llamada falla).
Sin sesión, `pintarUsuario()` no borra el texto del diseño.

El menú lateral se marca solo: cada enlace apunta a la pantalla destino
(`href="inventario.html"`) y el script lo compara con el archivo abierto. Las
clases activas son las que ya usa el diseño (`bg-tertiary-container
text-on-tertiary-container font-bold shadow-sm`).

Los badges **no tienen cifras quemadas**: el de inventario cuenta los
productos que devuelve `GET /inventario/bajo-minimo`. Si la llamada falla, el
contador se oculta en lugar de mostrar un número inventado.

## Buscador del cliente

`busqueda-cliente.js` escucha el formulario de cabecera en las siete páginas.
Envía a `catalogo.html?q=…` o emite `ludikard:buscar` en el catálogo, donde el
JS de la pantalla aplica el término y actualiza la URL.

## CORS

El frontend se sirve en `http://localhost:8080` (o `http://127.0.0.1:8080`) y
la API corre en `http://localhost:8000`: son orígenes distintos, así que el
backend permite explícitamente los dos, con los métodos
`GET/POST/PUT/DELETE/OPTIONS` y la cabecera `Authorization`.

Los orígenes salen de la configuración del backend (`backend/app/core/config.py`):

```env
CORS_ORIGINS=http://localhost:8080,http://127.0.0.1:8080
```

Si se sirve el frontend en otro puerto, hay que agregarlo ahí (o reiniciar el
backend con la variable).
