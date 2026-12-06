/* =====================================================================
   Ludikard · Admin · Dashboard (A1)
   ---------------------------------------------------------------------
   Consolida datos reales de R4, R9, R10, R7, pedidos de administración,
   inventario bajo mínimo y salud de la API. El período se construye con
   la fecha actual de Costa Rica y alimenta el año y el rango de fechas.
   ===================================================================== */

(function () {
  'use strict';

  var ESTADOS_PEDIDO = {
    pending: {texto: 'Pendiente', clase: 'bg-surface-container text-on-surface-variant'},
    confirmed: {texto: 'Confirmado', clase: 'bg-primary-fixed text-on-primary-fixed'},
    processing: {texto: 'En preparación', clase: 'bg-tertiary-fixed text-on-tertiary-fixed'},
    shipped: {texto: 'Enviado', clase: 'bg-secondary-container text-on-secondary-container'},
    delivered: {texto: 'Entregado', clase: 'bg-tertiary-container text-on-tertiary-container'},
    completed: {texto: 'Completado', clase: 'bg-primary text-on-primary'},
    cancelled: {texto: 'Cancelado', clase: 'bg-error-container text-on-error-container'},
    refunded: {texto: 'Reembolsado', clase: 'bg-error-container text-on-error-container'}
  };

  var COLORES_CATEGORIA = [
    'bg-primary',
    'bg-tertiary-fixed',
    'bg-secondary',
    'bg-error-container',
    'bg-surface-container-high',
    'bg-primary-fixed'
  ];

  var generacionCarga = 0;

  function elemento(id) {
    return document.getElementById(id);
  }

  function partesFechaCostaRica() {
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

  function ultimoDia(anio, mes) {
    return new Date(Date.UTC(anio, mes, 0)).getUTCDate();
  }

  function nombreMes(mes, anio) {
    return new Intl.DateTimeFormat('es-CR', {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC'
    }).format(new Date(Date.UTC(anio, mes - 1, 1)));
  }

  function dosDigitos(valor) {
    return String(valor).padStart(2, '0');
  }

  function iso(anio, mes, dia) {
    return anio + '-' + dosDigitos(mes) + '-' + dosDigitos(dia);
  }

  function periodosDisponibles() {
    var actual = partesFechaCostaRica();
    var mesAnterior = actual.mes === 1 ? 12 : actual.mes - 1;
    var anioAnterior = actual.mes === 1 ? actual.anio - 1 : actual.anio;

    return [
      {
        clave: 'mes_actual',
        etiqueta: 'Mes actual · ' + nombreMes(actual.mes, actual.anio),
        anio: actual.anio,
        mes: actual.mes,
        desde: iso(actual.anio, actual.mes, 1),
        hasta: iso(actual.anio, actual.mes, ultimoDia(actual.anio, actual.mes)),
        anual: false
      },
      {
        clave: 'mes_anterior',
        etiqueta: 'Mes anterior · ' + nombreMes(mesAnterior, anioAnterior),
        anio: anioAnterior,
        mes: mesAnterior,
        desde: iso(anioAnterior, mesAnterior, 1),
        hasta: iso(anioAnterior, mesAnterior, ultimoDia(anioAnterior, mesAnterior)),
        anual: false
      },
      {
        clave: 'anio_actual',
        etiqueta: 'Año actual · ' + actual.anio,
        anio: actual.anio,
        mes: actual.mes,
        desde: actual.anio + '-01-01',
        hasta: actual.anio + '-12-31',
        anual: true
      }
    ];
  }

  var periodos = periodosDisponibles();

  function periodoActual() {
    var clave = elemento('dashboardPeriodo').value;
    return periodos.find(function (periodo) {
      return periodo.clave === clave;
    }) || periodos[0];
  }

  function pintarOpcionesPeriodo() {
    var selector = elemento('dashboardPeriodo');
    selector.textContent = '';
    periodos.forEach(function (periodo) {
      var opcion = document.createElement('option');
      opcion.value = periodo.clave;
      opcion.textContent = periodo.etiqueta;
      selector.appendChild(opcion);
    });
    selector.value = periodos[0].clave;
  }

  function pintarAlcance(periodo) {
    var alcance = elemento('dashboardAlcance');
    alcance.textContent = 'Ventas, ticket y pedidos: ' + periodo.etiqueta + '. Gráfico y categorías: acumulado ' + periodo.anio + '. Stock crítico: estado actual.';
    elemento('dashboardVentasEtiqueta').textContent = periodo.anual ? 'Ventas del año' : 'Ventas del mes';
    elemento('dashboardTicketEtiqueta').textContent = periodo.anual ? 'Ticket promedio del año' : 'Ticket promedio';
    elemento('dashboardGraficoSubtitulo').textContent = 'Evolución mensual de ' + periodo.anio;
    elemento('dashboardCategoriasSubtitulo').textContent = 'Participación sobre ingresos de rentabilidad · ' + periodo.anio;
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

  function estadoTabla(cuerpo, colspan, tipo, opciones) {
    cuerpo.textContent = '';
    var fila = document.createElement('tr');
    var celda = document.createElement('td');
    celda.colSpan = colspan;
    celda.className = 'px-space-md py-space-sm';
    fila.appendChild(celda);
    cuerpo.appendChild(fila);
    pintarEstado(celda, tipo, opciones);
  }

  function numeroSeguro(valor) {
    var numero = Number(valor);
    return isFinite(numero) ? numero : 0;
  }

  function pintarVariacion(valor, disponible) {
    var destino = elemento('dashboardVentasVariacion');
    destino.classList.remove('text-error', 'text-tertiary', 'text-on-surface-variant');
    if (!disponible) {
      destino.textContent = 'Sin datos en el período';
      destino.classList.add('text-on-surface-variant');
      return;
    }
    var numero = Number(valor);
    if (!isFinite(numero)) {
      destino.textContent = 'Sin base de comparación';
      destino.classList.add('text-on-surface-variant');
      return;
    }
    destino.textContent = (numero > 0 ? '+' : '') + Ludikard.format.porcentaje(numero) + ' vs. mes anterior';
    destino.classList.add(numero < 0 ? 'text-error' : 'text-tertiary');
  }

  function pintarGrafico(filas, periodo) {
    var destino = elemento('dashboardGraficoVentas');
    var tieneDatos = filas.some(function (fila) {
      return numeroSeguro(fila.total_vendido) !== 0 || numeroSeguro(fila.cantidad_pedidos) !== 0;
    });
    if (!tieneDatos) {
      pintarEstado(destino, 'vacio', {
        mensaje: 'No hay ventas en ' + periodo.anio,
        detalle: 'El reporte no contiene ventas para el año seleccionado.'
      });
      return;
    }

    var maximo = filas.reduce(function (mayor, fila) {
      return Math.max(mayor, numeroSeguro(fila.total_vendido));
    }, 0);
    destino.textContent = '';
    var grafico = document.createElement('div');
    grafico.className = 'h-56 flex items-end gap-1 sm:gap-2';

    filas.forEach(function (fila) {
      var columna = document.createElement('div');
      columna.className = 'flex-1 min-w-0 flex flex-col items-center justify-end h-full gap-1';
      var monto = document.createElement('div');
      monto.className = 'font-code-sql text-[9px] text-on-surface-variant truncate w-full text-center';
      monto.textContent = Ludikard.format.dinero(fila.total_vendido);
      var pista = document.createElement('div');
      pista.className = 'w-full h-40 bg-surface-container-low rounded-t flex items-end overflow-hidden';
      var barra = document.createElement('div');
      barra.className = 'w-full bg-primary rounded-t transition-all';
      var altura = maximo > 0 ? Math.max(0, Math.min(100, numeroSeguro(fila.total_vendido) / maximo * 100)) : 0;
      barra.style.height = altura + '%';
      pista.appendChild(barra);
      var mes = document.createElement('div');
      mes.className = 'font-code-sql text-[10px] font-bold text-on-surface-variant';
      mes.textContent = new Intl.DateTimeFormat('es-CR', {month: 'short', timeZone: 'UTC'}).format(new Date(Date.UTC(periodo.anio, numeroSeguro(fila.mes) - 1, 1))).replace('.', '');
      columna.appendChild(monto);
      columna.appendChild(pista);
      columna.appendChild(mes);
      grafico.appendChild(columna);
    });

    destino.appendChild(grafico);
  }

  async function cargarEvolucion(periodo, generacion) {
    try {
      var filas = await Ludikard.api.request('GET', '/reportes/r4/evolucion-mensual', {query: {anio: periodo.anio}});
      if (generacion !== generacionCarga) {
        return;
      }
      filas = Array.isArray(filas) ? filas : [];
      var seleccionada = filas.find(function (fila) {
        return numeroSeguro(fila.mes) === periodo.mes;
      });
      var total = 0;
      var pedidos = 0;
      var ticket = 0;
      if (periodo.anual) {
        filas.forEach(function (fila) {
          total += numeroSeguro(fila.total_vendido);
          pedidos += numeroSeguro(fila.cantidad_pedidos);
        });
        ticket = pedidos > 0 ? total / pedidos : 0;
      } else if (seleccionada) {
        total = numeroSeguro(seleccionada.total_vendido);
        pedidos = numeroSeguro(seleccionada.cantidad_pedidos);
        ticket = numeroSeguro(seleccionada.ticket_promedio);
      }

      var tieneDatos = total !== 0 || pedidos !== 0;
      elemento('dashboardVentas').textContent = tieneDatos ? Ludikard.format.dinero(total) : 'Sin datos';
      elemento('dashboardTicket').textContent = tieneDatos && ticket !== 0 ? Ludikard.format.dinero(Math.round(ticket)) : 'Sin datos';
      pintarVariacion(null, false);
      pintarGrafico(filas, periodo);
    } catch (error) {
      if (generacion !== generacionCarga) {
        return;
      }
      elemento('dashboardVentas').textContent = 'No disponible';
      elemento('dashboardTicket').textContent = 'No disponible';
      elemento('dashboardVentasVariacion').textContent = error && error.mensaje ? error.mensaje : 'No se pudo cargar';
      elemento('dashboardTicketVariacion').textContent = 'No se pudo cargar';
      pintarEstado(elemento('dashboardGraficoVentas'), 'error', {
        mensaje: error && error.mensaje ? error.mensaje : 'No se pudo cargar el histórico',
        reintentar: function () { cargarTodo(); }
      });
    }
  }

  async function cargarVariacion(periodo, generacion) {
    try {
      var filas = await Ludikard.api.request('GET', '/reportes/r9/comparacion-temporal', {query: {anio: periodo.anio}});
      if (generacion !== generacionCarga) {
        return;
      }
      filas = Array.isArray(filas) ? filas : [];
      var fila = filas.find(function (item) {
        return numeroSeguro(item.mes) === periodo.mes;
      });
      if (!fila || fila.variacion_porcentual === null || fila.variacion_porcentual === undefined) {
        pintarVariacion(null, false);
        elemento('dashboardVentasVariacion').textContent = 'Sin base de comparación';
        elemento('dashboardTicketVariacion').textContent = 'Sin base de comparación';
        return;
      }
      var valor = Number(fila.variacion_porcentual);
      var comparacion = periodo.anual ? ' vs. mes anterior (mes actual)' : ' vs. mes anterior';
      var texto = (valor > 0 ? '+' : '') + Ludikard.format.porcentaje(valor) + comparacion;
      var clase = valor < 0 ? 'text-error' : 'text-tertiary';
      elemento('dashboardVentasVariacion').textContent = texto;
      elemento('dashboardVentasVariacion').classList.remove('text-error', 'text-tertiary', 'text-on-surface-variant');
      elemento('dashboardVentasVariacion').classList.add(clase);
      elemento('dashboardTicketVariacion').textContent = 'La API informa variación de ventas, no de ticket.';
      elemento('dashboardTicketVariacion').classList.remove('text-error', 'text-tertiary', 'text-on-surface-variant');
      elemento('dashboardTicketVariacion').classList.add('text-on-surface-variant');
    } catch (error) {
      if (generacion !== generacionCarga) {
        return;
      }
      elemento('dashboardVentasVariacion').textContent = error && error.mensaje ? error.mensaje : 'No se pudo cargar la variación';
      elemento('dashboardTicketVariacion').textContent = 'No se pudo cargar la variación';
    }
  }

  async function cargarPedidosPeriodo(periodo, generacion) {
    try {
      var filas = await Ludikard.api.request('GET', '/reportes/r10/resumen-pedidos', {
        query: {desde: periodo.desde, hasta: periodo.hasta}
      });
      if (generacion !== generacionCarga) {
        return;
      }
      filas = Array.isArray(filas) ? filas : [];
      elemento('dashboardPedidos').textContent = Ludikard.format.numero(filas.length);
      elemento('dashboardPedidosDetalle').textContent = filas.length === 1
        ? '1 pedido registrado en el período'
        : filas.length + ' pedidos registrados en el período';
    } catch (error) {
      if (generacion !== generacionCarga) {
        return;
      }
      elemento('dashboardPedidos').textContent = 'No disponible';
      elemento('dashboardPedidosDetalle').textContent = error && error.mensaje ? error.mensaje : 'No se pudo cargar';
    }
  }

  function nombreCliente(cliente, userId) {
    if (cliente) {
      var completo = [cliente.first_name, cliente.last_name].filter(Boolean).join(' ').trim();
      if (completo) {
        return completo;
      }
      if (cliente.username) {
        return cliente.username;
      }
    }
    return 'Cliente ' + Ludikard.format.codigo(userId, {prefijo: 'CLI'});
  }

  function estadoPedido(status) {
    return ESTADOS_PEDIDO[status] || {texto: status || 'Sin estado', clase: 'bg-surface-container text-on-surface-variant'};
  }

  async function cargarUltimosPedidos(periodo, generacion) {
    var cuerpo = elemento('dashboardPedidosCuerpo');
    estadoTabla(cuerpo, 6, 'cargando', {mensaje: 'Cargando pedidos…'});
    try {
      var pedidos = await Ludikard.api.request('GET', '/pedidos/admin/listar', {
        query: {desde: periodo.desde, hasta: periodo.hasta, offset: 0, limit: 5}
      });
      if (generacion !== generacionCarga) {
        return;
      }
      pedidos = Array.isArray(pedidos) ? pedidos : [];
      if (pedidos.length === 0) {
        estadoTabla(cuerpo, 6, 'vacio', {
          mensaje: 'No hay pedidos en el período',
          detalle: 'Elige otro período para consultar otros pedidos.'
        });
        return;
      }

      var clientes = await Promise.all(pedidos.map(async function (pedido) {
        try {
          return await Ludikard.api.request('GET', '/clientes/' + pedido.user_id);
        } catch (error) {
          return null;
        }
      }));
      if (generacion !== generacionCarga) {
        return;
      }

      cuerpo.textContent = '';
      pedidos.forEach(function (pedido, indice) {
        var fila = document.createElement('tr');
        fila.className = 'hover:bg-surface-container-low transition-colors';

        var idCelda = document.createElement('td');
        idCelda.className = 'py-space-sm px-space-md font-code-sql font-bold text-primary';
        idCelda.textContent = Ludikard.format.codigo(pedido.id);
        fila.appendChild(idCelda);

        var clienteCelda = document.createElement('td');
        clienteCelda.className = 'py-space-sm px-space-xs text-on-surface';
        clienteCelda.textContent = nombreCliente(clientes[indice], pedido.user_id);
        fila.appendChild(clienteCelda);

        var estadoCelda = document.createElement('td');
        estadoCelda.className = 'py-space-sm px-space-xs';
        var estadoInfo = estadoPedido(pedido.status);
        var estado = document.createElement('span');
        estado.className = 'px-2 py-0.5 rounded-full text-[10px] font-code-sql font-bold ' + estadoInfo.clase;
        estado.textContent = estadoInfo.texto;
        estadoCelda.appendChild(estado);
        fila.appendChild(estadoCelda);

        var fechaCelda = document.createElement('td');
        fechaCelda.className = 'py-space-sm px-space-xs font-code-sql text-[11px] text-on-surface-variant';
        fechaCelda.textContent = Ludikard.format.fechaHora(pedido.created_at);
        fila.appendChild(fechaCelda);

        var totalCelda = document.createElement('td');
        totalCelda.className = 'py-space-sm px-space-xs text-right font-semibold text-on-surface';
        totalCelda.textContent = Ludikard.format.dinero(pedido.total_price);
        fila.appendChild(totalCelda);

        var accionCelda = document.createElement('td');
        accionCelda.className = 'py-space-sm px-space-md text-right';
        var enlace = document.createElement('a');
        enlace.className = 'inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-surface-container hover:bg-primary hover:text-on-primary font-title-sm text-[12px] text-on-surface transition-colors';
        enlace.href = 'pedidos.html';
        enlace.textContent = 'Ver';
        accionCelda.appendChild(enlace);
        fila.appendChild(accionCelda);
        cuerpo.appendChild(fila);
      });
    } catch (error) {
      if (generacion !== generacionCarga) {
        return;
      }
      estadoTabla(cuerpo, 6, 'error', {
        mensaje: error && error.mensaje ? error.mensaje : 'No se pudieron cargar los pedidos',
        reintentar: function () { cargarTodo(); }
      });
    }
  }

  async function cargarStock(generacion) {
    var lista = elemento('dashboardStockLista');
    pintarEstado(lista, 'cargando', {mensaje: 'Cargando stock crítico…'});
    try {
      var filas = await Ludikard.api.request('GET', '/inventario/bajo-minimo');
      if (generacion !== generacionCarga) {
        return;
      }
      filas = Array.isArray(filas) ? filas : [];
      var productos = new Set(filas.map(function (fila) { return fila.product_id; }));
      elemento('dashboardStockCritico').textContent = Ludikard.format.numero(productos.size);
      elemento('dashboardStockDetalle').textContent = productos.size === 0
        ? 'No hay productos bajo el mínimo'
        : filas.length + (filas.length === 1 ? ' existencia bajo el mínimo' : ' existencias bajo el mínimo');
      elemento('dashboardStockConteo').textContent = filas.length === 0
        ? 'Sin alertas'
        : 'Mostrando ' + Math.min(4, filas.length) + ' de ' + filas.length;

      if (filas.length === 0) {
        pintarEstado(lista, 'vacio', {
          mensaje: 'No hay existencias bajo mínimo',
          detalle: 'El inventario actual no requiere reabastecimiento.'
        });
        return;
      }

      lista.textContent = '';
      filas.slice(0, 4).forEach(function (fila) {
        var bloque = document.createElement('div');
        bloque.className = 'flex items-start justify-between gap-3 py-3 first:pt-0 last:pb-0 border-b border-surface-container last:border-b-0';
        var izquierda = document.createElement('div');
        var nombre = document.createElement('div');
        nombre.className = 'font-title-sm text-[13px] font-bold text-on-surface';
        nombre.textContent = fila.product_name;
        var bodega = document.createElement('div');
        bodega.className = 'font-code-sql text-[10px] text-outline mt-0.5';
        bodega.textContent = (fila.warehouse_name || 'Bodega no disponible') + ' · ' + Ludikard.format.codigo(fila.product_id, {prefijo: 'PRD'});
        izquierda.appendChild(nombre);
        izquierda.appendChild(bodega);
        bloque.appendChild(izquierda);

        var derecha = document.createElement('div');
        derecha.className = 'text-right shrink-0';
        var estado = document.createElement('div');
        var agotado = numeroSeguro(fila.current_quantity) <= 0;
        estado.className = 'px-2 py-0.5 rounded text-[10px] font-code-sql font-bold ' + (agotado ? 'bg-error-container text-on-error-container' : 'bg-tertiary-fixed text-on-tertiary-fixed');
        estado.textContent = agotado ? 'Agotado' : 'Crítico';
        var cantidades = document.createElement('div');
        cantidades.className = 'font-code-sql text-[10px] text-on-surface-variant mt-1';
        cantidades.textContent = numeroSeguro(fila.current_quantity) + ' / mín. ' + numeroSeguro(fila.min_stock);
        derecha.appendChild(estado);
        derecha.appendChild(cantidades);
        bloque.appendChild(derecha);
        lista.appendChild(bloque);
      });
    } catch (error) {
      if (generacion !== generacionCarga) {
        return;
      }
      elemento('dashboardStockCritico').textContent = 'No disponible';
      elemento('dashboardStockDetalle').textContent = error && error.mensaje ? error.mensaje : 'No se pudo cargar';
      pintarEstado(lista, 'error', {
        mensaje: error && error.mensaje ? error.mensaje : 'No se pudo cargar el stock crítico',
        reintentar: function () { cargarTodo(); }
      });
    }
  }

  async function cargarDistribucion(periodo, generacion) {
    var lista = elemento('dashboardCategoriasLista');
    pintarEstado(lista, 'cargando', {mensaje: 'Cargando distribución…'});
    try {
      var filas = await Ludikard.api.request('GET', '/reportes/r7/rentabilidad', {query: {anio: periodo.anio}});
      if (generacion !== generacionCarga) {
        return;
      }
      filas = Array.isArray(filas) ? filas : [];
      if (filas.length === 0) {
        pintarEstado(lista, 'vacio', {
          mensaje: 'No hay datos de rentabilidad',
          detalle: 'No hay distribución por categoría para ' + periodo.anio + '.'
        });
        return;
      }

      var categorias = new Map();
      var totalIngresos = 0;
      filas.forEach(function (fila) {
        var nombre = fila.categoria_nombre || 'Sin categoría';
        var actual = categorias.get(nombre) || {nombre: nombre, ingresos: 0, unidades: 0};
        actual.ingresos += numeroSeguro(fila.ingresos);
        actual.unidades += numeroSeguro(fila.unidades_vendidas);
        categorias.set(nombre, actual);
        totalIngresos += numeroSeguro(fila.ingresos);
      });

      var datos = Array.from(categorias.values()).sort(function (a, b) {
        return b.ingresos - a.ingresos;
      });
      lista.textContent = '';
      datos.forEach(function (categoria, indice) {
        var porcentaje = totalIngresos > 0 ? categoria.ingresos / totalIngresos * 100 : 0;
        var bloque = document.createElement('div');
        bloque.className = 'py-3 first:pt-0 last:pb-0';
        var encabezado = document.createElement('div');
        encabezado.className = 'flex items-center justify-between gap-3 mb-1.5';
        var nombre = document.createElement('div');
        nombre.className = 'font-title-sm text-[13px] font-bold text-on-surface';
        nombre.textContent = categoria.nombre;
        var valor = document.createElement('div');
        valor.className = 'font-code-sql text-[11px] text-on-surface-variant text-right';
        valor.textContent = Ludikard.format.porcentaje(porcentaje) + ' · ' + Ludikard.format.dinero(categoria.ingresos);
        encabezado.appendChild(nombre);
        encabezado.appendChild(valor);
        var pista = document.createElement('div');
        pista.className = 'h-2 rounded-full bg-surface-container overflow-hidden';
        var barra = document.createElement('div');
        barra.className = 'h-full rounded-full ' + COLORES_CATEGORIA[indice % COLORES_CATEGORIA.length];
        barra.style.width = Math.max(0, Math.min(100, porcentaje)) + '%';
        pista.appendChild(barra);
        bloque.appendChild(encabezado);
        bloque.appendChild(pista);
        lista.appendChild(bloque);
      });
    } catch (error) {
      if (generacion !== generacionCarga) {
        return;
      }
      pintarEstado(lista, 'error', {
        mensaje: error && error.mensaje ? error.mensaje : 'No se pudo cargar la distribución',
        reintentar: function () { cargarTodo(); }
      });
    }
  }

  async function cargarSalud(generacion) {
    var indicador = elemento('dashboardApiEstado');
    var texto = indicador.querySelector('span:last-child');
    var icono = indicador.querySelector('.material-symbols-outlined');
    try {
      var respuesta = await Ludikard.api.request('GET', '/health_router/health', {auth: false});
      if (generacion !== generacionCarga) {
        return;
      }
      if (respuesta && respuesta.status === 'ok') {
        texto.textContent = 'API en línea';
        icono.className = 'material-symbols-outlined text-[16px] text-tertiary';
      } else {
        texto.textContent = 'API no disponible';
        icono.className = 'material-symbols-outlined text-[16px] text-error';
      }
    } catch (error) {
      if (generacion !== generacionCarga) {
        return;
      }
      texto.textContent = 'API no disponible';
      icono.className = 'material-symbols-outlined text-[16px] text-error';
    }
  }

  function cargarTodo() {
    var periodo = periodoActual();
    var generacion = ++generacionCarga;
    pintarAlcance(periodo);
    elemento('dashboardRefrescar').disabled = true;
    elemento('dashboardVentas').textContent = 'Cargando…';
    elemento('dashboardPedidos').textContent = 'Cargando…';
    elemento('dashboardTicket').textContent = 'Cargando…';
    elemento('dashboardStockCritico').textContent = 'Cargando…';
    elemento('dashboardVentasVariacion').textContent = 'Cargando variación…';
    elemento('dashboardTicketVariacion').textContent = 'Cargando variación…';

    Promise.allSettled([
      cargarEvolucion(periodo, generacion),
      cargarVariacion(periodo, generacion),
      cargarPedidosPeriodo(periodo, generacion),
      cargarUltimosPedidos(periodo, generacion),
      cargarStock(generacion),
      cargarDistribucion(periodo, generacion),
      cargarSalud(generacion)
    ]).finally(function () {
      if (generacion === generacionCarga) {
        elemento('dashboardRefrescar').disabled = false;
      }
    });
  }

  function conectarEventos() {
    elemento('dashboardPeriodo').addEventListener('change', cargarTodo);
    elemento('dashboardRefrescar').addEventListener('click', cargarTodo);
  }

  document.addEventListener('DOMContentLoaded', function () {
    if (!Ludikard.auth.requerirAdmin()) {
      return;
    }
    pintarOpcionesPeriodo();
    conectarEventos();
    cargarTodo();
  });
})();
