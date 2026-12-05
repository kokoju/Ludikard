/* =====================================================================
   Ludikard · Admin · Reseñas (A8)
   ---------------------------------------------------------------------
   Pantalla conectada a la API real:

   | Acción                     | Endpoint                              |
   |----------------------------|---------------------------------------|
   | Listar para moderar        | `GET /resenas/admin/listar`           |
   | Aprobar (reactivar)        | `PUT /resenas/admin/{id}/aprobar`     |
   | Descartar (borrado lógico)| `PUT /resenas/admin/{id}/descartar`   |
   | Ficha del cliente          | `GET /clientes/{id}`                  |

   **Solo hay dos estados.** El modelo deriva el estado de `reviews.is_active`:
   `aprobada` (visible en la tienda) o `descartada`. La base **no** tiene un
   estado «pendiente», así que la pantalla **no** muestra pestañas ni
   contadores de «pendientes»: una reseña recién creada aparece como
   `aprobada` porque es lo que hay en la base.

   **Lo que el contrato no tiene.** No hay compra verificada (la relación
   reseña↔pedido no se expone), ni motivo de rechazo persistido, ni etiqueta
   ni detección de spoilers, ni bloqueo de IP, ni «destacar en la ficha», ni
   estadísticas de moderación: esos bloques se **ocultaron** en vez de inventar
   datos.

   Todo el texto que viene de la API entra con `Ludikard.ui.escapar`.
   ===================================================================== */

/* ------------------------------------------------------------------ */
/* Estado                                                              */
/* ------------------------------------------------------------------ */

/** Estado de la pantalla. */
var resenasEstado = {
  paginacion: null,
  estado: '',
  puntuacion: null,
  productoId: null,
  texto: '',
  resenas: [],
  seleccionada: null,
  cliente: null,
  temporizador: null
};

/** Filas por página (el listado de moderación trae 50 por omisión). */
var RESENAS_TAMANO = 10;

/* ------------------------------------------------------------------ */
/* Utilidades                                                          */
/* ------------------------------------------------------------------ */

function resenasElemento(id) {
  return document.getElementById(id);
}

/** Mensaje legible de un `ApiError`. */
function resenasMensaje(error, porDefecto) {
  if (error && error.mensaje) {
    return error.mensaje;
  }
  return porDefecto || 'No se pudo completar la operación.';
}

/** Estrellas de una puntuación (1..5). */
function resenasEstrellas(puntuacion, clase) {
  var estilo = clase || 'text-[18px]';
  var html = '<div class="flex text-secondary-container">';
  for (var i = 1; i <= 5; i += 1) {
    if (i <= Number(puntuacion || 0)) {
      html += '<span class="material-symbols-outlined ' + estilo + '" style="font-variation-settings: \'FILL\' 1;">star</span>';
    } else {
      html += '<span class="material-symbols-outlined ' + estilo + ' text-outline-variant">star</span>';
    }
  }
  html += '</div>';
  return html;
}

/** Texto del estado de moderación. */
function resenasEstadoTexto(estado) {
  if (estado === 'aprobada') {
    return 'Aprobada';
  }
  if (estado === 'descartada') {
    return 'Descartada';
  }
  return '—';
}

/** Clases de la insignia del estado. */
function resenasEstadoClases(estado) {
  if (estado === 'aprobada') {
    return 'bg-tertiary-container text-on-tertiary-container';
  }
  return 'bg-surface-container-high text-on-surface-variant';
}

/** Color de la franja lateral de la tarjeta. */
function resenasFranja(estado) {
  if (estado === 'aprobada') {
    return 'bg-tertiary';
  }
  return 'bg-outline';
}

/* ------------------------------------------------------------------ */
/* Datos                                                               */
/* ------------------------------------------------------------------ */

/** Carga las reseñas según los filtros y la página. */
function resenasCargar() {
  var lista = resenasElemento('resenasLista');
  if (!lista) {
    return Promise.resolve();
  }

  if (!resenasEstado.paginacion) {
    resenasEstado.paginacion = Ludikard.paginacion.crear({
      clave: 'default',
      tamano: RESENAS_TAMANO
    });
  }

  Ludikard.ui.cargando(lista, {mensaje: 'Cargando reseñas…'});

  var consulta = {
    query: Object.assign({}, resenasEstado.paginacion.query(), {
      estado: resenasEstado.estado || undefined,
      puntuacion: resenasEstado.puntuacion || undefined,
      producto_id: resenasEstado.productoId || undefined
    })
  };

  return Ludikard.api.request('GET', '/resenas/admin/listar', consulta)
    .then(function (filas) {
      var todas = Array.isArray(filas) ? filas : [];
      var visibles = resenasEstado.paginacion.aplicar(todas);
      var filtradas = visibles.filter(function (resena) {
        if (!resenasEstado.texto) {
          return true;
        }
        var texto = resenasEstado.texto.toLowerCase();
        var heno = ((resena.user_name || '') + ' ' + (resena.product_name || '') + ' ' +
          (resena.content || '')).toLowerCase();
        return heno.indexOf(texto) !== -1;
      });
      resenasEstado.resenas = filtradas;

      if (!filtradas.length) {
        Ludikard.ui.vacio(lista, {
          mensaje: visibles.length
            ? 'Ninguna reseña coincide con el filtro'
            : 'No hay reseñas para moderar',
          detalle: visibles.length
            ? 'Ajuste el estado, la calificación o el texto de búsqueda.'
            : 'Las reseñas de los clientes aparecen aquí.'
        });
      } else {
        lista.innerHTML = filtradas.map(resenasTarjeta).join('');
      }

      resenasPintarKpis(filtradas);
      resenasPintarTabs(filtradas);

      var resumen = resenasElemento('resenas-resumen');
      if (resumen) {
        resumen.textContent = 'Mostrando ' + Ludikard.format.numero(filtradas.length) +
          ' reseñas en esta página';
      }
      var pagina = resenasElemento('resenasPagActual');
      if (pagina) {
        pagina.textContent = String(resenasEstado.paginacion.pagina);
      }
      var anterior = resenasElemento('resenasPagAnterior');
      if (anterior) { anterior.disabled = !resenasEstado.paginacion.hayAnterior; }
      var siguiente = resenasElemento('resenasPagSiguiente');
      if (siguiente) { siguiente.disabled = !resenasEstado.paginacion.haySiguiente; }
      return filtradas;
    })
    .catch(function (error) {
      Ludikard.ui.error(lista, {
        mensaje: resenasMensaje(error, 'No se pudieron cargar las reseñas'),
        reintentar: function () { resenasCargar(); }
      });
      return [];
    });
}

/** Pinta una tarjeta de reseña. */
function resenasTarjeta(resena) {
  var escapar = Ludikard.ui.escapar;
  var acciones = '<span class="font-code-sql text-[11px] text-outline">Sin acciones</span>';
  var botones = '';

  if (resena.status !== 'aprobada') {
    botones += '<button class="px-space-md h-8 rounded-lg bg-tertiary-container text-on-tertiary-container hover:bg-tertiary hover:text-on-tertiary font-title-sm text-[12px] font-bold flex items-center gap-1 transition-colors shadow-sm" data-accion="aprobar-resena" data-id="' + escapar(resena.id) + '" type="button">' +
      '<span class="material-symbols-outlined text-[16px]">check_circle</span>Aprobar</button>';
  }
  if (resena.status !== 'descartada') {
    botones += '<button class="px-space-sm h-8 rounded-lg bg-error-container hover:bg-error hover:text-on-error text-on-error-container font-title-sm text-[12px] font-bold flex items-center gap-1 transition-colors" data-accion="descartar-resena" data-id="' + escapar(resena.id) + '" type="button">' +
      '<span class="material-symbols-outlined text-[16px]">close</span>Descartar</button>';
  }
  if (botones) {
    acciones = '<div class="flex items-center gap-space-xs">' + botones + '</div>';
  }

  var contenido = resena.content
    ? '<p class="font-body-md text-body-md text-on-surface leading-relaxed">' + escapar(resena.content) + '</p>'
    : '<p class="font-body-md text-body-md text-on-surface-variant italic">Sin comentario.</p>';

  return '<div class="bg-surface-container-lowest rounded-xl p-space-md shadow-sm relative overflow-hidden transition-all hover:shadow-md" data-resena-id="' + escapar(resena.id) + '">' +
    '<div class="absolute left-0 top-0 bottom-0 w-1.5 ' + resenasFranja(resena.status) + '"></div>' +
    '<div class="flex items-start justify-between gap-space-sm mb-space-xs">' +
      '<div class="flex items-start gap-space-sm">' +
        '<div class="w-14 h-14 rounded-lg bg-surface-container flex items-center justify-center flex-shrink-0 overflow-hidden shadow-inner">' +
          '<span class="material-symbols-outlined text-[26px] text-outline">reviews</span>' +
        '</div>' +
        '<div>' +
          '<div class="flex flex-wrap items-center gap-space-2xs mb-0.5">' +
            '<span class="font-title-sm text-title-sm font-bold text-on-surface">' + escapar(resena.product_name || 'Producto') + '</span>' +
            '<span class="font-code-sql text-[10px] px-1.5 py-0.5 rounded bg-surface-container-high text-on-surface-variant">' +
              escapar(Ludikard.format.codigo(resena.product_id, {prefijo: 'PRD'})) +
            '</span>' +
          '</div>' +
          '<div class="flex flex-wrap items-center gap-1.5 text-[12px] font-body-sm text-on-surface-variant">' +
            '<span class="font-semibold text-on-surface">' + escapar(resena.user_name || 'Usuario') + '</span>' +
            '<span class="text-outline-variant">•</span>' +
            '<span class="font-code-sql text-[11px]">' + escapar(Ludikard.format.codigo(resena.user_id, {prefijo: 'CLI'})) + '</span>' +
          '</div>' +
        '</div>' +
      '</div>' +
      '<div class="flex flex-col items-end gap-1 flex-shrink-0">' +
        '<span class="px-2 py-0.5 rounded-full text-[11px] font-bold font-code-sql ' + resenasEstadoClases(resena.status) + ' flex items-center gap-1">' +
          '<span class="w-1.5 h-1.5 rounded-full bg-current"></span>' + escapar(resenasEstadoTexto(resena.status)) +
        '</span>' +
        '<span class="font-code-sql text-[10px] text-outline">' +
          escapar(Ludikard.format.codigo(resena.id, {prefijo: 'REV'})) + ' • ' +
          escapar(Ludikard.format.fechaHora(resena.created_at)) +
        '</span>' +
      '</div>' +
    '</div>' +
    '<div class="bg-surface-container-low rounded-lg p-space-sm mb-space-sm">' +
      '<div class="flex items-center gap-2 mb-1">' +
        resenasEstrellas(resena.score) +
        '<span class="font-code-sql text-[11px] font-bold text-on-surface">' + escapar(Number(resena.score || 0)) + '.0 / 5.0</span>' +
      '</div>' +
      contenido +
    '</div>' +
    '<div class="flex flex-wrap items-center justify-between gap-space-xs pt-space-xs">' +
      '<span class="font-code-sql text-[11px] text-outline">' +
        '<span class="material-symbols-outlined text-[14px]">sell</span> Producto ' +
        escapar(Ludikard.format.codigo(resena.product_id, {prefijo: 'PRD'})) +
      '</span>' +
      acciones +
    '</div>' +
  '</div>';
}

/** Pinta los KPIs con los datos de la página cargada. */
function resenasPintarKpis(resenas) {
  var lista = resenas || [];
  var aprobadas = 0;
  var suma = 0;
  var productos = {};

  lista.forEach(function (resena) {
    if (resena.status === 'aprobada') { aprobadas += 1; }
    suma += Number(resena.score || 0);
    productos[resena.product_id] = true;
  });

  var total = resenasElemento('kpi-resenas-total');
  if (total) { total.textContent = Ludikard.format.numero(lista.length); }

  var nota = resenasElemento('kpi-resenas-nota');
  if (nota) {
    nota.textContent = lista.length
      ? 'Límite de la API: 50 filas por página'
      : 'Sin reseñas para mostrar';
  }

  var elAprobadas = resenasElemento('kpi-resenas-aprobadas-num');
  if (elAprobadas) { elAprobadas.textContent = Ludikard.format.numero(aprobadas); }

  var elDescartadas = resenasElemento('kpi-resenas-descartadas');
  if (elDescartadas) { elDescartadas.textContent = Ludikard.format.numero(lista.length - aprobadas); }

  var rating = resenasElemento('kpi-resenas-rating-num');
  if (rating) {
    rating.textContent = lista.length
      ? String(Math.round((suma / lista.length) * 100) / 100)
      : '—';
  }

  var estrellas = resenasElemento('kpi-resenas-estrellas');
  if (estrellas) {
    estrellas.innerHTML = resenasEstrellas(lista.length ? Math.round(suma / lista.length) : 0, 'text-[14px]');
  }

  var productosEl = resenasElemento('kpi-resenas-productos');
  if (productosEl) { productosEl.textContent = Ludikard.format.numero(Object.keys(productos).length); }
}

/** Actualiza los contadores y la pestaña activa. */
function resenasPintarTabs(resenas) {
  var lista = resenas || [];
  var aprobadas = lista.filter(function (resena) { return resena.status === 'aprobada'; }).length;
  var descartadas = lista.length - aprobadas;

  var todos = resenasElemento('tab-conteo-');
  if (todos) { todos.textContent = Ludikard.format.numero(lista.length); }
  var elAprobadas = resenasElemento('tab-conteo-aprobada');
  if (elAprobadas) { elAprobadas.textContent = Ludikard.format.numero(aprobadas); }
  var elDescartadas = resenasElemento('tab-conteo-descartada');
  if (elDescartadas) { elDescartadas.textContent = Ludikard.format.numero(descartadas); }

  var tabs = resenasElemento('resenasTabs');
  if (!tabs) {
    return;
  }
  Array.prototype.forEach.call(tabs.querySelectorAll('[data-estado]'), function (boton) {
    var activo = (boton.getAttribute('data-estado') || '') === resenasEstado.estado;
    boton.classList.toggle('bg-primary-container', activo);
    boton.classList.toggle('text-on-primary', activo);
    boton.classList.toggle('font-bold', activo);
    boton.classList.toggle('shadow-sm', activo);
    boton.classList.toggle('text-on-surface-variant', !activo);
    boton.classList.toggle('font-semibold', !activo);
    boton.classList.toggle('bg-surface-container', !activo);
  });
}

/* ------------------------------------------------------------------ */
/* Inspector                                                           */
/* ------------------------------------------------------------------ */

/** Pinta el inspector vacío. */
function resenasPintarInspectorVacio() {
  var panel = resenasElemento('resenasInspector');
  if (!panel) {
    return;
  }
  panel.innerHTML =
    '<div class="flex flex-col items-center justify-center gap-space-sm py-space-lg text-center" data-ludikard-estado="vacio">' +
      '<span class="material-symbols-outlined text-[28px] text-outline">reviews</span>' +
      '<p class="font-title-sm text-title-sm text-on-surface">Seleccioná una reseña para moderarla</p>' +
      '<p class="font-body-sm text-body-sm text-on-surface-variant">La ficha del cliente se pide con GET /clientes/{id}.</p>' +
    '</div>';
}

/** Selecciona una reseña y pinta su inspector. */
function resenasSeleccionar(id) {
  var resena = resenasEstado.resenas.filter(function (item) {
    return Number(item.id) === Number(id);
  })[0];
  if (!resena) {
    return Promise.resolve();
  }

  resenasEstado.seleccionada = resena;
  resenasEstado.cliente = null;
  resenasPintarInspector(resena, null);

  return Ludikard.api.request('GET', '/clientes/' + resena.user_id)
    .then(function (cliente) {
      resenasEstado.cliente = cliente;
      if (resenasEstado.seleccionada && Number(resenasEstado.seleccionada.id) === Number(id)) {
        resenasPintarInspector(resenasEstado.seleccionada, cliente);
      }
      return cliente;
    })
    .catch(function () {
      // El cliente puede no estar disponible (reseña de un usuario borrado):
      // el inspector se queda con los datos de la reseña.
      return null;
    });
}

/** Pinta el inspector de la reseña seleccionada. */
function resenasPintarInspector(resena, cliente) {
  var panel = resenasElemento('resenasInspector');
  if (!panel) {
    return;
  }
  var escapar = Ludikard.ui.escapar;
  var esAprobada = resena.status === 'aprobada';

  var clienteHtml = '<span class="text-on-surface font-semibold">' +
    escapar(resena.user_name || 'Usuario') + '</span>';
  if (cliente) {
    clienteHtml =
      '<div class="flex items-center justify-between text-[12px] font-body-sm">' +
        '<span class="text-on-surface-variant">Cliente evaluador:</span>' +
        '<strong class="text-on-surface font-semibold">' +
          escapar([cliente.first_name, cliente.last_name].filter(Boolean).join(' ') || cliente.username || '—') +
          ' (' + escapar(Ludikard.format.codigo(cliente.id, {prefijo: 'CLI'})) + ')' +
        '</strong>' +
      '</div>' +
      '<div class="flex items-center justify-between text-[12px] font-code-sql">' +
        '<span class="text-on-surface-variant">Correo registrado:</span>' +
        '<span class="text-primary font-semibold">' + escapar(cliente.email || '—') + '</span>' +
      '</div>' +
      '<div class="flex items-center justify-between text-[12px] font-body-sm">' +
        '<span class="text-on-surface-variant">Pedidos registrados:</span>' +
        '<span class="px-2 py-0.5 rounded-full bg-tertiary-container/15 text-tertiary font-bold text-[11px]">' +
          escapar(Ludikard.format.numero(cliente.total_pedidos || 0)) + ' pedidos' +
        '</span>' +
      '</div>' +
      '<div class="flex items-center justify-between text-[12px] font-code-sql">' +
        '<span class="text-on-surface-variant">Total comprado:</span>' +
        '<span class="text-on-surface font-bold">' + escapar(Ludikard.format.dinero(cliente.total_comprado || 0)) + '</span>' +
      '</div>';
  } else {
    clienteHtml =
      '<div class="flex items-center justify-between text-[12px] font-body-sm">' +
        '<span class="text-on-surface-variant">Cliente evaluador:</span>' + clienteHtml +
      '</div>' +
      '<div class="flex items-center justify-between text-[12px] font-code-sql">' +
        '<span class="text-on-surface-variant">Ficha del cliente:</span>' +
        '<span class="text-on-surface-variant">no disponible</span>' +
      '</div>';
  }

  var botonAprobar = esAprobada
    ? '<span class="font-code-sql text-[11px] text-outline">La reseña ya está aprobada (409 si se repite)</span>'
    : '<button class="w-full h-11 rounded-xl bg-tertiary-container hover:bg-tertiary text-on-tertiary-container hover:text-on-tertiary font-title-sm text-[14px] font-bold flex items-center justify-center gap-2 shadow-md transition-all" data-accion="aprobar-resena" data-id="' + escapar(resena.id) + '" type="button">' +
        '<span class="material-symbols-outlined text-[20px]">check_circle</span>Aprobar reseña</button>';

  var botonDescartar = !esAprobada
    ? '<button class="w-full h-10 rounded-xl bg-surface-container hover:bg-error-container hover:text-on-error-container text-on-surface-variant font-title-sm text-[13px] font-semibold flex items-center justify-center gap-2 transition-all" data-accion="descartar-resena" data-id="' + escapar(resena.id) + '" type="button">' +
        '<span class="material-symbols-outlined text-[18px]">visibility_off</span>Descartar reseña</button>'
    : '<button class="w-full h-10 rounded-xl bg-surface-container hover:bg-error-container hover:text-on-error-container text-on-surface-variant font-title-sm text-[13px] font-semibold flex items-center justify-center gap-2 transition-all" data-accion="descartar-resena" data-id="' + escapar(resena.id) + '" type="button">' +
        '<span class="material-symbols-outlined text-[18px]">visibility_off</span>Descartar reseña</button>';

  var distribucion = resenasDistribucion(resenasEstado.resenas);

  panel.innerHTML =
    '<div class="flex items-center justify-between pb-space-xs">' +
      '<div>' +
        '<div class="flex items-center gap-2">' +
          '<span class="w-2.5 h-2.5 rounded-full bg-primary"></span>' +
          '<h3 class="font-title-md text-title-md font-bold text-on-surface">Inspector de Reseña Seleccionada</h3>' +
        '</div>' +
        '<span class="font-code-sql text-[11px] text-primary font-bold">REGISTRO ACTIVO: ' +
          escapar(Ludikard.format.codigo(resena.id, {prefijo: 'REV'})) + '</span>' +
      '</div>' +
      '<span class="px-2 py-0.5 rounded text-[11px] font-code-sql font-bold bg-surface-container-high text-on-surface">' +
        escapar(resenasEstadoTexto(resena.status).toUpperCase()) +
      '</span>' +
    '</div>' +
    '<div class="bg-surface-container-low rounded-lg p-space-sm flex flex-col gap-2">' + clienteHtml + '</div>' +
    '<div class="bg-surface-container-low rounded-lg p-space-sm flex flex-col gap-1">' +
      '<div class="flex items-center justify-between text-[12px] font-body-sm">' +
        '<span class="text-on-surface-variant">Producto reseñado:</span>' +
        '<strong class="text-on-surface font-semibold">' + escapar(resena.product_name || '—') + '</strong>' +
      '</div>' +
      '<div class="flex items-center justify-between text-[12px] font-code-sql">' +
        '<span class="text-on-surface-variant">Calificación:</span>' +
        '<span class="text-on-surface font-bold">' + escapar(Number(resena.score || 0)) + '.0 / 5.0</span>' +
      '</div>' +
      '<div class="flex items-center justify-between text-[12px] font-code-sql">' +
        '<span class="text-on-surface-variant">Fecha:</span>' +
        '<span class="text-on-surface font-bold">' + escapar(Ludikard.format.fechaHora(resena.created_at)) + '</span>' +
      '</div>' +
      '<div class="mt-1 pt-1 border-t border-surface-container/60 text-[12px] font-body-sm text-on-surface">' +
        '<span class="text-on-surface-variant block mb-0.5">Texto de la reseña</span>' +
        (resena.content
          ? '<span>' + escapar(resena.content) + '</span>'
          : '<span class="italic text-on-surface-variant">Sin comentario.</span>') +
      '</div>' +
    '</div>' +
    '<div class="flex flex-col gap-2 pt-space-xs">' + botonAprobar + botonDescartar + '</div>' +
    '<div class="pt-space-sm flex flex-col gap-space-xs">' +
      '<div class="flex items-center justify-between">' +
        '<span class="font-title-sm text-[13px] font-bold text-on-surface">Distribución de Calificaciones</span>' +
        '<span class="font-code-sql text-[11px] text-tertiary font-bold">de la página cargada</span>' +
      '</div>' +
      '<div class="flex flex-col gap-1.5 font-code-sql text-[11px]">' + distribucion + '</div>' +
    '</div>' +
    '<p class="font-code-sql text-[10px] text-outline">' +
      'PUT /resenas/admin/{id}/aprobar · PUT /resenas/admin/{id}/descartar' +
    '</p>';
}

/** Histograma de calificaciones de la página cargada. */
function resenasDistribucion(resenas) {
  var lista = resenas || [];
  var conteos = {1: 0, 2: 0, 3: 0, 4: 0, 5: 0};
  lista.forEach(function (resena) {
    var puntuacion = Number(resena.score || 0);
    if (conteos[puntuacion] !== undefined) {
      conteos[puntuacion] += 1;
    }
  });
  var total = lista.length || 1;
  var colores = {
    5: 'bg-tertiary',
    4: 'bg-primary-container',
    3: 'bg-secondary-container',
    2: 'bg-outline',
    1: 'bg-error'
  };
  var html = '';
  [5, 4, 3, 2, 1].forEach(function (puntuacion) {
    var porcentaje = Math.round((conteos[puntuacion] / total) * 100);
    html += '<div class="flex items-center gap-2">' +
      '<span class="w-6 text-on-surface-variant">' + puntuacion + '★</span>' +
      '<div class="flex-1 bg-surface-container h-2 rounded-full overflow-hidden">' +
        '<div class="' + colores[puntuacion] + ' h-2 rounded-full" style="width: ' + porcentaje + '%"></div>' +
      '</div>' +
      '<span class="w-8 text-right font-bold text-on-surface">' + porcentaje + '%</span>' +
    '</div>';
  });
  return html;
}

/* ------------------------------------------------------------------ */
/* Moderación                                                          */
/* ------------------------------------------------------------------ */

/** Aprueba o descarta una reseña. */
function resenasModerar(id, accion) {
  var resena = resenasEstado.resenas.filter(function (item) {
    return Number(item.id) === Number(id);
  })[0];
  var etiqueta = accion === 'aprobar' ? 'aprobar' : 'descartar';
  var nombre = resena ? (resena.product_name || Ludikard.format.codigo(id, {prefijo: 'REV'})) : id;

  if (!window.confirm('¿' + (accion === 'aprobar' ? 'Aprobar' : 'Descartar') +
      ' la reseña «' + nombre + '»?')) {
    return Promise.resolve(false);
  }

  return Ludikard.api.request('PUT', '/resenas/admin/' + id + '/' + etiqueta)
    .then(function (actualizada) {
      Ludikard.ui.exito('Reseña ' + resenasEstadoTexto(actualizada.status).toLowerCase() + '.');
      return resenasCargar().then(function () {
        return resenasSeleccionar(actualizada.id);
      });
    })
    .catch(function (error) {
      if (error && error.status === 409) {
        Ludikard.ui.fallo(resenasMensaje(error, 'La reseña ya está en ese estado.'));
        return resenasCargar().then(function () {
          return resenasSeleccionar(id);
        });
      }
      Ludikard.ui.fallo(resenasMensaje(error, 'No se pudo moderar la reseña'));
      return false;
    });
}

/* ------------------------------------------------------------------ */
/* Arranque                                                            */
/* ------------------------------------------------------------------ */

document.addEventListener('DOMContentLoaded', function () {
  if (!Ludikard.auth.requerirAdmin()) {
    return;
  }

  resenasPintarInspectorVacio();

  var lista = resenasElemento('resenasLista');
  if (lista) {
    lista.addEventListener('click', function (evento) {
      var boton = evento.target.closest ? evento.target.closest('[data-accion]') : null;
      if (boton) {
        var accion = boton.getAttribute('data-accion');
        var id = boton.getAttribute('data-id');
        if (accion === 'aprobar-resena') {
          resenasModerar(id, 'aprobar');
        } else if (accion === 'descartar-resena') {
          resenasModerar(id, 'descartar');
        }
        return;
      }
      var tarjeta = evento.target.closest ? evento.target.closest('[data-resena-id]') : null;
      if (tarjeta) {
        resenasSeleccionar(tarjeta.getAttribute('data-resena-id'));
      }
    });
  }

  var panel = resenasElemento('resenasInspector');
  if (panel) {
    panel.addEventListener('click', function (evento) {
      var boton = evento.target.closest ? evento.target.closest('[data-accion]') : null;
      if (!boton) {
        return;
      }
      var accion = boton.getAttribute('data-accion');
      var id = boton.getAttribute('data-id');
      if (accion === 'aprobar-resena') {
        resenasModerar(id, 'aprobar');
      } else if (accion === 'descartar-resena') {
        resenasModerar(id, 'descartar');
      }
    });
  }

  var tabs = resenasElemento('resenasTabs');
  if (tabs) {
    tabs.addEventListener('click', function (evento) {
      var boton = evento.target.closest ? evento.target.closest('[data-estado]') : null;
      if (!boton) {
        return;
      }
      resenasEstado.estado = boton.getAttribute('data-estado') || '';
      if (resenasEstado.paginacion) {
        resenasEstado.paginacion.reiniciar();
      }
      resenasCargar();
    });
  }

  var buscador = resenasElemento('resenas-buscar');
  if (buscador) {
    buscador.addEventListener('input', function () {
      window.clearTimeout(resenasEstado.temporizador);
      resenasEstado.temporizador = window.setTimeout(function () {
        resenasEstado.texto = buscador.value.trim();
        resenasCargar();
      }, 300);
    });
  }

  var puntuacion = resenasElemento('resenas-puntuacion');
  if (puntuacion) {
    puntuacion.addEventListener('change', function () {
      resenasEstado.puntuacion = puntuacion.value ? Number(puntuacion.value) : null;
      if (resenasEstado.paginacion) {
        resenasEstado.paginacion.reiniciar();
      }
      resenasCargar();
    });
  }

  var producto = resenasElemento('resenas-producto');
  if (producto) {
    producto.addEventListener('change', function () {
      resenasEstado.productoId = producto.value ? Number(producto.value) : null;
      if (resenasEstado.paginacion) {
        resenasEstado.paginacion.reiniciar();
      }
      resenasCargar();
    });
  }

  ['btn-refrescar-resenas', 'btn-refrescar-resenas-2'].forEach(function (id) {
    var boton = resenasElemento(id);
    if (boton) {
      boton.addEventListener('click', function () {
        resenasCargar();
      });
    }
  });

  var anterior = resenasElemento('resenasPagAnterior');
  if (anterior) {
    anterior.addEventListener('click', function () {
      if (resenasEstado.paginacion.anterior()) {
        resenasCargar();
      }
    });
  }
  var siguiente = resenasElemento('resenasPagSiguiente');
  if (siguiente) {
    siguiente.addEventListener('click', function () {
      if (resenasEstado.paginacion.siguiente()) {
        resenasCargar();
      }
    });
  }

  resenasCargar();
});
