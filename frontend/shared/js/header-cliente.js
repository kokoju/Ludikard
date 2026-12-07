/* =====================================================================
   Ludikard · Capa común · header-cliente.js
   ---------------------------------------------------------------------
   Cabecera compartida por las 7 pantallas de cliente. Script clásico
   (no módulo ES) que publica:

       window.Ludikard.headerCliente

   | método | qué hace |
   |--------|----------|
   | `iniciar()` | pinta el usuario, el badge del carrito y enlaza «Cerrar Sesión» |
   | `pintarUsuario()` | vuelve a pintar el nombre y el rol (tras editar el perfil) |
   | `cargarCarrito()` | `GET /carrito` → badge de unidades y total del header |
   | `refrescarCarrito()` | alias de `cargarCarrito()` (tras agregar al carrito) |

   Los ids que usa (todos opcionales: cada pantalla trae solo los que
   necesita):

   | id | qué pinta |
   |----|-----------|
   | `usuario-nombre`, `usuario-nombre-menu` | nombre del usuario de la sesión |
   | `usuario-rol`, `usuario-rol-menu` | «Rol: Cliente» / «Sin sesión» |
   | `carrito-cantidad` | unidades en el carrito (`GET /carrito`) |
   | `carrito-total` | total del carrito (`GET /carrito`) |
   | `cerrar-sesion` | cierra la sesión (no hay endpoint de logout) |

   El **badge y el total salen de `GET /carrito`**: nunca de un valor
   quemado en el HTML. Con el carrito vacío el API devuelve envío y total
   en ₡0.

   Se carga después de `ui.js` y antes del JS de la pantalla:

       <script src="/shared/js/header-cliente.js" defer></script>
   ===================================================================== */

(function () {
  'use strict';

  var Raiz = window.Ludikard || (window.Ludikard = {});

  var IDS = {
    usuarioNombre: 'usuario-nombre',
    usuarioNombreMenu: 'usuario-nombre-menu',
    usuarioRol: 'usuario-rol',
    usuarioRolMenu: 'usuario-rol-menu',
    carritoCantidad: 'carrito-cantidad',
    carritoTotal: 'carrito-total',
    cerrarSesion: 'cerrar-sesion'
  };

  function elemento(id) {
    return document.getElementById(id);
  }

  function texto(destino, valor) {
    if (destino) {
      destino.textContent = valor === null || valor === undefined ? '' : String(valor);
    }
  }

  function numero(valor) {
    var n = Number(valor);
    return isFinite(n) ? n : null;
  }

  /* ------------------------------------------------------------------ */
  /* Usuario                                                             */
  /* ------------------------------------------------------------------ */

  /** Pinta el nombre y el rol del usuario de la sesión. */
  function pintarUsuario() {
    var usuario = Raiz.auth ? Raiz.auth.getUsuario() : null;
    var nombre = 'Invitado';
    var rol = 'Sin sesión';
    if (usuario) {
      nombre = [usuario.first_name, usuario.last_name].filter(Boolean).join(' ') || usuario.email || 'Invitado';
      rol = usuario.role === 'admin' ? 'Rol: Administrador' : 'Rol: Cliente';
    }
    texto(elemento(IDS.usuarioNombre), nombre);
    texto(elemento(IDS.usuarioNombreMenu), nombre);
    texto(elemento(IDS.usuarioRol), rol);
    texto(elemento(IDS.usuarioRolMenu), rol);
    pintarMenu(Boolean(usuario && usuario.role === 'admin'));
    document.querySelectorAll('header [data-avatar-cliente]').forEach(function (avatar) {
      if (avatar.dataset.avatarCliente === 'sesion') {
        avatar.hidden = !usuario;
      }
      if (!avatar.hidden) {
        Raiz.avatarCliente.pintar(avatar, usuario && usuario.avatar_url, usuario ? nombre : '');
      }
    });
  }

  function pintarMenu(esAdmin) {
    var cerrar = elemento(IDS.cerrarSesion);
    if (!cerrar || !cerrar.closest('header')) return;
    var menu = cerrar.parentElement.parentElement;
    menu.querySelectorAll('a[data-path="mis-pedidos"], a[data-path="mi-perfil"], a[data-path="direcciones"]').forEach(function (enlace) {
      enlace.style.display = esAdmin ? 'none' : '';
    });
    var dashboard = menu.querySelector('[data-admin-dashboard]');
    if (!dashboard && esAdmin) {
      dashboard = document.createElement('a');
      dashboard.setAttribute('data-admin-dashboard', '');
      dashboard.href = Raiz.config.RUTAS.INICIO_ADMIN;
      dashboard.className = 'block px-4 py-2 text-primary hover:bg-surface-container-low';
      dashboard.textContent = 'Volver al dashboard';
      menu.insertBefore(dashboard, cerrar.parentElement);
    }
    if (dashboard) dashboard.hidden = !esAdmin;
  }

  function sincronizarAvatar() {
    var sesionInicial = Raiz.auth.getSesion();
    if (!sesionInicial || !Raiz.auth.esCliente()) {
      return;
    }
    var avatarInicial = sesionInicial.usuario.avatar_url;
    Raiz.api.request('GET', '/usuarios/perfil', {timeoutMs: 8000}).then(function (perfil) {
      var ahora = Raiz.auth.getSesion();
      if (ahora && ahora.token === sesionInicial.token &&
          ahora.usuario.avatar_url === avatarInicial && perfil.avatar_url !== avatarInicial) {
        Raiz.auth.actualizarUsuario({avatar_url: perfil.avatar_url});
      }
    }).catch(function () {
      // El avatar que ya estaba en la sesión sigue disponible si falla el refresco.
    });
  }

  /* ------------------------------------------------------------------ */
  /* Carrito                                                             */
  /* ------------------------------------------------------------------ */

  /** Pinta el badge de unidades y el total del carrito. */
  function pintarCarrito(carrito) {
    var items = (carrito && carrito.items) || [];
    var unidades = items.reduce(function (suma, item) {
      return suma + (numero(item.quantity) || 0);
    }, 0);
    texto(elemento(IDS.carritoCantidad), Raiz.format.numero(unidades));
    // Con el carrito vacío el API devuelve envío y total en ₡0.
    var total = items.length && carrito && carrito.total !== undefined ? carrito.total : 0;
    texto(elemento(IDS.carritoTotal), Raiz.format.dinero(total));
  }

  /** `GET /carrito` → badge y total. Silencioso si no hay sesión de cliente. */
  function cargarCarrito() {
    if (!Raiz.auth || !Raiz.auth.esCliente()) {
      pintarCarrito(null);
      return Promise.resolve(null);
    }
    return Raiz.api.request('GET', '/carrito').then(function (carrito) {
      pintarCarrito(carrito);
      return carrito;
    }).catch(function () {
      pintarCarrito(null);
      return null;
    });
  }

  /* ------------------------------------------------------------------ */
  /* Arranque                                                            */
  /* ------------------------------------------------------------------ */

  function iniciar() {
    pintarUsuario();
    sincronizarAvatar();

    var cerrar = elemento(IDS.cerrarSesion);
    if (cerrar && !cerrar.__ludikardHeader) {
      cerrar.__ludikardHeader = true;
      cerrar.addEventListener('click', function (evento) {
        evento.preventDefault();
        Raiz.auth.logout();
      });
    }

    cargarCarrito();
  }

  Raiz.headerCliente = {
    iniciar: iniciar,
    pintarUsuario: pintarUsuario,
    pintarCarrito: pintarCarrito,
    cargarCarrito: cargarCarrito,
    refrescarCarrito: cargarCarrito
  };

  window.addEventListener('ludikard:usuario', pintarUsuario);
  window.addEventListener('storage', function (evento) {
    if (evento.key === Raiz.config.STORAGE_KEY || evento.key === null) pintarUsuario();
  });
  window.addEventListener('pageshow', function (evento) {
    if (evento.persisted) {
      pintarUsuario();
      sincronizarAvatar();
    }
  });

  // Los scripts se cargan con `defer`: el DOM ya está listo aquí.
  iniciar();
})();
