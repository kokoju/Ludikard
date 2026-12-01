# Ludikard — Frontend

Reagrupación de las 18 pantallas exportadas de Stitch (Ludikard, e-commerce de juegos de mesa).
Las carpetas originales `frontend_client/` y `frontend_admin/` **no se modifican**.

## Stack

- HTML5 estático, sin build step ni bundler.
- Tailwind CSS v3 vía CDN (`https://cdn.tailwindcss.com`) + config por pantalla en `js/tailwind.config.js`.
- JavaScript vanilla (ES2020), sin framework, sin módulos: todo es global porque el HTML llama con `onclick="..."`.
- Fuentes: Google Fonts (Plus Jakarta Sans, Space Mono, Material Symbols Outlined).
- Imágenes: URLs remotas de Stitch (`lh3.googleusercontent.com`), sin assets locales.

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
└── docs/screens/{client,admin}/  # screen.png de cada pantalla, renombrados con su slug
```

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
