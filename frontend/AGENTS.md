# Ludikard — Frontend

Reagrupación de las 18 pantallas exportadas de Stitch (Ludikard, e-commerce de juegos de mesa).
Las carpetas originales `frontend_client/` y `frontend_admin/` **no se modifican**.

## Stack

- HTML5 estático, sin build step ni bundler.
- Tailwind CSS v3 vía CDN (`https://cdn.tailwindcss.com`) + config por pantalla en `js/tailwind.config.js`.
- JavaScript vanilla (ES2020), sin framework, sin módulos: todo es global porque el HTML llama con `onclick="..."`.
- Fuentes: Google Fonts (Plus Jakarta Sans, Space Mono, Material Symbols Outlined).
- Imágenes: URLs remotas de Stitch (`lh3.googleusercontent.com`), sin assets locales.
  Las imágenes de producto que pintan las pantallas salen de la API (`product_images`);
  si la URL no carga, `Ludikard.ui.imagenRespaldo` deja un marcador en su lugar.

## Estructura

```
frontend/
├── AGENTS.md
├── DESIGN.md                  # copia del DESIGN.md original de Stitch
├── client/
│   ├── html/                  # 7 pantallas: login, catalogo, detalle-producto, carrito,
│   │                          #             checkout, mis-pedidos, mi-perfil
│   ├── css/base.css           # <style> inline original (idéntico en las 7 pantallas)
│   └── js/
│       ├── tailwind.config.js # config Tailwind del área cliente
│       └── <slug>.js          # JS propio de la pantalla (solo si existe)
├── admin/
│   ├── html/                  # 11 pantallas: dashboard, productos, marcas, categorias,
│   │                          #              pedidos, promociones-y-cupones, inventario,
│   │                          #              resenas, clientes, auditoria, reportes
│   ├── css/base.css           # <style> inline original (idéntico en las 11 pantallas)
│   └── js/
│       ├── tailwind.config.js # config Tailwind del área admin (distinta a la del cliente)
│       └── <slug>.js          # JS propio de la pantalla (solo si existe)
├── shared/                    # capa común compartida por las 18 pantallas
│   ├── README.md              # contrato de la capa común (orden de carga, API, errores)
│   └── js/                    # config · api · auth · format · paginacion · ui ·
│                              #        header-cliente · header-admin
└── docs/screens/{client,admin}/  # screen.png de cada pantalla, renombrados con su slug
```

## Capa común (`frontend/shared/js/`)

Código compartido por las 18 pantallas. Son **scripts clásicos** (no módulos ES, para
no romper los `onclick=` en línea) que publican **un único global `Ludikard`**:

| Namespace | Qué resuelve |
|---|---|
| `Ludikard.config` | `API_BASE`, rutas de redirección, clave de `localStorage` |
| `Ludikard.api` | `request(método, ruta, {query, body, auth, manejar401})`, `descargar(ruta, nombreArchivo, opciones)` y `ApiError` |
| `Ludikard.auth` | `login`, `registro`, `logout`, `actualizarUsuario`, sesión, `requerirAdmin()` / `requerirCliente()` |
| `Ludikard.format` | `dinero`, `porcentajeAFraccion`, `fraccionAPorcentaje`, `fecha`, `fechaHora`, `codigo` |
| `Ludikard.paginacion` | `offset`/`limit` con la técnica `limit + 1` |
| `Ludikard.ui` | estados de carga/vacío/error, toasts, `escapar`, `imagenRespaldo` y errores de validación (422) |
| `Ludikard.headerCliente` | cabecera de las 7 pantallas de cliente: nombre desde la sesión, badge del carrito (`GET /carrito`) y «Cerrar Sesión» |
| `Ludikard.headerAdmin` | cabecera de las 11 pantallas de admin: nombre desde la sesión, «Cerrar Sesión», pantalla activa del menú, badges respaldados por la API (p. ej. bajo-mínimo de inventario) y estado real de la API (`GET /health_router/health`) |
| `Ludikard.politicasCliente` | modal de «Políticas & Ayuda» del cliente: términos del servicio (texto del proyecto) y tiempos/tarifas de envío (regla y ejemplos que trae la API) |

**Orden de carga** (justo antes del `</body>` y **antes** del JS propio de la
pantalla; con `defer` el orden de ejecución es el del documento):

```html
  <script src="/shared/js/config.js" defer></script>
  <script src="/shared/js/api.js" defer></script>
  <script src="/shared/js/auth.js" defer></script>
  <script src="/shared/js/format.js" defer></script>
  <script src="/shared/js/paginacion.js" defer></script>
  <script src="/shared/js/ui.js" defer></script>
  <script src="/shared/js/header-cliente.js" defer></script>
  <script src="/shared/js/politicas-cliente.js" defer></script>
  <script src="../js/<slug>.js" defer></script>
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
  <script src="../js/<slug>.js" defer></script>
```

- Las rutas son **absolutas desde la raíz de `frontend/`** porque el sitio se sirve
  con `python -m http.server 8080` desde `frontend/`.
- `config.js` va primero: el resto lee `Ludikard.config`.
- La base de la API se puede sobrescribir **sin tocar `config.js`**:
  `<script>window.LUDIKARD_API_BASE = 'http://127.0.0.1:8000/api/v1';</script>`
  antes de cargarlo.
- **La cabecera no pone el guard de admin.** `header-admin.js` no llama a
  `Ludikard.auth.requerirAdmin()`: el guard va en el JS de cada pantalla
  (las **18** pantallas están conectadas a la API real), para que la cabecera
  sea un componente sin permisos. Por eso el `header-admin.js` solo pinta los
  ids que la pantalla trae (`admin-nombre`, `admin-correo`,
  `cerrar-sesion-admin`, `badge-inventario-bajo-minimo` y los del estado de la
  API) y, si no hay sesión, no borra el texto del diseño.
- El contrato completo (errores normalizados, paginación, CORS) está en
  [`shared/README.md`](shared/README.md).

Las clases que usa `ui.js` son las mismas del proyecto (`surface-container-*`,
`on-surface-variant`, `error-container`, `outline-variant`, `material-symbols-outlined`,
`animate-pulse`…), así que **no hay que tocar la configuración de Tailwind**.

## Convenciones

- **Slugs**: minúsculas, sin acentos, sin guiones bajos (`detalle-producto`, `promociones-y-cupones`).
  El slug del archivo es exactamente el `data-path` del menú (salvo `direcciones` → `mi-perfil.html`
  y `tienda-cliente` → `../../client/html/catalogo.html`).
- **Rutas relativas**: desde `html/` los assets son `../css/base.css` y `../js/<slug>.js`.
- **Orden de carga en `<head>`**: metas → `<title>` → fuentes (una sola versión de cada) →
  `base.css` → CDN de Tailwind → `tailwind.config.js`.
- **Fuentes (una sola versión por familia, igual en las 18 pantallas)**:
  - Plus Jakarta Sans `wght@400;500;600;700;800` + Space Mono `wght@400;700` (misma URL que en los originales).
  - Material Symbols Outlined `wght,FILL@100..700,0..1`. Los originales traían dos `<link>` de esta
    familia (`opsz,...` y `wght,FILL,...`); se conserva solo el segundo, que es el que realmente
    aplicaba (verificado por comparación píxel a píxel contra los originales).
  - Consecuencia conocida: los originales de admin cargaban Plus Jakarta Sans **sin** el peso 500,
    así que sus elementos `font-medium` se dibujaban con un peso sintetizado. Al unificar en
    400-800, `admin/productos` ("Bloqueado para venta online") ahora usa el peso 500 real:
    486 px distintos de 2.3 M (0.02 %) frente al original. Las otras 17 pantallas son idénticas.
- **Sin CSS/JS inline**: el `<style>` vive en `css/base.css`; el `<script>` inline de cada pantalla
  vive en `js/<slug>.js`, enlazado con `defer` justo antes de `</body>`.
- **Funciones globales**: los JS se cargan como scripts clásicos (no módulos) y las funciones se
  declaran en el ámbito global porque el HTML las invoca desde atributos `onclick`/`onchange`/`onsubmit`.
- **Scripts múltiples**: cuando una pantalla traía varios `<script>` inline, se concatenan en un
  único `js/<slug>.js` respetando el orden original.
- **Sin JS**: si una pantalla no tenía `<script>` inline, no se crea archivo `.js` ni etiqueta `<script>`.
- El CDN de Tailwind se conserva tal cual; `categorias` usa `?plugins=forms,container-queries`.
- Los `<meta>` originales se conservan; las pantallas admin sin `<title>` reciben
  `Ludikard Admin | <nombre de la pantalla>`.

## Cómo correrlo

No requiere instalación. Sirve la carpeta `frontend/` con cualquier servidor estático y abre
`client/html/login.html` o `admin/html/dashboard.html`.

```bash
cd frontend
python -m http.server 8080
# o
npx serve .
```

Luego: <http://localhost:8080/client/html/login.html>

## Notas

- Requiere conexión a internet: Tailwind (CDN), Google Fonts y las imágenes se cargan de red.
- `docs/screens/` contiene solo los `screen.png` que existían en la exportación (no todas las
  pantallas traían captura).
