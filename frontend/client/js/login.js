/* =====================================================================
   Ludikard · Cliente · login.js
   ---------------------------------------------------------------------
   C1 · Iniciar sesión / Registro contra la API real.

   - `Ludikard.auth.login` → `POST /usuarios/login`; si ya hay sesión
     vigente se redirige según el rol (admin → dashboard, cliente → catálogo).
   - `Ludikard.auth.registro` → `POST /usuarios/registro` (sin `role`);
     los 422 se pintan por campo con `Ludikard.ui.pintarErroresValidacion`.
   - Los KPI del pie salen de `GET /productos` (el total se calcula en el
     cliente: la API no devuelve el número de filas).

   Todo el texto que viene de la API se inserta con `textContent` o con
   `Ludikard.ui.escapar`, nunca crudo en `innerHTML`.
   ===================================================================== */

(function () {
  'use strict';

  var L = window.Ludikard;

  var tabLogin = document.getElementById('tab-login');
  var tabRegister = document.getElementById('tab-register');
  var viewLogin = document.getElementById('view-login');
  var viewRegister = document.getElementById('view-register');

  var loginEmail = document.getElementById('login-email');
  var loginPassword = document.getElementById('login-password');
  var togglePassword = document.getElementById('toggle-password');
  var eyeIcon = document.getElementById('eye-icon');

  var spBanner = document.getElementById('sp-feedback-banner');
  var spText = document.getElementById('sp-feedback-text');

  var formLogin = document.getElementById('form-login');
  var formRegister = document.getElementById('form-register');
  var btnLogin = document.getElementById('btn-submit-login');
  var btnRegister = document.getElementById('btn-submit-register');

  var regNombre = document.getElementById('reg-nombre');
  var regTelefono = document.getElementById('reg-telefono');
  var regEmail = document.getElementById('reg-email');
  var regPwd = document.getElementById('reg-pwd');
  var regPwdConfirm = document.getElementById('reg-pwd-confirm');

  var CAMPOS_LOGIN = {
    email: '#login-email',
    'body.email': '#login-email',
    password: '#login-password',
    'body.password': '#login-password'
  };

  var CAMPOS_REGISTRO = {
    email: '#reg-email',
    'body.email': '#reg-email',
    password: '#reg-pwd',
    'body.password': '#reg-pwd',
    username: '#reg-nombre',
    'body.username': '#reg-nombre',
    first_name: '#reg-nombre',
    'body.first_name': '#reg-nombre',
    last_name: '#reg-nombre',
    'body.last_name': '#reg-nombre',
    phone_number: '#reg-telefono',
    'body.phone_number': '#reg-telefono'
  };

  /* ------------------------------------------------------------------ */
  /* Utilidades de la pantalla                                           */
  /* ------------------------------------------------------------------ */

  function mostrarBanner(mensaje) {
    if (!spBanner || !spText) {
      return;
    }
    spText.textContent = mensaje;
    spBanner.classList.remove('hidden');
  }

  function irALogin() {
    tabLogin.click();
  }

  function irARegistro() {
    tabRegister.click();
  }

  function texto(elemento, valor) {
    if (elemento) {
      elemento.textContent = valor === null || valor === undefined ? '' : String(valor);
    }
  }

  /**
   * El API pide `username`, `first_name` y `last_name` por separado, pero
   * la pantalla tiene un solo campo «NOMBRE COMPLETO»: el nombre se parte
   * en la primera palabra (apellidos = el resto) y el `username` se deriva
   * del correo (el backend exige `^[A-Za-z0-9_.-]+$` y 3-30 caracteres).
   */
  function construirNombreCompleto(nombre) {
    var partes = String(nombre || '').trim().split(/\s+/).filter(Boolean);
    if (!partes.length) {
      return {first_name: '', last_name: ''};
    }
    return {
      first_name: partes[0],
      last_name: partes.slice(1).join(' ') || partes[0]
    };
  }

  function construirUsername(correo) {
    var base = String(correo || '').split('@')[0] || '';
    base = base.replace(/[^A-Za-z0-9_.-]/g, '').replace(/^[^A-Za-z0-9]+/, '');
    if (base.length < 3) {
      base = 'usuario' + base;
    }
    return base.slice(0, 30);
  }

  /* ------------------------------------------------------------------ */
  /* Pestañas y contraseña                                               */
  /* ------------------------------------------------------------------ */

  if (tabLogin && tabRegister && viewLogin && viewRegister) {
    tabLogin.addEventListener('click', function () {
      tabLogin.classList.add('bg-surface-container-lowest', 'text-primary', 'shadow-sm');
      tabLogin.classList.remove('text-on-surface-variant');
      tabRegister.classList.remove('bg-surface-container-lowest', 'text-primary', 'shadow-sm');
      tabRegister.classList.add('text-on-surface-variant');
      viewLogin.classList.remove('hidden');
      viewRegister.classList.add('hidden');
    });

    tabRegister.addEventListener('click', function () {
      tabRegister.classList.add('bg-surface-container-lowest', 'text-primary', 'shadow-sm');
      tabRegister.classList.remove('text-on-surface-variant');
      tabLogin.classList.remove('bg-surface-container-lowest', 'text-primary', 'shadow-sm');
      tabLogin.classList.add('text-on-surface-variant');
      viewRegister.classList.remove('hidden');
      viewLogin.classList.add('hidden');
    });
  }

  if (togglePassword && loginPassword && eyeIcon) {
    togglePassword.addEventListener('click', function () {
      var esPassword = loginPassword.type === 'password';
      loginPassword.type = esPassword ? 'text' : 'password';
      eyeIcon.textContent = esPassword ? 'visibility_off' : 'visibility';
    });
  }

  /* ------------------------------------------------------------------ */
  /* Sesión vigente: si ya hay sesión, no tiene sentido quedarse aquí    */
  /* ------------------------------------------------------------------ */

  if (L.auth.estaAutenticado()) {
    L.auth.redirigirSegunRol();
    return;
  }

  /* ------------------------------------------------------------------ */
  /* Iniciar sesión                                                      */
  /* ------------------------------------------------------------------ */

  if (new URLSearchParams(window.location.search).get('aviso') === 'cuenta-suspendida') {
    mostrarBanner('Tu cuenta está suspendida. Contacta a soporte si crees que es un error.');
    var urlLogin = new URL(window.location.href);
    urlLogin.searchParams.delete('aviso');
    window.history.replaceState(null, '', urlLogin);
  }

  function login() {
    var correo = loginEmail.value.trim();
    var clave = loginPassword.value;

    L.ui.limpiarErroresValidacion(CAMPOS_LOGIN);
    mostrarBanner('Validando credenciales de ' + correo + '…');

    btnLogin.disabled = true;

    L.auth.login(correo, clave).then(function (sesion) {
      var usuario = sesion.usuario || {};
      var rol = usuario.role === 'admin' ? 'admin' : 'client';
      mostrarBanner('Sesión iniciada para ' + usuario.email + ' [Rol: ' + rol + '].');
      L.ui.exito('Sesión iniciada. Redirigiendo…');
      window.setTimeout(function () {
        L.auth.redirigirSegunRol();
      }, 700);
    }).catch(function (error) {
      btnLogin.disabled = false;
      var mensaje = error && error.mensaje ? error.mensaje : 'No se pudo iniciar sesión.';
      if (error && error.status === 401) {
        mensaje = 'Credenciales incorrectas: el correo o la contraseña no coinciden.';
      }
      mostrarBanner(mensaje);
      L.ui.fallo(mensaje);
      if (error && error.status === 422) {
        L.ui.pintarErroresValidacion(error, CAMPOS_LOGIN);
      }
    });
  }

  if (formLogin) {
    formLogin.addEventListener('submit', function (evento) {
      evento.preventDefault();
      login();
    });
  }

  /* ------------------------------------------------------------------ */
  /* Registro                                                            */
  /* ------------------------------------------------------------------ */

  function registro() {
    var correo = regEmail.value.trim();
    var clave = regPwd.value;
    var confirmacion = regPwdConfirm.value;
    var nombres = construirNombreCompleto(regNombre.value);

    L.ui.limpiarErroresValidacion(CAMPOS_REGISTRO);

    if (!nombres.first_name) {
      L.ui.fallo('Escribe tu nombre completo para crear la cuenta.');
      regNombre.focus();
      return;
    }
    if (!correo) {
      L.ui.fallo('Escribe un correo electrónico válido.');
      regEmail.focus();
      return;
    }
    if (clave !== confirmacion) {
      L.ui.fallo('Las contraseñas no coinciden.');
      regPwdConfirm.focus();
      return;
    }

    var cuerpo = {
      username: construirUsername(correo),
      first_name: nombres.first_name,
      last_name: nombres.last_name,
      email: correo,
      password: clave
    };
    if (regTelefono && regTelefono.value.trim()) {
      cuerpo.phone_number = regTelefono.value.trim();
    }

    btnRegister.disabled = true;
    mostrarBanner('Creando la cuenta de ' + correo + '…');

    L.auth.registro(cuerpo).then(function (usuario) {
      btnRegister.disabled = false;
      var nombre = usuario && usuario.email ? usuario.email : correo;
      mostrarBanner('Cuenta creada para ' + nombre + ' [Rol: client]. Ya puedes iniciar sesión.');
      L.ui.exito('Cuenta creada. Inicia sesión con tu correo.');
      regPwd.value = '';
      regPwdConfirm.value = '';
      loginEmail.value = correo;
      irALogin();
    }).catch(function (error) {
      btnRegister.disabled = false;
      var mensaje = error && error.mensaje ? error.mensaje : 'No se pudo crear la cuenta.';
      if (error && error.status === 409) {
        // El backend responde 409 cuando el correo o el nombre de usuario
        // ya están registrados: se marca el campo que corresponde.
        var esCorreo = String(mensaje).toLowerCase().indexOf('correo') !== -1;
        var texto409 = esCorreo
          ? 'Ya existe una cuenta registrada con ese correo. Iniciá sesión o usá otro correo.'
          : 'Ese nombre de usuario ya está en uso. Probá con otro.';
        mensaje = texto409;
        L.ui.pintarErroresValidacion(
          {errores: [{campo: esCorreo ? 'body.email' : 'body.username', mensaje: texto409}]},
          esCorreo ? {'body.email': '#reg-email'} : {'body.username': '#reg-nombre'}
        );
      }
      mostrarBanner(mensaje);
      L.ui.fallo(mensaje);
      if (error && error.status === 422) {
        L.ui.pintarErroresValidacion(error, CAMPOS_REGISTRO);
      }
    });
  }

  if (formRegister) {
    formRegister.addEventListener('submit', function (evento) {
      evento.preventDefault();
      registro();
    });
  }

  /* ------------------------------------------------------------------ */
  /* Buscador del header: lleva al catálogo con la búsqueda              */
  /* ------------------------------------------------------------------ */

  var buscador = document.getElementById('busqueda-header');
  if (buscador) {
    buscador.addEventListener('keydown', function (evento) {
      if (evento.key !== 'Enter') {
        return;
      }
      evento.preventDefault();
      var termino = buscador.value.trim();
      window.location.href = termino
        ? 'catalogo.html?busqueda=' + encodeURIComponent(termino)
        : 'catalogo.html';
    });
  }

  /* ------------------------------------------------------------------ */
  /* KPI del pie: los tres números salen de `GET /productos`             */
  /* ------------------------------------------------------------------ */

  function cargarKpis() {
    var cuerpo = document.getElementById('kpi-titulo');
    var total = document.getElementById('kpi-productos');
    var expansiones = document.getElementById('kpi-expansiones');
    var preventas = document.getElementById('kpi-preventas');
    var destacado1 = document.getElementById('destacado-1');
    var destacado2 = document.getElementById('destacado-2');

    if (!total && !cuerpo) {
      return;
    }

    L.api.request('GET', '/productos', {query: {limit: 500, offset: 0}})
      .then(function (productos) {
        var lista = Array.isArray(productos) ? productos : [];
        var esExpansion = lista.filter(function (producto) { return producto.is_expansion; }).length;
        var esPreventa = lista.filter(function (producto) { return producto.is_preorder; }).length;

        texto(total, L.format.numero(lista.length));
        texto(expansiones, L.format.numero(esExpansion));
        texto(preventas, L.format.numero(esPreventa));
        texto(cuerpo, L.format.numero(lista.length));

        if (lista.length) {
          texto(destacado1, lista[0].name);
        }
        if (lista.length > 1) {
          texto(destacado2, lista[1].name);
        }
      })
      .catch(function () {
        texto(total, 'no disponible');
        texto(expansiones, 'no disponible');
        texto(preventas, 'no disponible');
        texto(cuerpo, 'no disponible');
      });
  }

  cargarKpis();
})();
