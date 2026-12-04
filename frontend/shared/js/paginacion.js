/* =====================================================================
   Ludikard · Capa común · paginacion.js
   ---------------------------------------------------------------------
   Helper de paginación por `offset`/`limit`. Script clásico (no módulo
   ES) que publica:

       window.Ludikard.paginacion

   La API **no** devuelve metadatos de página: el truco es pedir `limit + 1`
   filas. Si llegó la fila extra hay página siguiente; si no, se acabaron
   los datos.

   Uso típico:

       const pag = Ludikard.paginacion.crear({clave: 'categorias', tamano: 25});
       const filas = await Ludikard.api.request('GET', '/categorias', {query: pag.query()});
       const visibles = pag.aplicar(filas);   // recorta y actualiza el estado

       if (pag.haySiguiente) { pag.siguiente(); cargar(); }

   Tamaños máximos respectedos por el backend:

   | clave | máximo |
   |-------|--------|
   | `default` | 50 |
   | `categorias`, `marcas`, `promociones`, `inventario`, `pedidos-admin` | 100 |
   | (techo absoluto de la API) | 500 |
   ===================================================================== */

(function () {
  'use strict';

  var Raiz = window.Ludikard || (window.Ludikard = {});

  /** Máximo de filas que acepta la API en cualquier listado. */
  var MAXIMO_API = 500;

  /** Máximo por familia de listado (clave → filas por página). */
  var MAXIMOS = {
    'default': 50,
    categorias: 100,
    marcas: 100,
    promociones: 100,
    inventario: 100,
    'pedidos-admin': 100
  };

  /**
   * Crea el estado de paginación.
   * @param {object} [opciones]
   * @param {number} [opciones.pagina=1] página inicial (1-based).
   * @param {number} [opciones.tamano=50] filas por página (se recorta al máximo de la clave).
   * @param {string} [opciones.clave='default'] familia del listado (ver `MAXIMOS`).
   */
  function crear(opciones) {
    var ajustes = opciones || {};
    var clave = ajustes.clave || 'default';
    var maximo = MAXIMOS[clave] || MAXIMOS['default'];
    var tamanoPedido = Number(ajustes.tamano);
    var tamano = isFinite(tamanoPedido) && tamanoPedido > 0 ? Math.floor(tamanoPedido) : 50;
    var paginaPedida = Number(ajustes.pagina);
    var pagina = isFinite(paginaPedida) && paginaPedida > 0 ? Math.floor(paginaPedida) : 1;

    var estado = {
      clave: clave,
      maximo: maximo,
      pagina: pagina,
      tamano: Math.min(tamano, maximo),
      hayAnterior: pagina > 1,
      haySiguiente: false,
      total: null,

      /** Filas a pedir: una más de las que se muestran (para saber si hay página siguiente). */
      limitePeticion: function () {
        return Math.min(estado.tamano + 1, MAXIMO_API);
      },

      /** Query para la API: `{offset, limit}`. */
      query: function () {
        return {
          offset: (estado.pagina - 1) * estado.tamano,
          limit: estado.limitePeticion()
        };
      },

      /**
       * Consume las filas que llegaron de la API: recorta a `tamano` y
       * actualiza `hayAnterior`/`haySiguiente`.
       * @returns {Array} las filas que se muestran (como mucho `tamano`).
       */
      aplicar: function (filas) {
        var lista = Array.isArray(filas) ? filas : [];
        estado.haySiguiente = lista.length > estado.tamano;
        estado.hayAnterior = estado.pagina > 1;
        estado.total = estado.total === null ? null : estado.total;
        return lista.slice(0, estado.tamano);
      },

      /** ¿Hay página siguiente? (mismo dato que `haySiguiente`). */
      tieneSiguiente: function () {
        return estado.haySiguiente;
      },

      /** Avanza una página; devuelve `false` si no se puede. */
      siguiente: function () {
        if (!estado.haySiguiente) {
          return false;
        }
        estado.pagina += 1;
        estado.hayAnterior = true;
        return true;
      },

      /** Retrocede una página; devuelve `false` si no se puede. */
      anterior: function () {
        if (!estado.hayAnterior) {
          return false;
        }
        estado.pagina -= 1;
        estado.haySiguiente = false;
        return true;
      },

      /** Va a una página concreta (1-based). */
      irA: function (numeroPagina) {
        var destino = Number(numeroPagina);
        estado.pagina = isFinite(destino) && destino > 0 ? Math.floor(destino) : 1;
        estado.hayAnterior = estado.pagina > 1;
        estado.haySiguiente = false;
        return estado.pagina;
      },

      /** Vuelve a la primera página (para cuando cambian los filtros). */
      reiniciar: function () {
        estado.pagina = 1;
        estado.hayAnterior = false;
        estado.haySiguiente = false;
        return estado;
      }
    };

    return estado;
  }

  Raiz.paginacion = {
    crear: crear,
    MAXIMOS: MAXIMOS,
    MAXIMO_API: MAXIMO_API
  };
})();
