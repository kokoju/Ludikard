/* Lista de espera del cliente, con confirmación en la propia tarjeta. */
(function () {
  'use strict';

  var L = window.Ludikard;
  var lista = document.getElementById('espera-lista');
  if (!lista || !L.auth.esCliente()) {
    return;
  }
  var plantilla = document.getElementById('espera-plantilla');

  function tarjeta(suscripcion) {
    var clon = plantilla.content.cloneNode(true);
    var imagen = clon.querySelector('[data-espera-imagen]');
    if (suscripcion.image_url) {
      imagen.onerror = function () { L.ui.imagenRespaldo(imagen); };
      imagen.src = suscripcion.image_url;
    } else {
      L.ui.imagenRespaldo(imagen);
    }
    var enlace = clon.querySelector('[data-espera-producto]');
    enlace.href = 'detalle-producto.html?id=' + encodeURIComponent(suscripcion.product_id);
    enlace.textContent = suscripcion.producto_nombre;
    clon.querySelector('[data-espera-estado]').textContent =
      (suscripcion.estado_lanzamiento === 'anunciado' ? 'Anunciado' : 'Preventa') +
      (suscripcion.estado === 'notificado' ? ' · Notificado' : ' · Pendiente');
    clon.querySelector('[data-espera-fecha]').textContent = suscripcion.release_date
      ? 'Lanzamiento: ' + L.format.fechaCalendario(suscripcion.release_date) : '';
    clon.querySelector('[data-espera-precio]').textContent = L.format.dinero(suscripcion.precio_vigente);

    var quitar = clon.querySelector('[data-espera-quitar]');
    var formulario = clon.querySelector('[data-espera-confirmacion]');
    var mantener = clon.querySelector('[data-espera-volver]');
    var controles = formulario.querySelector('fieldset');
    var aviso = clon.querySelector('[data-espera-error]');
    quitar.addEventListener('click', function () {
      quitar.classList.add('hidden');
      aviso.textContent = '';
      formulario.classList.remove('hidden');
      mantener.focus();
    });
    mantener.addEventListener('click', function () {
      formulario.classList.add('hidden');
      quitar.classList.remove('hidden');
      quitar.focus();
    });
    formulario.addEventListener('submit', async function (evento) {
      evento.preventDefault();
      if (controles.disabled) {
        return;
      }
      controles.disabled = true;
      aviso.textContent = '';
      try {
        await L.api.request('DELETE', '/preventas/' + encodeURIComponent(suscripcion.id), {timeoutMs: 12000});
        L.ui.exito('Juego retirado de la lista de espera.');
        formulario.closest('article').remove();
        if (!lista.children.length) pintarVacio();
      } catch (error) {
        aviso.textContent = error.mensaje || 'No se pudo quitar el juego.';
      } finally {
        controles.disabled = false;
      }
    });
    return clon;
  }

  async function cargar() {
    L.ui.cargando(lista, {mensaje: 'Cargando lista de espera…'});
    try {
      var filas = await L.api.request('GET', '/preventas/mias', {query: {solo_en_espera: true}, timeoutMs: 12000});
      lista.replaceChildren();
      if (filas.length) {
        filas.forEach(function (fila) { lista.appendChild(tarjeta(fila)); });
        return;
      }
      pintarVacio();
    } catch (error) {
      L.ui.error(lista, {mensaje: error.mensaje || 'No se pudo cargar la lista de espera.', reintentar: cargar});
    }
  }

  function pintarVacio() {
      L.ui.vacio(lista, {mensaje: 'No tienes juegos en lista de espera'});
      var enlace = document.createElement('a');
      enlace.href = 'catalogo.html?tipo=preventas';
      enlace.className = 'text-primary hover:underline';
      enlace.textContent = 'Explorar preventas';
      lista.querySelector('[data-ludikard-estado]').appendChild(enlace);
  }
  cargar();
  window.addEventListener('pageshow', function (evento) { if (evento.persisted) cargar(); });
})();
