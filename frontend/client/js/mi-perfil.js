/* =====================================================================
   Ludikard · Cliente · mi-perfil.js
   ---------------------------------------------------------------------
   C7 · Mi perfil contra la API real.

   - `GET /usuarios/perfil` rellena los datos del usuario.
   - `PUT /usuarios/perfil` guarda `first_name`, `last_name`, `email`,
     `phone_number` y `avatar_url` (el `username` es de solo lectura).
     Si cambia el correo se avisa que es el de inicio de sesión.
   - `POST /usuarios/perfil/password` (por `Ludikard.auth.cambiarPassword`)
     cambia la contraseña; un 401 (clave actual incorrecta) se muestra en
     el campo **sin** cerrar la sesión.
   - `GET /direcciones`, `POST /direcciones`, `PUT /direcciones/{id}` y
     `DELETE /direcciones/{id}` gestionan la libreta de direcciones.

   El texto de la API entra con `textContent` (o `Ludikard.ui.escapar`).
   ===================================================================== */

(function () {
  'use strict';

  var L = window.Ludikard;
  var format = L.format;
  var ui = L.ui;

  var LATITUD_DEFECTO = '9.9281';
  var LONGITUD_DEFECTO = '-84.0907';

  var estado = {
    perfil: null,
    correoOriginal: '',
    direcciones: [],
    direccionEditando: null
  };

  /* ------------------------------------------------------------------ */
  /* Elementos de la pantalla                                             */
  /* ------------------------------------------------------------------ */

  var historialAvatares = document.getElementById('perfil-avatares');
  var plantillaAvatar = document.getElementById('perfil-avatar-plantilla');
  var consultaAvatar = 0;
  var avatarDisplay = document.getElementById('avatarDisplay');
  var contenedorPrevio = document.getElementById('avatar-vista-previa');
  var imagenPrevia = document.getElementById('avatar-imagen-previa');
  var estadoPrevio = document.getElementById('avatar-estado-previa');
  var esperaPrevia;
  var perfilNombre = document.getElementById('perfil-nombre');
  var perfilRol = document.getElementById('perfil-rol');
  var perfilUltimoIngreso = document.getElementById('perfil-ultimo-ingreso');
  var perfilRegistro = document.getElementById('perfil-registro');

  var formPerfil = document.getElementById('profileForm');
  var inputAvatar = document.getElementById('avatarInputUrl');
  var btnVistaPrevia = document.getElementById('btn-vista-previa');
  var inputNombre = document.getElementById('inputNombre');
  var inputApellidos = document.getElementById('inputApellidos');
  var inputUsername = document.getElementById('inputUsername');
  var inputEmail = document.getElementById('inputEmail');
  var inputTelefono = document.getElementById('inputTelefono');
  var avisoCorreo = document.getElementById('perfil-aviso-correo');
  var btnDescartar = document.getElementById('btn-descartar');
  var btnGuardar = document.getElementById('btnSubmit');

  var formPassword = document.getElementById('form-password');
  var passwordActual = document.getElementById('passwordActual');
  var passwordNuevo = document.getElementById('passwordNuevo');
  var passwordConfirmacion = document.getElementById('passwordConfirmacion');
  var btnCambiarPassword = document.getElementById('btn-cambiar-password');

  var listaDirecciones = document.getElementById('direcciones-lista');
  var direccionesResumen = document.getElementById('direcciones-resumen');
  var contadorDirecciones = document.getElementById('contador-direcciones');
  var btnNuevaDireccion = document.getElementById('btn-nueva-direccion');
  var formDireccion = document.getElementById('form-direccion');
  var formDireccionTitulo = document.getElementById('form-direccion-titulo');
  var btnCancelarDireccion = document.getElementById('btn-cancelar-direccion');
  var plantillaDireccion = document.getElementById('plantilla-direccion-perfil');

  var inputProvincia = document.getElementById('dir-provincia');
  var inputCiudad = document.getElementById('dir-ciudad');
  var inputCodigo = document.getElementById('dir-codigo');
  var inputLinea1 = document.getElementById('dir-linea1');
  var inputLinea2 = document.getElementById('dir-linea2');
  var inputLatitud = document.getElementById('dir-latitud');
  var inputLongitud = document.getElementById('dir-longitud');

  /* ------------------------------------------------------------------ */
  /* Utilidades                                                           */
  /* ------------------------------------------------------------------ */

  function texto(elemento, valor) {
    if (elemento) {
      elemento.textContent = valor === null || valor === undefined ? '' : String(valor);
    }
  }

  function mensajeError(error, porDefecto) {
    if (error && error.mensaje) {
      return error.mensaje;
    }
    return porDefecto || 'Ocurrió un error inesperado.';
  }

  function mostrar(elemento) {
    if (elemento) {
      elemento.classList.remove('hidden');
    }
  }

  function ocultar(elemento) {
    if (elemento) {
      elemento.classList.add('hidden');
    }
  }

  /** El backend guarda el teléfono con prefijo (+506…): se separa para mostrarlo. */
  function telefonoSinPrefijo(valor) {
    var textoTel = String(valor || '').trim();
    if (textoTel.indexOf('+506') === 0) {
      return textoTel.slice(4);
    }
    if (textoTel.indexOf('506') === 0) {
      return textoTel.slice(3);
    }
    return textoTel;
  }

  /* ------------------------------------------------------------------ */
  /* Perfil                                                               */
  /* ------------------------------------------------------------------ */

  function pintarPerfil(perfil) {
    estado.perfil = perfil;
    var nombre = [perfil.first_name, perfil.last_name].filter(Boolean).join(' ') || perfil.email || 'Cliente';

    texto(perfilNombre, nombre);
    texto(perfilRol, perfil.role === 'admin' ? 'Administrador' : 'Cliente');
    texto(perfilUltimoIngreso, perfil.last_login ? format.fechaHora(perfil.last_login) : '—');
    texto(perfilRegistro, perfil.joined_at ? format.fecha(perfil.joined_at) : '—');

    if (inputNombre) {
      inputNombre.value = perfil.first_name || '';
    }
    if (inputApellidos) {
      inputApellidos.value = perfil.last_name || '';
    }
    if (inputUsername) {
      inputUsername.value = perfil.username || '';
    }
    if (inputEmail) {
      inputEmail.value = perfil.email || '';
    }
    if (inputTelefono) {
      inputTelefono.value = telefonoSinPrefijo(perfil.phone_number);
    }
    if (inputAvatar) {
      inputAvatar.value = perfil.avatar_url || '';
    }
    estado.correoOriginal = perfil.email || '';
    cancelarPreviaAvatar();
    L.avatarCliente.pintar(avatarDisplay, perfil.avatar_url, nombre);
  }

  function cargarPerfil() {
    return L.api.request('GET', '/usuarios/perfil').then(function (perfil) {
      pintarPerfil(perfil);
      return perfil;
    }).catch(function (error) {
      ui.fallo(mensajeError(error, 'No se pudo cargar tu perfil.'));
      return null;
    });
  }

  async function cargarAvatares() {
    var consulta = ++consultaAvatar;
    var usuario = L.auth.getUsuario();
    if (!usuario) {
      historialAvatares.replaceChildren();
      return;
    }
    L.ui.cargando(historialAvatares, {mensaje: 'Cargando avatares…'});
    try {
      var filas = await L.api.request('GET', '/usuarios/perfil/avatares', {timeoutMs: 12000});
      if (consulta !== consultaAvatar) {
        return;
      }
      historialAvatares.replaceChildren();
      if (!filas.length) {
        L.ui.vacio(historialAvatares, {mensaje: 'Aún no has guardado ningún avatar'});
        return;
      }
      var nombre = [usuario.first_name, usuario.last_name].filter(Boolean).join(' ');
      filas.forEach(function (avatar) {
        var clon = plantillaAvatar.content.cloneNode(true);
        var figura = clon.firstElementChild;
        figura.dataset.avatarActivo = String(avatar.is_active);
        if (avatar.is_active) figura.classList.add('ring-2', 'ring-primary');
        texto(clon.querySelector('[data-historial-estado]'), avatar.is_active ? 'Activo' : 'Anterior');
        texto(clon.querySelector('[data-historial-fecha]'), L.format.fechaHora(avatar.uploaded_at));
        historialAvatares.appendChild(clon);
        L.avatarCliente.pintar(figura.querySelector('[data-historial-avatar]'), avatar.avatar_url, nombre);
      });
    } catch (error) {
      if (consulta === consultaAvatar) {
        L.ui.error(historialAvatares, {mensaje: mensajeError(error, 'No se pudieron cargar tus avatares.'), reintentar: cargarAvatares});
      }
    }
  }

  var mensajeAvatar = 'Usa una URL HTTP o HTTPS válida de una imagen JPG, JPEG, PNG, WebP o GIF.';

  function avatarValido(valor) {
    try {
      var url = new URL(valor);
      return /^https?:\/\/[^/]/i.test(valor) && !/[\s\\]/.test(valor) &&
        !url.username && !url.password && /\.(jpe?g|png|webp|gif)$/i.test(url.pathname);
    } catch (_) {
      return false;
    }
  }

  function guardarPerfil(evento) {
    evento.preventDefault();
    var cuerpo = {
      first_name: inputNombre ? inputNombre.value.trim() : '',
      last_name: inputApellidos ? inputApellidos.value.trim() : '',
      email: inputEmail ? inputEmail.value.trim() : '',
      phone_number: '+506' + telefonoSinPrefijo(inputTelefono ? inputTelefono.value : ''),
      avatar_url: inputAvatar ? inputAvatar.value.trim() || null : null
    };
    if (estado.perfil && cuerpo.avatar_url === estado.perfil.avatar_url) {
      delete cuerpo.avatar_url;
    }
    if (cuerpo.avatar_url && !avatarValido(cuerpo.avatar_url)) {
      ui.fallo(mensajeAvatar);
      inputAvatar.focus();
      return;
    }
    if (btnGuardar) {
      btnGuardar.disabled = true;
    }
    L.api.request('PUT', '/usuarios/perfil', {body: cuerpo}).then(function (perfil) {
      pintarPerfil(perfil);
      L.auth.actualizarUsuario(perfil);
      if (perfil.email !== estado.correoOriginal) {
        ui.exito('Perfil actualizado. Tu correo de inicio de sesión ahora es ' + perfil.email + '.');
      } else {
        ui.exito('Perfil actualizado.');
      }
    }).catch(function (error) {
      if (error && error.status === 422) {
        ui.pintarErroresValidacion(error, {
          'body.first_name': '#inputNombre',
          'body.last_name': '#inputApellidos',
          'body.email': '#inputEmail',
          'body.phone_number': '#inputTelefono',
          'body.avatar_url': '#avatarInputUrl'
        });
      }
      if (error && error.status === 409) {
        ui.fallo(mensajeError(error, 'Ese correo ya está registrado por otro usuario.'));
      } else {
        ui.fallo(mensajeError(error, 'No se pudo guardar el perfil.'));
      }
    }).then(function () {
      if (btnGuardar) {
        btnGuardar.disabled = false;
      }
    });
  }

  function cancelarPreviaAvatar() {
    window.clearTimeout(esperaPrevia);
    contenedorPrevio.classList.add('hidden');
    contenedorPrevio.classList.remove('flex');
    imagenPrevia.replaceChildren();
    texto(estadoPrevio, '');
  }

  function vistaPrevia() {
    cancelarPreviaAvatar();
    var url = inputAvatar.value.trim();
    if (!url) {
      return;
    }
    contenedorPrevio.classList.remove('hidden');
    contenedorPrevio.classList.add('flex');
    var usuario = estado.perfil || {};
    var nombre = [usuario.first_name, usuario.last_name].filter(Boolean).join(' ');
    if (!avatarValido(url)) {
      L.avatarCliente.pintar(imagenPrevia, null, nombre);
      texto(estadoPrevio, mensajeAvatar);
      return;
    }
    L.avatarCliente.pintar(imagenPrevia, url, nombre, function (estadoImagen) {
      var mensajes = {
        carga: 'Cargando vista previa…',
        lista: 'Vista previa del avatar',
        error: 'No se pudo cargar la vista previa del avatar.'
      };
      texto(estadoPrevio, mensajes[estadoImagen]);
    });
  }

  /* ------------------------------------------------------------------ */
  /* Contraseña                                                            */
  /* ------------------------------------------------------------------ */

  function cambiarPassword(evento) {
    evento.preventDefault();
    var actual = passwordActual ? passwordActual.value : '';
    var nuevo = passwordNuevo ? passwordNuevo.value : '';
    var confirmacion = passwordConfirmacion ? passwordConfirmacion.value : '';

    if (!actual || !nuevo) {
      ui.fallo('Completa la contraseña actual y la nueva.');
      return;
    }
    if (nuevo !== confirmacion) {
      ui.fallo('La contraseña nueva y su confirmación no coinciden.');
      if (passwordConfirmacion) {
        passwordConfirmacion.focus();
      }
      return;
    }
    if (nuevo.length < 8 || nuevo.length > 72) {
      ui.fallo('La contraseña nueva debe tener entre 8 y 72 caracteres.');
      if (passwordNuevo) {
        passwordNuevo.focus();
      }
      return;
    }
    if (btnCambiarPassword) {
      btnCambiarPassword.disabled = true;
    }
    L.auth.cambiarPassword(actual, nuevo).then(function () {
      ui.exito('Contraseña actualizada.');
      if (passwordActual) {
        passwordActual.value = '';
      }
      if (passwordNuevo) {
        passwordNuevo.value = '';
      }
      if (passwordConfirmacion) {
        passwordConfirmacion.value = '';
      }
    }).catch(function (error) {
      if (error && error.status === 401) {
        // La clave actual es incorrecta: se marca el campo, sin cerrar sesión.
        var mensaje401 = mensajeError(error, 'La contraseña actual no es correcta.');
        ui.pintarErroresValidacion(
          {errores: [{campo: 'body.password_actual', mensaje: mensaje401}]},
          {'body.password_actual': '#passwordActual'}
        );
        ui.fallo(mensaje401);
      } else if (error && error.status === 422) {
        ui.pintarErroresValidacion(error, {
          'body.password_actual': '#passwordActual',
          'body.password_nuevo': '#passwordNuevo'
        });
        ui.fallo(mensajeError(error, 'La contraseña nueva no es válida.'));
      } else {
        ui.fallo(mensajeError(error, 'No se pudo cambiar la contraseña.'));
      }
    }).then(function () {
      if (btnCambiarPassword) {
        btnCambiarPassword.disabled = false;
      }
    });
  }

  /* ------------------------------------------------------------------ */
  /* Direcciones                                                           */
  /* ------------------------------------------------------------------ */

  function pintarDirecciones(direcciones) {
    if (!listaDirecciones) {
      return;
    }
    listaDirecciones.innerHTML = '';
    var lista = Array.isArray(direcciones) ? direcciones : [];
    texto(direccionesResumen, lista.length
      ? lista.length + (lista.length === 1 ? ' dirección registrada' : ' direcciones registradas')
      : 'Todavía no tenés direcciones registradas');
    texto(contadorDirecciones, String(lista.length));

    if (!lista.length) {
      ui.vacio(listaDirecciones, {
        mensaje: 'Sin direcciones registradas',
        detalle: 'Usá «Nueva Dirección» para agregar tu primera dirección de envío.',
        icono: 'home_pin'
      });
      return;
    }
    lista.forEach(function (direccion, indice) {
      var clon = plantillaDireccion.content.cloneNode(true);
      var tarjeta = clon.querySelector('[data-direccion]');
      tarjeta.setAttribute('data-direccion-id', direccion.id);
      texto(clon.querySelector('[data-dir-etiqueta]'), [direccion.province, direccion.city].filter(Boolean).join(', '));
      texto(clon.querySelector('[data-dir-rol]'), indice === 0 ? 'PREDETERMINADA' : 'SECUNDARIA');
      texto(clon.querySelector('[data-dir-ubicacion]'), direccion.zip_code + ', ' + direccion.province + ', ' + direccion.city);
      texto(clon.querySelector('[data-dir-linea1]'), direccion.line_1 || '—');
      texto(clon.querySelector('[data-dir-linea2]'), direccion.line_2 || '');
      texto(clon.querySelector('[data-dir-id]'), 'DireccionId: ' + direccion.id);
      clon.querySelector('[data-dir-editar]').addEventListener('click', function () {
        abrirFormularioDireccion(direccion);
      });
      clon.querySelector('[data-dir-eliminar]').addEventListener('click', function () {
        eliminarDireccion(direccion);
      });
      listaDirecciones.appendChild(clon);
    });
  }

  function cargarDirecciones() {
    return L.api.request('GET', '/direcciones').then(function (direcciones) {
      estado.direcciones = Array.isArray(direcciones) ? direcciones : [];
      pintarDirecciones(estado.direcciones);
      return estado.direcciones;
    }).catch(function (error) {
      if (listaDirecciones) {
        listaDirecciones.innerHTML = '';
        ui.error(listaDirecciones, {
          mensaje: 'No se pudieron cargar tus direcciones',
          detalle: mensajeError(error, 'Intenta de nuevo en unos segundos.')
        });
      }
      return [];
    });
  }

  function abrirFormularioDireccion(direccion) {
    estado.direccionEditando = direccion || null;
    if (formDireccionTitulo) {
      texto(formDireccionTitulo, direccion ? 'Editar dirección' : 'Nueva dirección');
    }
    if (inputProvincia) {
      inputProvincia.value = direccion ? direccion.province : 'Heredia';
    }
    if (inputCiudad) {
      inputCiudad.value = direccion ? direccion.city : 'Heredia';
    }
    if (inputCodigo) {
      inputCodigo.value = direccion ? direccion.zip_code : '10102';
    }
    if (inputLinea1) {
      inputLinea1.value = direccion ? direccion.line_1 : '';
    }
    if (inputLinea2) {
      inputLinea2.value = direccion && direccion.line_2 ? direccion.line_2 : '';
    }
    if (inputLatitud) {
      inputLatitud.value = direccion && direccion.latitude !== null && direccion.latitude !== undefined
        ? direccion.latitude : LATITUD_DEFECTO;
    }
    if (inputLongitud) {
      inputLongitud.value = direccion && direccion.longitude !== null && direccion.longitude !== undefined
        ? direccion.longitude : LONGITUD_DEFECTO;
    }
    mostrar(formDireccion);
    if (inputLinea1) {
      inputLinea1.focus();
    }
  }

  function guardarDireccion(evento) {
    evento.preventDefault();
    var cuerpo = {
      province: inputProvincia ? inputProvincia.value.trim() : '',
      city: inputCiudad ? inputCiudad.value.trim() : '',
      zip_code: inputCodigo ? inputCodigo.value.trim() : '',
      line_1: inputLinea1 ? inputLinea1.value.trim() : '',
      line_2: inputLinea2 && inputLinea2.value.trim() ? inputLinea2.value.trim() : null,
      latitude: inputLatitud && inputLatitud.value.trim() ? inputLatitud.value.trim() : LATITUD_DEFECTO,
      longitude: inputLongitud && inputLongitud.value.trim() ? inputLongitud.value.trim() : LONGITUD_DEFECTO
    };
    var editando = estado.direccionEditando;
    var peticion = editando
      ? L.api.request('PUT', '/direcciones/' + encodeURIComponent(editando.id), {body: cuerpo})
      : L.api.request('POST', '/direcciones', {body: cuerpo});

    peticion.then(function () {
      ocultar(formDireccion);
      estado.direccionEditando = null;
      ui.exito(editando ? 'Dirección actualizada.' : 'Dirección guardada.');
      return cargarDirecciones();
    }).catch(function (error) {
      if (error && error.status === 422) {
        ui.pintarErroresValidacion(error, {
          'body.province': '#dir-provincia',
          'body.city': '#dir-ciudad',
          'body.zip_code': '#dir-codigo',
          'body.line_1': '#dir-linea1',
          'body.line_2': '#dir-linea2',
          'body.latitude': '#dir-latitud',
          'body.longitude': '#dir-longitud'
        });
      }
      ui.fallo(mensajeError(error, 'No se pudo guardar la dirección.'));
    });
  }

  function eliminarDireccion(direccion) {
    if (!window.confirm('¿Deseas eliminar la dirección de ' + direccion.city + '?')) {
      return;
    }
    L.api.request('DELETE', '/direcciones/' + encodeURIComponent(direccion.id))
      .then(function () {
        ui.exito('Dirección eliminada.');
        return cargarDirecciones();
      })
      .catch(function (error) {
        if (error && error.status === 409) {
          ui.fallo(mensajeError(error, 'La dirección está asociada a un envío y no se puede eliminar.'));
        } else {
          ui.fallo(mensajeError(error, 'No se pudo eliminar la dirección.'));
        }
      });
  }

  /* ------------------------------------------------------------------ */
  /* Eventos                                                               */
  /* ------------------------------------------------------------------ */

  if (formPerfil) {
    formPerfil.addEventListener('submit', guardarPerfil);
  }
  if (btnDescartar) {
    btnDescartar.addEventListener('click', function () {
      cargarPerfil();
      ui.toast('Se descartaron los cambios sin guardar.', 'info');
    });
  }
  if (btnVistaPrevia) {
    btnVistaPrevia.addEventListener('click', vistaPrevia);
    inputAvatar.addEventListener('input', function () {
      cancelarPreviaAvatar();
      esperaPrevia = window.setTimeout(vistaPrevia, 250);
    });
  }
  if (inputEmail) {
    inputEmail.addEventListener('input', function () {
      var cambio = inputEmail.value.trim() !== estado.correoOriginal;
      if (avisoCorreo) {
        if (cambio) {
          avisoCorreo.classList.remove('hidden');
        } else {
          avisoCorreo.classList.add('hidden');
        }
      }
    });
  }
  if (formPassword) {
    formPassword.addEventListener('submit', cambiarPassword);
  }
  if (btnNuevaDireccion) {
    btnNuevaDireccion.addEventListener('click', function () {
      abrirFormularioDireccion(null);
    });
  }
  if (btnCancelarDireccion) {
    btnCancelarDireccion.addEventListener('click', function () {
      ocultar(formDireccion);
      estado.direccionEditando = null;
    });
  }
  if (formDireccion) {
    formDireccion.addEventListener('submit', guardarDireccion);
  }

  /* ------------------------------------------------------------------ */
  /* Arranque                                                             */
  /* ------------------------------------------------------------------ */

  if (!L.auth.requerirCliente()) {
    return;
  }
  cargarPerfil();
  cargarAvatares();
  cargarDirecciones();
  window.addEventListener('ludikard:usuario', cargarAvatares);
  window.addEventListener('storage', function (evento) {
    if (evento.key === L.config.STORAGE_KEY || evento.key === null) {
      cargarPerfil();
      cargarAvatares();
    }
  });
  window.addEventListener('pageshow', function (evento) {
    if (evento.persisted) {
      cargarPerfil();
      cargarAvatares();
    }
  });
})();
