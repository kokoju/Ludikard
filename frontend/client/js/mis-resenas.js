/* Reseñas activas del cliente en Mi perfil. */
(function () {
  'use strict';

  var L = window.Ludikard;
  var lista = document.getElementById('mis-resenas-lista');
  if (!lista || !L.auth.esCliente()) {
    return;
  }
  var plantilla = document.getElementById('mis-resenas-tarjeta');
  var controles = document.getElementById('mis-resenas-paginas');
  var anterior = document.getElementById('mis-resenas-anterior');
  var siguiente = document.getElementById('mis-resenas-siguiente');
  var paginacion = L.paginacion.crear({tamano: 8});
  var consulta = 0;

  function tarjeta(resena) {
    var clon = plantilla.content.cloneNode(true);
    var imagen = clon.querySelector('[data-resena-imagen]');
    if (resena.image_url) {
      imagen.onerror = function () { L.ui.imagenRespaldo(imagen); };
      imagen.src = resena.image_url;
    } else {
      L.ui.imagenRespaldo(imagen);
    }
    clon.querySelector('[data-resena-producto]').textContent = resena.product_name;
    clon.querySelector('[data-resena-fecha]').textContent = L.resenasCliente.fecha(resena);
    clon.querySelector('[data-resena-puntaje]').textContent = resena.score + ' de 5 estrellas';
    var contenido = resena.content || '';
    clon.querySelector('[data-resena-extracto]').textContent =
      contenido.length > 160 ? contenido.slice(0, 160) + '…' : contenido;
    var enlace = clon.querySelector('[data-resena-enlace]');
    if (resena.product_active) {
      enlace.href = 'detalle-producto.html?id=' + encodeURIComponent(resena.product_id) +
        '#resena-' + encodeURIComponent(resena.id);
    } else {
      enlace.textContent = 'Producto no disponible';
    }
    L.resenasCliente.acciones(clon, resena, cargar);
    return clon;
  }

  async function cargar() {
    var solicitud = ++consulta;
    controles.classList.add('hidden');
    controles.classList.remove('flex');
    L.ui.cargando(lista, {mensaje: 'Cargando tus reseñas…'});
    try {
      var filas = await L.api.request('GET', '/resenas/mias', {query: paginacion.query()});
      if (solicitud !== consulta) {
        return;
      }
      if (!filas.length && paginacion.anterior()) {
        return cargar();
      }
      var visibles = paginacion.aplicar(filas);
      lista.replaceChildren();
      if (!visibles.length) {
        L.ui.vacio(lista, {mensaje: 'Aún no has publicado reseñas'});
        var enlace = document.createElement('a');
        enlace.href = 'catalogo.html';
        enlace.className = 'text-primary hover:underline';
        enlace.textContent = 'Ir al catálogo';
        lista.querySelector('[data-ludikard-estado]').appendChild(enlace);
        return;
      }
      visibles.forEach(function (resena) { lista.appendChild(tarjeta(resena)); });
      anterior.disabled = !paginacion.hayAnterior;
      siguiente.disabled = !paginacion.haySiguiente;
      controles.classList.toggle('hidden', anterior.disabled && siguiente.disabled);
      controles.classList.toggle('flex', !anterior.disabled || !siguiente.disabled);
    } catch (error) {
      if (solicitud === consulta) {
        L.ui.error(lista, {mensaje: error.mensaje || 'No se pudieron cargar tus reseñas.', reintentar: cargar});
      }
    }
  }

  anterior.addEventListener('click', function () { if (paginacion.anterior()) cargar(); });
  siguiente.addEventListener('click', function () { if (paginacion.siguiente()) cargar(); });
  cargar();
})();
