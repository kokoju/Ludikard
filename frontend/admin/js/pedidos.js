/* =====================================================================
   Ludikard · Admin · Pedidos y Despacho (A5)
   ---------------------------------------------------------------------
   Pantalla conectada a la API real:

   | Acción                     | Endpoint                              |
   |----------------------------|---------------------------------------|
   | Listar                     | `GET /pedidos/admin/listar`           |
   | Detalle                    | `GET /pedidos/{id}`                   |
   | Cambiar estado             | `PUT /pedidos/{id}/estado`            |
   | Comprobante                | `GET /pedidos/{id}/pdf`               |
   | Estado del envío           | `PUT /envios/{id}/estado`             |
   | Listar devoluciones        | `GET /devoluciones/admin/listar`      |
   | Resolver devolución        | `PUT /devoluciones/admin/{id}/resolver`|

   **Lo que el contrato no tiene.** `PedidoRespuesta` solo trae `id`,
   `user_id`, `status`, `total_price`, `discount`, `created_at` y
   `updated_at`: el listado **no** incluye las líneas de los artículos ni el
   nombre del cliente (se resuelve con `GET /clientes/{id}`). No existen
   courier, número de guía, peso en kg, pasillo de bodega, pin Waze, rutas,
   ETAs, SLA, incidencias de entrega, manifiesto ni alta manual de pedidos:
   esos bloques se **ocultaron** en vez de inventar datos.

   **Estados.** El catálogo `dbo.order_status_transitions` es el maestro de
   las transiciones válidas (lo consulta `sp_pedidos_cambiar_estado`): el
   selector de destino ofrece **solo** los estados alcanzables desde el
   estado actual. El backend sigue validando y devuelve **409**
   `transicion_invalida` si algo no cuadra; ese mensaje se muestra tal cual.

   Todo el texto que viene de la API entra con `Ludikard.ui.escapar`.
   ===================================================================== */

/* ------------------------------------------------------------------ */
/* Estado                                                              */
/* ------------------------------------------------------------------ */

/** Estado de la pantalla. */
var pedidosEstado = {
  paginacion: null,
  devolucionesPaginacion: null,
  estado: '',
  clienteId: null,
  desde: '',
  hasta: '',
  textoPedido: null,
  sinCoincidencia: false,
  pedidos: [],
  pedidoSeleccionado: null,
  clientes: {},
  temporizador: null
};

/** Filas por página (máximo del API para pedidos de admin: 100). */
var PEDIDOS_TAMANO = 10;

/**
 * Transiciones válidas de pedido.
 * Es el catálogo de `dbo.order_status_transitions`, el mismo que valida
 * `sp_pedidos_cambiar_estado`; no hay endpoint para leerlo.
 */
var TRANSICIONES_PEDIDO = {
  pending: ['confirmed', 'cancelled'],
  confirmed: ['processing', 'cancelled'],
  processing: ['shipped', 'cancelled'],
  shipped: ['delivered', 'completed'],
  delivered: ['refunded'],
  completed: ['refunded'],
  cancelled: [],
  refunded: []
};

/** Etiqueta y color de cada estado de pedido. */
var ESTADOS_PEDIDO = {
  pending: {texto: 'Pendiente', clases: 'bg-surface-container text-on-surface-variant'},
  confirmed: {texto: 'Confirmado', clases: 'bg-surface-container-highest text-primary'},
  processing: {texto: 'En preparación', clases: 'bg-secondary-fixed text-on-secondary-fixed'},
  shipped: {texto: 'Enviado', clases: 'bg-primary-fixed text-primary'},
  delivered: {texto: 'Entregado', clases: 'bg-tertiary-fixed text-on-tertiary-fixed'},
  completed: {texto: 'Completado', clases: 'bg-tertiary-fixed text-on-tertiary-fixed'},
  cancelled: {texto: 'Cancelado', clases: 'bg-error-container text-error'},
  refunded: {texto: 'Reembolsado', clases: 'bg-error-container text-error'}
};

/** Estados que admite `PUT /envios/{id}/estado`. */
var ESTADOS_ENVIO = {
  pending: 'Pendiente',
  preparing: 'En preparación',
  shipped: 'Enviado',
  delivered: 'Entregado',
  failed: 'Fallido',
  returned: 'Devuelto'
};

/** Métodos de pago de `PedidoPago.method`. */
var METODOS_PAGO = {
  credit_card: 'Tarjeta de crédito o débito',
  paypal: 'PayPal',
  bank_transfer: 'Transferencia bancaria',
  cash_on_delivery: 'Pago contra entrega'
};

/** Estados de una devolución (`dbo.devolucion.estado`). */
var ESTADOS_DEVOLUCION = {
  solicitada: {texto: 'Solicitada', clases: 'bg-secondary-fixed text-on-secondary-fixed'},
  aprobada: {texto: 'Aprobada', clases: 'bg-tertiary-fixed text-on-tertiary-fixed'},
  rechazada: {texto: 'Rechazada', clases: 'bg-error-container text-error'},
  completada: {texto: 'Completada', clases: 'bg-tertiary-fixed text-on-tertiary-fixed'}
};

/* ------------------------------------------------------------------ */
/* Utilidades                                                          */
/* ------------------------------------------------------------------ */

function pedidosElemento(id) {
  return document.getElementById(id);
}

/** Mensaje legible de un `ApiError`. */
function pedidosMensaje(error, porDefecto) {
  if (error && error.mensaje) {
    return error.mensaje;
  }
  return porDefecto || 'No se pudo completar la operación.';
}

/** Nombre legible de un estado de pedido. */
function pedidosNombreEstado(estado) {
  if (ESTADOS_PEDIDO[estado]) {
    return ESTADOS_PEDIDO[estado].texto;
  }
  return estado || '—';
}

/** Insignia con el estado del pedido. */
function pedidosInsigniaEstado(estado) {
  var info = ESTADOS_PEDIDO[estado] || {texto: estado || '—', clases: 'bg-surface-container text-on-surface-variant'};
  return '<span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold font-label-md ' + info.clases + '">' +
    '<span class="w-2 h-2 rounded-full bg-current"></span>' + Ludikard.ui.escapar(info.texto) +
    '</span>';
}

/** Nombre completo del cliente (o el id si no se pudo resolver). */
function pedidosNombreCliente(clienteId) {
  var cliente = pedidosEstado.clientes[clienteId];
  if (!cliente) {
    return 'Cliente ' + Ludikard.format.codigo(clienteId, {prefijo: 'CLI'});
  }
  var nombre = (cliente.first_name || '') + ' ' + (cliente.last_name || '');
  return nombre.trim() || cliente.username || ('Cliente ' + clienteId);
}

/** Descuento (fracción 0..1) como porcentaje; `null` si no hay descuento. */
function pedidosDescuentoTexto(fraccion) {
  var porcentaje = Ludikard.format.fraccionAPorcentaje(fraccion);
  if (porcentaje === null || porcentaje === 0) {
    return 'Sin descuento';
  }
  return 'Descuento ' + Ludikard.format.porcentaje(porcentaje);
}

/* ------------------------------------------------------------------ */
/* Datos                                                               */
/* ------------------------------------------------------------------ */

/**
 * Resuelve en caché los clientes de los pedidos cargados.
 * El listado de pedidos solo trae `user_id`, así que el nombre se pide con
 * `GET /clientes/{id}` (admin).
 */
function pedidosCargarClientes(pedidos) {
  var faltantes = [];
  (pedidos || []).forEach(function (pedido) {
    var id = pedido.user_id;
    if (id === null || id === undefined) {
      return;
    }
    if (!pedidosEstado.clientes[id] && faltantes.indexOf(id) === -1) {
      faltantes.push(id);
    }
  });
  if (!faltantes.length) {
    return Promise.resolve(pedidosEstado.clientes);
  }
  return Promise.all(faltantes.map(function (id) {
    return Ludikard.api.request('GET', '/clientes/' + id)
      .then(function (cliente) {
        pedidosEstado.clientes[id] = cliente;
      })
      .catch(function () {
        pedidosEstado.clientes[id] = null;
      });
  })).then(function () {
    return pedidosEstado.clientes;
  });
}

/** Carga los pedidos según los filtros y los pinta. */
function pedidosCargar() {
  var cuerpo = pedidosElemento('pedidosTableBody');
  if (!cuerpo) {
    return Promise.resolve();
  }

  if (!pedidosEstado.paginacion) {
    pedidosEstado.paginacion = Ludikard.paginacion.crear({
      clave: 'pedidos-admin',
      tamano: PEDIDOS_TAMANO
    });
  }

  Ludikard.ui.cargando(cuerpo, {mensaje: 'Cargando pedidos…'});

  var consulta = {
    query: Object.assign({}, pedidosEstado.paginacion.query(), {
      estado: pedidosEstado.estado || undefined,
      cliente_id: pedidosEstado.clienteId || undefined,
      desde: pedidosEstado.desde || undefined,
      hasta: pedidosEstado.hasta || undefined
    })
  };

  return Ludikard.api.request('GET', '/pedidos/admin/listar', consulta)
    .then(function (filas) {
      var lista = Array.isArray(filas) ? filas : [];
      var visibles = pedidosEstado.paginacion.aplicar(lista);
      // El listado no tiene filtro por número de pedido: cuando la búsqueda
      // es numérica se filtra la página cargada.
      if (pedidosEstado.textoPedido !== null && pedidosEstado.textoPedido !== undefined) {
        visibles = visibles.filter(function (pedido) {
          return Number(pedido.id) === Number(pedidosEstado.textoPedido);
        });
        if (!visibles.length) {
          pedidosEstado.sinCoincidencia = true;
        }
      }
      pedidosEstado.pedidos = visibles;

      return pedidosCargarClientes(visibles).then(function () {
        if (pedidosEstado.sinCoincidencia || !visibles.length) {
          if (pedidosEstado.sinCoincidencia) {
            Ludikard.ui.vacio(cuerpo, {
              mensaje: 'Ningún pedido coincide con la búsqueda',
              detalle: 'Revise el número de pedido o el nombre del cliente.'
            });
          } else {
            Ludikard.ui.vacio(cuerpo, {
              mensaje: 'No hay pedidos que coincidan con el filtro',
              detalle: 'Ajuste el estado o el rango de fechas para ver resultados.'
            });
          }
          return visibles;
        }

        cuerpo.innerHTML = visibles.map(function (pedido) {
          return pedidosFila(pedido);
        }).join('');
        return visibles;
      });
    })
    .then(function (visibles) {
      pedidosPintarKpis(visibles);
      pedidosPintarTabs(visibles);

      var conteo = pedidosElemento('pedidos-conteo');
      if (conteo) {
        conteo.textContent = Ludikard.format.numero(visibles.length) + ' registros mostrados';
      }
      var resumen = pedidosElemento('pedidos-resumen');
      if (resumen) {
        resumen.textContent = 'Mostrando ' + Ludikard.format.numero(visibles.length) + ' pedidos en esta página';
      }
      var pagina = pedidosElemento('pedidosPagActual');
      if (pagina) {
        pagina.textContent = String(pedidosEstado.paginacion.pagina);
      }
      var anterior = pedidosElemento('pedidosPagAnterior');
      if (anterior) { anterior.disabled = !pedidosEstado.paginacion.hayAnterior; }
      var siguiente = pedidosElemento('pedidosPagSiguiente');
      if (siguiente) { siguiente.disabled = !pedidosEstado.paginacion.haySiguiente; }
      return visibles;
    })
    .catch(function (error) {
      Ludikard.ui.error(cuerpo, {
        mensaje: pedidosMensaje(error, 'No se pudieron cargar los pedidos'),
        reintentar: function () { pedidosCargar(); }
      });
      return [];
    });
}

/** Pinta una fila de la tabla de pedidos. */
function pedidosFila(pedido) {
  var escapar = Ludikard.ui.escapar;
  var total = Ludikard.format.dinero(pedido.total_price);
  var descuento = pedidosDescuentoTexto(pedido.discount);

  return '<tr class="hover:bg-surface-container-low transition-colors cursor-pointer" data-accion="detalle" data-id="' + escapar(pedido.id) + '">' +
    '<td class="py-3 px-4">' +
      '<div class="font-code-sql font-bold text-primary flex items-center gap-1">' +
        '<span class="material-symbols-outlined text-[15px]">arrow_right</span>' +
        escapar(Ludikard.format.codigo(pedido.id)) +
      '</div>' +
      '<div class="font-code-sql text-[11px] text-on-surface-variant">' + escapar(Ludikard.format.fechaHora(pedido.created_at)) + '</div>' +
    '</td>' +
    '<td class="py-3 px-4">' +
      '<div class="font-title-sm text-[14px] text-on-surface font-bold">' + escapar(pedidosNombreCliente(pedido.user_id)) + '</div>' +
      '<div class="text-[12px] text-on-surface-variant font-code-sql">' + escapar(Ludikard.format.codigo(pedido.user_id, {prefijo: 'CLI'})) + '</div>' +
    '</td>' +
    '<td class="py-3 px-4">' +
      '<div class="font-bold text-on-surface font-code-sql">' + escapar(total) + '</div>' +
      '<span class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold font-code-sql bg-surface-container text-on-surface-variant">' +
        escapar(descuento) +
      '</span>' +
    '</td>' +
    '<td class="py-3 px-4">' + pedidosInsigniaEstado(pedido.status) + '</td>' +
    '<td class="py-3 px-4 text-right">' +
      '<div class="flex items-center justify-end gap-1">' +
        '<button class="p-1.5 rounded-lg bg-primary text-on-primary hover:bg-primary-container shadow-sm" data-accion="detalle" data-id="' + escapar(pedido.id) + '" title="Ver y gestionar el pedido">' +
          '<span class="material-symbols-outlined text-[16px]">tune</span></button>' +
        '<button class="p-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-on-surface shadow-sm" data-accion="pdf" data-id="' + escapar(pedido.id) + '" title="Descargar comprobante en PDF">' +
          '<span class="material-symbols-outlined text-[16px]">print</span></button>' +
      '</div>' +
    '</td>' +
  '</tr>';
}

/** Pinta los KPIs de la pantalla con los datos de la página cargada. */
function pedidosPintarKpis(pedidos) {
  var lista = pedidos || [];
  var prep = 0;
  var conf = 0;
  var env = 0;
  var total = 0;

  lista.forEach(function (pedido) {
    if (pedido.status === 'processing') { prep += 1; }
    if (pedido.status === 'confirmed') { conf += 1; }
    if (pedido.status === 'shipped') { env += 1; }
    total += Number(pedido.total_price || 0);
  });

  var totalEl = pedidosElemento('kpi-pedidos-total');
  if (totalEl) { totalEl.textContent = Ludikard.format.numero(lista.length); }

  var valorEl = pedidosElemento('kpi-pedidos-valor');
  if (valorEl) { valorEl.textContent = Ludikard.format.dinero(total); }

  var notaEl = pedidosElemento('kpi-pedidos-valor-nota');
  if (notaEl) { notaEl.textContent = 'Suma de total_price de la página'; }

  var prepEl = pedidosElemento('kpi-pedidos-prep');
  if (prepEl) { prepEl.textContent = Ludikard.format.numero(prep) + ' Prep'; }
  var confEl = pedidosElemento('kpi-pedidos-conf');
  if (confEl) { confEl.textContent = Ludikard.format.numero(conf) + ' Conf'; }
  var envEl = pedidosElemento('kpi-pedidos-env');
  if (envEl) { envEl.textContent = Ludikard.format.numero(env) + ' Env'; }

  var totalGeneral = lista.length || 1;
  var barraPrep = pedidosElemento('kpi-barra-prep');
  var barraConf = pedidosElemento('kpi-barra-conf');
  var barraEnv = pedidosElemento('kpi-barra-env');
  if (barraPrep) { barraPrep.style.width = Math.round((prep / totalGeneral) * 100) + '%'; }
  if (barraConf) { barraConf.style.width = Math.round((conf / totalGeneral) * 100) + '%'; }
  if (barraEnv) { barraEnv.style.width = Math.round((env / totalGeneral) * 100) + '%'; }
}

/** Actualiza los contadores y la pestaña activa de los filtros rápidos. */
function pedidosPintarTabs(pedidos) {
  var lista = pedidos || [];
  var conteos = {};
  lista.forEach(function (pedido) {
    conteos[pedido.status] = (conteos[pedido.status] || 0) + 1;
  });

  Object.keys(ESTADOS_PEDIDO).forEach(function (estado) {
    var elemento = pedidosElemento('tab-conteo-' + estado);
    if (elemento) {
      elemento.textContent = Ludikard.format.numero(conteos[estado] || 0);
    }
  });
  var todos = pedidosElemento('tab-conteo-');
  if (todos) {
    todos.textContent = Ludikard.format.numero(lista.length);
  }

  var tabs = pedidosElemento('pedidosTabs');
  if (!tabs) {
    return;
  }
  Array.prototype.forEach.call(tabs.querySelectorAll('[data-estado]'), function (boton) {
    var activo = boton.getAttribute('data-estado') === (pedidosEstado.estado || '');
    boton.classList.toggle('bg-primary', activo);
    boton.classList.toggle('text-on-primary', activo);
    boton.classList.toggle('shadow-sm', activo);
    boton.classList.toggle('bg-surface-container', !activo);
    boton.classList.toggle('hover:bg-surface-container-high', !activo);
    boton.classList.toggle('text-on-surface', !activo);
  });
}

/* ------------------------------------------------------------------ */
/* Detalle del pedido                                                  */
/* ------------------------------------------------------------------ */

/** Panel vacío (nenhum pedido seleccionado). */
function pedidosPintarDetalleVacio() {
  var panel = pedidosElemento('pedidoDetalle');
  if (!panel) {
    return;
  }
  panel.innerHTML =
    '<div class="flex flex-col items-center justify-center gap-space-sm py-space-lg text-center" data-ludikard-estado="vacio">' +
      '<span class="material-symbols-outlined text-[28px] text-outline">receipt_long</span>' +
      '<p class="font-title-sm text-title-sm text-on-surface">Seleccioná un pedido para ver su detalle</p>' +
      '<p class="font-body-sm text-body-sm text-on-surface-variant">Las líneas, el envío, el pago y el historial se cargan con GET /pedidos/{id}.</p>' +
    '</div>';
}

/** Carga y pinta el detalle de un pedido. */
function pedidosSeleccionar(id) {
  var panel = pedidosElemento('pedidoDetalle');
  if (!panel) {
    return Promise.resolve();
  }
  pedidosEstado.pedidoSeleccionado = null;
  Ludikard.ui.cargando(panel, {mensaje: 'Cargando pedido…'});

  return Ludikard.api.request('GET', '/pedidos/' + id)
    .then(function (pedido) {
      pedidosEstado.pedidoSeleccionado = pedido;
      pedidosPintarDetalle(pedido);
      return pedido;
    })
    .catch(function (error) {
      Ludikard.ui.error(panel, {
        mensaje: pedidosMensaje(error, 'No se pudo cargar el pedido'),
        reintentar: function () { pedidosSeleccionar(id); }
      });
      return null;
    });
}

/** Pinta el panel de detalle. */
function pedidosPintarDetalle(pedido) {
  var panel = pedidosElemento('pedidoDetalle');
  if (!panel) {
    return;
  }
  var escapar = Ludikard.ui.escapar;
  var cliente = pedidosEstado.clientes[pedido.user_id];
  var envio = pedido.shipping || null;
  var pago = pedido.payment || null;
  var destinos = TRANSICIONES_PEDIDO[pedido.status] || [];

  var direccion = '<p class="font-body-sm text-body-sm text-on-surface-variant">Sin envío registrado</p>';
  if (envio) {
    direccion =
      '<p class="font-semibold text-primary">' + escapar([envio.province, envio.city].filter(Boolean).join(', ')) + '</p>' +
      '<p class="text-on-surface-variant text-[13px]">' + escapar(envio.line_1 || '') + '</p>' +
      (envio.line_2 ? '<p class="text-on-surface-variant text-[13px]">' + escapar(envio.line_2) + '</p>' : '') +
      (envio.zip_code ? '<p class="font-code-sql text-[11px] text-on-surface-variant">CP ' + escapar(envio.zip_code) + '</p>' : '');
  }

  var lineas = '';
  if (pedido.details && pedido.details.length) {
    lineas = pedido.details.map(function (linea) {
      var porcentaje = Ludikard.format.fraccionAPorcentaje(linea.discount);
      return '<div class="p-space-xs rounded-lg bg-surface-container flex items-center justify-between">' +
        '<div class="flex items-center gap-2">' +
          '<div class="w-8 h-8 rounded bg-surface-container-highest flex items-center justify-center text-primary">' +
            '<span class="material-symbols-outlined text-[18px]">casino</span></div>' +
          '<div>' +
            '<div class="font-title-sm text-[13px] text-on-surface font-bold">' + escapar(linea.name) + '</div>' +
            '<div class="font-code-sql text-[10px] text-on-surface-variant">' +
              escapar(Ludikard.format.codigo(linea.product_id, {prefijo: 'PRD'})) +
              (porcentaje ? ' · -' + escapar(Ludikard.format.porcentaje(porcentaje)) : '') +
            '</div>' +
          '</div>' +
        '</div>' +
        '<div class="text-right">' +
          '<div class="font-code-sql text-[12px] font-bold text-on-surface">' + escapar(linea.quantity + 'x ' + Ludikard.format.dinero(linea.price)) + '</div>' +
        '</div>' +
      '</div>';
    }).join('');
  } else {
    lineas = '<p class="font-body-sm text-body-sm text-on-surface-variant">Este pedido no tiene líneas registradas.</p>';
  }

  var pagoHtml = '<p class="font-body-sm text-body-sm text-on-surface-variant">Sin pago registrado</p>';
  if (pago) {
    pagoHtml =
      '<div class="flex justify-between text-on-surface-variant"><span>Método</span><span class="font-code-sql text-on-surface">' +
        escapar(METODOS_PAGO[pago.method] || pago.method || '—') + '</span></div>' +
      '<div class="flex justify-between text-on-surface-variant"><span>Referencia</span><span class="font-code-sql text-on-surface">' +
        escapar(pago.reference || '—') + '</span></div>' +
      '<div class="flex justify-between text-on-surface-variant"><span>Estado del pago</span><span class="font-code-sql text-on-surface">' +
        escapar(pago.status || '—') + '</span></div>' +
      '<div class="flex justify-between text-on-surface-variant"><span>Monto</span><span class="font-code-sql text-on-surface">' +
        escapar(Ludikard.format.dinero(pago.amount)) + '</span></div>';
  }

  var historial = '';
  if (pedido.status_history && pedido.status_history.length) {
    historial = pedido.status_history.map(function (evento) {
      return '<li class="flex items-center justify-between font-code-sql text-[11px] text-on-surface-variant">' +
        '<span>' + escapar(pedidosNombreEstado(evento.status)) + '</span>' +
        '<span>' + escapar(Ludikard.format.fechaHora(evento.date)) + '</span>' +
      '</li>';
    }).join('');
  } else {
    historial = '<li class="font-body-sm text-body-sm text-on-surface-variant">Sin historial de estados.</li>';
  }

  var opcionesEstado = destinos.map(function (estado) {
    return '<option value="' + escapar(estado) + '">' + escapar(pedidosNombreEstado(estado)) + '</option>';
  }).join('');

  var opcionesEnvio = Object.keys(ESTADOS_ENVIO).map(function (estado) {
    return '<option value="' + escapar(estado) + '"' + (envio && envio.status === estado ? ' selected' : '') + '>' +
      escapar(ESTADOS_ENVIO[estado]) + '</option>';
  }).join('');

  var clienteHtml = cliente
    ? '<div class="font-title-sm text-[15px] text-on-surface font-bold">' + escapar(pedidosNombreCliente(pedido.user_id)) + '</div>' +
      '<div class="font-code-sql text-[12px] text-on-surface-variant">' + escapar(cliente.email || cliente.username || '') + '</div>' +
      (cliente.phone_number ? '<div class="font-code-sql text-[12px] text-on-surface-variant">Tel: ' + escapar(cliente.phone_number) + '</div>' : '')
    : '<div class="font-title-sm text-[15px] text-on-surface font-bold">' + escapar(pedidosNombreCliente(pedido.user_id)) + '</div>';

  panel.innerHTML =
    '<div class="flex items-start justify-between pb-space-xs border-b border-surface-container">' +
      '<div>' +
        '<div class="flex items-center gap-2">' +
          '<span class="font-headline-sm text-headline-sm text-on-surface font-bold">' + escapar(Ludikard.format.codigo(pedido.id)) + '</span>' +
          '<span class="px-2 py-0.5 rounded text-[11px] font-bold font-code-sql bg-surface-container-highest text-primary">' + escapar(pedidosNombreEstado(pedido.status).toUpperCase()) + '</span>' +
        '</div>' +
        '<p class="font-code-sql text-[12px] text-on-surface-variant mt-0.5">Creado: ' + escapar(Ludikard.format.fechaHora(pedido.created_at)) + ' · Cliente: ' + escapar(Ludikard.format.codigo(pedido.user_id, {prefijo: 'CLI'})) + '</p>' +
      '</div>' +
      '<button class="p-1 rounded-lg hover:bg-surface-container text-on-surface-variant" data-accion="cerrar-detalle" title="Cerrar vista detalle" type="button">' +
        '<span class="material-symbols-outlined text-[20px]">close</span></button>' +
    '</div>' +
    '<div class="bg-surface-container-low p-space-md rounded-xl flex flex-col gap-space-xs">' +
      '<div class="flex items-center justify-between">' +
        '<span class="font-label-sm text-label-sm uppercase tracking-wider text-on-surface-variant font-bold flex items-center gap-1">' +
          '<span class="material-symbols-outlined text-[16px] text-primary">person_pin</span> Destinatario & Entrega</span>' +
        (envio ? '<span class="font-code-sql text-[11px] text-tertiary font-bold">' + escapar(ESTADOS_ENVIO[envio.status] || envio.status) + '</span>' : '') +
      '</div>' +
      clienteHtml +
      '<div class="mt-1 pt-1 border-t border-surface-container/60 font-body-sm text-body-sm text-on-surface">' + direccion + '</div>' +
    '</div>' +
    '<div>' +
      '<div class="flex items-center justify-between mb-2">' +
        '<span class="font-label-sm text-label-sm uppercase tracking-wider text-on-surface-variant font-bold">Artículos del pedido</span>' +
        '<span class="font-code-sql text-[11px] text-on-surface-variant">' + escapar(Ludikard.format.numero((pedido.details || []).length)) + ' líneas</span>' +
      '</div>' +
      '<div class="space-y-2">' + lineas + '</div>' +
    '</div>' +
    '<div class="bg-surface-container-low p-space-sm rounded-lg flex flex-col gap-1 font-body-sm text-[13px]">' + pagoHtml + '</div>' +
    '<div class="bg-surface-container-low p-space-sm rounded-lg flex flex-col gap-1 font-body-sm text-[13px]">' +
      '<div class="flex justify-between text-on-surface-variant"><span>Subtotal Mercadería</span>' +
        '<span class="font-code-sql text-on-surface">' + escapar(Ludikard.format.dinero(pedido.subtotal)) + '</span></div>' +
      '<div class="flex justify-between text-on-surface-variant"><span>Tarifa Envío</span>' +
        '<span class="font-code-sql text-on-surface">' + escapar(Ludikard.format.dinero(pedido.shipping_cost)) + '</span></div>' +
      '<div class="flex justify-between text-on-surface-variant"><span>Descuento aplicado</span>' +
        '<span class="font-code-sql text-on-surface">' + escapar(Ludikard.format.dinero(pedido.discount_amount)) + '</span></div>' +
      '<div class="flex justify-between text-on-surface-variant"><span>Impuestos incluidos en el precio (sin IVA por separado)</span>' +
        '<span class="font-code-sql text-on-surface">—</span></div>' +
      '<div class="flex justify-between font-bold text-title-sm text-on-surface pt-1 border-t border-surface-container">' +
        '<span>Total Orden</span><span class="font-code-sql text-primary font-extrabold text-[16px]">' +
        escapar(Ludikard.format.dinero(pedido.total_price)) + '</span></div>' +
    '</div>' +
    '<form class="flex flex-col gap-space-sm pt-2 border-t border-surface-container" id="form-estado-pedido">' +
      '<div class="flex items-center justify-between">' +
        '<span class="font-label-sm text-label-sm uppercase tracking-wider text-primary font-bold flex items-center gap-1">' +
          '<span class="material-symbols-outlined text-[16px]">lock_reset</span> Actualizar Estado Transaccional</span>' +
        '<span class="font-code-sql text-[10px] text-on-surface-variant">PUT /pedidos/{id}/estado</span>' +
      '</div>' +
      (destinos.length
        ? '<div>' +
            '<label class="block font-label-sm text-label-sm text-on-surface-variant mb-1" for="select-estado">Estado Destino de la Máquina de Estados</label>' +
            '<select class="w-full px-3 py-2 rounded-lg bg-surface-container-low text-on-surface font-body-sm text-body-sm focus:outline-none focus:ring-2 focus:ring-primary shadow-sm" id="select-estado">' + opcionesEstado + '</select>' +
          '</div>'
        : '<p class="font-body-sm text-body-sm text-on-surface-variant">El estado «' + escapar(pedidosNombreEstado(pedido.status)) + '» no admite más transiciones.</p>') +
      '<div class="p-space-xs rounded-lg bg-tertiary-container/10 border-l-2 border-tertiary flex items-start gap-2">' +
        '<span class="material-symbols-outlined text-[16px] text-tertiary mt-0.5">terminal</span>' +
        '<div class="font-code-sql text-[11px] text-on-surface">' +
          '<span class="font-bold text-tertiary">sp_pedidos_cambiar_estado</span>' +
          '<div class="text-on-surface-variant">@pedido_id=' + escapar(pedido.id) + ' · @estado=\'' + escapar(pedido.status) + '\' → transición validada contra dbo.order_status_transitions</div>' +
        '</div>' +
      '</div>' +
      (destinos.length
        ? '<button class="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-tertiary hover:bg-tertiary-container text-on-tertiary font-title-sm text-title-sm font-bold transition-all shadow-md" type="submit">' +
            '<span class="material-symbols-outlined text-[18px]">save</span><span>Guardar Estado</span></button>'
        : '') +
      (destinos.indexOf('cancelled') !== -1
        ? '<button class="w-full flex items-center justify-center gap-2 py-2 rounded-xl bg-surface-container hover:bg-error-container hover:text-error text-on-surface-variant font-label-md text-label-md uppercase tracking-wider transition-all" data-accion="cancelar-pedido" type="button">' +
            '<span class="material-symbols-outlined text-[16px]">cancel</span><span>Cancelar Pedido (reintegra stock una sola vez)</span></button>'
        : '') +
    '</form>' +
    (envio
      ? '<form class="flex flex-col gap-space-sm pt-2 border-t border-surface-container" id="form-estado-envio">' +
          '<div class="flex items-center justify-between">' +
            '<span class="font-label-sm text-label-sm uppercase tracking-wider text-primary font-bold flex items-center gap-1">' +
              '<span class="material-symbols-outlined text-[16px]">local_shipping</span> Estado del Envío</span>' +
            '<span class="font-code-sql text-[10px] text-on-surface-variant">PUT /envios/{id}/estado</span>' +
          '</div>' +
          '<div>' +
            '<label class="block font-label-sm text-label-sm text-on-surface-variant mb-1" for="select-estado-envio">Estado del envío</label>' +
            '<select class="w-full px-3 py-2 rounded-lg bg-surface-container-low text-on-surface font-body-sm text-body-sm focus:outline-none focus:ring-2 focus:ring-primary shadow-sm" id="select-estado-envio">' + opcionesEnvio + '</select>' +
          '</div>' +
          '<button class="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface font-title-sm text-title-sm font-bold transition-all shadow-sm" type="submit">' +
            '<span class="material-symbols-outlined text-[18px]">save</span><span>Guardar Estado del Envío</span></button>' +
        '</form>'
      : '') +
    '<div class="pt-2 border-t border-surface-container">' +
      '<div class="flex items-center justify-between mb-2">' +
        '<span class="font-label-sm text-label-sm uppercase tracking-wider text-on-surface-variant font-bold">Historial de estados</span>' +
        '<span class="font-code-sql text-[11px] text-on-surface-variant">' + escapar(Ludikard.format.numero((pedido.status_history || []).length)) + ' cambios</span>' +
      '</div>' +
      '<ul class="flex flex-col gap-1">' + historial + '</ul>' +
    '</div>';
}

/* ------------------------------------------------------------------ */
/* Acciones                                                            */
/* ------------------------------------------------------------------ */

/** Cambia el estado del pedido seleccionado. */
function pedidosCambiarEstado(estado, esCancelacion) {
  var pedido = pedidosEstado.pedidoSeleccionado;
  if (!pedido) {
    return Promise.resolve();
  }
  var destino = estado || (pedidosElemento('select-estado') ? pedidosElemento('select-estado').value : '');
  if (!destino) {
    Ludikard.ui.fallo('Elegí un estado de destino.');
    return Promise.resolve();
  }

  var pregunta = esCancelacion
    ? '¿Cancelar el pedido ' + Ludikard.format.codigo(pedido.id) + '? Se reintegra el stock una sola vez.'
    : '¿Cambiar el pedido ' + Ludikard.format.codigo(pedido.id) + ' a «' + pedidosNombreEstado(destino) + '»?';
  if (!window.confirm(pregunta)) {
    return Promise.resolve();
  }

  return Ludikard.api.request('PUT', '/pedidos/' + pedido.id + '/estado', {
    body: {status: destino}
  }).then(function (actualizado) {
    Ludikard.ui.exito('Pedido actualizado a «' + pedidosNombreEstado(actualizado.status) + '».');
    return pedidosCargar().then(function () {
      return pedidosSeleccionar(pedido.id);
    });
  }).catch(function (error) {
    if (error && error.status === 409) {
      Ludikard.ui.fallo(pedidosMensaje(error, 'La transición de estado no está permitida.'));
      return pedidosSeleccionar(pedido.id);
    }
    Ludikard.ui.fallo(pedidosMensaje(error, 'No se pudo cambiar el estado del pedido'));
    return null;
  });
}

/** Cambia el estado del envío del pedido seleccionado. */
function pedidosCambiarEnvio(estado) {
  var pedido = pedidosEstado.pedidoSeleccionado;
  if (!pedido || !pedido.shipping) {
    return Promise.resolve();
  }
  var select = pedidosElemento('select-estado-envio');
  var destino = estado || (select ? select.value : '');
  if (!destino) {
    return Promise.resolve();
  }
  if (!window.confirm('¿Cambiar el envío a «' + (ESTADOS_ENVIO[destino] || destino) + '»?')) {
    return Promise.resolve();
  }

  return Ludikard.api.request('PUT', '/envios/' + pedido.shipping.id + '/estado', {
    body: {status: destino}
  }).then(function () {
    Ludikard.ui.exito('Estado del envío actualizado.');
    return pedidosSeleccionar(pedido.id);
  }).catch(function (error) {
    Ludikard.ui.fallo(pedidosMensaje(error, 'No se pudo cambiar el estado del envío'));
    return null;
  });
}

/** Descarga el comprobante en PDF del pedido. */
function pedidosDescargarPdf(id) {
  return Ludikard.api.descargar('/pedidos/' + id + '/pdf', 'pedido-' + id + '.pdf')
    .then(function () {
      Ludikard.ui.exito('Comprobante descargado.');
    })
    .catch(function (error) {
      Ludikard.ui.fallo(pedidosMensaje(error, 'No se pudo descargar el comprobante'));
    });
}

/* ------------------------------------------------------------------ */
/* Devoluciones                                                         */
/* ------------------------------------------------------------------ */

/** Carga las devoluciones administrativas. */
function pedidosCargarDevoluciones() {
  var cuerpo = pedidosElemento('devolucionesTableBody');
  if (!cuerpo) {
    return Promise.resolve();
  }
  if (!pedidosEstado.devolucionesPaginacion) {
    pedidosEstado.devolucionesPaginacion = Ludikard.paginacion.crear({clave: 'default', tamano: 10});
  }

  Ludikard.ui.cargando(cuerpo, {mensaje: 'Cargando devoluciones…'});

  return Ludikard.api.request('GET', '/devoluciones/admin/listar', {
    query: pedidosEstado.devolucionesPaginacion.query()
  }).then(function (filas) {
    var lista = Array.isArray(filas) ? filas : [];
    var visibles = pedidosEstado.devolucionesPaginacion.aplicar(lista);

    if (!visibles.length) {
      Ludikard.ui.vacio(cuerpo, {
        mensaje: 'No hay devoluciones registradas',
        detalle: 'Las solicitudes que envíen los clientes aparecen aquí.'
      });
    } else {
      cuerpo.innerHTML = visibles.map(pedidosFilaDevolucion).join('');
    }

    var conteo = pedidosElemento('devoluciones-conteo');
    if (conteo) {
      conteo.textContent = Ludikard.format.numero(visibles.length) + ' registros mostrados';
    }
    var resumen = pedidosElemento('devoluciones-resumen');
    if (resumen) {
      resumen.textContent = 'Mostrando ' + Ludikard.format.numero(visibles.length) + ' devoluciones en esta página';
    }
    var pagina = pedidosElemento('devolucionesPagActual');
    if (pagina) { pagina.textContent = String(pedidosEstado.devolucionesPaginacion.pagina); }
    var anterior = pedidosElemento('devolucionesPagAnterior');
    if (anterior) { anterior.disabled = !pedidosEstado.devolucionesPaginacion.hayAnterior; }
    var siguiente = pedidosElemento('devolucionesPagSiguiente');
    if (siguiente) { siguiente.disabled = !pedidosEstado.devolucionesPaginacion.haySiguiente; }
    return visibles;
  }).catch(function (error) {
    Ludikard.ui.error(cuerpo, {
      mensaje: pedidosMensaje(error, 'No se pudieron cargar las devoluciones'),
      reintentar: function () { pedidosCargarDevoluciones(); }
    });
    return [];
  });
}

/** Pinta una fila de devoluciones. */
function pedidosFilaDevolucion(devolucion) {
  var escapar = Ludikard.ui.escapar;
  var info = ESTADOS_DEVOLUCION[devolucion.status] || {texto: devolucion.status || '—', clases: 'bg-surface-container text-on-surface-variant'};
  var pendiente = devolucion.status === 'solicitada';

  var acciones = '<span class="font-code-sql text-[11px] text-outline">Sin acciones</span>';
  if (pendiente) {
    acciones =
      '<div class="flex items-center justify-end gap-1">' +
        '<button class="px-2.5 py-1 rounded-lg bg-tertiary-container text-on-tertiary-container font-code-sql text-[11px] font-bold hover:bg-tertiary hover:text-on-tertiary transition-colors" data-accion="aprobar-devolucion" data-id="' + escapar(devolucion.id) + '" type="button">Aprobar</button>' +
        '<button class="px-2.5 py-1 rounded-lg bg-surface-container text-on-surface-variant font-code-sql text-[11px] font-bold hover:bg-error-container hover:text-error transition-colors" data-accion="rechazar-devolucion" data-id="' + escapar(devolucion.id) + '" type="button">Rechazar</button>' +
      '</div>';
  }

  var lineas = (devolucion.detail || []).map(function (linea) {
    return escapar(linea.product_name || ('Producto ' + linea.product_id)) + ' × ' + escapar(linea.quantity);
  }).join(' · ');

  return '<tr class="hover:bg-surface-container-low transition-colors">' +
    '<td class="py-3 px-4">' +
      '<div class="font-code-sql font-bold text-primary">' + escapar(Ludikard.format.codigo(devolucion.id, {prefijo: 'DEV'})) + '</div>' +
      '<div class="font-code-sql text-[11px] text-on-surface-variant">Pedido ' + escapar(Ludikard.format.codigo(devolucion.order_id)) + '</div>' +
    '</td>' +
    '<td class="py-3 px-4">' +
      '<div class="font-title-sm text-[14px] text-on-surface font-bold">' + escapar(devolucion.user_name || ('Cliente ' + devolucion.user_id)) + '</div>' +
      '<div class="text-[12px] text-on-surface-variant font-code-sql">' + escapar(Ludikard.format.codigo(devolucion.user_id, {prefijo: 'CLI'})) + '</div>' +
    '</td>' +
    '<td class="py-3 px-4">' +
      '<div class="text-on-surface font-semibold truncate max-w-[220px]" title="' + escapar(devolucion.reason || '') + '">' + escapar(devolucion.reason || '—') + '</div>' +
      (lineas ? '<div class="text-[11px] text-on-surface-variant font-code-sql truncate max-w-[220px]">' + lineas + '</div>' : '') +
    '</td>' +
    '<td class="py-3 px-4 font-code-sql font-bold text-on-surface">' + escapar(Ludikard.format.dinero(devolucion.total_amount)) + '</td>' +
    '<td class="py-3 px-4"><span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold font-label-md ' + info.clases + '">' +
      '<span class="w-2 h-2 rounded-full bg-current"></span>' + escapar(info.texto) + '</span></td>' +
    '<td class="py-3 px-4 text-right">' + acciones + '</td>' +
  '</tr>';
}

/** Aprueba o rechaza una devolución. */
function pedidosResolverDevolucion(id, estado) {
  if (!window.confirm('¿Resolver la devolución ' + Ludikard.format.codigo(id, {prefijo: 'DEV'}) + ' como «' + estado + '»?')) {
    return Promise.resolve();
  }
  return Ludikard.api.request('PUT', '/devoluciones/admin/' + id + '/resolver', {
    body: {status: estado}
  }).then(function (devolucion) {
    Ludikard.ui.exito('Devolución resuelta como «' + estado + '».');
    return pedidosCargarDevoluciones();
  }).catch(function (error) {
    Ludikard.ui.fallo(pedidosMensaje(error, 'No se pudo resolver la devolución'));
    return null;
  });
}

/* ------------------------------------------------------------------ */
/* Búsqueda                                                             */
/* ------------------------------------------------------------------ */

/**
 * Busca pedidos. El listado no tiene parámetro `busqueda`:
 * - un texto numérico filtra el número de pedido sobre la página cargada;
 * - un texto de texto busca el cliente con `GET /clientes?busqueda=` y
 *   filtra el servidor con `cliente_id`.
 */
function pedidosBuscar(texto) {
  texto = (texto || '').trim();
  pedidosEstado.clienteId = null;
  pedidosEstado.textoPedido = null;
  pedidosEstado.sinCoincidencia = false;

  if (!texto) {
    return pedidosCargar();
  }

  if (/^\d+$/.test(texto)) {
    pedidosEstado.textoPedido = Number(texto);
    return pedidosCargar();
  }

  return Ludikard.api.request('GET', '/clientes', {
    query: {busqueda: texto, limit: 2}
  }).then(function (clientes) {
    var lista = Array.isArray(clientes) ? clientes : [];
    if (!lista.length) {
      pedidosEstado.sinCoincidencia = true;
      return pedidosCargar();
    }
    pedidosEstado.clienteId = lista[0].id;
    return pedidosCargar();
  }).catch(function (error) {
    Ludikard.ui.fallo(pedidosMensaje(error, 'No se pudo buscar el cliente'));
    return pedidosCargar();
  });
}

/* ------------------------------------------------------------------ */
/* Arranque                                                            */
/* ------------------------------------------------------------------ */

document.addEventListener('DOMContentLoaded', function () {
  if (!Ludikard.auth.requerirAdmin()) {
    return;
  }

  pedidosPintarDetalleVacio();

  var cuerpo = pedidosElemento('pedidosTableBody');
  if (cuerpo) {
    cuerpo.addEventListener('click', function (evento) {
      var boton = evento.target.closest ? evento.target.closest('[data-accion]') : null;
      if (!boton) {
        return;
      }
      var accion = boton.getAttribute('data-accion');
      var id = boton.getAttribute('data-id');
      if (accion === 'detalle') {
        pedidosSeleccionar(id);
      } else if (accion === 'pdf') {
        pedidosDescargarPdf(id);
      }
    });
  }

  var devoluciones = pedidosElemento('devolucionesTableBody');
  if (devoluciones) {
    devoluciones.addEventListener('click', function (evento) {
      var boton = evento.target.closest ? evento.target.closest('[data-accion]') : null;
      if (!boton) {
        return;
      }
      var id = boton.getAttribute('data-id');
      var accion = boton.getAttribute('data-accion');
      if (accion === 'aprobar-devolucion') {
        pedidosResolverDevolucion(id, 'aprobada');
      } else if (accion === 'rechazar-devolucion') {
        pedidosResolverDevolucion(id, 'rechazada');
      }
    });
  }

  var panel = pedidosElemento('pedidoDetalle');
  if (panel) {
    panel.addEventListener('click', function (evento) {
      var boton = evento.target.closest ? evento.target.closest('[data-accion]') : null;
      if (!boton) {
        return;
      }
      var accion = boton.getAttribute('data-accion');
      if (accion === 'cerrar-detalle') {
        pedidosEstado.pedidoSeleccionado = null;
        pedidosPintarDetalleVacio();
      } else if (accion === 'cancelar-pedido') {
        pedidosCambiarEstado('cancelled', true);
      }
    });
    panel.addEventListener('submit', function (evento) {
      evento.preventDefault();
      if (evento.target.id === 'form-estado-pedido') {
        pedidosCambiarEstado(null, false);
      } else if (evento.target.id === 'form-estado-envio') {
        pedidosCambiarEnvio(null);
      }
    });
  }

  var tabs = pedidosElemento('pedidosTabs');
  if (tabs) {
    tabs.addEventListener('click', function (evento) {
      var boton = evento.target.closest ? evento.target.closest('[data-estado]') : null;
      if (!boton) {
        return;
      }
      pedidosEstado.estado = boton.getAttribute('data-estado') || '';
      var select = pedidosElemento('pedidos-estado');
      if (select) { select.value = pedidosEstado.estado; }
      if (pedidosEstado.paginacion) {
        pedidosEstado.paginacion.reiniciar();
      }
      pedidosCargar();
    });
  }

  var selectEstado = pedidosElemento('pedidos-estado');
  if (selectEstado) {
    selectEstado.addEventListener('change', function () {
      pedidosEstado.estado = selectEstado.value;
      if (pedidosEstado.paginacion) {
        pedidosEstado.paginacion.reiniciar();
      }
      pedidosCargar();
    });
  }

  var buscar = pedidosElemento('pedidos-buscar');
  if (buscar) {
    buscar.addEventListener('input', function () {
      window.clearTimeout(pedidosEstado.temporizador);
      pedidosEstado.temporizador = window.setTimeout(function () {
        if (pedidosEstado.paginacion) {
          pedidosEstado.paginacion.reiniciar();
        }
        pedidosBuscar(buscar.value);
      }, 350);
    });
  }

  var desde = pedidosElemento('pedidos-desde');
  var hasta = pedidosElemento('pedidos-hasta');
  function aplicarFechas() {
    pedidosEstado.desde = desde ? desde.value : '';
    pedidosEstado.hasta = hasta ? hasta.value : '';
    if (pedidosEstado.paginacion) {
      pedidosEstado.paginacion.reiniciar();
    }
    pedidosCargar();
  }
  if (desde) { desde.addEventListener('change', aplicarFechas); }
  if (hasta) { hasta.addEventListener('change', aplicarFechas); }

  ['btn-refrescar-pedidos', 'btn-refrescar-pedidos-2'].forEach(function (id) {
    var boton = pedidosElemento(id);
    if (boton) {
      boton.addEventListener('click', function () {
        pedidosCargar();
        pedidosCargarDevoluciones();
      });
    }
  });

  var anterior = pedidosElemento('pedidosPagAnterior');
  if (anterior) {
    anterior.addEventListener('click', function () {
      if (pedidosEstado.paginacion.anterior()) {
        pedidosCargar();
      }
    });
  }
  var siguiente = pedidosElemento('pedidosPagSiguiente');
  if (siguiente) {
    siguiente.addEventListener('click', function () {
      if (pedidosEstado.paginacion.siguiente()) {
        pedidosCargar();
      }
    });
  }

  var devAnterior = pedidosElemento('devolucionesPagAnterior');
  if (devAnterior) {
    devAnterior.addEventListener('click', function () {
      if (pedidosEstado.devolucionesPaginacion.anterior()) {
        pedidosCargarDevoluciones();
      }
    });
  }
  var devSiguiente = pedidosElemento('devolucionesPagSiguiente');
  if (devSiguiente) {
    devSiguiente.addEventListener('click', function () {
      if (pedidosEstado.devolucionesPaginacion.siguiente()) {
        pedidosCargarDevoluciones();
      }
    });
  }

  pedidosCargar();
  pedidosCargarDevoluciones();
});
