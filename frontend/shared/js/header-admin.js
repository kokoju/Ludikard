/* Navegación, sesión y salud de la API compartidas por las pantallas de administración. */

(function () {
  'use strict';

  var Raiz = window.Ludikard || (window.Ludikard = {});

  var MENU = `
<aside id="admin-menu" class="fixed left-0 top-0 h-full w-72 bg-inverse-surface text-inverse-on-surface z-50 flex flex-col justify-between shadow-[0_1px_8px_rgba(0,0,0,0.04)]">
    <div class="flex flex-col h-full overflow-y-auto">
      <div class="px-space-md py-space-md flex items-center gap-space-xs bg-inverse-surface">
        <div class="w-9 h-9 rounded-xl bg-tertiary-container flex items-center justify-center text-on-tertiary-container shadow-md"><span class="material-symbols-outlined text-[22px]">terminal</span></div>
        <div>
          <div class="flex items-center gap-space-xs"><span class="font-title-sm text-title-sm text-inverse-on-surface tracking-tight uppercase font-bold">LUDIKARD</span></div>
        </div>
      </div>
      <nav class="flex-1 px-space-sm py-space-xs flex flex-col gap-space-md" aria-label="Administración">
        <div class="flex flex-col gap-1">
          <span class="px-space-xs font-label-sm text-label-sm uppercase tracking-wider text-outline-variant font-bold">Principal</span>
          <a class="admin-nav-link rounded-lg transition-all font-body-md" href="dashboard.html"><span class="material-symbols-outlined" aria-hidden="true">dashboard</span><span>Dashboard</span></a>
          <a class="admin-nav-link rounded-lg transition-all font-body-md" href="productos.html"><span class="material-symbols-outlined" aria-hidden="true">inventory_2</span><span>Productos</span></a>
          <a class="admin-nav-link rounded-lg transition-all font-body-md" href="marcas.html"><span class="material-symbols-outlined" aria-hidden="true">branding_watermark</span><span>Marcas</span></a>
          <a class="admin-nav-link rounded-lg transition-all font-body-md" href="categorias.html"><span class="material-symbols-outlined" aria-hidden="true">category</span><span>Categorías y Mecánicas</span></a>
          <a class="admin-nav-link rounded-lg transition-all font-body-md" href="clientes.html"><span class="material-symbols-outlined" aria-hidden="true">group</span><span>Clientes</span></a>
        </div>
        <div class="flex flex-col gap-1">
          <span class="px-space-xs font-label-sm text-label-sm uppercase tracking-wider text-outline-variant font-bold">Operaciones</span>
          <a class="admin-nav-link rounded-lg transition-all font-body-md" href="pedidos.html"><span class="material-symbols-outlined" aria-hidden="true">receipt_long</span><span>Pedidos</span></a>
          <a class="admin-nav-link rounded-lg transition-all font-body-md" href="inventario.html"><span class="material-symbols-outlined" aria-hidden="true">warehouse</span><span>Inventario</span><span id="badge-inventario-bajo-minimo" class="admin-inventory-badge hidden bg-error text-on-error" title="Productos por debajo del stock mínimo"></span></a>
          <a class="admin-nav-link rounded-lg transition-all font-body-md" href="promociones-y-cupones.html"><span class="material-symbols-outlined" aria-hidden="true">sell</span><span>Promociones y Cupones</span></a>
          <a class="admin-nav-link rounded-lg transition-all font-body-md" href="resenas.html"><span class="material-symbols-outlined" aria-hidden="true">reviews</span><span>Reseñas</span></a>
        </div>
        <div class="flex flex-col gap-1">
          <span class="px-space-xs font-label-sm text-label-sm uppercase tracking-wider text-outline-variant font-bold">Auditoría y Analítica</span>
          <a class="admin-nav-link rounded-lg transition-all font-body-md" href="auditoria.html"><span class="material-symbols-outlined" aria-hidden="true">history</span><span>Auditoría</span></a>
          <a class="admin-nav-link rounded-lg transition-all font-body-md" href="reportes.html"><span class="material-symbols-outlined" aria-hidden="true">analytics</span><span>Reportes (5 Informes)</span></a>
        </div>
      </nav>
    </div>
    <div class="p-space-sm bg-inverse-surface/80 flex items-center justify-between text-outline-variant text-[11px] font-code-sql"><span>Ludikard Admin</span></div>
  </aside>
  `;

  var CABECERA = `
    <header class="fixed top-0 left-72 right-0 h-16 bg-surface-container-lowest/90 backdrop-blur-xl shadow-[0_1px_8px_rgba(0,0,0,0.04)] z-40 flex items-center justify-between px-gutter">
      <div class="flex items-center gap-space-md">
        <div class="admin-role-label flex items-center gap-2 px-space-xs py-1 rounded-full bg-tertiary-container/15 text-tertiary"><span class="font-label-md text-label-md tracking-wider uppercase font-bold">ADMINISTRADOR</span></div>
        <div id="admin-api-indicador" class="admin-api-indicador font-code-sql text-on-surface-variant bg-surface-container-low px-space-xs py-1 rounded" data-estado="verificando" role="status">
          <span class="admin-api-punto" aria-hidden="true"></span><span id="admin-api-estado">Comprobando API…</span>
        </div>
      </div>
      <div class="flex items-center gap-space-md">
        <a class="flex items-center gap-1 font-body-sm text-body-sm font-semibold text-primary hover:text-on-surface-variant transition-colors" data-path="tienda-cliente" href="/client/html/catalogo.html"><span>Ver tienda</span></a>
        <div class="h-5 w-px bg-outline-variant/30"></div>
        <div class="flex items-center gap-space-xs">
          <div class="w-8 h-8 rounded-full bg-primary flex items-center justify-center shrink-0"><span class="material-symbols-outlined text-on-primary text-[18px]">person</span></div>
          <div class="text-left"><div class="font-title-sm text-title-sm text-on-surface leading-tight font-bold"><span id="admin-nombre">Administrador</span></div><div class="font-code-sql text-[11px] text-on-surface-variant leading-none"><span id="admin-correo">Sesión de administración</span></div></div>
        </div>
        <button id="cerrar-sesion-admin" class="flex items-center gap-1 font-body-sm text-body-sm font-semibold text-on-surface-variant hover:text-error transition-colors" title="Cerrar Sesión" aria-label="Cerrar sesión" type="button"><span class="material-symbols-outlined text-[16px]">logout</span><span>Cerrar Sesión</span></button>
      </div>
    </header>
  `;

  var IDS = {
    nombre: 'admin-nombre',
    correo: 'admin-correo',
    cerrarSesion: 'cerrar-sesion-admin',
    badgeBajoMinimo: 'badge-inventario-bajo-minimo',
    apiIndicador: 'admin-api-indicador',
    apiEstado: 'admin-api-estado'
  };

  var comprobacionApi;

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
    var huecoMenu = document.querySelector('[data-admin-menu]');
    var huecoCabecera = document.querySelector('[data-admin-cabecera]');
    if (!huecoMenu || !huecoCabecera) return;
    huecoMenu.outerHTML = MENU;
    huecoCabecera.outerHTML = CABECERA;
    var lateral = elemento('admin-menu');
    var cabecera = document.querySelector('.admin-frame > header');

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

  function marcarMenuActivo() {
    var actual = pantallaActual();
    var enlaces = document.querySelectorAll('#admin-menu nav a[href]');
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

  function pintarEstadoApi(enLinea) {
    elemento(IDS.apiIndicador).dataset.estado = enLinea ? 'en-linea' : 'sin-conexion';
    texto(elemento(IDS.apiEstado), enLinea ? 'API en línea' : 'API sin conexión');
    return enLinea;
  }

  function comprobarApi() {
    if (!elemento(IDS.apiIndicador)) return Promise.resolve(false);
    if (!comprobacionApi) {
      comprobacionApi = Raiz.api.request('GET', '/health_router/health', {auth: false, timeoutMs: 2500})
        .then(function (datos) { return pintarEstadoApi(Boolean(datos && datos.status === 'ok')); })
        .catch(function () { return pintarEstadoApi(false); })
        .finally(function () { comprobacionApi = null; });
    }
    return comprobacionApi;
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
    if (!document.hidden) {
      cargarBadges();
      comprobarApi();
    }
  });

  // Los scripts se cargan con `defer`: el DOM ya está listo aquí.
  iniciar();
  window.setInterval(function () {
    if (!document.hidden) comprobarApi();
  }, 15000);
})();
