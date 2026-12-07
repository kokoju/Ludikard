/* =====================================================================
   Ludikard · Admin · Reportes (A11)
   ---------------------------------------------------------------------
   Informes 1, 2, 3, 6 y 10 conectados a sus fuentes reales. Cada tabla
   conserva las columnas entregadas por la API y los KPI se calculan en
   cliente únicamente con los datos descargados. CSV y Excel reutilizan
   los filtros de la fuente que se está exportando.
   ===================================================================== */

(function () {
  'use strict';

  var ESTADOS_PEDIDO = {
    pending: 'Pendiente',
    confirmed: 'Confirmado',
    processing: 'En preparación',
    shipped: 'Enviado',
    delivered: 'Entregado',
    completed: 'Completado',
    cancelled: 'Cancelado',
    refunded: 'Reembolsado'
  };

  var ESTADOS_DEVOLUCION = {
    solicitada: 'Solicitada',
    aprobada: 'Aprobada',
    rechazada: 'Rechazada',
    completada: 'Completada'
  };

  var reporteActivo = '1';
  var generacionCarga = 0;
  var paginacionDevoluciones = Ludikard.paginacion.crear({clave: 'default', tamano: 10});
  var categorias = [];
  var bodegas = [];

  function elemento(id) {
    return document.getElementById(id);
  }

  function numeroSeguro(valor) {
    var numero = Number(valor);
    return isFinite(numero) ? numero : 0;
  }

  function valorTexto(valor) {
    if (valor === null || valor === undefined || valor === '') {
      return '—';
    }
    return String(valor);
  }

  function porcentajeTexto(valor) {
    if (valor === null || valor === undefined || valor === '') {
      return '—';
    }
    var numero = Number(valor);
    if (!isFinite(numero)) {
      return '—';
    }
    return (numero > 0 ? '+' : '') + Ludikard.format.porcentaje(numero);
  }

  function mesTexto(mes) {
    var numero = numeroSeguro(mes);
    if (!numero) {
      return '—';
    }
    return new Intl.DateTimeFormat('es-CR', {month: 'long', timeZone: 'UTC'}).format(new Date(Date.UTC(2020, numero - 1, 1)));
  }

  function fechaActualCostaRica() {
    var partes = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Costa_Rica',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).formatToParts(new Date());
    var valores = {};
    partes.forEach(function (parte) {
      if (parte.type !== 'literal') {
        valores[parte.type] = parte.value;
      }
    });
    return {
      anio: Number(valores.year),
      mes: Number(valores.month),
      dia: Number(valores.day)
    };
  }

  function dosDigitos(valor) {
    return String(valor).padStart(2, '0');
  }

  function valoresPorDefecto() {
    var actual = fechaActualCostaRica();
    return {
      desde: actual.anio + '-01-01',
      hasta: actual.anio + '-12-31',
      anio: String(actual.anio),
      categoria: '',
      bodega: '',
      estado: ''
    };
  }

  function columna(clave, etiqueta, render, alineacion) {
    return {clave: clave, etiqueta: etiqueta, render: render, alineacion: alineacion || ''};
  }

  var REPORTES = {
    '1': {
      titulo: 'Ventas',
      visibles: {desde: true, hasta: true, anio: true, categoria: false, bodega: false, estado: true},
      nota: 'El detalle usa desde/hasta y estado; la evolución y la comparación usan el año.',
      fuentes: [
        {
          clave: 'r10',
          titulo: 'Detalle de pedidos',
          alcance: 'Pedidos creados entre las fechas seleccionadas.',
          endpoint: '/reportes/r10/resumen-pedidos',
          exportCode: 'r10',
          filtros: ['desde', 'hasta', 'estado'],
          columnas: [
            columna('pedido_id', 'Pedido', function (fila) { return Ludikard.format.codigo(fila.pedido_id); }),
            columna('cliente_nombre', 'Cliente', function (fila) { return valorTexto(fila.cliente_nombre); }),
            columna('estado', 'Estado', function (fila) { return ESTADOS_PEDIDO[fila.estado] || valorTexto(fila.estado); }),
            columna('numero_lineas', 'Líneas', function (fila) { return Ludikard.format.numero(fila.numero_lineas); }, 'text-right'),
            columna('total', 'Total', function (fila) { return Ludikard.format.dinero(fila.total); }, 'text-right'),
            columna('fecha', 'Fecha', function (fila) { return Ludikard.format.fecha(fila.fecha); })
          ]
        },
        {
          clave: 'r4',
          titulo: 'Evolución mensual',
          alcance: 'Ventas, pedidos y ticket promedio por mes.',
          endpoint: '/reportes/r4/evolucion-mensual',
          exportCode: 'r4',
          filtros: ['anio'],
          columnas: [
            columna('anio', 'Año', function (fila) { return valorTexto(fila.anio); }),
            columna('mes', 'Mes', function (fila) { return mesTexto(fila.mes); }),
            columna('total_vendido', 'Ventas', function (fila) { return Ludikard.format.dinero(fila.total_vendido); }, 'text-right'),
            columna('cantidad_pedidos', 'Pedidos', function (fila) { return Ludikard.format.numero(fila.cantidad_pedidos); }, 'text-right'),
            columna('ticket_promedio', 'Ticket promedio', function (fila) { return Ludikard.format.dinero(fila.ticket_promedio); }, 'text-right')
          ]
        },
        {
          clave: 'r9',
          titulo: 'Comparación temporal',
          alcance: 'Ventas y variación de cada mes contra el mes anterior.',
          endpoint: '/reportes/r9/comparacion-temporal',
          exportCode: 'r9',
          filtros: ['anio'],
          columnas: [
            columna('anio', 'Año', function (fila) { return valorTexto(fila.anio); }),
            columna('mes', 'Mes', function (fila) { return mesTexto(fila.mes); }),
            columna('ventas', 'Ventas', function (fila) { return Ludikard.format.dinero(fila.ventas); }, 'text-right'),
            columna('variacion_absoluta', 'Variación absoluta', function (fila) { return Ludikard.format.dinero(fila.variacion_absoluta); }, 'text-right'),
            columna('variacion_porcentual', 'Variación', function (fila) { return porcentajeTexto(fila.variacion_porcentual); }, 'text-right')
          ]
        }
      ]
    },
    '2': {
      titulo: 'Rentabilidad',
      visibles: {desde: false, hasta: false, anio: true, categoria: true, bodega: false, estado: false},
      nota: 'La rentabilidad usa año y categoría; las ventas por marca usan el año.',
      fuentes: [
        {
          clave: 'r7',
          titulo: 'Rentabilidad por producto',
          alcance: 'Ingresos, costo histórico y utilidad por producto.',
          endpoint: '/reportes/r7/rentabilidad',
          exportCode: 'r7',
          filtros: ['anio', 'categoria'],
          columnas: [
            columna('producto_nombre', 'Producto', function (fila) { return valorTexto(fila.producto_nombre); }),
            columna('categoria_nombre', 'Categoría', function (fila) { return valorTexto(fila.categoria_nombre); }),
            columna('ingresos', 'Ingresos', function (fila) { return Ludikard.format.dinero(fila.ingresos); }, 'text-right'),
            columna('costo_historico', 'Costo histórico', function (fila) { return Ludikard.format.dinero(fila.costo_historico); }, 'text-right'),
            columna('utilidad_bruta', 'Utilidad bruta', function (fila) { return Ludikard.format.dinero(fila.utilidad_bruta); }, 'text-right'),
            columna('unidades_vendidas', 'Unidades vendidas', function (fila) { return Ludikard.format.numero(fila.unidades_vendidas); }, 'text-right')
          ]
        },
        {
          clave: 'r3',
          titulo: 'Ventas por marca',
          alcance: 'Ventas y pedidos por mes y marca.',
          endpoint: '/reportes/r3/ventas-mensuales-marca',
          exportCode: 'r3',
          filtros: ['anio'],
          columnas: [
            columna('anio', 'Año', function (fila) { return valorTexto(fila.anio); }),
            columna('mes', 'Mes', function (fila) { return mesTexto(fila.mes); }),
            columna('marca_nombre', 'Marca', function (fila) { return valorTexto(fila.marca_nombre); }),
            columna('total_vendido', 'Ventas', function (fila) { return Ludikard.format.dinero(fila.total_vendido); }, 'text-right'),
            columna('cantidad_pedidos', 'Pedidos', function (fila) { return Ludikard.format.numero(fila.cantidad_pedidos); }, 'text-right')
          ]
        }
      ]
    },
    '3': {
      titulo: 'Inventario crítico',
      visibles: {desde: false, hasta: false, anio: false, categoria: false, bodega: true, estado: false},
      nota: 'El informe usa la bodega seleccionada y las existencias actuales.',
      fuentes: [
        {
          clave: 'r6',
          titulo: 'Inventario crítico',
          alcance: 'Existencias por debajo del mínimo y reposición estimada.',
          endpoint: '/reportes/r6/inventario-critico',
          exportCode: 'r6',
          filtros: ['bodega'],
          columnas: [
            columna('producto_nombre', 'Producto', function (fila) { return valorTexto(fila.producto_nombre); }),
            columna('bodega_nombre', 'Bodega', function (fila) { return valorTexto(fila.bodega_nombre); }),
            columna('existencia_actual', 'Existencia actual', function (fila) { return Ludikard.format.numero(fila.existencia_actual); }, 'text-right'),
            columna('minimo_stock', 'Mínimo', function (fila) { return Ludikard.format.numero(fila.minimo_stock); }, 'text-right'),
            columna('unidades_faltantes', 'Unidades faltantes', function (fila) { return Ludikard.format.numero(fila.unidades_faltantes); }, 'text-right'),
            columna('estimacion_reposicion', 'Estimación de reposición', function (fila) { return Ludikard.format.numero(fila.estimacion_reposicion); }, 'text-right')
          ]
        }
      ]
    },
    '6': {
      titulo: 'Clientes',
      visibles: {desde: true, hasta: true, anio: false, categoria: false, bodega: false, estado: false},
      nota: 'Todos los datos de clientes usan el rango de fechas seleccionado.',
      fuentes: [
        {
          clave: 'r1',
          titulo: 'Clientes con mayor compra',
          alcance: 'Top de clientes por monto dentro del rango.',
          endpoint: '/reportes/r1/top-clientes',
          exportCode: 'r1',
          filtros: ['desde', 'hasta'],
          columnas: [
            columna('cliente_nombre', 'Cliente', function (fila) { return valorTexto(fila.cliente_nombre); }),
            columna('monto_comprado', 'Monto comprado', function (fila) { return Ludikard.format.dinero(fila.monto_comprado); }, 'text-right'),
            columna('cantidad_pedidos', 'Pedidos', function (fila) { return Ludikard.format.numero(fila.cantidad_pedidos); }, 'text-right'),
            columna('productos_diferentes', 'Productos diferentes', function (fila) { return Ludikard.format.numero(fila.productos_diferentes); }, 'text-right')
          ]
        },
        {
          clave: 'r8',
          titulo: 'Clientes sin compras',
          alcance: 'Clientes sin pedidos dentro del rango.',
          endpoint: '/reportes/r8/clientes-sin-compras',
          exportCode: 'r8',
          filtros: ['desde', 'hasta'],
          columnas: [
            columna('cliente_nombre', 'Cliente', function (fila) { return valorTexto(fila.cliente_nombre); }),
            columna('email', 'Correo', function (fila) { return valorTexto(fila.email); }),
            columna('total_pedidos', 'Pedidos en el rango', function (fila) { return Ludikard.format.numero(fila.total_pedidos); }, 'text-right')
          ]
        },
        {
          clave: 'r2',
          titulo: 'Matriz cliente × categoría',
          alcance: 'Monto comprado por cliente y categoría.',
          endpoint: '/reportes/r2/matriz-cliente-categoria',
          exportCode: 'r2',
          filtros: ['desde', 'hasta'],
          columnas: [
            columna('cliente_nombre', 'Cliente', function (fila) { return valorTexto(fila.cliente_nombre); }),
            columna('categoria_nombre', 'Categoría', function (fila) { return valorTexto(fila.categoria_nombre); }),
            columna('total_comprado', 'Total comprado', function (fila) { return Ludikard.format.dinero(fila.total_comprado); }, 'text-right')
          ]
        }
      ]
    },
    '10': {
      titulo: 'Reembolsos',
      visibles: {desde: true, hasta: true, anio: false, categoria: false, bodega: false, estado: true},
      nota: 'El informe usa las fechas y el estado de la solicitud de devolución.',
      fuentes: [
        {
          clave: 'devoluciones',
          titulo: 'Solicitudes de devolución',
          alcance: 'Devoluciones registradas y su monto total.',
          endpoint: '/devoluciones/admin/listar',
          exportCode: null,
          filtros: ['desde', 'hasta', 'estado'],
          paginado: true,
          columnas: [
            columna('id', 'Devolución', function (fila) { return Ludikard.format.codigo(fila.id, {prefijo: 'DEV'}); }),
            columna('order_id', 'Pedido', function (fila) { return Ludikard.format.codigo(fila.order_id); }),
            columna('user_name', 'Cliente', function (fila) { return valorTexto(fila.user_name); }),
            columna('reason', 'Motivo', function (fila) { return valorTexto(fila.reason); }),
            columna('status', 'Estado', function (fila) { return ESTADOS_DEVOLUCION[fila.status] || valorTexto(fila.status); }),
            columna('total_amount', 'Monto', function (fila) { return Ludikard.format.dinero(fila.total_amount); }, 'text-right'),
            columna('requested_at', 'Solicitada', function (fila) { return Ludikard.format.fechaHora(fila.requested_at); })
          ]
        }
      ]
    }
  };

  function leerFiltros() {
    var desde = elemento('reportesDesde').value;
    var hasta = elemento('reportesHasta').value;
    var anio = Number(elemento('reportesAnio').value);
    var categoria = elemento('reportesCategoria').value;
    var bodega = elemento('reportesBodega').value;
    var estado = elemento('reportesEstado').value;

    if (desde && hasta && desde > hasta) {
      return null;
    }
    if (!Number.isInteger(anio) || anio < 2000 || anio > 2100) {
      return null;
    }
    return {
      desde: desde || undefined,
      hasta: hasta || undefined,
      anio: anio,
      categoria_id: categoria ? Number(categoria) : undefined,
      bodega_id: bodega ? Number(bodega) : undefined,
      estado: estado || undefined
    };
  }

  function parametrosFuente(fuente, filtros) {
    var query = {};
    fuente.filtros.forEach(function (filtro) {
      if (filtro === 'desde') {
        query.desde = filtros.desde;
      } else if (filtro === 'hasta') {
        query.hasta = filtros.hasta;
      } else if (filtro === 'anio') {
        query.anio = filtros.anio;
      } else if (filtro === 'categoria') {
        query.categoria_id = filtros.categoria_id;
      } else if (filtro === 'bodega') {
        query.bodega_id = filtros.bodega_id;
      } else if (filtro === 'estado') {
        query.estado = filtros.estado;
      }
    });
    return query;
  }

  function actualizarFiltrosVisibles() {
    var reporte = REPORTES[reporteActivo];
    Object.keys(reporte.visibles).forEach(function (clave) {
      var wrapper = elemento('reportesWrap' + clave.charAt(0).toUpperCase() + clave.slice(1));
      wrapper.classList.toggle('hidden', !reporte.visibles[clave]);
    });
    elemento('reportesNotaFiltros').textContent = reporte.nota;
    elemento('reportesKpiTitulo').textContent = 'Indicadores · ' + tituloInforme(reporteActivo);
    actualizarRotuloPeriodo();
    poblarEstados();
  }

  function actualizarRotuloPeriodo() {
    var desde = elemento('reportesDesde').value;
    var hasta = elemento('reportesHasta').value;
    var anio = elemento('reportesAnio').value;
    var partes = [];
    if (desde) {
      partes.push(Ludikard.format.fecha(desde));
    }
    if (hasta) {
      partes.push(Ludikard.format.fecha(hasta));
    }
    if (anio) {
      partes.push('Año ' + anio);
    }
    elemento('reportesPeriodoKpis').textContent = partes.join(' · ');
  }

  function poblarEstados() {
    var selector = elemento('reportesEstado');
    var valorActual = selector.value;
    selector.textContent = '';
    var primera = document.createElement('option');
    primera.value = '';
    primera.textContent = 'Todos';
    selector.appendChild(primera);

    var valores = reporteActivo === '1'
      ? Object.keys(ESTADOS_PEDIDO)
      : (reporteActivo === '10' ? Object.keys(ESTADOS_DEVOLUCION) : []);
    valores.forEach(function (valor) {
      var opcion = document.createElement('option');
      opcion.value = valor;
      opcion.textContent = reporteActivo === '1' ? ESTADOS_PEDIDO[valor] : ESTADOS_DEVOLUCION[valor];
      selector.appendChild(opcion);
    });
    if (valores.indexOf(valorActual) !== -1) {
      selector.value = valorActual;
    }
  }

  function pintarEstado(contenedor, tipo, opciones) {
    var ajustes = opciones || {};
    if (tipo === 'cargando') {
      Ludikard.ui.cargando(contenedor, {mensaje: ajustes.mensaje || 'Cargando…'});
    } else if (tipo === 'vacio') {
      Ludikard.ui.vacio(contenedor, {
        mensaje: ajustes.mensaje || 'No hay información para mostrar',
        detalle: ajustes.detalle || ''
      });
    } else {
      Ludikard.ui.error(contenedor, {
        mensaje: ajustes.mensaje || 'No se pudo cargar la información',
        detalle: ajustes.detalle || '',
        reintentar: ajustes.reintentar
      });
    }
  }

  function crearBotonExportar(etiqueta, icono, clase) {
    var boton = document.createElement('button');
    boton.type = 'button';
    boton.className = clase;
    boton.disabled = true;
    var simbolo = document.createElement('span');
    simbolo.className = 'material-symbols-outlined text-[16px]';
    simbolo.textContent = icono;
    var texto = document.createElement('span');
    texto.textContent = etiqueta;
    boton.appendChild(simbolo);
    boton.appendChild(texto);
    return boton;
  }

  function crearSeccion(fuente) {
    var seccion = document.createElement('section');
    seccion.className = 'bg-surface-container-lowest rounded-xl shadow-sm overflow-hidden';
    seccion.setAttribute('data-fuente', fuente.clave);

    var encabezado = document.createElement('div');
    encabezado.className = 'px-space-md py-space-sm bg-surface-container-low/60 flex flex-col sm:flex-row sm:items-center justify-between gap-space-xs border-b border-surface-container';
    var textos = document.createElement('div');
    var titulo = document.createElement('h3');
    titulo.className = 'font-title-sm text-title-sm text-on-surface font-bold';
    titulo.textContent = fuente.titulo;
    var alcance = document.createElement('p');
    alcance.className = 'font-body-sm text-[11px] text-on-surface-variant';
    alcance.textContent = fuente.alcance;
    textos.appendChild(titulo);
    textos.appendChild(alcance);
    encabezado.appendChild(textos);

    var acciones = document.createElement('div');
    acciones.className = 'flex items-center gap-space-xs';
    var botones = [];
    if (fuente.exportCode) {
      var csv = crearBotonExportar('CSV', 'table_view', 'border border-outline-variant/30 bg-surface-container-lowest text-on-surface hover:bg-surface-container text-[11px] font-semibold px-3 py-1.5 rounded-lg flex items-center gap-1 transition-all disabled:opacity-50');
      var excel = crearBotonExportar('Excel', 'download', 'border border-outline-variant/30 bg-surface-container-lowest text-primary hover:bg-surface-container text-[11px] font-semibold px-3 py-1.5 rounded-lg flex items-center gap-1 transition-all disabled:opacity-50');
      acciones.appendChild(csv);
      acciones.appendChild(excel);
      botones = [csv, excel];
      csv.addEventListener('click', function () { exportarFuente(fuente, csv, 'csv'); });
      excel.addEventListener('click', function () { exportarFuente(fuente, excel, 'excel'); });
    }
    encabezado.appendChild(acciones);
    seccion.appendChild(encabezado);

    var estado = document.createElement('div');
    estado.className = 'p-space-md min-h-[8rem]';
    seccion.appendChild(estado);

    var tablaContenedor = document.createElement('div');
    tablaContenedor.className = 'overflow-x-auto hidden';
    seccion.appendChild(tablaContenedor);

    var pie = null;
    if (fuente.paginado) {
      pie = document.createElement('div');
      pie.className = 'px-space-md py-space-sm bg-surface-container-low/40 flex items-center justify-between border-t border-surface-container';
      var resumen = document.createElement('div');
      resumen.className = 'font-code-sql text-[11px] text-outline';
      var botonesPaginacion = document.createElement('div');
      botonesPaginacion.className = 'flex items-center gap-1';
      var anterior = document.createElement('button');
      anterior.type = 'button';
      anterior.className = 'px-2.5 py-1 rounded bg-surface-container-low text-outline text-[12px] font-code-sql disabled:opacity-50';
      anterior.textContent = '« Anterior';
      var actual = document.createElement('span');
      actual.className = 'px-2.5 py-1 rounded bg-primary text-on-primary text-[12px] font-code-sql font-bold';
      actual.textContent = '1';
      var siguiente = document.createElement('button');
      siguiente.type = 'button';
      siguiente.className = 'px-2.5 py-1 rounded bg-surface-container-low text-on-surface text-[12px] font-code-sql hover:bg-surface-container disabled:opacity-50';
      siguiente.textContent = 'Siguiente »';
      botonesPaginacion.appendChild(anterior);
      botonesPaginacion.appendChild(actual);
      botonesPaginacion.appendChild(siguiente);
      pie.appendChild(resumen);
      pie.appendChild(botonesPaginacion);
      seccion.appendChild(pie);
    }

    return {
      elemento: seccion,
      estado: estado,
      tablaContenedor: tablaContenedor,
      botones: botones,
      pie: pie
    };
  }

  function pintarTabla(seccion, fuente, filas) {
    seccion.estado.classList.add('hidden');
    seccion.tablaContenedor.classList.remove('hidden');
    seccion.tablaContenedor.textContent = '';

    var tabla = document.createElement('table');
    tabla.className = 'w-full text-left border-collapse font-body-sm text-body-sm';
    var thead = document.createElement('thead');
    var trHead = document.createElement('tr');
    trHead.className = 'bg-surface-container-low text-on-surface-variant font-label-md text-label-md uppercase tracking-wider font-bold';
    fuente.columnas.forEach(function (col) {
      var th = document.createElement('th');
      th.className = 'py-space-sm px-space-xs ' + (col.alineacion === 'text-right' ? 'text-right' : '');
      th.textContent = col.etiqueta;
      trHead.appendChild(th);
    });
    thead.appendChild(trHead);
    tabla.appendChild(thead);

    var tbody = document.createElement('tbody');
    tbody.className = 'divide-y divide-surface-container';
    filas.forEach(function (fila) {
      var tr = document.createElement('tr');
      tr.className = 'hover:bg-surface-container-low transition-colors';
      fuente.columnas.forEach(function (col) {
        var td = document.createElement('td');
        td.className = 'py-space-sm px-space-xs text-on-surface ' + (col.alineacion === 'text-right' ? 'text-right' : '');
        td.textContent = valorTexto(col.render(fila));
        tr.appendChild(td);
      });
      tbody.appendChild(tr);
    });
    tabla.appendChild(tbody);
    seccion.tablaContenedor.appendChild(tabla);
  }

  function actualizarPaginacionDevoluciones(seccion, filas) {
    if (!seccion.pie) {
      return;
    }
    var resumen = seccion.pie.querySelector('.font-code-sql');
    var botones = seccion.pie.querySelectorAll('button');
    var actual = seccion.pie.querySelector('span');
    resumen.textContent = 'Página ' + paginacionDevoluciones.pagina + ' · ' + filas.length + (filas.length === 1 ? ' devolución' : ' devoluciones');
    actual.textContent = String(paginacionDevoluciones.pagina);
    botones[0].disabled = !paginacionDevoluciones.hayAnterior;
    botones[1].disabled = !paginacionDevoluciones.haySiguiente;
  }

  async function exportarFuente(fuente, boton, formato) {
    var filtros = leerFiltros();
    if (!filtros) {
      Ludikard.ui.fallo('Revisa las fechas y el año antes de exportar.');
      return;
    }
    var query = parametrosFuente(fuente, filtros);
    var extension = formato === 'excel' ? 'xlsx' : 'csv';
    boton.disabled = true;
    try {
      await Ludikard.api.descargar('/reportes/' + fuente.exportCode + '/' + formato, 'informe-' + numeroInforme(reporteActivo) + '-' + fuente.exportCode + '.' + extension, {query: query});
      Ludikard.ui.exito('Reporte exportado.');
    } catch (error) {
      Ludikard.ui.fallo(error && error.mensaje ? error.mensaje : 'No se pudo exportar el reporte.');
    } finally {
      boton.disabled = false;
    }
  }

  async function cargarFuente(fuente, seccion, filtros, generacion, resultados) {
    pintarEstado(seccion.estado, 'cargando', {mensaje: 'Cargando ' + fuente.titulo.toLowerCase() + '…'});
    try {
      var query = parametrosFuente(fuente, filtros);
      if (fuente.paginado) {
        var paginacion = paginacionDevoluciones.query();
        query.offset = paginacion.offset;
        query.limit = paginacion.limit;
      }
      var filas = await Ludikard.api.request('GET', fuente.endpoint, {query: query});
      if (generacion !== generacionCarga) {
        return null;
      }
      filas = Array.isArray(filas) ? filas : [];
      if (fuente.paginado) {
        filas = paginacionDevoluciones.aplicar(filas);
        actualizarPaginacionDevoluciones(seccion, filas);
      }
      if (filas.length === 0) {
        seccion.estado.classList.remove('hidden');
        seccion.tablaContenedor.classList.add('hidden');
        pintarEstado(seccion.estado, 'vacio', {
          mensaje: 'No hay datos para los filtros actuales',
          detalle: 'Cambia el período o los filtros de la fuente.'
        });
      } else {
        pintarTabla(seccion, fuente, filas);
      }
      seccion.botones.forEach(function (boton) {
        boton.disabled = false;
      });
      resultados[fuente.clave] = filas;
      return filas;
    } catch (error) {
      if (generacion !== generacionCarga) {
        return null;
      }
      seccion.estado.classList.remove('hidden');
      seccion.tablaContenedor.classList.add('hidden');
      pintarEstado(seccion.estado, 'error', {
        mensaje: error && error.mensaje ? error.mensaje : 'No se pudo cargar ' + fuente.titulo,
        reintentar: function () { cargarReporteActivo(); }
      });
      return null;
    }
  }

  function crearKpi(etiqueta, valor, detalle) {
    var tarjeta = document.createElement('div');
    tarjeta.className = 'bg-surface-container-lowest rounded-xl p-space-md shadow-sm flex flex-col justify-between min-h-[8.5rem]';
    var encabezado = document.createElement('div');
    var nombre = document.createElement('div');
    nombre.className = 'font-label-sm text-label-sm uppercase font-bold text-on-surface-variant tracking-wider';
    nombre.textContent = etiqueta;
    var cifra = document.createElement('div');
    cifra.className = 'font-price-lg text-price-lg text-on-surface font-extrabold tracking-tight mt-1';
    cifra.textContent = valor;
    encabezado.appendChild(nombre);
    encabezado.appendChild(cifra);
    var nota = document.createElement('div');
    nota.className = 'pt-space-xs mt-space-xs text-[11px] text-on-surface-variant';
    nota.textContent = detalle;
    tarjeta.appendChild(encabezado);
    tarjeta.appendChild(nota);
    return tarjeta;
  }

  function pintarKpis(resultados) {
    var destino = elemento('reportesKpis');
    destino.textContent = '';
    var reporte = REPORTES[reporteActivo];
    var desde = elemento('reportesDesde').value;
    var hasta = elemento('reportesHasta').value;
    var anio = elemento('reportesAnio').value;
    var alcancePeriodo = desde && hasta
      ? Ludikard.format.fecha(desde) + '–' + Ludikard.format.fecha(hasta)
      : 'Año ' + anio;

    if (reporteActivo === '1') {
      var pedidos = resultados.r10;
      if (!pedidos) {
        destino.appendChild(crearKpi('Ingresos de pedidos', 'No disponible', 'El detalle R10 no pudo cargarse.'));
        destino.appendChild(crearKpi('Pedidos en el período', 'No disponible', alcancePeriodo));
        destino.appendChild(crearKpi('Ticket promedio', 'No disponible', 'Calculado con el detalle R10.'));
      } else {
        var ingresos = pedidos.reduce(function (suma, fila) { return suma + numeroSeguro(fila.total); }, 0);
        var ticket = pedidos.length ? ingresos / pedidos.length : 0;
        destino.appendChild(crearKpi('Ingresos de pedidos', Ludikard.format.dinero(ingresos), 'Suma de total · R10 · ' + alcancePeriodo));
        destino.appendChild(crearKpi('Pedidos en el período', Ludikard.format.numero(pedidos.length), alcancePeriodo));
        destino.appendChild(crearKpi('Ticket promedio', pedidos.length ? Ludikard.format.dinero(Math.round(ticket)) : 'Sin datos', 'Ingresos ÷ pedidos · R10'));
      }
      var comparacion = resultados.r9 || [];
      var ultima = comparacion.length ? comparacion[comparacion.length - 1] : null;
      destino.appendChild(crearKpi('Variación mensual', ultima ? porcentajeTexto(ultima.variacion_porcentual) : 'No disponible', ultima ? mesTexto(ultima.mes) + ' vs. mes anterior · R9' : 'El reporte R9 no pudo cargarse.'));
    } else if (reporteActivo === '2') {
      var rentabilidad = resultados.r7;
      if (!rentabilidad) {
        destino.appendChild(crearKpi('Ingresos', 'No disponible', 'El reporte R7 no pudo cargarse.'));
        destino.appendChild(crearKpi('Utilidad bruta', 'No disponible', 'Calculada con R7.'));
        destino.appendChild(crearKpi('Margen', 'No disponible', 'Utilidad bruta ÷ ingresos · R7.'));
      } else {
        var ingresoTotal = rentabilidad.reduce(function (suma, fila) { return suma + numeroSeguro(fila.ingresos); }, 0);
        var utilidad = rentabilidad.reduce(function (suma, fila) { return suma + numeroSeguro(fila.utilidad_bruta); }, 0);
        var costo = rentabilidad.reduce(function (suma, fila) { return suma + numeroSeguro(fila.costo_historico); }, 0);
        var margen = ingresoTotal > 0 ? utilidad / ingresoTotal * 100 : null;
        destino.appendChild(crearKpi('Ingresos', Ludikard.format.dinero(ingresoTotal), 'Suma de ingresos · R7 · Año ' + anio));
        destino.appendChild(crearKpi('Utilidad bruta', Ludikard.format.dinero(utilidad), 'Suma de utilidad_bruta · R7'));
        destino.appendChild(crearKpi('Margen', margen === null ? 'Sin datos' : Ludikard.format.porcentaje(margen), 'Utilidad bruta ÷ ingresos · R7'));
        destino.appendChild(crearKpi('Costo histórico', Ludikard.format.dinero(costo), 'Suma de costo_historico · R7'));
      }
    } else if (reporteActivo === '3') {
      var inventario = resultados.r6;
      if (!inventario) {
        destino.appendChild(crearKpi('Productos críticos', 'No disponible', 'El reporte R6 no pudo cargarse.'));
        destino.appendChild(crearKpi('Unidades faltantes', 'No disponible', 'Calculadas con R6.'));
      } else {
        var faltantes = inventario.reduce(function (suma, fila) { return suma + numeroSeguro(fila.unidades_faltantes); }, 0);
        var reposicion = inventario.reduce(function (suma, fila) { return suma + numeroSeguro(fila.estimacion_reposicion); }, 0);
        var warehouses = new Set(inventario.map(function (fila) { return fila.bodega_nombre; }));
        destino.appendChild(crearKpi('Existencias críticas', Ludikard.format.numero(inventario.length), 'Filas producto × bodega · R6'));
        destino.appendChild(crearKpi('Unidades faltantes', Ludikard.format.numero(faltantes), 'Suma de unidades_faltantes · R6'));
        destino.appendChild(crearKpi('Reposición estimada', Ludikard.format.numero(reposicion), 'Suma de estimacion_reposicion · R6'));
        destino.appendChild(crearKpi('Bodegas afectadas', Ludikard.format.numero(warehouses.size), 'Bodegas distintas · R6'));
      }
    } else if (reporteActivo === '6') {
      var top = resultados.r1;
      var sinCompras = resultados.r8;
      if (!top) {
        destino.appendChild(crearKpi('Clientes del top', 'No disponible', 'El reporte R1 no pudo cargarse.'));
      } else {
        var monto = top.reduce(function (suma, fila) { return suma + numeroSeguro(fila.monto_comprado); }, 0);
        var pedidos = top.reduce(function (suma, fila) { return suma + numeroSeguro(fila.cantidad_pedidos); }, 0);
        destino.appendChild(crearKpi('Clientes del top', Ludikard.format.numero(top.length), alcancePeriodo + ' · R1'));
        destino.appendChild(crearKpi('Monto del top', Ludikard.format.dinero(monto), 'Suma de monto_comprado · R1'));
        destino.appendChild(crearKpi('Pedidos del top', Ludikard.format.numero(pedidos), 'Suma de cantidad_pedidos · R1'));
      }
      destino.appendChild(crearKpi('Clientes sin compras', sinCompras ? Ludikard.format.numero(sinCompras.length) : 'No disponible', 'Clientes en R8 · ' + alcancePeriodo));
    } else {
      var devoluciones = resultados.devoluciones;
      if (!devoluciones) {
        destino.appendChild(crearKpi('Devoluciones', 'No disponible', 'El listado no pudo cargarse.'));
        destino.appendChild(crearKpi('Monto', 'No disponible', 'Calculado con la página actual.'));
      } else {
        var montoDevoluciones = devoluciones.reduce(function (suma, fila) { return suma + numeroSeguro(fila.total_amount); }, 0);
        var solicitadas = devoluciones.filter(function (fila) { return fila.status === 'solicitada'; }).length;
        destino.appendChild(crearKpi('Devoluciones', Ludikard.format.numero(devoluciones.length), 'En la página actual · ' + alcancePeriodo));
        destino.appendChild(crearKpi('Monto', Ludikard.format.dinero(montoDevoluciones), 'Suma de total_amount · página actual'));
        destino.appendChild(crearKpi('Solicitadas', Ludikard.format.numero(solicitadas), 'Estado solicitada · página actual'));
        destino.appendChild(crearKpi('Página', String(paginacionDevoluciones.pagina), 'Paginación limit + 1'));
      }
    }
  }

  async function cargarReporteActivo() {
    var filtros = leerFiltros();
    if (!filtros) {
      Ludikard.ui.fallo('Revisa el rango de fechas y el año.');
      return;
    }
    var reporte = REPORTES[reporteActivo];
    var generacion = ++generacionCarga;
    var panel = elemento('reportesPanelActivo');
    panel.textContent = '';
    var resultados = {};
    var secciones = [];

    reporte.fuentes.forEach(function (fuente) {
      var seccion = crearSeccion(fuente);
      panel.appendChild(seccion.elemento);
      conectarPaginacion(seccion);
      secciones.push({fuente: fuente, seccion: seccion});
    });

    var tareas = secciones.map(function (item) {
      return cargarFuente(item.fuente, item.seccion, filtros, generacion, resultados);
    });

    await Promise.allSettled(tareas);
    if (generacion !== generacionCarga) {
      return;
    }
    pintarKpis(resultados);
  }

  function conectarPaginacion(seccion) {
    if (!seccion.pie) {
      return;
    }
    var botones = seccion.pie.querySelectorAll('button');
    botones[0].addEventListener('click', function () {
      if (paginacionDevoluciones.anterior()) {
        cargarReporteActivo();
      }
    });
    botones[1].addEventListener('click', function () {
      if (paginacionDevoluciones.siguiente()) {
        cargarReporteActivo();
      }
    });
  }

  async function cargarOpcionesFiltros() {
    try {
      var categoriasResponse = await Ludikard.api.request('GET', '/categorias', {query: {limit: 100}});
      categorias = Array.isArray(categoriasResponse) ? categoriasResponse : [];
      var selectorCategoria = elemento('reportesCategoria');
      categorias.forEach(function (categoria) {
        var opcion = document.createElement('option');
        opcion.value = String(categoria.id);
        opcion.textContent = categoria.name;
        selectorCategoria.appendChild(opcion);
      });
    } catch (error) {
      Ludikard.ui.fallo('No se pudieron cargar las categorías.');
    }

    try {
      var bodegasResponse = await Ludikard.api.request('GET', '/inventario/bodegas');
      bodegas = Array.isArray(bodegasResponse) ? bodegasResponse : [];
      var selectorBodega = elemento('reportesBodega');
      bodegas.forEach(function (bodega) {
        var opcion = document.createElement('option');
        opcion.value = String(bodega.id);
        opcion.textContent = bodega.name;
        selectorBodega.appendChild(opcion);
      });
    } catch (error) {
      Ludikard.ui.fallo('No se pudieron cargar las bodegas.');
    }
  }

  function limpiarFiltros() {
    var defaults = valoresPorDefecto();
    elemento('reportesDesde').value = defaults.desde;
    elemento('reportesHasta').value = defaults.hasta;
    elemento('reportesAnio').value = defaults.anio;
    elemento('reportesCategoria').value = defaults.categoria;
    elemento('reportesBodega').value = defaults.bodega;
    elemento('reportesEstado').value = defaults.estado;
    paginacionDevoluciones.reiniciar();
    cargarReporteActivo();
  }

  function numeroInforme(clave) {
    return Object.keys(REPORTES).indexOf(clave) + 1;
  }

  function tituloInforme(clave) {
    return numeroInforme(clave) + '. ' + REPORTES[clave].titulo;
  }

  function conectarEventos() {
    elemento('reportesPestanas').querySelectorAll('[data-reporte]').forEach(function (boton) {
      boton.textContent = tituloInforme(boton.dataset.reporte);
    });
    elemento('reportesPestanas').addEventListener('click', function (evento) {
      var boton = evento.target.closest('[data-reporte]');
      if (!boton) {
        return;
      }
      reporteActivo = boton.getAttribute('data-reporte');
      paginacionDevoluciones.reiniciar();
      var botones = elemento('reportesPestanas').querySelectorAll('[data-reporte]');
      botones.forEach(function (item) {
        var activo = item === boton;
        item.classList.toggle('bg-primary', activo);
        item.classList.toggle('text-on-primary', activo);
        item.classList.toggle('shadow-sm', activo);
        item.classList.toggle('text-on-surface-variant', !activo);
        item.setAttribute('aria-selected', activo ? 'true' : 'false');
      });
      actualizarFiltrosVisibles();
      cargarReporteActivo();
    });

    elemento('reportesAplicar').addEventListener('click', function () {
      paginacionDevoluciones.reiniciar();
      cargarReporteActivo();
    });

    elemento('reportesRefrescar').addEventListener('click', function () {
      cargarReporteActivo();
    });

    elemento('reportesLimpiar').addEventListener('click', limpiarFiltros);

    [elemento('reportesDesde'), elemento('reportesHasta'), elemento('reportesAnio')].forEach(function (campo) {
      campo.addEventListener('change', actualizarRotuloPeriodo);
    });
  }

  document.addEventListener('DOMContentLoaded', function () {
    if (!Ludikard.auth.requerirAdmin()) {
      return;
    }
    var defaults = valoresPorDefecto();
    elemento('reportesDesde').value = defaults.desde;
    elemento('reportesHasta').value = defaults.hasta;
    elemento('reportesAnio').value = defaults.anio;
    conectarEventos();
    actualizarFiltrosVisibles();
    cargarOpcionesFiltros().finally(function () {
      cargarReporteActivo();
    });
  });
})();
