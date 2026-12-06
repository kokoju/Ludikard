/* =====================================================================
   Ludikard · Capa común · auth.js
   ---------------------------------------------------------------------
   Sesión, token y guardas de acceso. Script clásico (no módulo ES) que
   publica:

       window.Ludikard.auth

   | método | qué hace |
   |--------|----------|
   | `login(email, password)` | `POST /usuarios/login`; guarda token, usuario y expiración |
   | `registro(datos)` | `POST /usuarios/registro` **sin `role`** (el backend siempre crea clientes) |
   | `cambiarPassword(actual, nuevo)` | `POST /usuarios/perfil/password` (204); un 401 no cierra la sesión |
   | `actualizarUsuario(datos)` | actualiza el usuario guardado en la sesión |
   | `logout(opciones)` | borra la sesión y vuelve al login (`{redirigir: false}` para no redirigir) |
   | `getSesion()` | sesión vigente o `null` (si expiró, la borra) |
   | `getUsuario()` | usuario de la sesión o `null` |
   | `estaAutenticado()` | `true` si hay sesión vigente |
   | `esAdmin()` / `esCliente()` | rol de la sesión (`admin` / `client`) |
   | `requerirAdmin()` / `requerirCliente()` | guardas: validan y, si no cuadra, van al login |
   | `redirigirSegunRol()` | tras el login: admin → dashboard, client → catálogo |

   **Expiración.** El backend manda `expires_in` **en minutos** (60), no en
   segundos. La expiración real se calcula con el claim `exp` del JWT (el
   token se decodifica en el cliente solo para eso); `expires_in` queda como
   respaldo.

   **Token.** El login y el registro se llaman con `auth: false`: son las dos
   peticiones que **no** deben llevar la cabecera `Authorization` (aunque
   haya una sesión guardada). Cualquier otra petición lleva el token si
   hay sesión vigente.

   **Guardas.** `requerir*()` oculta el contenido de la pantalla antes de
   validar (y lo vuelve a mostrar si la sesión sirve), así una pantalla
   protegida no se ve un instante antes de saltar al login.
   ===================================================================== */

(function () {
  'use strict';

  var Raiz = window.Ludikard || (window.Ludikard = {});
  var Config = Raiz.config;
  var CLAVE = Config.STORAGE_KEY;

  /* ------------------------------------------------------------------ */
  /* Almacenamiento de la sesión                                          */
  /* ------------------------------------------------------------------ */

  /** Lee la sesión guardada (sin validar ni limpiar). */
  function leerSesionBruta() {
    try {
      var texto = window.localStorage.getItem(CLAVE);
      if (!texto) {
        return null;
      }
      return JSON.parse(texto);
    } catch (error) {
      return null;
    }
  }

  /** Escribe la sesión en `localStorage`. */
  function guardarSesion(sesion) {
    try {
      window.localStorage.setItem(CLAVE, JSON.stringify(sesion));
    } catch (error) {
      /* sin almacenamiento la sesión vive solo en memoria */
    }
  }

  /** Borra la sesión guardada. */
  function limpiarSesion() {
    try {
      window.localStorage.removeItem(CLAVE);
    } catch (error) {
      /* nada que borrar */
    }
  }

  /** Decodifica el payload del JWT (sin verificar la firma: solo se lee `exp`). */
  function leerPayload(token) {
    try {
      var partes = String(token || '').split('.');
      if (partes.length < 2) {
        return null;
      }
      var base64 = partes[1].replace(/-/g, '+').replace(/_/g, '/');
      while (base64.length % 4 !== 0) {
        base64 += '=';
      }
      var binario = window.atob(base64);
      var bytes = new Uint8Array(binario.length);
      for (var i = 0; i < binario.length; i += 1) {
        bytes[i] = binario.charCodeAt(i);
      }
      return JSON.parse(new TextDecoder('utf-8').decode(bytes));
    } catch (error) {
      return null;
    }
  }

  /**
   * Calcula la expiración (epoch en milisegundos).
   * Primero el claim `exp` del JWT; si no está, `expires_in` **en minutos**.
   */
  function calcularExpiracion(token, expiresIn) {
    var payload = leerPayload(token);
    if (payload && typeof payload.exp === 'number' && payload.exp > 0) {
      return payload.exp * 1000;
    }
    var minutos = Number(expiresIn);
    if (isFinite(minutos) && minutos > 0) {
      return Date.now() + minutos * 60000;
    }
    return Date.now() + 60 * 60000;
  }

  /** ¿La sesión ya expiró? */
  function expirada(sesion) {
    return Boolean(sesion && typeof sesion.exp === 'number' && sesion.exp > 0 && sesion.exp <= Date.now());
  }

  /* ------------------------------------------------------------------ */
  /* Redirecciones                                                        */
  /* ------------------------------------------------------------------ */

  function redirigir(ruta) {
    window.location.href = ruta;
  }

  function redirigirLogin() {
    redirigir(Config.RUTAS.LOGIN);
  }

  /** Tras iniciar sesión: el admin va al dashboard y el cliente al catálogo. */
  function redirigirSegunRol() {
    var usuario = getUsuario();
    redirigir(usuario && usuario.role === 'admin' ? Config.RUTAS.INICIO_ADMIN : Config.RUTAS.INICIO_CLIENTE);
  }

  /* ------------------------------------------------------------------ */
  /* Contenido protegido                                                  */
  /* ------------------------------------------------------------------ */

  function destinoProtegido(opciones) {
    if (opciones && opciones.destino) {
      return opciones.destino;
    }
    return document.querySelector('[data-ludikard-protegido]') ||
      document.querySelector('main') ||
      document.body;
  }

  /** Oculta el contenido de la pantalla (para que no se vea antes de validar). */
  function ocultarContenido(opciones) {
    var destino = destinoProtegido(opciones);
    if (!destino) {
      return null;
    }
    destino.classList.add('hidden');
    destino.setAttribute('data-ludikard-oculto', '1');
    return destino;
  }

  /** Vuelve a mostrar el contenido que `ocultarContenido` ocultó. */
  function mostrarContenido() {
    var destino = document.querySelector('[data-ludikard-oculto]');
    if (!destino) {
      return null;
    }
    destino.classList.remove('hidden');
    destino.removeAttribute('data-ludikard-oculto');
    return destino;
  }

  /* ------------------------------------------------------------------ */
  /* Sesión (API pública)                                                 */
  /* ------------------------------------------------------------------ */

  /** Sesión vigente o `null` (si expiró, la borra). */
  function getSesion() {
    var sesion = leerSesionBruta();
    if (!sesion || !sesion.token) {
      return null;
    }
    if (expirada(sesion)) {
      limpiarSesion();
      return null;
    }
    return sesion;
  }

  /** Usuario de la sesión o `null`. */
  function getUsuario() {
    var sesion = getSesion();
    return sesion ? (sesion.usuario || null) : null;
  }

  /** ¿Hay sesión vigente? (si expiró, la limpia y devuelve `false`). */
  function estaAutenticado() {
    return getSesion() !== null;
  }

  function esAdmin() {
    var usuario = getUsuario();
    return Boolean(usuario && usuario.role === 'admin');
  }

  function esCliente() {
    var usuario = getUsuario();
    return Boolean(usuario && usuario.role === 'client');
  }

  /**
   * Inicia sesión y guarda token, usuario y expiración.
   * Un 401 (credenciales incorrectas) **no** cierra la sesión: lo devuelve
   * al llamador como `ApiError`.
   */
  async function login(email, password) {
    var datos = await Raiz.api.request('POST', '/usuarios/login', {
      body: {email: email, password: password},
      auth: false,
      manejar401: false
    });

    var usuario = (datos && datos.usuario) || {};
    var rol = usuario.role === 'admin' ? 'admin' : 'client';
    var sesion = {
      token: datos.access_token,
      token_type: datos.token_type || 'bearer',
      usuario: Object.assign({}, usuario, {role: rol}),
      exp: calcularExpiracion(datos.access_token, datos.expires_in),
      expiraEnMinutos: Number(datos.expires_in) || null
    };
    guardarSesion(sesion);
    return sesion;
  }

  /**
   * Registra un usuario. **Nunca** se manda `role`: el backend siempre crea
   * clientes (el rol se lo da el administrador).
   */
  async function registro(datos) {
    var cuerpo = Object.assign({}, datos || {});
    delete cuerpo.role;
    return Raiz.api.request('POST', '/usuarios/registro', {
      body: cuerpo,
      auth: false,
      manejar401: false
    });
  }

  /**
   * Cambia la contraseña del usuario autenticado (responde 204).
   * La clave actual incorrecta llega como 401 **sin** cerrar la sesión.
   */
  async function cambiarPassword(passwordActual, passwordNuevo) {
    return Raiz.api.request('POST', '/usuarios/perfil/password', {
      body: {password_actual: passwordActual, password_nuevo: passwordNuevo},
      manejar401: false
    });
  }

  /**
   * Actualiza los datos del usuario **guardados en la sesión** (por
   * ejemplo después de `PUT /usuarios/perfil`) y devuelve el usuario ya
   * actualizado. La cabecera de la pantalla se repinta con
   * `Ludikard.headerCliente.pintarUsuario()`.
   *
   * @param {object} datos campos a reemplazar (`first_name`, `email`…).
   * @returns {object|null} el usuario de la sesión o `null` si no hay sesión.
   */
  function actualizarUsuario(datos) {
    var sesion = getSesion();
    if (!sesion) {
      return null;
    }
    sesion.usuario = Object.assign({}, sesion.usuario || {}, datos || {});
    guardarSesion(sesion);
    window.dispatchEvent(new Event('ludikard:usuario'));
    return sesion.usuario;
  }

  /** Cierra la sesión. Por defecto redirige al login. */
  function logout(opciones) {
    var ajustes = opciones || {};
    limpiarSesion();
    if (ajustes.redirigir !== false) {
      redirigirLogin();
    }
    return true;
  }

  /* ------------------------------------------------------------------ */
  /* Guardas                                                             */
  /* ------------------------------------------------------------------ */

  /**
   * Guarda de pantalla de administración: sin sesión válida o con rol
   * incorrecto, va al login (un admin sin sesión también va a
   * `/client/html/login.html`).
   * @returns {boolean} `true` si la pantalla puede seguir cargando.
   */
  function requerirAdmin(opciones) {
    ocultarContenido(opciones);
    var sesion = getSesion();
    if (!sesion || !sesion.usuario || sesion.usuario.role !== 'admin') {
      redirigirLogin();
      return false;
    }
    mostrarContenido();
    return true;
  }

  /** Guarda de pantalla de cliente (misma regla de redirección que `requerirAdmin`). */
  function requerirCliente(opciones) {
    ocultarContenido(opciones);
    var sesion = getSesion();
    if (!sesion || !sesion.usuario || sesion.usuario.role !== 'client') {
      redirigirLogin();
      return false;
    }
    mostrarContenido();
    return true;
  }

  Raiz.auth = {
    login: login,
    registro: registro,
    cambiarPassword: cambiarPassword,
    actualizarUsuario: actualizarUsuario,
    logout: logout,
    getSesion: getSesion,
    getUsuario: getUsuario,
    estaAutenticado: estaAutenticado,
    esAdmin: esAdmin,
    esCliente: esCliente,
    requerirAdmin: requerirAdmin,
    requerirCliente: requerirCliente,
    ocultarContenido: ocultarContenido,
    mostrarContenido: mostrarContenido,
    redirigirLogin: redirigirLogin,
    redirigirSegunRol: redirigirSegunRol
  };
})();
