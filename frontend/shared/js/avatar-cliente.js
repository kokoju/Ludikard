/* Pinta avatares de cliente y el respaldo compartido. */
(function () {
  'use strict';

  var L = window.Ludikard;

  function pintar(contenedor, url, nombre, informar) {
    if (!contenedor) {
      return;
    }
    var partes = String(nombre || '').trim().split(/\s+/).filter(Boolean);
    var respaldo = document.createElement('span');
    respaldo.className = 'w-full h-full grid place-items-center';
    if (partes.length) {
      respaldo.textContent = partes.slice(0, 2).map(function (parte) {
        return Array.from(parte)[0];
      }).join('').toUpperCase();
    } else {
      respaldo.classList.add('material-symbols-outlined', 'text-[20px]');
      respaldo.textContent = 'person';
    }
    contenedor.replaceChildren(respaldo);

    if (!url) {
      return;
    }
    var destino;
    try {
      destino = new URL(url);
      if (!['http:', 'https:'].includes(destino.protocol)) {
        throw new Error('Protocolo de imagen inválido.');
      }
    } catch (_) {
      if (informar) informar('error');
      return;
    }

    var imagen = document.createElement('img');
    imagen.alt = '';
    imagen.className = 'w-full h-full object-cover';
    imagen.onload = function () {
      if (contenedor.firstChild === respaldo) {
        contenedor.replaceChildren(imagen);
        if (informar) informar('lista');
      }
    };
    imagen.onerror = function () {
      if (contenedor.firstChild === respaldo && informar) informar('error');
    };
    if (informar) informar('carga');
    imagen.src = destino.href;
  }

  L.avatarCliente = {pintar: pintar};
})();
