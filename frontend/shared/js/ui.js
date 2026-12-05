/* =====================================================================
   Ludikard · Capa común · ui.js
   ---------------------------------------------------------------------
   Estados de carga/vacío/error, toasts y pintado de errores de
   validación. Script clásico (no módulo ES) que publica:

       window.Ludikard.ui

   | función | qué hace |
   |---------|----------|
   | `cargando(contenedor, opciones)` | estado de carga (skeleton con pulso) |
   | `vacio(contenedor, opciones)` | estado "no hay nada que mostrar" |
   | `error(contenedor, opciones)` | estado de error (con botón de reintento) |
   | `toast(mensaje, tipo)` | toast de `exito`, `error` o `info` |
   | `exito(mensaje)` / `fallo(mensaje)` | atajos de `toast` |
    | `escapar(texto)` | escapa `& < > " '` para insertar texto en `innerHTML` |
   | `pintarErroresValidacion(error, campos)` | marca los inputs inválidos de un 422 |
   | `limpiarErroresValidacion(campos)` | quita las marcas de error |
   | `imagenRespaldo(img, opciones)` | cambia una imagen que falló por un marcador |

   `contenedor` puede ser un elemento o un selector/id (por ejemplo
   `'#lista-productos'` o `'lista-productos'`).

   Las clases de Tailwind son las **mismas que ya usa el proyecto**
   (`surface-container-*`, `on-surface-variant`, `error-container`,
   `outline-variant`, `material-symbols-outlined`, `animate-pulse`…), así
   que no hay que tocar la configuración de Tailwind de ninguna pantalla.
   ===================================================================== */

(function () {
  'use strict';

  var Raiz = window.Ludikard || (window.Ludikard = {});

  var CLASES_ENTRADA_INVALIDA = ['border-error', 'ring-2', 'ring-error/40'];
  var CLASES_MENSAJE_ERROR = ['text-body-sm', 'text-error', 'mt-1'];

  /* ------------------------------------------------------------------ */
  /* Utilidades                                                           */
  /* ------------------------------------------------------------------ */

  /** Acepta elemento, id o selector y devuelve el elemento. */
  function resolverContenedor(contenedor) {
    if (!contenedor) {
      return null;
    }
    if (typeof contenedor !== 'string') {
      return contenedor;
    }
    if (contenedor.charAt(0) === '#' || contenedor.charAt(0) === '.' || contenedor.indexOf(' ') !== -1) {
      return document.querySelector(contenedor);
    }
    return document.getElementById(contenedor) || document.querySelector(contenedor);
  }

  function escapar(texto) {
    var ampersand = String.fromCharCode(38);
    return String(texto === null || texto === undefined ? '' : texto)
      .replace(/&/g, ampersand + 'amp;')
      .replace(/</g, ampersand + 'lt;')
      .replace(/>/g, ampersand + 'gt;')
      .replace(/"/g, ampersand + 'quot;')
      .replace(/'/g, ampersand + '#39;');
  }

  /* ------------------------------------------------------------------ */
  /* Estados de la lista                                                  */
  /* ------------------------------------------------------------------ */

  /** Estado de carga. */
  function cargando(contenedor, opciones) {
    var destino = resolverContenedor(contenedor);
    if (!destino) {
      return null;
    }
    var ajustes = opciones || {};
    var mensaje = ajustes.mensaje || 'Cargando…';
    destino.innerHTML =
      '<div class="flex flex-col items-center justify-center gap-space-sm py-space-lg text-on-surface-variant font-body-md text-body-md" data-ludikard-estado="cargando">' +
      '<span class="w-2 h-2 rounded-full bg-primary animate-pulse"></span>' +
      '<span>' + escapar(mensaje) + '</span>' +
      '</div>';
    return destino;
  }

  /** Estado vacío ("no hay datos"). */
  function vacio(contenedor, opciones) {
    var destino = resolverContenedor(contenedor);
    if (!destino) {
      return null;
    }
    var ajustes = opciones || {};
    var mensaje = ajustes.mensaje || 'No hay información para mostrar';
    var detalle = ajustes.detalle || '';
    var icono = ajustes.icono || 'inbox';
    destino.innerHTML =
      '<div class="flex flex-col items-center justify-center gap-space-sm py-space-lg text-center" data-ludikard-estado="vacio">' +
      '<span class="material-symbols-outlined text-[28px] text-outline">' + escapar(icono) + '</span>' +
      '<p class="font-title-sm text-title-sm text-on-surface">' + escapar(mensaje) + '</p>' +
      (detalle ? '<p class="font-body-sm text-body-sm text-on-surface-variant">' + escapar(detalle) + '</p>' : '') +
      '</div>';
    return destino;
  }

  /**
   * Estado de error.
   * @param {Element|string} contenedor
   * @param {object} [opciones] `{mensaje, detalle, reintentar, icono}`.
   *   `reintentar` es una función que se dispara al pulsar el botón.
   */
  function error(contenedor, opciones) {
    var destino = resolverContenedor(contenedor);
    if (!destino) {
      return null;
    }
    var ajustes = opciones || {};
    var mensaje = ajustes.mensaje || 'No se pudo cargar la información';
    var detalle = ajustes.detalle || '';
    var icono = ajustes.icono || 'error';
    var boton = ajustes.reintentar
      ? '<button type="button" data-ludikard-reintentar class="px-space-md py-2 rounded-lg bg-surface-container text-on-surface font-title-sm text-title-sm hover:bg-surface-container-high transition-all">Reintentar</button>'
      : '';

    destino.innerHTML =
      '<div class="flex flex-col items-center justify-center gap-space-sm py-space-lg text-center" data-ludikard-estado="error">' +
      '<span class="material-symbols-outlined text-[28px] text-error">' + escapar(icono) + '</span>' +
      '<p class="font-title-sm text-title-sm text-on-surface">' + escapar(mensaje) + '</p>' +
      (detalle ? '<p class="font-body-sm text-body-sm text-on-surface-variant">' + escapar(detalle) + '</p>' : '') +
      boton +
      '</div>';

    if (ajustes.reintentar) {
      var botonReintentar = destino.querySelector('[data-ludikard-reintentar]');
      if (botonReintentar) {
        botonReintentar.addEventListener('click', function () {
          ajustes.reintentar();
        });
      }
    }
    return destino;
  }

  /* ------------------------------------------------------------------ */
  /* Toasts                                                              */
  /* ------------------------------------------------------------------ */

  var ESTILOS_TOAST = {
    exito: {icono: 'check_circle', borde: 'border-tertiary', texto: 'text-on-surface'},
    error: {icono: 'error', borde: 'border-error', texto: 'text-error'},
    info: {icono: 'info', borde: 'border-primary', texto: 'text-on-surface'}
  };

  function contenedorToast() {
    var elemento = document.getElementById('ludikard-toast');
    if (elemento) {
      return elemento;
    }
    elemento = document.createElement('div');
    elemento.id = 'ludikard-toast';
    elemento.setAttribute('role', 'status');
    elemento.className = 'fixed bottom-6 right-6 z-50 transform translate-y-20 opacity-0 transition-all duration-300 pointer-events-none flex items-center gap-space-sm bg-surface-container-lowest text-on-surface px-space-lg py-space-md rounded-xl shadow-xl border-l-4 border-tertiary';
    elemento.innerHTML =
      '<span class="material-symbols-outlined" data-ludikard-toast-icono>check_circle</span>' +
      '<span class="font-body-md text-body-md" data-ludikard-toast-texto></span>';
    document.body.appendChild(elemento);
    return elemento;
  }

  /**
   * Muestra un toast.
   * @param {string} mensaje
   * @param {string} [tipo='exito'] `exito`, `error` o `info`.
   */
  function toast(mensaje, tipo) {
    var estilo = ESTILOS_TOAST[tipo] || ESTILOS_TOAST.exito;
    var elemento = contenedorToast();
    var icono = elemento.querySelector('[data-ludikard-toast-icono]');
    var texto = elemento.querySelector('[data-ludikard-toast-texto]');

    if (icono) {
      icono.textContent = estilo.icono;
      icono.className = 'material-symbols-outlined ' + estilo.texto;
    }
    if (texto) {
      texto.textContent = mensaje === null || mensaje === undefined ? '' : String(mensaje);
      texto.className = 'font-body-md text-body-md ' + estilo.texto;
    }
    elemento.classList.remove('border-tertiary', 'border-error', 'border-primary');
    elemento.classList.add(estilo.borde);
    elemento.classList.remove('translate-y-20', 'opacity-0');
    elemento.classList.add('translate-y-0', 'opacity-100');

    window.clearTimeout(elemento.__ludikardTemporizador);
    elemento.__ludikardTemporizador = window.setTimeout(function () {
      elemento.classList.remove('translate-y-0', 'opacity-100');
      elemento.classList.add('translate-y-20', 'opacity-0');
    }, 3500);

    return elemento;
  }

  function exito(mensaje) {
    return toast(mensaje, 'exito');
  }

  function fallo(mensaje) {
    return toast(mensaje, 'error');
  }

  /* ------------------------------------------------------------------ */
  /* Errores de validación (422)                                          */
  /* ------------------------------------------------------------------ */

  /** Busca el input que corresponde a un campo del backend. */
  function resolverCampo(campo, campos) {
    if (!campos) {
      return null;
    }
    var candidatos = [campo];
    var partes = String(campo || '').split('.');
    if (partes.length > 1) {
      candidatos.push(partes[partes.length - 1]);
    }
    for (var i = 0; i < candidatos.length; i += 1) {
      if (Object.prototype.hasOwnProperty.call(campos, candidatos[i])) {
        return resolverContenedor(campos[candidatos[i]]);
      }
    }
    // Último recurso: una clave que termine con el nombre del campo.
    var ultimo = partes[partes.length - 1];
    var claves = Object.keys(campos);
    for (var j = 0; j < claves.length; j += 1) {
      if (claves[j] === ultimo || claves[j].split('.').pop() === ultimo) {
        return resolverContenedor(campos[claves[j]]);
      }
    }
    return null;
  }

  /** Crea (o reutiliza) el `<p>` de error debajo de un input. */
  function mensajeDeError(input) {
    if (input.__ludikardError) {
      return input.__ludikardError;
    }
    var mensaje = document.createElement('p');
    mensaje.className = CLASES_MENSAJE_ERROR.join(' ');
    mensaje.setAttribute('data-ludikard-error', '1');
    if (input.id) {
      mensaje.id = input.id + '-error';
      input.setAttribute('aria-describedby', mensaje.id);
    }
    input.parentNode.insertBefore(mensaje, input.nextSibling);
    input.__ludikardError = mensaje;
    return mensaje;
  }

  /**
   * Pinta los errores de validación de un 422 sobre los campos del
   * formulario.
   * @param {ApiError} errorError error devuelto por `Ludikard.api.request`.
   * @param {object} campos mapa `campo → selector|elemento`
   *   (por ejemplo `{email: '#login-email', 'body.password': '#login-password'}`).
   * @returns {number} cuántos campos se marcaron.
   */
  function pintarErroresValidacion(errorError, campos) {
    limpiarErroresValidacion(campos);
    if (!errorError) {
      return 0;
    }
    var errores = errorError.campos && Object.keys(errorError.campos).length
      ? errorError.campos
      : (errorError.errores || []).reduce(function (mapa, error) {
        mapa[error.campo] = error.mensaje;
        return mapa;
      }, {});

    var marcados = 0;
    Object.keys(errores).forEach(function (campo) {
      var input = resolverCampo(campo, campos);
      if (!input) {
        return;
      }
      input.classList.add.apply(input.classList, CLASES_ENTRADA_INVALIDA);
      input.setAttribute('aria-invalid', 'true');
      mensajeDeError(input).textContent = errores[campo];
      marcados += 1;
    });
    return marcados;
  }

  /** Quita las marcas de error de un 422. */
  function limpiarErroresValidacion(campos) {
    if (!campos) {
      return 0;
    }
    var limpiados = 0;
    Object.keys(campos).forEach(function (clave) {
      var input = resolverContenedor(campos[clave]);
      if (!input) {
        return;
      }
      input.classList.remove.apply(input.classList, CLASES_ENTRADA_INVALIDA);
      input.removeAttribute('aria-invalid');
      if (input.__ludikardError) {
        input.__ludikardError.remove();
        input.__ludikardError = null;
      }
      limpiados += 1;
    });
    return limpiados;
  }

  /* ------------------------------------------------------------------ */
  /* Respaldo de imágenes                                                */
  /* ------------------------------------------------------------------ */

  /**
   * Sustituye una imagen que no se pudo cargar por un marcador de
   * respaldo (con las clases del propio `<img>`, para no alterar el
   * diseño). No se inventan URLs: si la imagen falla, se marca.
   *
   * @param {Element|string} imagen elemento `<img>` (o selector).
   * @param {object} [opciones] `{icono, texto}`.
   * @returns {Element|null} el marcador insertado.
   */
  function imagenRespaldo(imagen, opciones) {
    var elemento = resolverContenedor(imagen);
    if (!elemento || !elemento.parentNode) {
      return null;
    }
    var ajustes = opciones || {};
    var icono = ajustes.icono || 'image_not_supported';

    var marcador = document.createElement('div');
    var clases = (elemento.className || '').split(/\s+/).filter(Boolean);
    var conservadas = clases.filter(function (clase) {
      return clase !== 'object-cover' && clase !== 'object-contain';
    });
    marcador.className = conservadas.join(' ') +
      ' flex items-center justify-center bg-surface-container-high text-outline';
    marcador.setAttribute('role', 'img');
    marcador.setAttribute('aria-label', ajustes.texto || 'Imagen no disponible');
    var iconoElemento = document.createElement('span');
    iconoElemento.className = 'material-symbols-outlined text-[24px]';
    iconoElemento.textContent = icono;
    marcador.appendChild(iconoElemento);

    elemento.parentNode.replaceChild(marcador, elemento);
    return marcador;
  }

  Raiz.ui = {
    escapar: escapar,
    cargando: cargando,
    vacio: vacio,
    error: error,
    toast: toast,
    exito: exito,
    fallo: fallo,
    imagenRespaldo: imagenRespaldo,
    pintarErroresValidacion: pintarErroresValidacion,
    limpiarErroresValidacion: limpiarErroresValidacion
  };
})();
