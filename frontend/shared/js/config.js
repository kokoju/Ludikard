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

  Raiz.config = {
    API_BASE: API_BASE,
    /** Raíz del servidor (sin el prefijo `/api/v1`), para las rutas públicas sueltas. */
    API_RAIZ: API_BASE.replace(/\/api\/v1$/, ''),
    RUTAS: RUTAS,
    STORAGE_KEY: STORAGE_KEY
  };
})();
