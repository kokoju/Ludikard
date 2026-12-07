/* =====================================================================
   Ludikard · Admin · Auditoría (A10)
   ---------------------------------------------------------------------
   Bitácora real de cambios de campo (`GET /auditoria`) con filtros de
   entidad, ID de entidad y rango de fechas. La paginación pide una fila
   extra (limit + 1) y el inspector muestra únicamente datos del registro
   seleccionado.
   ===================================================================== */

(function () {
  'use strict';

  var ENTIDADES_INICIALES = ['products', 'order', 'reviews'];
  var paginacion = Ludikard.paginacion.crear({clave: 'auditoria', tamano: 10});
  var entidadesConocidas = new Set(ENTIDADES_INICIALES);
  var registrosVisibles = [];
  var registroSeleccionado = null;
  var cargando = false;

  function elemento(id) {
    return document.getElementById(id);
  }

  function etiquetaCampo(registro) {
    if (registro.action === 'eliminar_resena') return 'Eliminación de reseña';
    if (registro.action === 'editar_resena') {
      return 'Edición de reseña · ' + (registro.field_name === 'score' ? 'Calificación' : 'Comentario');
    }
    return valorTexto(registro.field_name);
  }

  function valorTexto(valor) {
    if (valor === null || valor === undefined || valor === '') {
      return '—';
    }
    return String(valor);
  }

  function momentoUtc(valor) {
    if (!valor) {
      return null;
    }
    var texto = String(valor).trim().replace(' ', 'T');
    if (!/(Z|[+-]\d{2}:?\d{2})$/i.test(texto)) {
      texto += 'Z';
    }
    var fecha = new Date(texto);
    return isNaN(fecha.getTime()) ? null : fecha;
  }

  function tiempoRelativo(valor) {
    var momento = momentoUtc(valor);
    if (!momento) {
      return 'Fecha no disponible';
    }
    var segundos = Math.max(0, Math.floor((Date.now() - momento.getTime()) / 1000));
    if (segundos < 60) {
      return 'Ahora';
    }
    var minutos = Math.floor(segundos / 60);
    if (minutos < 60) {
      return 'Hace ' + minutos + (minutos === 1 ? ' min' : ' min');
    }
    var horas = Math.floor(minutos / 60);
    if (horas < 24) {
      return 'Hace ' + horas + (horas === 1 ? ' h' : ' h');
    }
    var dias = Math.floor(horas / 24);
    return 'Hace ' + dias + (dias === 1 ? ' d' : ' d');
  }

  function fechaCompleta(valor) {
    var texto = Ludikard.format.fechaHora(valor);
    return texto || 'Fecha no disponible';
  }

  function leerFiltros() {
    var entidadId = elemento('auditoriaEntidadId').value.trim();
    var desde = elemento('auditoriaDesde').value;
    var hasta = elemento('auditoriaHasta').value;
    var filtros = {
      entidad: elemento('auditoriaEntidad').value || undefined,
      entidad_id: entidadId === '' ? undefined : Number(entidadId),
      desde: desde || undefined,
      hasta: hasta || undefined
    };

    if (entidadId !== '' && (!Number.isInteger(filtros.entidad_id) || filtros.entidad_id < 1)) {
      return null;
    }
    if (desde && hasta && desde > hasta) {
      return null;
    }
    return filtros;
  }

  function marcarValidacionLocal() {
    var entidadId = elemento('auditoriaEntidadId');
    var desde = elemento('auditoriaDesde');
    var hasta = elemento('auditoriaHasta');
    [entidadId, desde, hasta].forEach(function (campo) {
      campo.removeAttribute('aria-invalid');
      if (campo.__ludikardError) {
        campo.__ludikardError.remove();
        campo.__ludikardError = null;
      }
    });

    if (entidadId.value.trim() !== '' && (!Number.isInteger(Number(entidadId.value)) || Number(entidadId.value) < 1)) {
      entidadId.setAttribute('aria-invalid', 'true');
    }
    if (desde.value && hasta.value && desde.value > hasta.value) {
      hasta.setAttribute('aria-invalid', 'true');
    }
  }

  function marcarPestanasActivas() {
    var entidad = elemento('auditoriaEntidad').value;
    var botones = elemento('auditoriaTabs').querySelectorAll('[data-entidad]');
    botones.forEach(function (boton) {
      var activo = boton.getAttribute('data-entidad') === entidad;
      boton.classList.toggle('bg-primary', activo);
      boton.classList.toggle('text-on-primary', activo);
      boton.classList.toggle('shadow-sm', activo);
      boton.classList.toggle('text-on-surface-variant', !activo);
    });
  }

  function agregarEntidad(value) {
    var entidad = String(value || '').trim();
    if (!entidad || entidadesConocidas.has(entidad)) {
      return;
    }
    entidadesConocidas.add(entidad);
    var opcion = document.createElement('option');
    opcion.value = entidad;
    opcion.textContent = entidad;
    elemento('auditoriaEntidad').appendChild(opcion);

    var boton = document.createElement('button');
    boton.type = 'button';
    boton.className = 'px-space-md py-2 rounded-lg font-title-sm text-title-sm text-on-surface-variant hover:bg-surface-container hover:text-on-surface transition-all flex items-center gap-2 whitespace-nowrap';
    boton.setAttribute('data-entidad', entidad);
    boton.textContent = entidad;
    elemento('auditoriaTabs').appendChild(boton);
  }

  function actualizarEntidades(registros) {
    registros.forEach(function (registro) {
      agregarEntidad(registro.entity_name);
    });
    marcarPestanasActivas();
  }

  function crearCelda(texto, clases) {
    var celda = document.createElement('td');
    celda.className = clases || 'py-space-sm px-space-xs';
    celda.textContent = texto;
    return celda;
  }

  function pintarEstadoTabla(tipo, opciones) {
    var cuerpo = elemento('auditoriaTableBody');
    cuerpo.textContent = '';
    var fila = document.createElement('tr');
    var celda = document.createElement('td');
    celda.colSpan = 8;
    celda.className = 'px-space-md py-space-sm';
    fila.appendChild(celda);
    cuerpo.appendChild(fila);

    if (tipo === 'cargando') {
      Ludikard.ui.cargando(celda, {mensaje: 'Cargando auditoría…'});
    } else if (tipo === 'vacio') {
      Ludikard.ui.vacio(celda, {
        mensaje: 'No hay registros de auditoría para los filtros actuales',
        detalle: 'Prueba con otro rango de fechas o con otra entidad.'
      });
    } else {
      var ajustes = opciones || {};
      Ludikard.ui.error(celda, {
        mensaje: ajustes.mensaje || 'No se pudo cargar la auditoría',
        detalle: ajustes.detalle || '',
        reintentar: ajustes.reintentar
      });
    }
  }

  function pintarFilas(registros) {
    var cuerpo = elemento('auditoriaTableBody');
    cuerpo.textContent = '';

    registros.forEach(function (registro) {
      var fila = document.createElement('tr');
      fila.className = 'hover:bg-surface-container-low transition-colors';
      fila.setAttribute('data-auditoria-id', String(registro.id));

      var registroCelda = document.createElement('td');
      registroCelda.className = 'py-space-sm px-space-md';
      var id = document.createElement('div');
      id.className = 'font-code-sql font-bold text-primary';
      id.textContent = '#' + registro.id;
      var relativo = document.createElement('div');
      relativo.className = 'font-code-sql text-[11px] text-outline';
      relativo.textContent = tiempoRelativo(registro.changed_at);
      registroCelda.appendChild(id);
      registroCelda.appendChild(relativo);
      fila.appendChild(registroCelda);

      var entidadCelda = document.createElement('td');
      entidadCelda.className = 'py-space-sm px-space-xs';
      var entidad = document.createElement('div');
      entidad.className = 'font-code-sql text-[12px] font-bold text-on-surface';
      entidad.textContent = valorTexto(registro.entity_name);
      var entidadId = document.createElement('div');
      entidadId.className = 'font-code-sql text-[11px] text-outline';
      entidadId.textContent = 'ID ' + valorTexto(registro.entity_id);
      entidadCelda.appendChild(entidad);
      entidadCelda.appendChild(entidadId);
      fila.appendChild(entidadCelda);

      fila.appendChild(crearCelda(etiquetaCampo(registro), 'py-space-sm px-space-xs font-code-sql text-[12px] text-on-surface'));
      fila.appendChild(crearCelda(valorTexto(registro.old_value), 'py-space-sm px-space-xs text-on-surface-variant break-words max-w-[180px]'));
      fila.appendChild(crearCelda(valorTexto(registro.new_value), 'py-space-sm px-space-xs font-semibold text-on-surface break-words max-w-[180px]'));
      fila.appendChild(crearCelda(registro.changed_by === null || registro.changed_by === undefined ? 'No disponible' : 'Usuario ' + registro.changed_by, 'py-space-sm px-space-xs font-code-sql text-[12px] text-on-surface-variant'));

      var cuandoCelda = document.createElement('td');
      cuandoCelda.className = 'py-space-sm px-space-xs';
      var cuando = document.createElement('div');
      cuando.className = 'font-code-sql text-[12px] text-on-surface';
      cuando.textContent = fechaCompleta(registro.changed_at);
      cuando.title = tiempoRelativo(registro.changed_at);
      cuandoCelda.appendChild(cuando);
      fila.appendChild(cuandoCelda);

      var accionCelda = document.createElement('td');
      accionCelda.className = 'py-space-sm px-space-md text-right';
      var boton = document.createElement('button');
      boton.type = 'button';
      boton.className = 'px-2.5 py-1.5 rounded-lg bg-surface-container hover:bg-primary hover:text-on-primary font-title-sm text-[12px] text-on-surface transition-colors';
      boton.setAttribute('data-ver-auditoria', String(registro.id));
      boton.textContent = 'Ver cambio';
      accionCelda.appendChild(boton);
      fila.appendChild(accionCelda);

      cuerpo.appendChild(fila);
    });
  }

  function pintarInspectorVacio() {
    var destino = elemento('auditoriaInspector');
    destino.textContent = '';
    var encabezado = document.createElement('div');
    encabezado.className = 'flex items-center gap-1.5';
    var icono = document.createElement('span');
    icono.className = 'material-symbols-outlined text-primary text-[20px]';
    icono.textContent = 'troubleshoot';
    var titulo = document.createElement('h3');
    titulo.className = 'font-title-sm text-title-sm font-bold text-on-surface';
    titulo.textContent = 'Inspector del evento';
    encabezado.appendChild(icono);
    encabezado.appendChild(titulo);
    destino.appendChild(encabezado);
    var estado = document.createElement('div');
    destino.appendChild(estado);
    Ludikard.ui.vacio(estado, {
      mensaje: 'Selecciona un cambio',
      detalle: 'La entidad, el campo, los valores y el actor aparecerán aquí.'
    });
  }

  function crearDatoInspector(etiqueta, valor) {
    var fila = document.createElement('div');
    fila.className = 'flex justify-between gap-3 py-1';
    var nombre = document.createElement('span');
    nombre.className = 'text-outline';
    nombre.textContent = etiqueta;
    var dato = document.createElement('span');
    dato.className = 'font-bold text-on-surface text-right break-words';
    dato.textContent = valor;
    fila.appendChild(nombre);
    fila.appendChild(dato);
    return fila;
  }

  function crearValorInspector(etiqueta, valor, clase) {
    var bloque = document.createElement('div');
    bloque.className = 'rounded-lg p-3 ' + clase;
    var nombre = document.createElement('div');
    nombre.className = 'font-label-sm text-label-sm uppercase tracking-wider font-bold opacity-75';
    nombre.textContent = etiqueta;
    var dato = document.createElement('div');
    dato.className = 'font-code-sql text-[12px] font-bold mt-1 break-words';
    dato.textContent = valor;
    bloque.appendChild(nombre);
    bloque.appendChild(dato);
    return bloque;
  }

  function pintarInspector(registro) {
    var destino = elemento('auditoriaInspector');
    destino.textContent = '';

    var encabezado = document.createElement('div');
    encabezado.className = 'flex items-start justify-between pb-space-xs border-b border-surface-container mb-space-sm';
    var tituloBloque = document.createElement('div');
    var titulo = document.createElement('h3');
    titulo.className = 'font-title-sm text-title-sm font-bold text-on-surface';
    titulo.textContent = 'Inspector del evento';
    var id = document.createElement('div');
    id.className = 'font-code-sql text-[12px] font-bold text-primary mt-0.5';
    id.textContent = 'Registro #' + registro.id;
    tituloBloque.appendChild(titulo);
    tituloBloque.appendChild(id);
    encabezado.appendChild(tituloBloque);
    destino.appendChild(encabezado);

    var resumen = document.createElement('div');
    resumen.className = 'bg-surface-container-low rounded-lg p-space-xs font-code-sql text-[11px] mb-space-sm space-y-1';
    resumen.appendChild(crearDatoInspector('Entidad', valorTexto(registro.entity_name)));
    resumen.appendChild(crearDatoInspector('ID de entidad', valorTexto(registro.entity_id)));
    resumen.appendChild(crearDatoInspector('Cambio', etiquetaCampo(registro)));
    if (registro.product_id != null) {
      resumen.appendChild(crearDatoInspector('Producto', String(registro.product_id)));
    }
    resumen.appendChild(crearDatoInspector('Actor', registro.changed_by === null || registro.changed_by === undefined ? 'No disponible' : 'Usuario ' + registro.changed_by));
    resumen.appendChild(crearDatoInspector('Cuándo', fechaCompleta(registro.changed_at)));
    resumen.appendChild(crearDatoInspector('Tiempo relativo', tiempoRelativo(registro.changed_at)));
    destino.appendChild(resumen);

    var etiqueta = document.createElement('span');
    etiqueta.className = 'font-label-md text-label-md uppercase tracking-wider text-on-surface-variant font-bold block mb-1.5';
    etiqueta.textContent = 'Valor anterior → nuevo';
    destino.appendChild(etiqueta);

    var comparacion = document.createElement('div');
    comparacion.className = 'grid grid-cols-1 sm:grid-cols-2 gap-space-xs mb-space-sm';
    comparacion.appendChild(crearValorInspector('Valor anterior', valorTexto(registro.old_value), 'bg-surface-container text-on-surface'));
    comparacion.appendChild(crearValorInspector('Valor nuevo', valorTexto(registro.new_value), 'bg-tertiary-fixed/30 text-on-surface'));
    destino.appendChild(comparacion);
  }

  function actualizarPaginacion() {
    var total = registrosVisibles.length;
    elemento('auditoriaConteo').textContent = total + (total === 1 ? ' registro en la página' : ' registros en la página');
    elemento('auditoriaResumen').textContent = 'Página ' + paginacion.pagina + ' · ' + total + (total === 1 ? ' registro' : ' registros');
    elemento('auditoriaPagActual').textContent = String(paginacion.pagina);
    elemento('auditoriaPagAnterior').disabled = !paginacion.hayAnterior;
    elemento('auditoriaPagSiguiente').disabled = !paginacion.haySiguiente;
  }

  function seleccionarRegistro(id) {
    var registro = registrosVisibles.find(function (item) {
      return String(item.id) === String(id);
    });
    if (!registro) {
      return;
    }
    registroSeleccionado = registro;
    var filas = elemento('auditoriaTableBody').querySelectorAll('tr[data-auditoria-id]');
    filas.forEach(function (fila) {
      fila.classList.toggle('bg-primary/5', fila.getAttribute('data-auditoria-id') === String(id));
    });
    pintarInspector(registro);
  }

  async function cargarAuditoria(opciones) {
    if (cargando) {
      return;
    }
    var ajustes = opciones || {};
    marcarValidacionLocal();
    var filtros = leerFiltros();
    if (!filtros) {
      pintarEstadoTabla('error', {
        mensaje: 'Revisa los filtros aplicados',
        detalle: 'El ID debe ser un entero positivo y «Desde» no puede ser posterior a «Hasta».'
      });
      elemento('auditoriaConteo').textContent = 'Filtros inválidos';
      return;
    }

    cargando = true;
    if (ajustes.reiniciar !== false) {
      paginacion.reiniciar();
    }
    registrosVisibles = [];
    registroSeleccionado = null;
    pintarInspectorVacio();
    pintarEstadoTabla('cargando');
    elemento('auditoriaConteo').textContent = 'Cargando…';

    var consulta = Object.assign({}, filtros, paginacion.query());
    try {
      var respuesta = await Ludikard.api.request('GET', '/auditoria', {query: consulta});
      var filas = Array.isArray(respuesta) ? respuesta : [];
      registrosVisibles = paginacion.aplicar(filas);
      actualizarEntidades(filas);
      if (registrosVisibles.length === 0) {
        pintarEstadoTabla('vacio');
      } else {
        pintarFilas(registrosVisibles);
      }
      actualizarPaginacion();
    } catch (error) {
      registrosVisibles = [];
      actualizarPaginacion();
      if (error && error.status === 422) {
        Ludikard.ui.pintarErroresValidacion(error, {
          entidad: '#auditoriaEntidad',
          entidad_id: '#auditoriaEntidadId',
          desde: '#auditoriaDesde',
          hasta: '#auditoriaHasta'
        });
      }
      pintarEstadoTabla('error', {
        mensaje: error && error.mensaje ? error.mensaje : 'No se pudo cargar la auditoría',
        reintentar: function () { cargarAuditoria({reiniciar: false}); }
      });
      elemento('auditoriaConteo').textContent = 'Error al cargar';
    } finally {
      cargando = false;
    }
  }

  function conectarEventos() {
    elemento('auditoriaTabs').addEventListener('click', function (evento) {
      var boton = evento.target.closest('[data-entidad]');
      if (!boton) {
        return;
      }
      elemento('auditoriaEntidad').value = boton.getAttribute('data-entidad') || '';
      marcarPestanasActivas();
      cargarAuditoria();
    });

    elemento('auditoriaEntidad').addEventListener('change', function () {
      marcarPestanasActivas();
    });

    elemento('btnAplicarAuditoria').addEventListener('click', function () {
      cargarAuditoria();
    });

    elemento('btnRefrescarAuditoria').addEventListener('click', function () {
      cargarAuditoria({reiniciar: false});
    });

    elemento('auditoriaEntidadId').addEventListener('keydown', function (evento) {
      if (evento.key === 'Enter') {
        evento.preventDefault();
        cargarAuditoria();
      }
    });

    elemento('auditoriaTableBody').addEventListener('click', function (evento) {
      var boton = evento.target.closest('[data-ver-auditoria]');
      if (boton) {
        seleccionarRegistro(boton.getAttribute('data-ver-auditoria'));
      }
    });

    elemento('auditoriaPagAnterior').addEventListener('click', function () {
      if (paginacion.anterior()) {
        cargarAuditoria({reiniciar: false});
      }
    });

    elemento('auditoriaPagSiguiente').addEventListener('click', function () {
      if (paginacion.siguiente()) {
        cargarAuditoria({reiniciar: false});
      }
    });
  }

  document.addEventListener('DOMContentLoaded', function () {
    if (!Ludikard.auth.requerirAdmin()) {
      return;
    }
    conectarEventos();
    marcarPestanasActivas();
    pintarInspectorVacio();
    cargarAuditoria();
  });
})();
