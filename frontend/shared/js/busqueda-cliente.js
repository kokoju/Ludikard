/* Búsqueda del catálogo desde toda la cabecera de cliente. */
(function () {
  'use strict';

  var formulario = document.querySelector('[data-busqueda-cliente]');
  if (!formulario) {
    return;
  }
  var campo = formulario.elements.q;

  formulario.addEventListener('submit', function (evento) {
    evento.preventDefault();
    var termino = campo.value.trim();
    if (window.location.pathname.endsWith('/catalogo.html')) {
      formulario.dispatchEvent(new CustomEvent('ludikard:buscar', {detail: termino}));
      return;
    }
    window.location.href = formulario.getAttribute('action') + (termino ? '?q=' + encodeURIComponent(termino) : '');
  });
})();
