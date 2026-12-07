/* =====================================================================
   Ludikard · Admin · Control de Inventario y Movimientos (A7)
   ---------------------------------------------------------------------
   Pantalla conectada a la API real:

   | Acción              | Endpoint                                    |
   |---------------------|---------------------------------------------|
   | Existencias         | `GET /inventario/stock`                     |
   | Existencias de 1 producto | `GET /inventario/stock/{producto_id}`   |
   | Bodegas             | `GET /inventario/bodegas`                   |
   | Bajo mínimo         | `GET /inventario/bajo-minimo`               |
   | Historial           | `GET /inventario/movimientos`                |
   | Registrar movimiento| `POST /inventario/movimientos`               |

   **Lo que el contrato no tiene.** `StockRespuesta` solo expone
   `quantity` y `min_stock`: el stock **reservado**, el TTL de Redis, los
   carritos concurrentes, la ubicación física (pasillo), la valuación FIFO
   y el costo unitario del movimiento **no existen**. Esos bloques se
   ocultaron en vez de inventar datos. El semáforo (ÓPTIMO / CRÍTICO /
   AGOTADO) se compone en el cliente con `quantity` y `min_stock`.

   **Traspasos.** `MovimientoCrear` mueve existencias de **una sola
   bodega** (`warehouse_id`): no existe traslado entre bodegas, así que el
   tipo TRASPASO se quitó del formulario.

   `MovimientoCrear` exige `action ∈ {add, remove, update}` y
   `reason ∈ {restock, sale, return, damage, theft, other}`. El formulario
   traduce el tipo elegido (ENTRADA / SALIDA / MERMA) a esos valores y
   deja elegir el motivo entre los válidos para ese tipo.

   Los controles que el HTML invoca (`fillQuickForm`, `filterKardex`,
   `submitMovement`) son globales porque el HTML los llama desde
   `onclick=`.
   ===================================================================== */

/* ------------------------------------------------------------------ */
/* Estado                                                              */
/* ------------------------------------------------------------------ */

/** Estado de la pantalla. */
var inventarioEstado = {
  paginacion: null,
  busqueda: '',
  bodegaId: '',
  situacion: '',
  stock: [],
  bodegas: [],
  productos: [],
  bajoMinimo: [],
  movimientos: [],
  productoKardex: null,
  temporizador: null
};

/** Filas por página (máximo del API para inventario: 100). */
var INVENTARIO_TAMANO = 100;

/** Traducción del tipo de movimiento al contrato de la API. */
var INVENTARIO_TIPOS = {
  ENTRADA: {action: 'add', motivos: ['restock', 'return', 'other'], porDefecto: 'restock'},
  SALIDA: {action: 'remove', motivos: ['sale', 'damage', 'theft', 'other'], porDefecto: 'sale'},
  MERMA: {action: 'remove', motivos: ['damage', 'theft', 'other'], porDefecto: 'damage'}
};

/** Etiquetas legibles de los motivos. */
var INVENTARIO_MOTIVOS = {
  restock: 'Restock (abastecimiento)',
  return: 'Devolución de cliente',
  other: 'Otro',
  sale: 'Venta de tienda',
  damage: 'Merma / daño',
  theft: 'Pérdida / robo'
};

/* ------------------------------------------------------------------ */
/* Utilidades                                                          */
/* ------------------------------------------------------------------ */

function inventarioElemento(id) {
  return document.getElementById(id);
}

/** Mensaje legible de un `ApiError`. */
function inventarioMensaje(error, porDefecto) {
  if (error && error.mensaje) {
    return error.mensaje;
  }
  return porDefecto || 'No se pudo completar la operación.';
}

/** Mapa `product_id → producto` (GTIN y categorías del catálogo). */
function inventarioMapaProductos() {
  var mapa = {};
  (inventarioEstado.productos || []).forEach(function (producto) {
    mapa[producto.id] = producto;
  });
  return mapa;
}

/** Semáforo de una existencia. */
function inventarioSemáforo(fila) {
  var cantidad = Number(fila.quantity) || 0;
  var minimo = Number(fila.min_stock) || 0;
  if (cantidad <= 0) {
    return {clave: 'agotado', texto: 'AGOTADO (0 un.)', clases: 'bg-error-container text-error'};
  }
  if (minimo > 0 && cantidad < minimo) {
    return {
      clave: 'critico',
      texto: 'CRÍTICO (' + cantidad + ' < ' + minimo + ')',
      clases: 'bg-secondary-fixed text-on-secondary-fixed'
    };
  }
  return {clave: 'optimo', texto: 'ÓPTIMO (' + cantidad + ' un.)', clases: 'bg-tertiary-fixed text-tertiary'};
}

/* ------------------------------------------------------------------ */
/* Datos                                                               */
/* ------------------------------------------------------------------ */

/** Carga las bodegas (se usan en el formulario y en el filtro). */
function inventarioCargarBodegas() {
  return Ludikard.api.request('GET', '/inventario/bodegas').then(function (bodegas) {
    inventarioEstado.bodegas = Array.isArray(bodegas) ? bodegas : [];
    return inventarioEstado.bodegas;
  }).catch(function () {
    inventarioEstado.bodegas = [];
    return [];
  });
}

/** Carga el catálogo para poder mostrar GTIN y categoría de cada producto. */
function inventarioCargarProductos() {
  return Ludikard.api.request('GET', '/productos/admin/listar', {
    query: {offset: 0, limit: 200}
  }).then(function (productos) {
    inventarioEstado.productos = Array.isArray(productos) ? productos : [];
    return inventarioEstado.productos;
  }).catch(function () {
    inventarioEstado.productos = [];
    return [];
  });
}

/** Carga los productos por debajo del mínimo. */
function inventarioCargarBajoMinimo() {
  return Ludikard.api.request('GET', '/inventario/bajo-minimo').then(function (lista) {
    inventarioEstado.bajoMinimo = Array.isArray(lista) ? lista : [];
    return inventarioEstado.bajoMinimo;
  }).catch(function () {
    inventarioEstado.bajoMinimo = [];
    return [];
  });
}

/* ------------------------------------------------------------------ */
/* Pintado                                                             */
/* ------------------------------------------------------------------ */

/** Pinta una fila de la tabla de existencias. */
function inventarioFila(fila, mapaProductos) {
  var escapar = Ludikard.ui.escapar;
  var producto = mapaProductos[fila.product_id] || {};
  var semaforo = inventarioSemáforo(fila);
  var categoria = (producto.category_names || []).join(', ');
  var bodega = inventarioEstado.bodegas.find(function (item) {
    return Number(item.id) === Number(fila.warehouse_id);
  });

  return '<tr class="hover:bg-surface-container-low/50 transition-colors">' +
    '<td class="py-space-sm px-space-sm">' +
      '<div class="flex flex-col min-w-0">' +
        '<span class="font-title-sm text-title-sm text-on-surface font-bold truncate">' + escapar(fila.product_name || producto.name || ('Producto ' + fila.product_id)) + '</span>' +
        '<div class="flex items-center gap-1.5 font-code-sql text-[11px] text-outline-variant">' +
          '<span class="text-primary font-bold">' + escapar(producto.gtin || ('ID ' + fila.product_id)) + '</span>' +
          (categoria ? '<span class="px-1 rounded bg-surface-container text-on-surface-variant text-[9px] uppercase">' + escapar(categoria) + '</span>' : '') +
        '</div>' +
      '</div>' +
    '</td>' +
    '<td class="py-space-sm px-space-xs">' +
      '<div class="flex flex-col">' +
        '<span class="font-body-sm text-on-surface font-semibold text-[13px]">' + escapar(fila.warehouse_name || (bodega ? bodega.name : ('Bodega ' + fila.warehouse_id))) + '</span>' +
        (bodega && bodega.location
          ? '<span class="font-code-sql text-[11px] text-on-surface-variant truncate">' + escapar(bodega.location) + '</span>'
          : '<span class="font-code-sql text-[11px] text-outline">Sin ubicación registrada</span>') +
      '</div>' +
    '</td>' +
    '<td class="py-space-sm px-space-xs text-right font-code-sql font-bold text-on-surface text-[14px]">' + escapar(Ludikard.format.numero(fila.quantity)) + ' un.</td>' +
    '<td class="py-space-sm px-space-xs text-right font-code-sql text-on-surface-variant text-[12px]">Mín: ' + escapar(Ludikard.format.numero(fila.min_stock)) + '</td>' +
    '<td class="py-space-sm px-space-xs text-center">' +
      '<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-code-sql text-[10px] font-bold ' + semaforo.clases + '">' +
        '<span class="w-1.5 h-1.5 rounded-full bg-current"></span>' + escapar(semaforo.texto) +
      '</span>' +
    '</td>' +
    '<td class="py-space-sm px-space-sm text-right">' +
      '<div class="flex items-center justify-end gap-1">' +
        '<button class="p-1.5 rounded-lg bg-surface-container hover:bg-primary hover:text-on-primary text-on-surface-variant transition-colors cursor-pointer" data-accion="ajuste" data-producto="' + escapar(fila.product_id) + '" data-bodega="' + escapar(fila.warehouse_id) + '" title="Ajuste Rápido de Stock" type="button">' +
          '<span class="material-symbols-outlined text-[16px]">tune</span></button>' +
        '<button class="p-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-on-surface-variant transition-colors cursor-pointer" data-accion="kardex" data-producto="' + escapar(fila.product_id) + '" title="Ver Histórico Kardex" type="button">' +
          '<span class="material-symbols-outlined text-[16px]">receipt_long</span></button>' +
      '</div>' +
    '</td>' +
  '</tr>';
}

/** Pinta los KPIs de la pantalla. */
function inventarioPintarKpis(stock, bajoMinimo) {
  var unidades = stock.reduce(function (total, fila) {
    return total + (Number(fila.quantity) || 0);
  }, 0);
  var productos = Object.keys(stock.reduce(function (mapa, fila) {
    mapa[fila.product_id] = true;
    return mapa;
  }, {})).length;
  var agotados = bajoMinimo.filter(function (item) {
    return Number(item.current_quantity) <= 0;
  }).length;

  var unidadesEl = inventarioElemento('kpi-inventario-unidades');
  var productosEl = inventarioElemento('kpi-inventario-productos');
  var alertasEl = inventarioElemento('kpi-inventario-alertas');
  var agotadosEl = inventarioElemento('kpi-inventario-agotados');
  var criticosEl = inventarioElemento('kpi-inventario-criticos');

  if (unidadesEl) { unidadesEl.textContent = Ludikard.format.numero(unidades); }
  if (productosEl) { productosEl.textContent = Ludikard.format.numero(productos); }
  if (alertasEl) { alertasEl.textContent = Ludikard.format.numero(bajoMinimo.length); }
  if (agotadosEl) { agotadosEl.textContent = Ludikard.format.numero(agotados); }
  if (criticosEl) { criticosEl.textContent = Ludikard.format.numero(bajoMinimo.length - agotados); }
}

/** Pinta el historial (kardex). */
function inventarioPintarKardex(movimientos) {
  var contenedor = inventarioElemento('kardex-stream-list');
  if (!contenedor) {
    return;
  }
  if (!movimientos.length) {
    Ludikard.ui.vacio(contenedor, {mensaje: 'Sin movimientos registrados', icono: 'history'});
    return;
  }
  contenedor.innerHTML = movimientos.map(function (movimiento) {
    var escapar = Ludikard.ui.escapar;
    var entrada = movimiento.action === 'add';
    var icono = entrada ? 'arrow_downward' : 'arrow_upward';
    var signo = entrada ? '+' : '−';
    var delta = Number(movimiento.new_quantity) - Number(movimiento.old_quantity);
    var motivo = INVENTARIO_MOTIVOS[movimiento.reason] || movimiento.reason;
    return '<div class="p-space-xs rounded-lg bg-surface-container-low hover:bg-surface-container transition-all flex items-center justify-between gap-2">' +
      '<div class="flex items-center gap-2 min-w-0">' +
        '<div class="w-7 h-7 rounded-md bg-tertiary-container/20 text-tertiary flex items-center justify-center shrink-0">' +
          '<span class="material-symbols-outlined text-[14px]">' + icono + '</span>' +
        '</div>' +
        '<div class="flex flex-col min-w-0">' +
          '<div class="flex items-center gap-1 font-code-sql text-[11px]">' +
            '<span class="font-bold text-on-surface">#MOV-' + escapar(movimiento.id) + '</span>' +
            '<span class="text-tertiary font-bold">' + signo + escapar(Ludikard.format.numero(Math.abs(delta))) + ' un.</span>' +
            '<span class="text-outline-variant text-[10px] truncate">' + escapar(movimiento.product_name || ('Producto ' + movimiento.product_id)) + '</span>' +
          '</div>' +
          '<div class="font-code-sql text-[10px] text-outline-variant truncate">' +
            escapar(motivo) + ' • Saldo post: ' + escapar(Ludikard.format.numero(movimiento.new_quantity)) + ' un. • ' + escapar(Ludikard.format.fechaHora(movimiento.created_at)) +
          '</div>' +
        '</div>' +
      '</div>' +
    '</div>';
  }).join('');
}

/* ------------------------------------------------------------------ */
/* Carga principal                                                     */
/* ------------------------------------------------------------------ */

/** Carga las existencias, el bajo mínimo y el historial, y los pinta. */
function inventarioCargar() {
  var cuerpo = inventarioElemento('inventory-tbody');
  if (!cuerpo) {
    return Promise.resolve();
  }

  if (!inventarioEstado.paginacion) {
    inventarioEstado.paginacion = Ludikard.paginacion.crear({
      clave: 'inventario',
      tamano: INVENTARIO_TAMANO
    });
  }

  Ludikard.ui.cargando(cuerpo, {mensaje: 'Cargando existencias…'});

  var consulta = {
    query: Object.assign({}, inventarioEstado.paginacion.query(), {
      busqueda: inventarioEstado.busqueda || undefined,
      bodega_id: inventarioEstado.bodegaId || undefined
    })
  };

  return Promise.all([
    Ludikard.api.request('GET', '/inventario/stock', consulta),
    inventarioCargarBajoMinimo(),
    inventarioCargarProductos(),
    inventarioCargarBodegas(),
    inventarioCargarMovimientos()
  ]).then(function (resultados) {
    var filas = Array.isArray(resultados[0]) ? resultados[0] : [];
    var bajoMinimo = Array.isArray(resultados[1]) ? resultados[1] : [];
    var visibles = inventarioEstado.paginacion.aplicar(filas);
    inventarioEstado.stock = filas;

    // El filtro de situación no es un parámetro de la API: se compone en
    // el cliente con `quantity` y `min_stock`.
    if (inventarioEstado.situacion) {
      visibles = visibles.filter(function (fila) {
        return inventarioSemáforo(fila).clave === inventarioEstado.situacion;
      });
    }

    if (!visibles.length) {
      Ludikard.ui.vacio(cuerpo, {
        mensaje: 'No hay existencias que coincidan con el filtro',
        detalle: 'Ajusta la búsqueda, la bodega o el estado para ver resultados.'
      });
    } else {
      var mapaProductos = inventarioMapaProductos();
      cuerpo.innerHTML = visibles.map(function (fila) {
        return inventarioFila(fila, mapaProductos);
      }).join('');
    }

    var visiblesEl = inventarioElemento('inventarioVisibleCount');
    if (visiblesEl) {
      visiblesEl.textContent = Ludikard.format.numero(visibles.length);
    }
    var paginaEl = inventarioElemento('inventarioPagActual');
    if (paginaEl) {
      paginaEl.textContent = String(inventarioEstado.paginacion.pagina);
    }
    var anterior = inventarioElemento('inventarioPagAnterior');
    var siguiente = inventarioElemento('inventarioPagSiguiente');
    if (anterior) { anterior.disabled = !inventarioEstado.paginacion.hayAnterior; }
    if (siguiente) { siguiente.disabled = !inventarioEstado.paginacion.haySiguiente; }

    inventarioPintarKpis(filas, bajoMinimo);
    inventarioPintarFormulario();
    return visibles;
  }).catch(function (error) {
    Ludikard.ui.error(cuerpo, {
      mensaje: inventarioMensaje(error, 'No se pudo cargar el inventario'),
      reintentar: function () { inventarioCargar(); }
    });
    return [];
  });
}

/** Carga el historial de movimientos (kardex). */
function inventarioCargarMovimientos() {
  var query = {offset: 0, limit: 20};
  if (inventarioEstado.productoKardex) {
    query.producto_id = inventarioEstado.productoKardex;
  }
  return Ludikard.api.request('GET', '/inventario/movimientos', {query: query}).then(function (movimientos) {
    inventarioEstado.movimientos = Array.isArray(movimientos) ? movimientos : [];
    inventarioPintarKardex(inventarioEstado.movimientos);
    return inventarioEstado.movimientos;
  }).catch(function () {
    inventarioEstado.movimientos = [];
    inventarioPintarKardex([]);
    return [];
  });
}

/* ------------------------------------------------------------------ */
/* Formulario de movimiento                                            */
/* ------------------------------------------------------------------ */

/** Llena los selects del formulario con los datos de la API. */
function inventarioPintarFormulario() {
  var selectProducto = inventarioElemento('form-sku');
  if (selectProducto && !selectProducto.dataset.cargado) {
    var opciones = (inventarioEstado.productos || []).map(function (producto) {
      return '<option value="' + Ludikard.ui.escapar(producto.id) + '">' +
        Ludikard.ui.escapar(producto.gtin || ('ID ' + producto.id)) + ' • ' +
        Ludikard.ui.escapar(producto.name) + '</option>';
    });
    selectProducto.innerHTML = opciones.join('') || '<option value="">Sin productos</option>';
    selectProducto.dataset.cargado = '1';
  }

  var selectBodega = inventarioElemento('form-warehouse-orig');
  if (selectBodega && !selectBodega.dataset.cargado) {
    var opcionesBodega = (inventarioEstado.bodegas || []).map(function (bodega) {
      return '<option value="' + Ludikard.ui.escapar(bodega.id) + '">' +
        Ludikard.ui.escapar(bodega.name) + (bodega.location ? ' (' + Ludikard.ui.escapar(bodega.location) + ')' : '') + '</option>';
    });
    selectBodega.innerHTML = opcionesBodega.join('') || '<option value="">Sin bodegas</option>';
    selectBodega.dataset.cargado = '1';
  }

  var filtroBodega = inventarioElemento('warehouse-filter');
  if (filtroBodega && !filtroBodega.dataset.cargado) {
    var opcionesFiltro = ['<option value="">Bodega: Todas</option>'].concat(
      (inventarioEstado.bodegas || []).map(function (bodega) {
        return '<option value="' + Ludikard.ui.escapar(bodega.id) + '">' +
          Ludikard.ui.escapar(bodega.name) + '</option>';
      })
    );
    filtroBodega.innerHTML = opcionesFiltro.join('');
    filtroBodega.dataset.cargado = '1';
  }

  inventarioPintarMotivos();
}

/** Ajusta las opciones del motivo según el tipo de movimiento. */
function inventarioPintarMotivos() {
  var selectMotivo = inventarioElemento('form-motivo');
  if (!selectMotivo) {
    return;
  }
  var tipo = inventarioTipoElegido();
  var definicion = INVENTARIO_TIPOS[tipo] || INVENTARIO_TIPOS.ENTRADA;
  var anterior = selectMotivo.value;
  selectMotivo.innerHTML = definicion.motivos.map(function (motivo) {
    return '<option value="' + Ludikard.ui.escapar(motivo) + '">' +
      Ludikard.ui.escapar(INVENTARIO_MOTIVOS[motivo] || motivo) + '</option>';
  }).join('');
  if (definicion.motivos.indexOf(anterior) !== -1) {
    selectMotivo.value = anterior;
  } else {
    selectMotivo.value = definicion.porDefecto;
  }
}

/** Tipo de movimiento elegido (radio `movement_type`). */
function inventarioTipoElegido() {
  var elegido = document.querySelector('input[name="movement_type"]:checked');
  return elegido ? elegido.value : 'ENTRADA';
}

/** Precarga el formulario con un producto y una bodega. */
function fillQuickForm(productoId, bodegaId) {
  var selectProducto = inventarioElemento('form-sku');
  if (selectProducto && productoId !== undefined && productoId !== null) {
    selectProducto.value = String(productoId);
  }
  var selectBodega = inventarioElemento('form-warehouse-orig');
  if (selectBodega && bodegaId !== undefined && bodegaId !== null) {
    selectBodega.value = String(bodegaId);
  }
  var formulario = document.getElementById('movement-form');
  if (formulario && formulario.scrollIntoView) {
    formulario.scrollIntoView({behavior: 'smooth', block: 'center'});
  }
  var cantidad = inventarioElemento('form-qty');
  if (cantidad) { cantidad.focus(); }
}

/** Muestra el kardex de un producto. */
function filterKardex(productoId) {
  inventarioEstado.productoKardex = productoId;
  inventarioCargarMovimientos().then(function () {
    var tarjeta = document.getElementById('kardex-stream-list');
    if (tarjeta && tarjeta.scrollIntoView) {
      tarjeta.scrollIntoView({behavior: 'smooth', block: 'center'});
    }
  });
}

/** Registra el movimiento de inventario. */
function submitMovement() {
  var banner = inventarioElemento('tx-feedback-banner');
  var producto = inventarioElemento('form-sku');
  var bodega = inventarioElemento('form-warehouse-orig');
  var cantidad = inventarioElemento('form-qty');
  var motivo = inventarioElemento('form-motivo');
  var boton = inventarioElemento('btn-submit-tx');

  var definicion = INVENTARIO_TIPOS[inventarioTipoElegido()] || INVENTARIO_TIPOS.ENTRADA;
  var cuerpo = {
    product_id: Number(producto ? producto.value : 0),
    warehouse_id: Number(bodega ? bodega.value : 0),
    quantity: Number(cantidad ? cantidad.value : 0),
    action: definicion.action,
    reason: motivo ? motivo.value : definicion.porDefecto
  };

  if (!cuerpo.product_id || !cuerpo.warehouse_id || !cuerpo.quantity) {
    Ludikard.ui.fallo('Revisa el producto, la bodega y la cantidad del movimiento.');
    return;
  }

  if (boton) { boton.disabled = true; }

  Ludikard.api.request('POST', '/inventario/movimientos', {body: cuerpo}).then(function (respuesta) {
    if (boton) { boton.disabled = false; }
    if (banner) {
      banner.classList.remove('hidden');
      banner.classList.add('flex');
      banner.textContent = 'Movimiento #' + (respuesta && respuesta.id ? respuesta.id : '—') +
        ' registrado • ' + definicion.action + '/' + cuerpo.reason;
    }
    Ludikard.ui.exito('Movimiento de inventario registrado.');
    Ludikard.headerAdmin.refrescarBadges();
    return inventarioCargar();
  }).catch(function (error) {
    if (boton) { boton.disabled = false; }
    if (banner) {
      banner.classList.remove('hidden');
      banner.classList.add('flex');
      banner.textContent = inventarioMensaje(error, 'No se pudo registrar el movimiento');
    }
    Ludikard.ui.fallo(inventarioMensaje(error, 'No se pudo registrar el movimiento'));
  });
}

/* ------------------------------------------------------------------ */
/* Arranque                                                            */
/* ------------------------------------------------------------------ */

document.addEventListener('DOMContentLoaded', function () {
  if (!Ludikard.auth.requerirAdmin()) {
    return;
  }

  inventarioEstado.paginacion = Ludikard.paginacion.crear({
    clave: 'inventario',
    tamano: INVENTARIO_TAMANO
  });

  var busqueda = inventarioElemento('sku-search-input');
  if (busqueda) {
    busqueda.addEventListener('input', function () {
      window.clearTimeout(inventarioEstado.temporizador);
      inventarioEstado.temporizador = window.setTimeout(function () {
        inventarioEstado.busqueda = busqueda.value.trim();
        if (inventarioEstado.paginacion) {
          inventarioEstado.paginacion.reiniciar();
        }
        inventarioCargar();
      }, 350);
    });
  }

  var bodega = inventarioElemento('warehouse-filter');
  if (bodega) {
    bodega.addEventListener('change', function () {
      inventarioEstado.bodegaId = bodega.value;
      if (inventarioEstado.paginacion) {
        inventarioEstado.paginacion.reiniciar();
      }
      inventarioCargar();
    });
  }

  var situacion = inventarioElemento('status-filter');
  if (situacion) {
    situacion.addEventListener('change', function () {
      inventarioEstado.situacion = situacion.value;
      inventarioCargar();
    });
  }

  var cuerpo = inventarioElemento('inventory-tbody');
  if (cuerpo) {
    cuerpo.addEventListener('click', function (evento) {
      var boton = evento.target.closest ? evento.target.closest('[data-accion]') : null;
      if (!boton) {
        return;
      }
      if (boton.getAttribute('data-accion') === 'ajuste') {
        fillQuickForm(boton.getAttribute('data-producto'), boton.getAttribute('data-bodega'));
      } else if (boton.getAttribute('data-accion') === 'kardex') {
        filterKardex(boton.getAttribute('data-producto'));
      }
    });
  }

  var anterior = inventarioElemento('inventarioPagAnterior');
  if (anterior) {
    anterior.addEventListener('click', function () {
      if (inventarioEstado.paginacion.anterior()) {
        inventarioCargar();
      }
    });
  }

  var siguiente = inventarioElemento('inventarioPagSiguiente');
  if (siguiente) {
    siguiente.addEventListener('click', function () {
      if (inventarioEstado.paginacion.siguiente()) {
        inventarioCargar();
      }
    });
  }

  var radios = document.querySelectorAll('input[name="movement_type"]');
  Array.prototype.forEach.call(radios, function (radio) {
    radio.addEventListener('change', inventarioPintarMotivos);
  });

  inventarioCargar();
});
