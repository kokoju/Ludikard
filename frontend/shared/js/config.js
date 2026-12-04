/* =====================================================================
   Ludikard · Capa común · config.js
   ---------------------------------------------------------------------
   Configuración de la capa común. Se carga **primero**: el resto de los
   scripts (api, auth, format, paginacion, ui) leen de aquí.

   Es un script clásico (no módulo ES) que publica un único global:

       window.Ludikard.config

   Para cambiar la base de la API sin tocar este archivo, definí
   `window.LUDIKARD_API_BASE` **antes** de cargarlo:

       <script>window.LUDIKARD_API_BASE = 'http://127.0.0.1:8000/api/v1';</script>
       <script src="/shared/js/config.js"></script>

   Nota: el frontend se sirve con `python -m http.server 8080` desde
   `frontend/`, así que las rutas de los scripts son absolutas desde esa
   raíz (`/shared/js/config.js`).
   ===================================================================== */

(function () {
  'use strict';

  var Raiz = window.Ludikard || (window.Ludikard = {});

  var API_BASE_POR_DEFECTO = 'http://localhost:8000/api/v1';

  /** Base de la API: `window.LUDIKARD_API_BASE` si existe, si no la de arriba. */
  var API_BASE = (function () {
    var configurado = window.LUDIKARD_API_BASE;
    if (typeof configurado !== 'string' || !configurado.trim()) {
      return API_BASE_POR_DEFECTO;
    }
    return configurado.trim().replace(/\/+$/, '');
  })();

  /**
   * Rutas de redirección (las pantallas reales del repositorio).
   * - el login es el mismo para los dos roles;
   * - el inicio de cliente es el catálogo y el de admin el dashboard.
   */
  var RUTAS = {
    LOGIN: '/client/html/login.html',
    INICIO_CLIENTE: '/client/html/catalogo.html',
    INICIO_ADMIN: '/admin/html/dashboard.html'
  };

  /**
   * Clave de `localStorage` donde vive la sesión (token, usuario y
   * expiración). Un solo lugar: lo usan `auth.js` (escribe) y `api.js`
   * (lee el token para mandar la cabecera `Authorization`).
   */
  var STORAGE_KEY = 'ludikard.sesion';

  /**
   * Única lista de endpoints públicos (sin token).
   *
   * Contrato verificado contra `openapi.json`: son los que no declaran
   * `security` en OpenAPI (ver `frontend/MAPEO.md` §1.3). El login y el
   * registro están aquí, así que `api.js` nunca les manda el token.
   *
   * Se escriben relativos a `API_BASE`; las dos rutas fuera del prefijo
   * (`/` y `/health_router/health`) se piden contra la raíz del servidor.
   */
  var ENDPOINTS_PUBLICOS = [
    '/usuarios/login',
    '/usuarios/registro',
    '/productos',
    '/productos/destacados',
    '/productos/ofertas',
    '/productos/{producto_id}',
    '/categorias',
    '/categorias/{categoria_id}',
    '/marcas',
    '/marcas/{marca_id}',
    '/promociones',
    '/promociones/{promocion_id}',
    '/promociones/cupones/listar',
    '/resenas/producto/{producto_id}',
    '/',
    '/health_router/health'
  ];

  Raiz.config = {
    API_BASE: API_BASE,
    /** Raíz del servidor (sin el prefijo `/api/v1`), para las rutas públicas sueltas. */
    API_RAIZ: API_BASE.replace(/\/api\/v1$/, ''),
    RUTAS: RUTAS,
    STORAGE_KEY: STORAGE_KEY,
    ENDPOINTS_PUBLICOS: ENDPOINTS_PUBLICOS
  };
})();
