/* =====================================================================
   Ludikard · Admin · Reportes (A11)
   ---------------------------------------------------------------------
   R1–R10 y devoluciones. Las tablas y exportaciones consumen la API.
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

  var reporteActivo = 'r1';
  var generacionCarga = 0;
  var paginacionDevoluciones = Ludikard.paginacion.crear({clave: 'default', tamano: 10});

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

  function valoresPorDefecto() {
    var anio = new Intl.DateTimeFormat('es-CR', {year: 'numeric', timeZone: 'America/Costa_Rica'}).format(new Date());
    return {desde: anio + '-01-01', hasta: anio + '-12-31', anio: anio, topN: 10};
  }

  function columna(clave, etiqueta, render, alineacion) {
    return {clave: clave, etiqueta: etiqueta, render: render, alineacion: alineacion || ''};
  }

  var REPORTES = {
    r1: {
      clave: 'r1',
      titulo: 'Top 5 clientes',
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
    r2: {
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
    },
    r3: {
      clave: 'r3',
      titulo: 'Ventas mensuales por marca',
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
    },
    r4: {
      clave: 'r4',
      titulo: 'Evolución mensual',
      alcance: 'Ventas, pedidos y ticket promedio por mes.',
      endpoint: '/reportes/r4/evolucion-mensual',
      exportCode: 'r4',
      grafico: true,
      filtros: ['anio'],
      columnas: [
        columna('anio', 'Año', function (fila) { return valorTexto(fila.anio); }),
        columna('mes', 'Mes', function (fila) { return mesTexto(fila.mes); }),
        columna('total_vendido', 'Ventas', function (fila) { return Ludikard.format.dinero(fila.total_vendido); }, 'text-right'),
        columna('cantidad_pedidos', 'Pedidos', function (fila) { return Ludikard.format.numero(fila.cantidad_pedidos); }, 'text-right'),
        columna('ticket_promedio', 'Ticket promedio', function (fila) { return Ludikard.format.dinero(fila.ticket_promedio); }, 'text-right')
      ]
    },
    r5: {
      clave: 'r5',
      titulo: 'Productos más vendidos',
      alcance: 'Top por unidades vendidas y top por ingresos para el año seleccionado.',
      endpoint: '/reportes/r5/productos-mas-vendidos',
      exportCode: 'r5',
      filtros: ['anio', 'top_n'],
      columnas: [
        columna('tipo_ranking', 'Ranking', function (fila) { return fila.tipo_ranking === 'unidades' ? 'Unidades' : 'Ingresos'; }),
        columna('producto_nombre', 'Producto', function (fila) { return valorTexto(fila.producto_nombre); }),
        columna('categoria_nombre', 'Categoría', function (fila) { return valorTexto(fila.categoria_nombre); }),
        columna('marca_nombre', 'Marca', function (fila) { return valorTexto(fila.marca_nombre); }),
        columna('unidades_vendidas', 'Unidades', function (fila) { return Ludikard.format.numero(fila.unidades_vendidas); }, 'text-right'),
        columna('ingresos', 'Ingresos', function (fila) { return Ludikard.format.dinero(fila.ingresos); }, 'text-right')
      ]
    },
    r6: {
      clave: 'r6',
      titulo: 'Inventario crítico',
      alcance: 'Existencias por debajo del mínimo y reposición estimada.',
      endpoint: '/reportes/r6/inventario-critico',
      exportCode: 'r6',
      filtros: ['bodega_id'],
      columnas: [
        columna('producto_nombre', 'Producto', function (fila) { return valorTexto(fila.producto_nombre); }),
        columna('bodega_nombre', 'Bodega', function (fila) { return valorTexto(fila.bodega_nombre); }),
        columna('existencia_actual', 'Existencia actual', function (fila) { return Ludikard.format.numero(fila.existencia_actual); }, 'text-right'),
        columna('minimo_stock', 'Mínimo', function (fila) { return Ludikard.format.numero(fila.minimo_stock); }, 'text-right'),
        columna('unidades_faltantes', 'Unidades faltantes', function (fila) { return Ludikard.format.numero(fila.unidades_faltantes); }, 'text-right'),
        columna('estimacion_reposicion', 'Estimación de reposición', function (fila) { return Ludikard.format.numero(fila.estimacion_reposicion); }, 'text-right')
      ]
    },
    r7: {
      clave: 'r7',
      titulo: 'Rentabilidad',
      alcance: 'Ingresos, costo histórico y utilidad por producto.',
      endpoint: '/reportes/r7/rentabilidad',
      exportCode: 'r7',
      filtros: ['anio', 'categoria_id'],
      columnas: [
        columna('producto_nombre', 'Producto', function (fila) { return valorTexto(fila.producto_nombre); }),
        columna('categoria_nombre', 'Categoría', function (fila) { return valorTexto(fila.categoria_nombre); }),
        columna('ingresos', 'Ingresos', function (fila) { return Ludikard.format.dinero(fila.ingresos); }, 'text-right'),
        columna('costo_historico', 'Costo histórico', function (fila) { return Ludikard.format.dinero(fila.costo_historico); }, 'text-right'),
        columna('utilidad_bruta', 'Utilidad bruta', function (fila) { return Ludikard.format.dinero(fila.utilidad_bruta); }, 'text-right'),
        columna('unidades_vendidas', 'Unidades vendidas', function (fila) { return Ludikard.format.numero(fila.unidades_vendidas); }, 'text-right')
      ]
    },
    r8: {
      clave: 'r8',
      titulo: 'Clientes sin compras',
      alcance: 'Clientes sin compras en el rango o que nunca han comprado si dejas las fechas vacías.',
      endpoint: '/reportes/r8/clientes-sin-compras',
      exportCode: 'r8',
      filtros: ['desde', 'hasta'],
      columnas: [
        columna('cliente_nombre', 'Cliente', function (fila) { return valorTexto(fila.cliente_nombre); }),
        columna('email', 'Correo', function (fila) { return valorTexto(fila.email); }),
        columna('total_pedidos', 'Pedidos en el rango', function (fila) { return Ludikard.format.numero(fila.total_pedidos); }, 'text-right')
      ]
    },
    r9: {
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
    },
    r10: {
      clave: 'r10',
      titulo: 'Resumen de pedidos',
      alcance: 'Pedidos creados entre las fechas seleccionadas.',
      endpoint: '/reportes/r10/resumen-pedidos',
      exportCode: 'r10',
      filtros: ['desde', 'hasta', 'estado', 'cliente_id'],
      columnas: [
        columna('pedido_id', 'Pedido', function (fila) { return Ludikard.format.codigo(fila.pedido_id); }),
        columna('cliente_id', 'ID cliente', function (fila) { return valorTexto(fila.cliente_id); }),
        columna('cliente_nombre', 'Cliente', function (fila) { return valorTexto(fila.cliente_nombre); }),
        columna('estado', 'Estado', function (fila) { return ESTADOS_PEDIDO[fila.estado] || valorTexto(fila.estado); }),
        columna('numero_lineas', 'Líneas', function (fila) { return Ludikard.format.numero(fila.numero_lineas); }, 'text-right'),
        columna('total', 'Total', function (fila) { return Ludikard.format.dinero(fila.total); }, 'text-right'),
        columna('fecha', 'Fecha', function (fila) { return Ludikard.format.fecha(fila.fecha); })
      ]
    },
    devoluciones: {
      clave: 'devoluciones',
      titulo: 'Devoluciones',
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
  };

  var CAMPOS = {
    desde: 'Desde', hasta: 'Hasta', anio: 'Anio', categoria_id: 'Categoria',
    bodega_id: 'Bodega', estado: 'Estado', top_n: 'TopN', cliente_id: 'Cliente'
  };

  var CAMPOS_VALIDACION = Object.fromEntries(Object.entries(CAMPOS).flatMap(function (par) {
    return [[par[0], '#reportes' + par[1]], ['query.' + par[0], '#reportes' + par[1]]];
  }));

  function leerFiltros(fuente) {
    var query = {};
    for (var clave of fuente.filtros) {
      var campo = elemento('reportes' + CAMPOS[clave]);
      if (!campo.reportValidity()) return null;
      if (campo.value) query[clave] = campo.type === 'number' ? campo.valueAsNumber : campo.value;
    }
    if (query.desde && query.hasta && query.desde > query.hasta) {
      Ludikard.ui.fallo('La fecha Desde debe ser anterior o igual a Hasta.');
      return null;
    }
    return query;
  }

  function actualizarFiltrosVisibles() {
    var reporte = REPORTES[reporteActivo];
    Object.keys(CAMPOS).forEach(function (clave) {
      elemento('reportesWrap' + CAMPOS[clave]).classList.toggle('hidden', !reporte.filtros.includes(clave));
    });
    elemento('reportesNotaFiltros').textContent = reporte.alcance;
    elemento('reportesKpiTitulo').textContent = 'Indicadores · ' + tituloInforme(reporte);
    poblarEstados();
  }

  function pintarPeriodo(query) {
    var partes = [];
    if (query.desde) partes.push('Desde ' + Ludikard.format.fecha(query.desde));
    if (query.hasta) partes.push('Hasta ' + Ludikard.format.fecha(query.hasta));
    if (query.anio) partes.push('Año ' + query.anio);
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

    var valores = reporteActivo === 'r10'
      ? Object.keys(ESTADOS_PEDIDO)
      : (reporteActivo === 'devoluciones' ? Object.keys(ESTADOS_DEVOLUCION) : []);
    valores.forEach(function (valor) {
      var opcion = document.createElement('option');
      opcion.value = valor;
      opcion.textContent = reporteActivo === 'r10' ? ESTADOS_PEDIDO[valor] : ESTADOS_DEVOLUCION[valor];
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

  function crearSeccion(fuente, query) {
    var seccion = document.createElement('section');
    seccion.className = 'bg-surface-container-lowest rounded-xl shadow-sm overflow-hidden';
    seccion.setAttribute('data-fuente', fuente.clave);

    var encabezado = document.createElement('div');
    encabezado.className = 'px-space-md py-space-sm bg-surface-container-low/60 flex flex-col sm:flex-row sm:items-center justify-between gap-space-xs border-b border-surface-container';
    var textos = document.createElement('div');
    var titulo = document.createElement('h3');
    titulo.className = 'font-title-sm text-title-sm text-on-surface font-bold';
    titulo.textContent = tituloInforme(fuente);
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
      csv.addEventListener('click', function () { exportarFuente(fuente, csv, 'csv', query); });
      excel.addEventListener('click', function () { exportarFuente(fuente, excel, 'excel', query); });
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
    if (fuente.grafico) seccion.tablaContenedor.appendChild(graficoVentas(filas));
    seccion.tablaContenedor.appendChild(tabla);
  }

  function graficoVentas(filas) {
    var figura = document.createElement('figure');
    figura.className = 'p-space-md border-b border-surface-container space-y-2';
    var titulo = document.createElement('figcaption');
    titulo.className = 'font-title-sm text-title-sm font-bold';
    titulo.textContent = 'Ventas por mes';
    figura.appendChild(titulo);
    var maximo = Math.max(1, ...filas.map(function (fila) { return numeroSeguro(fila.total_vendido); }));
    filas.forEach(function (fila) {
      var filaGrafico = document.createElement('div');
      filaGrafico.className = 'grid grid-cols-[5rem_minmax(0,1fr)_auto] items-center gap-2 text-xs';
      var mes = document.createElement('span');
      mes.textContent = mesTexto(fila.mes);
      var barra = document.createElement('progress');
      barra.className = 'w-full h-3 accent-primary';
      barra.max = maximo;
      barra.value = numeroSeguro(fila.total_vendido);
      barra.setAttribute('aria-label', mes.textContent);
      var valor = document.createElement('span');
      valor.textContent = Ludikard.format.dinero(fila.total_vendido);
      filaGrafico.append(mes, barra, valor);
      figura.appendChild(filaGrafico);
    });
    return figura;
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

  async function exportarFuente(fuente, boton, formato, query) {
    var extension = formato === 'excel' ? 'xlsx' : 'csv';
    boton.disabled = true;
    try {
      await Ludikard.api.descargar('/reportes/' + fuente.exportCode + '/' + formato, 'informe-' + fuente.exportCode + '.' + extension, {query: query});
      Ludikard.ui.exito('Reporte exportado.');
    } catch (error) {
      Ludikard.ui.fallo(error && error.mensaje ? error.mensaje : 'No se pudo exportar el reporte.');
    } finally {
      boton.disabled = false;
    }
  }

  async function cargarFuente(fuente, seccion, filtros, generacion) {
    pintarEstado(seccion.estado, 'cargando', {mensaje: 'Cargando ' + fuente.titulo.toLowerCase() + '…'});
    try {
      var query = Object.assign({}, filtros);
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
      return filas;
    } catch (error) {
      if (generacion !== generacionCarga) {
        return null;
      }
      seccion.estado.classList.remove('hidden');
      seccion.tablaContenedor.classList.add('hidden');
      if (error && error.status === 422) {
        Ludikard.ui.pintarErroresValidacion(error, CAMPOS_VALIDACION);
      }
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

  function pintarKpis(fuente, filas) {
    var destino = elemento('reportesKpis');
    destino.textContent = '';
    if (!filas) return;
    var moneda = Ludikard.format.dinero;
    var numero = Ludikard.format.numero;
    var tarjetas = [[fuente.paginado ? 'Filas de la página' : 'Filas del informe', numero(filas.length), 'Con los filtros aplicados']];
    function sumar(campo) {
      return filas.reduce(function (total, fila) { return total + numeroSeguro(fila[campo]); }, 0);
    }
    if (fuente.clave === 'r1') {
      tarjetas.push(['Monto del top', moneda(sumar('monto_comprado')), 'Compras de los clientes del ranking']);
    } else if (fuente.clave === 'r6') {
      tarjetas.push(['Unidades faltantes', numero(sumar('unidades_faltantes')), 'Suma por producto y bodega']);
      tarjetas.push(['Reposición estimada', numero(sumar('estimacion_reposicion')), 'Unidades']);
    } else if (fuente.clave === 'r7') {
      var ingresos = sumar('ingresos');
      var utilidad = sumar('utilidad_bruta');
      tarjetas.push(['Ingresos', moneda(ingresos), 'Productos filtrados']);
      tarjetas.push(['Costo histórico', moneda(sumar('costo_historico')), 'De las líneas vendidas']);
      tarjetas.push(['Utilidad bruta', moneda(utilidad), ingresos ? Ludikard.format.porcentaje(utilidad / ingresos * 100) + ' de los ingresos' : '']);
    } else if (fuente.clave === 'r10') {
      var total = sumar('total');
      tarjetas.push(['Total de pedidos', moneda(total), 'Incluye los estados seleccionados']);
      if (filas.length) tarjetas.push(['Ticket promedio', moneda(Math.round(total / filas.length)), 'Total dividido entre pedidos']);
    } else if (fuente.paginado) {
      tarjetas.push(['Monto', moneda(sumar('total_amount')), 'En la página actual']);
    }
    tarjetas.forEach(function (datos) { destino.appendChild(crearKpi.apply(null, datos)); });
  }

  async function cargarReporteActivo() {
    var fuente = REPORTES[reporteActivo];
    Ludikard.ui.limpiarErroresValidacion(CAMPOS_VALIDACION);
    var filtros = leerFiltros(fuente);
    var generacion = ++generacionCarga;
    var panel = elemento('reportesPanelActivo');
    panel.textContent = '';
    elemento('reportesKpis').textContent = '';
    pintarPeriodo(filtros || {});
    if (!filtros) return;
    var seccion = crearSeccion(fuente, filtros);
    panel.appendChild(seccion.elemento);
    conectarPaginacion(seccion);
    var filas = await cargarFuente(fuente, seccion, filtros, generacion);
    if (generacion === generacionCarga) pintarKpis(fuente, filas);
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
      var categorias = Array.isArray(categoriasResponse) ? categoriasResponse : [];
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
      var bodegas = Array.isArray(bodegasResponse) ? bodegasResponse : [];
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
    elemento('reportesCategoria').value = '';
    elemento('reportesBodega').value = '';
    elemento('reportesEstado').value = '';
    elemento('reportesCliente').value = '';
    elemento('reportesTopN').value = defaults.topN;
    paginacionDevoluciones.reiniciar();
    cargarReporteActivo();
  }

  function tituloInforme(fuente) {
    return fuente.exportCode ? fuente.clave.toUpperCase() + ' · ' + fuente.titulo : fuente.titulo;
  }

  function conectarEventos() {
    var pestanas = elemento('reportesPestanas');
    Object.values(REPORTES).forEach(function (fuente) {
      var boton = document.createElement('button');
      boton.type = 'button';
      boton.id = 'reportesTab-' + fuente.clave;
      boton.className = 'px-space-md py-2 rounded-lg font-title-sm text-title-sm hover:bg-surface-container hover:text-on-surface transition-all whitespace-nowrap';
      boton.textContent = tituloInforme(fuente);
      boton.dataset.reporte = fuente.clave;
      boton.setAttribute('role', 'tab');
      boton.setAttribute('aria-controls', 'reportesPanelActivo');
      pestanas.appendChild(boton);
    });
    pintarPestanaActiva();
    elemento('reportesPestanas').addEventListener('click', function (evento) {
      var boton = evento.target.closest('[data-reporte]');
      if (!boton) {
        return;
      }
      reporteActivo = boton.getAttribute('data-reporte');
      paginacionDevoluciones.reiniciar();
      pintarPestanaActiva();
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

  }

  function pintarPestanaActiva() {
    elemento('reportesPestanas').querySelectorAll('[data-reporte]').forEach(function (boton) {
      var activo = boton.dataset.reporte === reporteActivo;
      boton.classList.toggle('bg-primary', activo);
      boton.classList.toggle('text-on-primary', activo);
      boton.classList.toggle('shadow-sm', activo);
      boton.classList.toggle('font-bold', activo);
      boton.classList.toggle('text-on-surface-variant', !activo);
      boton.setAttribute('aria-selected', String(activo));
    });
    elemento('reportesPanelActivo').setAttribute('aria-labelledby', 'reportesTab-' + reporteActivo);
  }

  document.addEventListener('DOMContentLoaded', function () {
    if (!Ludikard.auth.requerirAdmin()) {
      return;
    }
    var defaults = valoresPorDefecto();
    elemento('reportesDesde').value = defaults.desde;
    elemento('reportesHasta').value = defaults.hasta;
    elemento('reportesAnio').value = defaults.anio;
    elemento('reportesTopN').value = defaults.topN;
    conectarEventos();
    actualizarFiltrosVisibles();
    cargarOpcionesFiltros().finally(function () {
      cargarReporteActivo();
    });
  });
})();
