/* =====================================================================
   Ludikard · Capa común · header-admin.js
   ---------------------------------------------------------------------
   Cabecera compartida por las 11 pantallas de administración. Script
   clásico (no módulo ES) que publica:

       window.Ludikard.headerAdmin

   | método | qué hace |
   |--------|----------|
   | `iniciar()` | pinta el admin, marca la pantalla activa, carga los badges y enlaza «Cerrar Sesión» |
   | `pintarUsuario()` | vuelve a pintar el nombre y el correo (tras editar el perfil) |
   | `marcarMenuActivo()` | marca el enlace del menú que corresponde a la pantalla abierta |
   | `cargarBadges()` | contadores del menú, respaldados por la API (sin cifras quemadas) |
   | `refrescarBadges()` | alias de `cargarBadges()` (tras registrar un movimiento, por ejemplo) |
   | `comprobarApi()` | estado real de la API (`GET /health_router/health`) en los chips de estado |

   Los ids que usa (todos **opcionales**: cada pantalla trae solo los que
   necesita; las 11 pantallas de admin traen los cuatro de cabecera y las que
   pintan el chip de estado añaden los de la API):

   | id | qué pinta |
   |----|-----------|
   | `admin-nombre` | nombre del administrador de la sesión |
   | `admin-correo` | correo del administrador de la sesión |
   | `cerrar-sesion-admin` | cierra la sesión (no hay endpoint de logout) |
   | `badge-inventario-bajo-minimo` | productos por debajo del mínimo (`GET /inventario/bajo-minimo`) |
   | `admin-api-estado` / `admin-api-estado-cabecera` | estado real de la API |
   | `admin-api-detalle` | servicio que responde la API |
   | `admin-api-punto` / `admin-api-punto-cabecera` | punto de color del estado |

   Sin sesión, `pintarUsuario()` no borra el texto del diseño: la cabecera
   conserva el nombre que trae la pantalla.

   **Sin cifras quemadas.** El badge del inventario sale de
   `GET /inventario/bajo-minimo`: se cuentan los productos que la API
   devuelve. Si la llamada falla, el badge se oculta en lugar de mostrar
   un número inventado.

   **Sin estado inventado.** El chip de estado de la API se pinta con lo que
   contesta `GET /health_router/health`: si la API responde `status: "ok"` se
   muestra «API en línea» y el nombre del servicio; si falla, «API sin
   conexión». Nunca se muestra un motor, un host o una transacción ficticios.

   El menú lateral se marca solo: cada enlace apunta a la pantalla destino
   (`href="inventario.html"`) y el script lo compara con el archivo abierto.
   Las clases activas son las de `nav[data-active-classes]`, o sea las
   mismas que ya usa el diseño.

   Se carga después de `ui.js` y antes del JS de la pantalla:

       <script src="/shared/js/header-admin.js" defer></script>
   ===================================================================== */

(function () {
  'use strict';

  var Raiz = window.Ludikard || (window.Ludikard = {});

  var IDS = {
    nombre: 'admin-nombre',
    correo: 'admin-correo',
    cerrarSesion: 'cerrar-sesion-admin',
    badgeBajoMinimo: 'badge-inventario-bajo-minimo',
    apiEstado: 'admin-api-estado',
    apiEstadoCabecera: 'admin-api-estado-cabecera',
    apiDetalle: 'admin-api-detalle',
    apiPunto: 'admin-api-punto',
    apiPuntoCabecera: 'admin-api-punto-cabecera'
  };

  /* Clases del menú lateral (las mismas del diseño de admin). */
  var CLASES_ACTIVAS = ['bg-tertiary-container', 'text-on-tertiary-container', 'font-bold', 'shadow-sm'];
  var CLASES_INACTIVAS = ['text-outline-variant', 'hover:bg-on-surface/10', 'hover:text-inverse-on-surface'];

  /* Contadores del menú: cada uno se calcula con la API. */
  var generacionBadges = 0;
  var BADGES = [
    {
      id: IDS.badgeBajoMinimo,
      ruta: '/inventario/bajo-minimo',
      contar: function (lista) {
        return Array.isArray(lista) ? new Set(lista.map(function (fila) { return fila.product_id; })).size : 0;
      }
    }
  ];

  function elemento(id) {
    return document.getElementById(id);
  }

  function texto(destino, valor) {
    if (destino) {
      destino.textContent = valor === null || valor === undefined ? '' : String(valor);
    }
  }

  /* ------------------------------------------------------------------ */
  /* Usuario                                                             */
  /* ------------------------------------------------------------------ */

  /**
   * Pinta el nombre y el correo del administrador de la sesión.
   * Sin sesión no se borra lo que ya trae la pantalla: se deja el texto del
   * diseño para que la cabecera no quede vacía.
   */
  function pintarUsuario() {
    var usuario = Raiz.auth ? Raiz.auth.getUsuario() : null;
    if (!usuario) {
      return;
    }
    var nombre = [usuario.first_name, usuario.last_name].filter(Boolean).join(' ') ||
      usuario.email || 'Administrador';
    texto(elemento(IDS.nombre), nombre);
    texto(elemento(IDS.correo), usuario.email || '');
  }

  /* ------------------------------------------------------------------ */
  /* Menú lateral                                                        */
  /* ------------------------------------------------------------------ */

  /** Slug de la pantalla abierta (`productos.html` → `productos`). */
  function pantallaActual() {
    var camino = window.location.pathname || '';
    var archivo = camino.substring(camino.lastIndexOf('/') + 1);
    return archivo.replace(/\.html?$/i, '');
  }

  function normalizarAcciones(contenedor) {
    var equivalencias = {
      edit_square: 'edit', drive_file_rename_outline: 'edit',
      delete_forever: 'delete', delete_outline: 'delete',
      add_circle: 'add', add_box: 'add', person_add: 'add',
      file_download: 'download', download_for_offline: 'download'
    };
    var acciones = new Set(['edit', 'delete', 'add', 'download', 'visibility', 'search', 'toggle_on', 'toggle_off']);
    contenedor.querySelectorAll('button .material-symbols-outlined, a .material-symbols-outlined').forEach(function (icono) {
      var original = icono.textContent.trim();
      var clave = equivalencias[original] || original;
      if (!acciones.has(clave)) return;
      if (clave !== original) icono.textContent = clave;
      icono.setAttribute('aria-hidden', 'true');
      icono.closest('button, a').classList.add('admin-action');
    });
  }

  function quitarRotulosTecnicos(contenedor) {
    contenedor.querySelectorAll('span:not([id]), p:not([id])').forEach(function (nodo) {
      if (nodo.children.length || nodo.closest('button, a, label')) return;
      var texto = nodo.textContent.trim();
      if (/^(?:RDBMS CONTROL CENTER|SQL BACKOFFICE|TRIGGER LOGS|sp_[\w]+|(?:GET|POST|PUT) \/[\w{}?=&/.-]+(?: \(offset\/limit\))?)$/i.test(texto)) {
        nodo.remove();
      }
    });
  }

  function prepararPanel() {
    var iconos = {
      dashboard: 'dashboard', productos: 'inventory_2', marcas: 'branding_watermark',
      categorias: 'category', clientes: 'group', pedidos: 'receipt_long',
      inventario: 'warehouse', 'promociones-y-cupones': 'sell', resenas: 'reviews',
      auditoria: 'history', reportes: 'analytics'
    };
    var lateral = document.querySelector('.admin-shell > aside');
    var cabecera = document.querySelector('.admin-frame > header');
    if (!lateral || !cabecera || lateral.id) return;
    lateral.id = 'admin-menu';
    quitarRotulosTecnicos(lateral);
    var contenido = document.querySelector('main');
    if (contenido) {
      quitarRotulosTecnicos(contenido);
      normalizarAcciones(contenido);
      new MutationObserver(function (cambios) {
        cambios.forEach(function (cambio) {
          cambio.addedNodes.forEach(function (nodo) {
            if (nodo.nodeType === Node.ELEMENT_NODE) normalizarAcciones(nodo);
          });
        });
      }).observe(contenido, {childList: true, subtree: true});
    }
    lateral.querySelectorAll('nav a[href]').forEach(function (enlace) {
      var nombre = enlace.getAttribute('href').replace(/\.html$/, '');
      if (!iconos[nombre]) return;
      enlace.classList.add('admin-nav-link');
      var icono = enlace.querySelector('.material-symbols-outlined');
      if (!icono) {
        icono = document.createElement('span');
        icono.className = 'material-symbols-outlined';
        enlace.prepend(icono);
      }
      icono.setAttribute('aria-hidden', 'true');
      icono.textContent = iconos[nombre];
    });
    var boton = document.createElement('button');
    boton.type = 'button';
    boton.className = 'admin-menu-toggle material-symbols-outlined';
    boton.textContent = 'menu';
    boton.setAttribute('aria-label', 'Menú de administración');
    boton.setAttribute('aria-controls', lateral.id);
    boton.setAttribute('aria-expanded', 'false');
    boton.addEventListener('click', function () {
      boton.setAttribute('aria-expanded', String(lateral.classList.toggle('admin-menu-open')));
    });
    cabecera.prepend(boton);
    document.querySelectorAll('main table').forEach(function (tabla) {
      tabla.parentElement.classList.add('admin-table-scroll');
    });
    var titulo = document.querySelector('main h1');
    var grupo = titulo && titulo.parentElement.parentElement;
    if (grupo && grupo.classList.contains('justify-between')) grupo.classList.add('admin-page-heading');
  }

  /**
   * Marca el enlace del menú que corresponde a la pantalla abierta.
   * Se compara por el `href` del enlace (el archivo destino) y no por
   * `data-path`: cada pantalla nombra ese dato de forma distinta (algunas
   * usan el slug, otras el nombre largo de la sección). Los enlaces que no
   * son de admin (por ejemplo «Ir a la Tienda Client») nunca coinciden.
   */
  function marcarMenuActivo() {
    var actual = pantallaActual();
    var enlaces = document.querySelectorAll('nav a[href]');
    Array.prototype.forEach.call(enlaces, function (enlace) {
      var href = enlace.getAttribute('href') || '';
      var destino = href.substring(href.lastIndexOf('/') + 1).replace(/\.html?$/i, '');
      var esActivo = destino === actual;
      enlace.classList.remove.apply(enlace.classList, esActivo ? CLASES_INACTIVAS : CLASES_ACTIVAS);
      enlace.classList.add.apply(enlace.classList, esActivo ? CLASES_ACTIVAS : CLASES_INACTIVAS);
      if (esActivo) {
        enlace.setAttribute('aria-current', 'page');
      } else {
        enlace.removeAttribute('aria-current');
      }
    });
    return actual;
  }

  /* ------------------------------------------------------------------ */
  /* Badges                                                              */
  /* ------------------------------------------------------------------ */

  /** Muestra (u oculta) el contador de un badge. */
  function pintarBadge(badge, total) {
    var destino = elemento(badge.id);
    if (!destino) {
      return;
    }
    if (!total) {
      destino.textContent = '';
      destino.classList.add('hidden');
      return;
    }
    destino.textContent = String(total);
    destino.classList.remove('hidden');
  }

  /**
   * Carga los contadores del menú. Cada badge trae su número de la API:
   * si la llamada falla, el contador se oculta (no se inventa una cifra).
   */
  function cargarBadges() {
    if (!Raiz.auth || !Raiz.auth.esAdmin()) {
      return Promise.resolve([]);
    }
    var consulta = ++generacionBadges;
    var peticiones = BADGES.map(function (badge) {
      return Raiz.api.request('GET', badge.ruta)
        .then(function (datos) {
          var total = badge.contar(datos);
          if (consulta === generacionBadges) pintarBadge(badge, total);
          return total;
        })
        .catch(function () {
          if (consulta === generacionBadges) pintarBadge(badge, 0);
          return null;
        });
    });
    return Promise.all(peticiones);
  }

  /* ------------------------------------------------------------------ */
  /* Estado de la API                                                    */
  /* ------------------------------------------------------------------ */

  /**
   * Pinta el estado real de la API en los chips que trae la pantalla.
   * No se simula: sale de `GET /health_router/health`.
   */
  function pintarEstadoApi(estado, detalle, hayError) {
    texto(elemento(IDS.apiEstado), estado);
    texto(elemento(IDS.apiEstadoCabecera), estado);
    texto(elemento(IDS.apiDetalle), detalle);
    [elemento(IDS.apiPunto), elemento(IDS.apiPuntoCabecera)].forEach(function (punto) {
      if (!punto) {
        return;
      }
      punto.classList.toggle('bg-tertiary-fixed', !hayError);
      punto.classList.toggle('bg-error', hayError);
    });
  }

  /** Consulta la salud de la API y refleja el resultado en la pantalla. */
  function comprobarApi() {
    if (!Raiz.api) {
      return Promise.resolve(false);
    }
    return Raiz.api.request('GET', '/health_router/health', {auth: false})
      .then(function (datos) {
        if (datos && datos.status === 'ok') {
          pintarEstadoApi('API en línea', datos.service || 'ludikard-backend', false);
          return true;
        }
        pintarEstadoApi('API no disponible', 'Respuesta sin estado válido', true);
        return false;
      })
      .catch(function () {
        pintarEstadoApi('API sin conexión', 'Sin respuesta del backend', true);
        return false;
      });
  }

  /* ------------------------------------------------------------------ */
  /* Arranque                                                            */
  /* ------------------------------------------------------------------ */

  function iniciar() {
    prepararPanel();
    pintarUsuario();
    marcarMenuActivo();

    var cerrar = elemento(IDS.cerrarSesion);
    if (cerrar && !cerrar.__ludikardHeader) {
      cerrar.__ludikardHeader = true;
      cerrar.addEventListener('click', function (evento) {
        evento.preventDefault();
        Raiz.auth.logout();
      });
    }

    cargarBadges();
    comprobarApi();
  }

  Raiz.headerAdmin = {
    iniciar: iniciar,
    pintarUsuario: pintarUsuario,
    marcarMenuActivo: marcarMenuActivo,
    cargarBadges: cargarBadges,
    refrescarBadges: cargarBadges,
    comprobarApi: comprobarApi
  };

  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) cargarBadges();
  });

  // Los scripts se cargan con `defer`: el DOM ya está listo aquí.
  iniciar();
})();
