/* =====================================================================
   Ludikard · Capa común · format.js
   ---------------------------------------------------------------------
   Formatos de presentación. Script clásico (no módulo ES) que publica:

       window.Ludikard.format

   | función | qué hace | ejemplo |
   |---------|----------|---------|
   | `dinero(n)` | moneda CRC sin decimales | `dinero(23000)` → `"₡23 000"` |
   | `numero(n)` | número con separadores | `numero(23000)` → `"23 000"` |
   | `porcentajeAFraccion(15)` | porcentaje → fracción (texto, como espera la API) | `"0.15"` |
   | `fraccionAPorcentaje("0.15")` | fracción → porcentaje (número) | `15` |
   | `porcentaje(n)` | porcentaje con símbolo | `"15%"` |
   | `fecha(valor)` | fecha en es-CR | `"03/12/2026"` |
   | `fechaHora(valor)` | fecha y hora en es-CR | `"03/12/2026, 09:27 p. m."` |
   | `codigo(id, opciones)` | código legible derivado del id real | `codigo(1049)` → `"LDK-1049"` |

   Reglas del proyecto: los precios ya **incluyen IVA** (no se calcula nada
   aparte) y el dinero es en colones enteros (sin céntimos). Todos los
  helpers toleran `null`/`undefined`: devuelven `''` (o `null` en los que
   devuelven número).
   ===================================================================== */

(function () {
  'use strict';

  var Raiz = window.Ludikard || (window.Ludikard = {});

  var FORMATO_DINERO = new Intl.NumberFormat('es-CR', {
    style: 'currency',
    currency: 'CRC',
    maximumFractionDigits: 0
  });

  var FORMATO_NUMERO = new Intl.NumberFormat('es-CR', {
    maximumFractionDigits: 0
  });

  var FORMATO_FECHA = new Intl.DateTimeFormat('es-CR', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  });

  var FORMATO_FECHA_HORA = new Intl.DateTimeFormat('es-CR', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  });

  /** Convierte a número; devuelve `null` si no es un número válido. */
  function aNumero(valor) {
    if (valor === null || valor === undefined || valor === '') {
      return null;
    }
    if (typeof valor === 'number') {
      return isFinite(valor) ? valor : null;
    }
    var texto = String(valor).trim().replace(/%/g, '');
    if (!texto) {
      return null;
    }
    var numero = Number(texto);
    return isFinite(numero) ? numero : null;
  }

  /** Convierte a `Date`; devuelve `null` si no hay fecha válida. */
  function aFecha(valor) {
    if (valor === null || valor === undefined || valor === '') {
      return null;
    }
    if (valor instanceof Date) {
      return isNaN(valor.getTime()) ? null : valor;
    }
    var fecha = new Date(valor);
    return isNaN(fecha.getTime()) ? null : fecha;
  }

  /** Dinero en colones, sin decimales. */
  function dinero(valor) {
    if (valor === null || valor === undefined || valor === '') {
      return '';
    }
    var numero = aNumero(valor);
    if (numero === null) {
      return String(valor);
    }
    return FORMATO_DINERO.format(numero);
  }

  /** Número con separadores de miles (sin símbolo de moneda). */
  function numero(valor) {
    var numeroInterno = aNumero(valor);
    if (numeroInterno === null) {
      return valor === null || valor === undefined ? '' : String(valor);
    }
    return FORMATO_NUMERO.format(numeroInterno);
  }

  /**
   * Porcentaje → fracción, **como texto** (la API espera el string).
   * `porcentajeAFraccion(15)` → `"0.15"`.
   */
  function porcentajeAFraccion(valor) {
    var porcentaje = aNumero(valor);
    if (porcentaje === null) {
      return '';
    }
    var fraccion = Math.round((porcentaje / 100) * 1000000) / 1000000;
    return String(fraccion);
  }

  /** Fracción → porcentaje (número). `fraccionAPorcentaje("0.15")` → `15`. */
  function fraccionAPorcentaje(valor) {
    var fraccion = aNumero(valor);
    if (fraccion === null) {
      return null;
    }
    return Math.round(fraccion * 100 * 1000000) / 1000000;
  }

  /** Porcentaje con símbolo: `porcentaje(15)` → `"15%"`. */
  function porcentaje(valor) {
    var numeroInterno = aNumero(valor);
    if (numeroInterno === null) {
      return '';
    }
    return FORMATO_NUMERO.format(numeroInterno) + '%';
  }

  /** Fecha en es-CR (dd/mm/aaaa). `null` → `''`. */
  function fecha(valor) {
    var momento = aFecha(valor);
    if (!momento) {
      return '';
    }
    return FORMATO_FECHA.format(momento);
  }

  /** Fecha y hora en es-CR. `null` → `''`. */
  function fechaHora(valor) {
    var momento = aFecha(valor);
    if (!momento) {
      return '';
    }
    return FORMATO_FECHA_HORA.format(momento);
  }

  /**
   * Código legible **derivado del id real** (solo para mostrar; el backend
   * no guarda códigos de este tipo).
   * `codigo(1049)` → `"LDK-1049"`, `codigo(1)` → `"LDK-0001"`.
   */
  function codigo(id, opciones) {
    var ajustes = opciones || {};
    var prefijo = ajustes.prefijo === undefined ? 'LDK' : ajustes.prefijo;
    var digitos = ajustes.digitos === undefined ? 4 : ajustes.digitos;
    var numeroInterno = aNumero(id);
    var base = numeroInterno === null
      ? String(id === null || id === undefined ? '' : id)
      : String(Math.trunc(numeroInterno)).padStart(digitos, '0');
    return prefijo ? prefijo + '-' + base : base;
  }

  Raiz.format = {
    dinero: dinero,
    numero: numero,
    porcentajeAFraccion: porcentajeAFraccion,
    fraccionAPorcentaje: fraccionAPorcentaje,
    porcentaje: porcentaje,
    fecha: fecha,
    fechaHora: fechaHora,
    codigo: codigo
  };
})();
