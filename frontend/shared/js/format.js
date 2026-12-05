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
   | `fecha(valor)` | fecha en es-CR (hora de Costa Rica) | `"03/12/2026"` |
   | `fechaHora(valor)` | fecha y hora en es-CR (hora de Costa Rica) | `"03/12/2026, 09:27 p. m."` |
   | `fechaCalendario(valor)` | solo la parte de fecha, sin mover de día | `"03/12/2026"` |
   | `codigo(id, opciones)` | código legible derivado del id real | `codigo(1049)` → `"LDK-1049"` |

   Reglas del proyecto: el dinero es en colones enteros (sin céntimos) y
   es el que devuelve la API (el backend no calcula IVA ni otros
   impuestos aparte). Todos los helpers toleran `null`/`undefined`:
   devuelven `''` (o `null` en los que devuelven número).

   **Zona horaria.** El backend devuelve las fechas en **UTC sin sufijo**
   (`2026-12-04T17:49:51`): `fecha()` y `fechaHora()` las interpretan como
   UTC y las muestran en Costa Rica (`America/Costa_Rica`, UTC-6).
   `fechaCalendario()` es para fechas que no son un instante del día
   (`release_date`): usa solo la parte `YYYY-MM-DD`.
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

  /**
   * Zona horaria de presentación: Costa Rica (UTC-6, sin horario de verano
   * desde 1992). El backend guarda y devuelve las fechas en **UTC sin
   * sufijo**, así que hay que interpretarlas como UTC y mostrarlas aquí.
   */
  var ZONA_HORARIA = 'America/Costa_Rica';

  var FORMATO_FECHA = new Intl.DateTimeFormat('es-CR', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone: ZONA_HORARIA
  });

  var FORMATO_FECHA_HORA = new Intl.DateTimeFormat('es-CR', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: ZONA_HORARIA
  });

  /** Fecha de calendario (`YYYY-MM-DD`), sin hora ni conversión de zona. */
  var RE_PARTE_FECHA = /^(\d{4})-(\d{2})-(\d{2})/;

  /** Solo fecha: `2026-12-04` (calendario, no instante). */
  var RE_SOLO_FECHA = /^(\d{4})-(\d{2})-(\d{2})$/;

  /** Fecha y hora **sin zona** (el backend manda UTC sin sufijo). */
  var RE_FECHA_HORA_SIN_ZONA = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d+))?)?$/;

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

  /**
   * Convierte a `Date`; devuelve `null` si no hay fecha válida.
   *
   * El backend manda las fechas en **UTC sin sufijo** (`2026-12-04T17:49:51`),
   * así que un texto de fecha y hora sin zona se interpreta como UTC (se le
   * pega la `Z`) y se muestra después en Costa Rica. Un texto de **solo
   * fecha** (`2026-12-04`) es un calendario, no un instante: se muestra tal
   * cual, sin moverlo de día.
   */
  function aFecha(valor) {
    if (valor === null || valor === undefined || valor === '') {
      return null;
    }
    if (valor instanceof Date) {
      return isNaN(valor.getTime()) ? null : valor;
    }
    if (typeof valor === 'string') {
      var texto = valor.trim();
      if (RE_SOLO_FECHA.test(texto)) {
        var partes = RE_SOLO_FECHA.exec(texto);
        // Mediodía UTC: en Costa Rica siempre sigue siendo el mismo día.
        return new Date(Date.UTC(Number(partes[1]), Number(partes[2]) - 1, Number(partes[3]), 12));
      }
      if (RE_FECHA_HORA_SIN_ZONA.test(texto)) {
        texto = texto.replace(' ', 'T') + 'Z';
        var fechaUtc = new Date(texto);
        return isNaN(fechaUtc.getTime()) ? null : fechaUtc;
      }
    }
    var fecha = new Date(valor);
    return isNaN(fecha.getTime()) ? null : fecha;
  }

  /**
   * Fecha de calendario (sin hora): usa solo la parte `YYYY-MM-DD` del
   * valor, sin convertir de zona. Es lo que corresponde a fechas como
   * `release_date` (fecha de lanzamiento), que no son un instante del día.
   */
  function fechaCalendario(valor) {
    if (valor === null || valor === undefined || valor === '') {
      return '';
    }
    var texto = String(valor).trim();
    var partes = RE_PARTE_FECHA.exec(texto);
    if (partes) {
      var calendario = new Date(Date.UTC(Number(partes[1]), Number(partes[2]) - 1, Number(partes[3]), 12));
      return FORMATO_FECHA.format(calendario);
    }
    var momento = aFecha(valor);
    return momento ? FORMATO_FECHA.format(momento) : '';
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

  /** Fecha en es-CR (dd/mm/aaaa), hora de Costa Rica. `null` → `''`. */
  function fecha(valor) {
    var momento = aFecha(valor);
    if (!momento) {
      return '';
    }
    return FORMATO_FECHA.format(momento);
  }

  /** Fecha y hora en es-CR, hora de Costa Rica. `null` → `''`. */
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
    fechaCalendario: fechaCalendario,
    codigo: codigo
  };
})();
