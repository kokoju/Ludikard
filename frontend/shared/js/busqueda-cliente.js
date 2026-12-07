/* Búsqueda del catálogo desde toda la cabecera de cliente. */
(function () {
  'use strict';

  var formulario = document.querySelector('[data-busqueda-cliente]');
  if (!formulario) {
    return;
  }
  var campo = formulario.elements.q;

  formulario.addEventListener('submit', function (evento) {
    var termino = campo.value.trim();
    campo.value = termino;
    if (window.location.pathname.endsWith('/catalogo.html')) {
      evento.preventDefault();
      formulario.dispatchEvent(new CustomEvent('ludikard:buscar', {detail: termino}));
    }
  });
})();
