/* =====================================================================
   Ludikard · Capa común · api.js
   ---------------------------------------------------------------------
   Cliente HTTP de la API. Script clásico (no módulo ES) que publica:

       window.Ludikard.api
       window.Ludikard.ApiError

   Uso típico:

       const datos = await Ludikard.api.request('GET', '/productos', {
         query: {categoria_id: 3, offset: 0, limit: 51}
       });

   Opciones de `request(metodo, ruta, opciones)`:

   | opción       | tipo    | qué hace |
   |--------------|---------|----------|
   | `query`      | objeto  | parámetros de consulta; se descartan los `undefined`/`null` |
   | `body`       | objeto  | cuerpo JSON (se manda `Content-Type: application/json`) |
   | `auth`       | boolean | `false` = no mandar la cabecera `Authorization` (por defecto `true`) |
   | `manejar401` | boolean | `false` = un 401 no cierra la sesión ni redirige (por defecto `true`) |
   | `descargar(ruta, nombreArchivo, opciones)` | descarga un binario mandando `Authorization`; acepta `query` |

   **Token.** Se manda `Authorization: Bearer <token>` en **toda** petición
   que tenga sesión vigente. No hay lista de rutas "públicas": el backend
   ignora la cabecera en las rutas públicas y, si la ruta exige token, la
   cabecera es justo lo que hace falta. La única excepción es explícita:
   `auth: false`, que usan `POST /usuarios/login` y `POST /usuarios/registro`.
   (`manejar401: false` es otra cosa: no cierra la sesión ni redirige cuando
   la API responde 401.)

   Formato normalizado del error (`ApiError`):

   | propiedad | tipo | qué es |
   |-----------|------|--------|
   | `status`  | number | código HTTP (0 si falló la red) |
   | `code`    | string | `code` del backend o el derivado del status |
   | `mensaje` | string | mensaje legible para mostrar |
   | `detalle` | object | cuerpo crudo que devolvió el backend |
   | `errores` | array  | `[{campo, mensaje, tipo}]` (vacío si no es 422) |
   | `campos`  | object | mapa `campo → mensaje` de los campos inválidos (422) |
   ===================================================================== */

(function () {
  'use strict';

  var Raiz = window.Ludikard || (window.Ludikard = {});
  var Config = Raiz.config;

  /** Error normalizado de la API. */
  class ApiError extends Error {
    constructor(mensaje, opciones) {
      var detalle = (opciones && opciones.detalle) || null;
      super(mensaje);
      this.name = 'ApiError';
      this.mensaje = mensaje;
      this.status = (opciones && opciones.status) || 0;
      this.code = (opciones && opciones.code) || 'error';
      this.detalle = detalle;
      this.errores = (opciones && opciones.errores) || [];
      this.campos = (opciones && opciones.campos) || {};
      this.esValidacion = this.status === 422;
    }
  }

  /** Mensajes de reserva cuando el backend no manda un `detail` legible. */
  var MENSAJES_POR_ESTADO = {
    0: 'No se pudo conectar con el servidor. Revisa que la API esté levantada.',
    400: 'La solicitud no es válida.',
    401: 'La sesión expiró o las credenciales no son correctas.',
    403: 'No tienes permisos para hacer esta operación.',
    404: 'El recurso solicitado no existe.',
    409: 'La operación entra en conflicto con el estado actual de los datos.',
    422: 'Los datos enviados no son válidos.',
    500: 'Ocurrió un error inesperado en el servidor.'
  };

  var CODIGOS_POR_ESTADO = {
    400: 'error',
    401: 'credenciales_invalidas',
    403: 'permisos_insuficientes',
    404: 'no_encontrado',
    409: 'conflicto',
    422: 'validacion',
    500: 'error_interno'
  };

  /* ------------------------------------------------------------------ */
  /* Utilidades de URL                                                   */
  /* ------------------------------------------------------------------ */

  /**
   * Arma la URL final de una ruta.
   * - `http://…` se usa tal cual;
   * - `/api/v1/…` y las rutas sueltas (`/`, `/health_router/health`) van
   *   contra la raíz del servidor;
   * - todo lo demás es relativo a `API_BASE`.
   */
  function construirUrl(ruta) {
    var camino = typeof ruta === 'string' ? ruta : '/';
    if (/^https?:\/\//i.test(camino)) {
      return camino;
    }
    if (camino.indexOf('/api/v1') === 0) {
      return Config.API_RAIZ + camino;
    }
    if (camino === '/' || camino.indexOf('/health_router') === 0) {
      return Config.API_RAIZ + camino;
    }
    return Config.API_BASE + (camino.charAt(0) === '/' ? camino : '/' + camino);
  }

  /** Arma el query string descartando `undefined` y `null`. */
  function construirQuery(query) {
    if (!query || typeof query !== 'object') {
      return '';
    }
    var partes = [];
    Object.keys(query).forEach(function (clave) {
      var valor = query[clave];
      if (valor === undefined || valor === null || valor === '') {
        return;
      }
      if (Array.isArray(valor)) {
        valor.forEach(function (elemento) {
          if (elemento !== undefined && elemento !== null) {
            partes.push(encodeURIComponent(clave) + '=' + encodeURIComponent(elemento));
          }
        });
        return;
      }
      partes.push(encodeURIComponent(clave) + '=' + encodeURIComponent(valor));
    });
    return partes.length ? '?' + partes.join('&') : '';
  }

  /* ------------------------------------------------------------------ */
  /* Sesión (lectura; quien escribe es `auth.js`)                       */
  /* ------------------------------------------------------------------ */

  /** Lee la sesión guardada, sin limpiarla. */
  function leerSesion() {
    try {
      var texto = window.localStorage.getItem(Config.STORAGE_KEY);
      if (!texto) {
        return null;
      }
      return JSON.parse(texto);
    } catch (error) {
      return null;
    }
  }

  /** Token vigente (o `null` si no hay sesión o ya expiró). */
  function tokenVigente() {
    var sesion = leerSesion();
    if (!sesion || !sesion.token) {
      return null;
    }
    if (typeof sesion.exp === 'number' && sesion.exp > 0 && sesion.exp <= Date.now()) {
      return null;
    }
    return sesion.token;
  }

  /* ------------------------------------------------------------------ */
  /* Normalización de errores                                            */
  /* ------------------------------------------------------------------ */

  /** Convierte la lista de errores del backend en `[{campo, mensaje, tipo}]`. */
  function normalizarErrores(cuerpo) {
    var lista = [];
    if (!cuerpo || typeof cuerpo !== 'object') {
      return lista;
    }

    var fuente = Array.isArray(cuerpo.errors) ? cuerpo.errors : null;
    if (!fuente && Array.isArray(cuerpo.detail)) {
      // Formato por defecto de FastAPI: `detail: [{loc, msg, type}]`.
      fuente = cuerpo.detail;
    }
    if (!fuente) {
      return lista;
    }

    fuente.forEach(function (error) {
      if (!error || typeof error !== 'object') {
        return;
      }
      var campo = error.campo;
      if (typeof campo !== 'string') {
        campo = Array.isArray(error.loc) ? error.loc.join('.') : (error.loc || 'body');
      }
      var mensaje = error.mensaje || error.msg || 'Valor inválido.';
      var tipo = error.tipo || error.type || '';
      lista.push({campo: campo, mensaje: mensaje, tipo: tipo});
    });
    return lista;
  }

  /** Arma el `ApiError` a partir del status y del cuerpo del backend. */
  function normalizarError(status, cuerpo) {
    var detalle = cuerpo && typeof cuerpo === 'object' ? cuerpo : (cuerpo || null);
    var codigo = null;
    var mensaje = null;

    if (cuerpo && typeof cuerpo === 'object') {
      codigo = cuerpo.code || null;
      if (typeof cuerpo.detail === 'string') {
        mensaje = cuerpo.detail;
      } else if (Array.isArray(cuerpo.detail)) {
        mensaje = normalizarErrores(cuerpo)
          .map(function (error) { return error.mensaje; })
          .join(' ');
      } else if (typeof cuerpo.message === 'string') {
        mensaje = cuerpo.message;
      }
    } else if (typeof cuerpo === 'string' && cuerpo.trim()) {
      mensaje = cuerpo.trim();
    }

    var errores = normalizarErrores(cuerpo);
    var campos = {};
    errores.forEach(function (error) {
      campos[error.campo] = error.mensaje;
    });

    return new ApiError(
      mensaje || MENSAJES_POR_ESTADO[status] || 'Ocurrió un error inesperado.',
      {
        status: status,
        code: codigo || CODIGOS_POR_ESTADO[status] || 'error',
        detalle: detalle,
        errores: errores,
        campos: campos
      }
    );
  }

  /** Lee el cuerpo de la respuesta: JSON si se puede, `null` si está vacío (204). */
  async function leerCuerpo(respuesta) {
    if (respuesta.status === 204) {
      return null;
    }
    var texto = '';
    try {
      texto = await respuesta.text();
    } catch (error) {
      return null;
    }
    if (!texto) {
      return null;
    }
    try {
      return JSON.parse(texto);
    } catch (error) {
      return texto;
    }
  }

  /* ------------------------------------------------------------------ */
  /* Petición                                                            */
  /* ------------------------------------------------------------------ */

  /**
   * Hace una petición a la API.
   * @param {string} metodo  `GET`, `POST`, `PUT`, `DELETE`…
   * @param {string} ruta     relativa a `API_BASE` (o URL absoluta).
   * @param {object} [opciones] `{query, body, auth, manejar401}`.
   * @returns {Promise<any>} el cuerpo de la respuesta (`null` en 204).
   * @throws {ApiError} siempre que la respuesta no sea 2xx o falle la red.
   */
  async function request(metodo, ruta, opciones) {
    var ajustes = opciones || {};
    var query = ajustes.query || null;
    var body = ajustes.body;
    var usarAuth = ajustes.auth !== false;
    var manejar401 = ajustes.manejar401 !== false;

    var url = construirUrl(ruta) + construirQuery(query);

    var cabeceras = {Accept: 'application/json'};
    // Token: se manda **siempre** que haya sesión vigente. La única
    // excepción es `auth: false` (lo usan el login y el registro).
    var token = usarAuth ? tokenVigente() : null;
    if (token) {
      cabeceras.Authorization = 'Bearer ' + token;
    }

    var cuerpo = undefined;
    if (body !== undefined && body !== null) {
      cabeceras['Content-Type'] = 'application/json';
      cuerpo = JSON.stringify(body);
    }

    var respuesta;
    var datos;
    var signal = ajustes.timeoutMs ? AbortSignal.timeout(ajustes.timeoutMs) : undefined;
    try {
      respuesta = await fetch(url, {
        method: String(metodo || 'GET').toUpperCase(),
        headers: cabeceras,
        body: cuerpo,
        mode: 'cors',
        signal: signal
      });
      datos = await leerCuerpo(respuesta);
      if (signal) {
        signal.throwIfAborted();
      }
    } catch (error) {
      if (signal && signal.aborted) {
        throw new ApiError('La API tardó demasiado en responder.', {status: 0, code: 'tiempo_agotado'});
      }
      throw new ApiError(MENSAJES_POR_ESTADO[0], {
        status: 0,
        code: 'error_red',
        detalle: {mensaje: String(error && error.message ? error.message : error)}
      });
    }

    if (!respuesta.ok) {
      // 401: solo se cierra la sesión si la petición **era** autenticada
      // (se mandó el token) y el llamador no pidió manejarlo a mano.
      if (respuesta.status === 403 && datos && datos.code === 'ACCOUNT_SUSPENDED') {
        cerrarSesionSuspendida(token);
      } else if (respuesta.status === 401 && manejar401 && token) {
        cerrarSesion();
        window.location.href = Config.RUTAS.LOGIN;
      }
      throw normalizarError(respuesta.status, datos);
    }

    return datos;
  }

  /**
   * Descarga un archivo binario (por ejemplo el PDF de un pedido) mandando
   * la cabecera `Authorization`: como el PDF exige token, no sirve como
   * enlace directo (`<a href>` no lleva la cabecera).
   *
   * @param {string} ruta           relativa a `API_BASE` (o URL absoluta).
   * @param {string} [nombreArchivo] nombre con el que se guarda.
   * @param {object} [opciones]      `{query}` con parámetros de descarga.
   * @returns {Promise<boolean>} `true` cuando se disparó la descarga.
   * @throws {ApiError} si la API responde un error o si falla la red.
   */
  async function descargar(ruta, nombreArchivo, opciones) {
    var ajustes = opciones || {};
    var url = construirUrl(ruta) + construirQuery(ajustes.query);
    var cabeceras = {Accept: 'application/pdf, application/octet-stream, */*'};
    var token = tokenVigente();
    if (token) {
      cabeceras.Authorization = 'Bearer ' + token;
    }

    var respuesta;
    try {
      respuesta = await fetch(url, {
        method: 'GET',
        headers: cabeceras,
        mode: 'cors'
      });
    } catch (error) {
      throw new ApiError(MENSAJES_POR_ESTADO[0], {
        status: 0,
        code: 'error_red',
        detalle: {mensaje: String(error && error.message ? error.message : error)}
      });
    }

    if (!respuesta.ok) {
      var datos = await leerCuerpo(respuesta);
      if (respuesta.status === 403 && datos && datos.code === 'ACCOUNT_SUSPENDED') {
        cerrarSesionSuspendida(token);
      } else if (respuesta.status === 401 && token) {
        cerrarSesion();
        window.location.href = Config.RUTAS.LOGIN;
      }
      throw normalizarError(respuesta.status, datos);
    }

    var blob = await respuesta.blob();
    var urlArchivo = URL.createObjectURL(blob);
    var enlace = document.createElement('a');
    enlace.href = urlArchivo;
    enlace.download = nombreArchivo || 'documento.pdf';
    enlace.style.display = 'none';
    document.body.appendChild(enlace);
    enlace.click();
    document.body.removeChild(enlace);
    window.setTimeout(function () {
      URL.revokeObjectURL(urlArchivo);
    }, 2000);
    return true;
  }

  function cerrarSesionSuspendida(token) {
    if (token && token === tokenVigente()) {
      cerrarSesion();
      window.location.replace(Config.RUTAS.LOGIN + '?aviso=cuenta-suspendida');
    }
  }

  /** Borra la sesión guardada (lo usa también `auth.logout`). */
  function cerrarSesion() {
    try {
      window.localStorage.removeItem(Config.STORAGE_KEY);
    } catch (error) {
      /* almacenamiento no disponible: la sesión expira igual por estado */
    }
  }

  Raiz.api = {
    request: request,
    get: function (ruta, opciones) { return request('GET', ruta, opciones); },
    post: function (ruta, body, opciones) {
      var ajustes = Object.assign({}, opciones || {}, {body: body});
      return request('POST', ruta, ajustes);
    },
    put: function (ruta, body, opciones) {
      var ajustes = Object.assign({}, opciones || {}, {body: body});
      return request('PUT', ruta, ajustes);
    },
    delete: function (ruta, opciones) { return request('DELETE', ruta, opciones); },
    descargar: descargar,
    construirUrl: construirUrl,
    construirQuery: construirQuery,
    ApiError: ApiError
  };

  // Atajo para `catch (e) { if (e instanceof Ludikard.ApiError) ... }`.
  Raiz.ApiError = ApiError;
})();
