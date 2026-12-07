/* =====================================================================
   Ludikard · Admin · Promociones y Cupones (A6)
   ---------------------------------------------------------------------
   Pantalla conectada a la API real:

   | Acción                     | Endpoint                              |
   |----------------------------|---------------------------------------|
   | Listar campañas            | `GET /promociones`                    |
   | Crear campaña              | `POST /promociones`                   |
   | Editar campaña             | `PUT /promociones/{id}`               |
   | Cambiar estado de campaña  | `PUT /promociones/{id}/estado`    |
   | Listar cupones             | `GET /promociones/cupones/listar`     |
   | Crear cupón                | `POST /promociones/cupones`           |
   | Categorías del formulario  | `GET /categorias`                     |

   **Descuentos.** La API guarda una **fracción** entre 0 y 1 (`0.15` = 15 %).
   La pantalla trabaja en porcentaje y convierte con
   `Ludikard.format.porcentajeAFraccion()` (UI → API) y
   `Ludikard.format.fraccionAPorcentaje()` (API → UI).

   **Fechas.** `start_date`, `end_date` y `valid_until` son las fronteras de
   calendario de la campaña (la base las guarda a medianoche): se muestran con
   `Ludikard.format.fechaCalendario()`, que no mueve el día al convertir de
   zona horaria.

   **Lo que el contrato no tiene.** No hay edición ni desactivación de
   cupones, ni redenciones, contadores de uso, cupos máximos, compra mínima,
   tipos de descuento distintos de fracción (monto fijo, envío gratis) ni
   reglas de acumulación/VIP: esos bloques se **ocultaron** en vez de inventar
   datos. El simulador de canje también se quitó: el checkout del cliente
   valida su cupón con `POST /carrito/cupon`, no desde esta pantalla.

   Todo el texto que viene de la API entra con `Ludikard.ui.escapar`.
   ===================================================================== */

/* ------------------------------------------------------------------ */
/* Estado                                                              */
/* ------------------------------------------------------------------ */

/** Estado de la pantalla. */
var promocionesEstado = {
  paginacion: null,
  filtro: 'todas',
  categoriaId: null,
  texto: '',
  promociones: [],
  cupones: [],
  categorias: [],
  promocionEditando: null,
  temporizador: null
};

/** Filas por página (máximo del API para promociones: 100). */
var PROMOCIONES_TAMANO = 10;

/* ------------------------------------------------------------------ */
/* Utilidades                                                          */
/* ------------------------------------------------------------------ */

function promocionesElemento(id) {
  return document.getElementById(id);
}

/** Mensaje legible de un `ApiError`. */
function promocionesMensaje(error, porDefecto) {
  if (error && error.mensaje) {
    return error.mensaje;
  }
  return porDefecto || 'No se pudo completar la operación.';
}

/** Fecha actual como ISO (para comparar con las fechas de la API). */
function promocionesAhora() {
  return new Date();
}

/** ¿La promoción está dentro de su período de vigencia? */
function promocionesVigente(promocion, ahora) {
  var referencia = ahora || promocionesAhora();
  var inicio = new Date(String(promocion.start_date || '').replace(' ', 'T'));
  var fin = new Date(String(promocion.end_date || '').replace(' ', 'T'));
  if (isNaN(inicio.getTime()) || isNaN(fin.getTime())) {
    return false;
  }
  return referencia >= inicio && referencia <= fin;
}

/** Estado de una promoción: desactivada, programada, vigente o vencida. */
function promocionesEstadoCampo(promocion, ahora) {
  if (!promocion.is_active) {
    return 'desactivada';
  }
  var referencia = ahora || promocionesAhora();
  var inicio = new Date(String(promocion.start_date || '').replace(' ', 'T'));
  if (!isNaN(inicio.getTime()) && referencia < inicio) {
    return 'programada';
  }
  return promocionesVigente(promocion, referencia) ? 'vigente' : 'vencida';
}

/** Etiqueta y color del estado de una promoción. */
function promocionesEstadoVisual(estado) {
  if (estado === 'vigente') {
    return {texto: 'Vigente', clases: 'bg-tertiary-container/15 text-tertiary'};
  }
  if (estado === 'programada') {
    return {texto: 'Programada', clases: 'bg-primary-fixed text-on-primary-fixed'};
  }
  if (estado === 'vencida') {
    return {texto: 'Vencida', clases: 'bg-surface-container text-on-surface-variant'};
  }
  return {texto: 'Desactivada', clases: 'bg-surface-container text-outline'};
}

/** Texto del descuento (fracción de la API) como porcentaje. */
function promocionesDescuento(fraccion) {
  var porcentaje = Ludikard.format.fraccionAPorcentaje(fraccion);
  if (porcentaje === null) {
    return '—';
  }
  return Ludikard.format.porcentaje(porcentaje);
}

/** Fecha de un `datetime` de la API como fecha de calendario. */
function promocionesFecha(valor) {
  return Ludikard.format.fechaCalendario(valor);
}

/** Rango de vigencia de una promoción. */
function promocionesVigencia(promocion) {
  var inicio = promocionesFecha(promocion.start_date);
  var fin = promocionesFecha(promocion.end_date);
  if (!inicio && !fin) {
    return '—';
  }
  return (inicio || '—') + ' → ' + (fin || '—');
}

/** Convierte un `date` del formulario en el `date-time` que espera la API. */
function promocionesFechaApi(valor) {
  if (!valor) {
    return null;
  }
  return String(valor) + 'T00:00:00';
}

/** Copia un código de cupón al portapapeles. */
function promocionesCopiar(codigo) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(codigo).then(function () {
      Ludikard.ui.exito('Código copiado: ' + codigo);
    }).catch(function () {
      Ludikard.ui.fallo('No se pudo copiar el código.');
    });
    return;
  }
  Ludikard.ui.fallo('El navegador no permite copiar al portapapeles.');
}

/* ------------------------------------------------------------------ */
/* Datos                                                               */
/* ------------------------------------------------------------------ */

/** Carga las categorías para el filtro y el formulario. */
function promocionesCargarCategorias() {
  return Ludikard.api.request('GET', '/categorias', {query: {limit: 100}})
    .then(function (filas) {
      promocionesEstado.categorias = Array.isArray(filas) ? filas : [];
      promocionesPintarCategorias();
      return promocionesEstado.categorias;
    })
    .catch(function (error) {
      promotionsAviso(error, 'No se pudieron cargar las categorías');
      return [];
    });
}

/** Aviso de error de una carga auxiliar (no bloquea la pantalla). */
function promotionsAviso(error, porDefecto) {
  Ludikard.ui.fallo(promocionesMensaje(error, porDefecto));
}

/** Pinta el selector de categorías (filtro y formulario). */
function promocionesPintarCategorias() {
  ['promo-categoria', 'promocion-categoria'].forEach(function (id) {
    var select = promocionesElemento(id);
    if (!select) {
      return;
    }
    var valorActual = select.value;
    var opciones = ['<option value="">Categoría: Todas</option>'];
    promocionesEstado.categorias.forEach(function (categoria) {
      opciones.push('<option value="' + Ludikard.ui.escapar(categoria.id) + '">' +
        Ludikard.ui.escapar(categoria.name) + '</option>');
    });
    select.innerHTML = opciones.join('');
    if (valorActual) {
      select.value = valorActual;
    }
  });
}

/** Carga las campañas según el filtro y la página. */
function promocionesCargar() {
  var cuerpo = promocionesElemento('promoTableBody');
  if (!cuerpo) {
    return Promise.resolve();
  }

  if (!promocionesEstado.paginacion) {
    promocionesEstado.paginacion = Ludikard.paginacion.crear({
      clave: 'promociones',
      tamano: PROMOCIONES_TAMANO
    });
  }

  Ludikard.ui.cargando(cuerpo, {mensaje: 'Cargando campañas…'});

  var consulta = {
    query: Object.assign({}, promocionesEstado.paginacion.query(), {
      categoria_id: promocionesEstado.categoriaId || undefined
    })
  };

  return Ludikard.api.request('GET', '/promociones', consulta)
    .then(function (filas) {
      var lista = Array.isArray(filas) ? filas : [];
      var visibles = promocionesEstado.paginacion.aplicar(lista);
      promocionesEstado.promociones = visibles;

      var ahora = promocionesAhora();
      var filtradas = visibles.filter(function (promocion) {
        var estado = promocionesEstadoCampo(promocion, ahora);
        if (promocionesEstado.filtro !== 'todas' && estado !== promocionesEstado.filtro) {
          return false;
        }
        if (promocionesEstado.texto) {
          var texto = promocionesEstado.texto.toLowerCase();
          var heno = ((promocion.name || '') + ' ' + (promocion.description || '') + ' ' +
            (promocion.category_name || '')).toLowerCase();
          if (heno.indexOf(texto) === -1) {
            return false;
          }
        }
        return true;
      });

      if (!filtradas.length) {
        Ludikard.ui.vacio(cuerpo, {
          mensaje: visibles.length
            ? 'Ninguna campaña coincide con el filtro'
            : 'No hay campañas registradas',
          detalle: visibles.length
            ? 'Ajuste la categoría, el estado o el texto de búsqueda.'
            : 'Cree una campaña con el inspector de la derecha.'
        });
      } else {
        cuerpo.innerHTML = filtradas.map(promocionesFila).join('');
      }

      promocionesPintarKpis(visibles, ahora);
      promocionesPintarTabs(visibles, ahora);

      var conteo = promocionesElemento('promociones-conteo');
      if (conteo) {
        conteo.textContent = Ludikard.format.numero(filtradas.length) + ' registros mostrados';
      }
      var resumen = promocionesElemento('promociones-resumen');
      if (resumen) {
        resumen.textContent = 'Mostrando ' + Ludikard.format.numero(filtradas.length) +
          ' campañas en esta página';
      }
      var pagina = promocionesElemento('promocionesPagActual');
      if (pagina) {
        pagina.textContent = String(promocionesEstado.paginacion.pagina);
      }
      var anterior = promocionesElemento('promocionesPagAnterior');
      if (anterior) { anterior.disabled = !promocionesEstado.paginacion.hayAnterior; }
      var siguiente = promocionesElemento('promocionesPagSiguiente');
      if (siguiente) { siguiente.disabled = !promocionesEstado.paginacion.haySiguiente; }
      return filtradas;
    })
    .catch(function (error) {
      Ludikard.ui.error(cuerpo, {
        mensaje: promocionesMensaje(error, 'No se pudieron cargar las campañas'),
        reintentar: function () { promocionesCargar(); }
      });
      return [];
    });
}

/** Pinta una fila de la tabla de campañas. */
function promocionesFila(promocion) {
  var escapar = Ludikard.ui.escapar;
  var estado = promocionesEstadoCampo(promocion);
  var visual = promocionesEstadoVisual(estado);
  var id = escapar(promocion.id);
  var acciones =
    '<div class="flex items-center justify-end gap-1">' +
      '<button type="button" class="w-8 h-8 rounded-lg hover:bg-surface-container" data-accion="editar-promocion" data-id="' + id + '" aria-label="Editar campaña">' +
        '<span class="material-symbols-outlined text-[17px]" aria-hidden="true">edit</span>' +
      '</button>' +
      '<button type="button" class="w-8 h-8 rounded-lg hover:bg-surface-container disabled:opacity-50" role="switch" aria-label="Campaña activa" aria-checked="' + Boolean(promocion.is_active) + '" data-accion="estado-promocion" data-id="' + id + '">' +
        '<span class="material-symbols-outlined text-[17px]" aria-hidden="true">' + (promocion.is_active ? 'toggle_on' : 'toggle_off') + '</span>' +
      '</button>' +
    '</div>';

  return '<tr class="hover:bg-surface-container-low/60 transition-colors group">' +
    '<td class="py-3 px-space-md">' +
      '<div class="flex flex-col">' +
        '<span class="font-title-sm text-[13px] font-bold text-primary transition-colors">' +
          escapar(promocion.name || 'Sin nombre') +
        '</span>' +
        '<span class="font-body-sm text-[12px] text-on-surface-variant">' +
          escapar(promocion.description || 'Sin descripción') +
        '</span>' +
        '<span class="font-code-sql text-[10px] text-outline mt-0.5">' +
          escapar(Ludikard.format.codigo(promocion.id, {prefijo: 'PRM'})) +
        '</span>' +
      '</div>' +
    '</td>' +
    '<td class="py-3 px-space-sm">' +
      '<span class="font-body-sm text-on-surface">' + escapar(promocion.category_name || '—') + '</span>' +
    '</td>' +
    '<td class="py-3 px-space-sm">' +
      '<span class="px-2 py-0.5 rounded font-code-sql font-bold text-[12px] bg-primary-fixed text-on-primary-fixed">' +
        escapar(promocionesDescuento(promocion.discount)) +
      '</span>' +
    '</td>' +
    '<td class="py-3 px-space-sm font-code-sql text-[11px] text-on-surface-variant">' +
      '<span>' + escapar(promocionesVigencia(promocion)) + '</span>' +
    '</td>' +
    '<td class="py-3 px-space-sm">' +
      '<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold ' + visual.clases + '">' +
        '<span class="w-1.5 h-1.5 rounded-full bg-current"></span>' + escapar(visual.texto) +
      '</span>' +
    '</td>' +
    '<td class="py-3 px-space-md text-right">' + acciones + '</td>' +
  '</tr>';
}

/** Pinta los KPIs con los datos de la página cargada. */
function promocionesPintarKpis(promociones, ahora) {
  var lista = promociones || [];
  var momento = ahora || promocionesAhora();
  var vigentes = 0;
  var programadas = 0;
  var suma = 0;

  lista.forEach(function (promocion) {
    var estado = promocionesEstadoCampo(promocion, momento);
    if (estado === 'vigente') { vigentes += 1; }
    if (estado === 'programada') { programadas += 1; }
    var porcentaje = Ludikard.format.fraccionAPorcentaje(promocion.discount);
    if (porcentaje !== null) { suma += porcentaje; }
  });

  var total = promocionesElemento('kpi-promociones-total');
  if (total) { total.textContent = Ludikard.format.numero(lista.length); }

  var elVigentes = promocionesElemento('kpi-promociones-vigentes');
  if (elVigentes) { elVigentes.textContent = Ludikard.format.numero(vigentes) + ' vigentes'; }

  var elProgramadas = promocionesElemento('kpi-promociones-programadas');
  if (elProgramadas) { elProgramadas.textContent = Ludikard.format.numero(programadas) + ' programadas'; }

  var barraVigentes = promocionesElemento('kpi-barra-vigentes');
  var barraProgramadas = promocionesElemento('kpi-barra-programadas');
  var referencia = lista.length || 1;
  if (barraVigentes) { barraVigentes.style.width = Math.round((vigentes / referencia) * 100) + '%'; }
  if (barraProgramadas) { barraProgramadas.style.width = Math.round((programadas / referencia) * 100) + '%'; }

  var promedio = promocionesElemento('kpi-descuento-promedio');
  if (promedio) {
    promedio.textContent = lista.length
      ? Ludikard.format.porcentaje(Math.round((suma / lista.length) * 100) / 100)
      : '—';
  }

  var proxima = lista.filter(function (promocion) {
    return promocionesEstadoCampo(promocion, momento) === 'vigente';
  }).sort(function (a, b) {
    return new Date(String(a.end_date)) - new Date(String(b.end_date));
  })[0];

  var nombre = promocionesElemento('kpi-proxima-nombre');
  var fecha = promocionesElemento('kpi-proxima-fecha');
  if (nombre) { nombre.textContent = proxima ? (proxima.name || '—') : '—'; }
  if (fecha) {
    fecha.textContent = proxima
      ? 'Vence el ' + promocionesFecha(proxima.end_date)
      : 'Sin campañas vigentes';
  }
}

/** Actualiza los contadores y la pestaña activa. */
function promocionesPintarTabs(promociones, ahora) {
  var lista = promociones || [];
  var momento = ahora || promocionesAhora();
  var conteos = {todas: lista.length, vigentes: 0, programadas: 0, vencidas: 0};
  // El estado de una promoción (vigente, programada, vencida, desactivada) se
  // cuenta en la pestaña que lo agrupa.
  var porPestana = {
    vigente: 'vigentes',
    programada: 'programadas',
    vencida: 'vencidas'
  };

  lista.forEach(function (promocion) {
    var estado = promocionesEstadoCampo(promocion, momento);
    var destino = porPestana[estado];
    if (destino) {
      conteos[destino] += 1;
    }
  });

  Object.keys(conteos).forEach(function (clave) {
    var elemento = promocionesElemento('tab-conteo-' + clave);
    if (elemento) {
      elemento.textContent = Ludikard.format.numero(conteos[clave]);
    }
  });

  var tabs = promocionesElemento('promocionesTabs');
  if (!tabs) {
    return;
  }
  Array.prototype.forEach.call(tabs.querySelectorAll('[data-estado]'), function (boton) {
    var activo = boton.getAttribute('data-estado') === promocionesEstado.filtro;
    boton.classList.toggle('bg-primary', activo);
    boton.classList.toggle('text-on-primary', activo);
    boton.classList.toggle('font-bold', activo);
    boton.classList.toggle('bg-surface-container-low', !activo);
    boton.classList.toggle('text-on-surface-variant', !activo);
  });
}

/** Carga el catálogo de cupones (solo de administración). */
function promocionesCargarCupones() {
  var cuerpo = promocionesElemento('cuponTableBody');
  if (!cuerpo) {
    return Promise.resolve();
  }

  Ludikard.ui.cargando(cuerpo, {mensaje: 'Cargando cupones…'});

  return Ludikard.api.request('GET', '/promociones/cupones/listar', {
    query: {solo_vigentes: false}
  }).then(function (filas) {
    var lista = Array.isArray(filas) ? filas : [];
    promocionesEstado.cupones = lista;
    var ahora = promocionesAhora();

    if (!lista.length) {
      Ludikard.ui.vacio(cuerpo, {
        mensaje: 'No hay cupones registrados',
        detalle: 'Cree uno con la pestaña «Cupón» del inspector.'
      });
    } else {
      cuerpo.innerHTML = lista.map(function (cupon) {
        return promocionesFilaCupon(cupon, ahora);
      }).join('');
    }

    var vigentes = lista.filter(function (cupon) {
      return promocionesCuponVigente(cupon, ahora);
    }).length;

    var conteo = promocionesElemento('cupones-conteo');
    if (conteo) {
      conteo.textContent = Ludikard.format.numero(lista.length) + ' registros mostrados';
    }
    var resumen = promocionesElemento('cupones-resumen');
    if (resumen) {
      resumen.textContent = 'Mostrando ' + Ludikard.format.numero(lista.length) + ' cupones';
    }
    var kpi = promocionesElemento('kpi-cupones-vigentes');
    if (kpi) { kpi.textContent = Ludikard.format.numero(vigentes); }
    var nota = promocionesElemento('kpi-cupones-nota');
    if (nota) { nota.textContent = 'de los ' + lista.length + ' cupones registrados'; }
    return lista;
  }).catch(function (error) {
    Ludikard.ui.error(cuerpo, {
      mensaje: promocionesMensaje(error, 'No se pudieron cargar los cupones'),
      reintentar: function () { promocionesCargarCupones(); }
    });
    return [];
  });
}

/** ¿El cupón sigue vigente? */
function promocionesCuponVigente(cupon, ahora) {
  var fin = new Date(String(cupon.valid_until || '').replace(' ', 'T'));
  if (isNaN(fin.getTime())) {
    return false;
  }
  return (ahora || promocionesAhora()) <= fin;
}

/** Pinta una fila del catálogo de cupones. */
function promocionesFilaCupon(cupon, ahora) {
  var escapar = Ludikard.ui.escapar;
  var vigente = promocionesCuponVigente(cupon, ahora);
  var clases = vigente
    ? 'bg-tertiary-container/15 text-tertiary'
    : 'bg-surface-container text-on-surface-variant';
  var texto = vigente ? 'Vigente' : 'Vencido';

  return '<tr class="hover:bg-surface-container-low/60 transition-colors group">' +
    '<td class="py-3 px-space-md">' +
      '<div class="flex flex-col">' +
        '<span class="font-code-sql font-bold text-primary text-[13px] flex items-center gap-1">' +
          escapar(cupon.code || '—') +
          '<span class="material-symbols-outlined text-[14px] text-outline hover:text-on-surface cursor-pointer" data-accion="copiar-cupon" data-codigo="' + escapar(cupon.code || '') + '" title="Copiar código">content_copy</span>' +
        '</span>' +
        '<span class="font-code-sql text-[10px] text-outline mt-0.5">' +
          escapar(Ludikard.format.codigo(cupon.id, {prefijo: 'CPN'})) +
        '</span>' +
      '</div>' +
    '</td>' +
    '<td class="py-3 px-space-sm">' +
      '<span class="px-2 py-0.5 rounded font-code-sql font-bold text-[12px] bg-secondary-fixed text-on-secondary-fixed">' +
        escapar(promocionesDescuento(cupon.discount)) +
      '</span>' +
    '</td>' +
    '<td class="py-3 px-space-sm font-code-sql text-[11px] text-on-surface-variant">' +
      '<span>' + escapar(promocionesFecha(cupon.valid_until)) + '</span>' +
    '</td>' +
    '<td class="py-3 px-space-sm">' +
      '<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold ' + clases + '">' +
        '<span class="w-1.5 h-1.5 rounded-full bg-current"></span>' + escapar(texto) +
      '</span>' +
    '</td>' +
    '<td class="py-3 px-space-md text-right">' +
      '<span class="font-code-sql text-[11px] text-outline">Solo lectura</span>' +
    '</td>' +
  '</tr>';
}

/* ------------------------------------------------------------------ */
/* Inspector: altas y edición                                         */
/* ------------------------------------------------------------------ */

/** Muestra un panel del inspector. */
function promocionesVerPanel(cual) {
  var panelPromocion = promocionesElemento('inspectorPromocion');
  var panelCupon = promocionesElemento('inspectorCupon');
  var botonPromocion = promocionesElemento('tabPromocion');
  var botonCupon = promocionesElemento('tabCupon');

  if (panelPromocion && panelCupon) {
    var esPromocion = cual !== 'cupon';
    panelPromocion.classList.toggle('hidden', !esPromocion);
    panelPromocion.classList.toggle('flex', esPromocion);
    panelCupon.classList.toggle('hidden', esPromocion);
    panelCupon.classList.toggle('flex', !esPromocion);
  }
  if (botonPromocion && botonCupon) {
    var activa = cual !== 'cupon';
    botonPromocion.className = activa
      ? 'pb-2 px-2 text-primary border-b-2 border-primary font-bold transition-all'
      : 'pb-2 px-2 text-on-surface-variant hover:text-on-surface transition-all';
    botonCupon.className = activa
      ? 'pb-2 px-2 text-on-surface-variant hover:text-on-surface transition-all'
      : 'pb-2 px-2 text-primary border-b-2 border-primary font-bold transition-all';
  }
}

/** Rellena el formulario con una campaña para editarla. */
function promocionesEditar(id) {
  var promocion = promocionesEstado.promociones.filter(function (item) {
    return Number(item.id) === Number(id);
  })[0];

  if (!promocion) {
    return Promise.resolve();
  }

  promocionesEstado.promocionEditando = promocion;
  promocionesVerPanel('promocion');

  var categoria = promocionesElemento('promocion-categoria');
  if (categoria) { categoria.value = String(promocion.category_id); }

  var nombre = promocionesElemento('promocion-nombre');
  if (nombre) { nombre.value = promocion.name || ''; }

  var descripcion = promocionesElemento('promocion-descripcion');
  if (descripcion) { descripcion.value = promocion.description || ''; }

  var descuento = promocionesElemento('promocion-descuento');
  if (descuento) {
    var porcentaje = Ludikard.format.fraccionAPorcentaje(promocion.discount);
    descuento.value = porcentaje === null ? '' : String(porcentaje);
  }

  var inicio = promocionesElemento('promocion-inicio');
  if (inicio) { inicio.value = String(promocion.start_date || '').slice(0, 10); }

  var fin = promocionesElemento('promocion-fin');
  if (fin) { fin.value = String(promocion.end_date || '').slice(0, 10); }

  var textoBoton = promocionesElemento('texto-boton-promocion');
  if (textoBoton) { textoBoton.textContent = 'Guardar Cambios de la Campaña'; }

  var botonDesactivar = promocionesElemento('btn-desactivar-promocion');
  if (botonDesactivar) {
    botonDesactivar.classList.remove('hidden');
    promocionesPintarEstado(botonDesactivar, promocion.is_active);
  }

  var tarjeta = promocionesElemento('inspectorCard');
  if (tarjeta && tarjeta.scrollIntoView) {
    tarjeta.scrollIntoView({behavior: 'smooth', block: 'nearest'});
  }
  return Promise.resolve(promocion);
}

/** Deja el formulario de campaña en modo «alta». */
function promocionesRestablecer() {
  promocionesEstado.promocionEditando = null;

  var categoria = promocionesElemento('promocion-categoria');
  if (categoria) { categoria.value = ''; }

  var nombre = promocionesElemento('promocion-nombre');
  if (nombre) { nombre.value = ''; }

  var descripcion = promocionesElemento('promocion-descripcion');
  if (descripcion) { descripcion.value = ''; }

  var descuento = promocionesElemento('promocion-descuento');
  if (descuento) { descuento.value = '10'; }

  var inicio = promocionesElemento('promocion-inicio');
  if (inicio) { inicio.value = ''; }

  var fin = promocionesElemento('promocion-fin');
  if (fin) { fin.value = ''; }

  var textoBoton = promocionesElemento('texto-boton-promocion');
  if (textoBoton) { textoBoton.textContent = 'Guardar y Publicar Campaña'; }

  var botonDesactivar = promocionesElemento('btn-desactivar-promocion');
  if (botonDesactivar) { botonDesactivar.classList.add('hidden'); }

  var cuponCodigo = promocionesElemento('cupon-codigo');
  if (cuponCodigo && !cuponCodigo.value) { cuponCodigo.value = ''; }

  Ludikard.ui.limpiarErroresValidacion(promocionesCampos());
}

/** Mapa de campos del formulario de campaña (para marcar los 422). */
function promocionesCampos() {
  return {
    'body.category_id': '#promocion-categoria',
    'body.name': '#promocion-nombre',
    'body.description': '#promocion-descripcion',
    'body.discount': '#promocion-descuento',
    'body.start_date': '#promocion-inicio',
    'body.end_date': '#promocion-fin',
    'body.code': '#cupon-codigo',
    'body.valid_until': '#cupon-vence'
  };
}

/** Valida el formulario de campaña antes de mandarlo. */
function promocionesValidarCampana() {
  var errores = [];
  var categoria = promocionesElemento('promocion-categoria');
  var nombre = promocionesElemento('promocion-nombre');
  var descuento = promocionesElemento('promocion-descuento');
  var inicio = promocionesElemento('promocion-inicio');
  var fin = promocionesElemento('promocion-fin');

  if (!categoria || !categoria.value) {
    errores.push({campo: 'body.category_id', mensaje: 'Elegí una categoría.'});
  }
  if (!nombre || !nombre.value.trim()) {
    errores.push({campo: 'body.name', mensaje: 'Escribí el nombre de la campaña.'});
  }
  var porcentaje = Number(descuento ? descuento.value : '');
  if (!isFinite(porcentaje) || porcentaje < 0 || porcentaje > 100) {
    errores.push({campo: 'body.discount', mensaje: 'El descuento debe estar entre 0 y 100 %.'});
  }
  if (!inicio || !inicio.value) {
    errores.push({campo: 'body.start_date', mensaje: 'Indicá la fecha de inicio.'});
  }
  if (!fin || !fin.value) {
    errores.push({campo: 'body.end_date', mensaje: 'Indicá la fecha de fin.'});
  }
  if (inicio && fin && inicio.value && fin.value && fin.value <= inicio.value) {
    errores.push({campo: 'body.end_date', mensaje: 'La fecha fin debe ser posterior a la fecha inicio.'});
  }

  if (errores.length) {
    Ludikard.ui.pintarErroresValidacion({errores: errores}, promocionesCampos());
    Ludikard.ui.fallo('Revisá los campos marcados del formulario.');
    return false;
  }
  Ludikard.ui.limpiarErroresValidacion(promocionesCampos());
  return true;
}

/** Crea o actualiza una campaña. */
function promocionesGuardar() {
  if (!promocionesValidarCampana()) {
    return Promise.resolve(false);
  }

  var categoria = promocionesElemento('promocion-categoria');
  var nombre = promocionesElemento('promocion-nombre');
  var descripcion = promocionesElemento('promocion-descripcion');
  var descuento = promocionesElemento('promocion-descuento');
  var inicio = promocionesElemento('promocion-inicio');
  var fin = promocionesElemento('promocion-fin');

  var cuerpo = {
    category_id: Number(categoria.value),
    name: nombre.value.trim(),
    description: descripcion && descripcion.value.trim() ? descripcion.value.trim() : null,
    discount: Ludikard.format.porcentajeAFraccion(Number(descuento.value)),
    start_date: promocionesFechaApi(inicio.value),
    end_date: promocionesFechaApi(fin.value)
  };

  var editando = promocionesEstado.promocionEditando;
  var peticion = editando
    ? Ludikard.api.request('PUT', '/promociones/' + editando.id, {body: cuerpo})
    : Ludikard.api.request('POST', '/promociones', {body: cuerpo});

  return peticion.then(function (promocion) {
    Ludikard.ui.exito(editando
      ? 'Campaña actualizada: ' + promocion.name
      : 'Campaña creada: ' + promocion.name);
    promocionesRestablecer();
    return promocionesCargar().then(function () {
      return promocion;
    });
  }).catch(function (error) {
    if (error && error.status === 422) {
      Ludikard.ui.pintarErroresValidacion(error, promocionesCampos());
      Ludikard.ui.fallo(promocionesMensaje(error, 'Los datos de la campaña no son válidos'));
      return null;
    }
    Ludikard.ui.fallo(promocionesMensaje(error, 'No se pudo guardar la campaña'));
    return null;
  });
}

function promocionesPintarEstado(boton, activo) {
  boton.setAttribute('aria-checked', String(activo));
  boton.querySelector('.material-symbols-outlined').textContent = activo ? 'toggle_on' : 'toggle_off';
  var etiqueta = boton.querySelector('[data-switch-etiqueta]');
  if (etiqueta) etiqueta.textContent = activo ? 'Desactivar campaña' : 'Activar campaña';
}

async function promocionesCambiarEstado(id, boton) {
  var promocion = promocionesEstado.promociones.find(function (item) {
    return Number(item.id) === Number(id);
  }) || promocionesEstado.promocionEditando;
  if (!promocion || boton.disabled) return;
  var activa = !promocion.is_active;
  if (!activa && !window.confirm('¿Desactivar la campaña «' + promocion.name + '»?')) return;
  boton.disabled = true;
  promocionesPintarEstado(boton, activa);
  try {
    var actualizada = await Ludikard.api.request('PUT', '/promociones/' + encodeURIComponent(id) + '/estado', {
      body: {is_active: activa}
    });
    if (promocionesEstado.promocionEditando && Number(promocionesEstado.promocionEditando.id) === Number(id)) {
      promocionesEstado.promocionEditando.is_active = actualizada.is_active;
      promocionesPintarEstado(promocionesElemento('btn-desactivar-promocion'), actualizada.is_active);
    }
    Ludikard.ui.exito(activa ? 'Campaña activada.' : 'Campaña desactivada.');
    await promocionesCargar();
  } catch (error) {
    promocionesPintarEstado(boton, promocion.is_active);
    Ludikard.ui.fallo(promocionesMensaje(error, 'No se pudo cambiar el estado de la campaña'));
  } finally {
    boton.disabled = false;
  }
}

/** Genera un código de cupón aleatorio (sugerencia local). */
function promocionesGenerarCodigo() {
  var prefijos = ['LDK', 'EXP', 'MEEPLE', 'DICE', 'CRI', 'GAME'];
  var prefijo = prefijos[Math.floor(Math.random() * prefijos.length)];
  var numero = Math.floor(10 + Math.random() * 90);
  var codigo = prefijo + '-WINS-' + numero;
  var campo = promocionesElemento('cupon-codigo');
  if (campo) {
    campo.value = codigo;
  }
  Ludikard.ui.info('Código generado: ' + codigo);
  return codigo;
}

/** Crea un cupón. */
function promocionesGuardarCupon() {
  var codigo = promocionesElemento('cupon-codigo');
  var descuento = promocionesElemento('cupon-descuento');
  var vence = promocionesElemento('cupon-vence');
  var campos = {
    'body.code': '#cupon-codigo',
    'body.discount': '#cupon-descuento',
    'body.valid_until': '#cupon-vence'
  };
  var errores = [];

  if (!codigo || !codigo.value.trim()) {
    errores.push({campo: 'body.code', mensaje: 'Escribí el código del cupón.'});
  } else if (codigo.value.trim().length < 3) {
    errores.push({campo: 'body.code', mensaje: 'El código debe tener al menos 3 caracteres.'});
  }
  var porcentaje = Number(descuento ? descuento.value : '');
  if (!isFinite(porcentaje) || porcentaje < 0 || porcentaje > 100) {
    errores.push({campo: 'body.discount', mensaje: 'El descuento debe estar entre 0 y 100 %.'});
  }
  if (!vence || !vence.value) {
    errores.push({campo: 'body.valid_until', mensaje: 'Indicá la fecha de expiración.'});
  }

  if (errores.length) {
    Ludikard.ui.pintarErroresValidacion({errores: errores}, campos);
    Ludikard.ui.fallo('Revisá los campos marcados del formulario.');
    return Promise.resolve(false);
  }
  Ludikard.ui.limpiarErroresValidacion(campos);

  var cuerpo = {
    code: codigo.value.trim(),
    discount: Ludikard.format.porcentajeAFraccion(Number(descuento.value)),
    valid_until: promocionesFechaApi(vence.value)
  };

  return Ludikard.api.request('POST', '/promociones/cupones', {body: cuerpo})
    .then(function (cupon) {
      Ludikard.ui.exito('Cupón creado: ' + cupon.code);
      if (codigo) { codigo.value = ''; }
      return promocionesCargarCupones().then(function () {
        return cupon;
      });
    })
    .catch(function (error) {
      if (error && error.status === 422) {
        Ludikard.ui.pintarErroresValidacion(error, campos);
        Ludikard.ui.fallo(promocionesMensaje(error, 'Los datos del cupón no son válidos'));
        return null;
      }
      Ludikard.ui.fallo(promocionesMensaje(error, 'No se pudo crear el cupón'));
      return null;
    });
}

/* ------------------------------------------------------------------ */
/* Arranque                                                            */
/* ------------------------------------------------------------------ */

document.addEventListener('DOMContentLoaded', function () {
  if (!Ludikard.auth.requerirAdmin()) {
    return;
  }

  var cuerpo = promocionesElemento('promoTableBody');
  if (cuerpo) {
    cuerpo.addEventListener('click', function (evento) {
      var boton = evento.target.closest ? evento.target.closest('[data-accion]') : null;
      if (!boton) {
        return;
      }
      var accion = boton.getAttribute('data-accion');
      var id = boton.getAttribute('data-id');
      if (accion === 'editar-promocion') {
        promocionesEditar(id);
      } else if (accion === 'estado-promocion') {
        promocionesCambiarEstado(id, boton);
      }
    });
  }

  var cuerpoCupon = promocionesElemento('cuponTableBody');
  if (cuerpoCupon) {
    cuerpoCupon.addEventListener('click', function (evento) {
      var boton = evento.target.closest ? evento.target.closest('[data-accion="copiar-cupon"]') : null;
      if (!boton) {
        return;
      }
      promocionesCopiar(boton.getAttribute('data-codigo') || '');
    });
  }

  var formPromocion = promocionesElemento('form-promocion');
  if (formPromocion) {
    formPromocion.addEventListener('submit', function (evento) {
      evento.preventDefault();
      promocionesGuardar();
    });
  }

  var formCupon = promocionesElemento('form-cupon');
  if (formCupon) {
    formCupon.addEventListener('submit', function (evento) {
      evento.preventDefault();
      promocionesGuardarCupon();
    });
  }

  var botonRestablecer = promocionesElemento('btn-restablecer-promocion');
  if (botonRestablecer) {
    botonRestablecer.addEventListener('click', function () {
      promocionesRestablecer();
    });
  }

  var botonDesactivar = promocionesElemento('btn-desactivar-promocion');
  if (botonDesactivar) {
    botonDesactivar.addEventListener('click', function () {
      if (promocionesEstado.promocionEditando) {
        promocionesCambiarEstado(promocionesEstado.promocionEditando.id, botonDesactivar);
      }
    });
  }

  var botonGenerar = promocionesElemento('btn-generar-cupon');
  if (botonGenerar) {
    botonGenerar.addEventListener('click', function () {
      promocionesGenerarCodigo();
    });
  }

  var tabPromocion = promocionesElemento('tabPromocion');
  if (tabPromocion) {
    tabPromocion.addEventListener('click', function () { promocionesVerPanel('promocion'); });
  }
  var tabCupon = promocionesElemento('tabCupon');
  if (tabCupon) {
    tabCupon.addEventListener('click', function () { promocionesVerPanel('cupon'); });
  }

  var tabs = promocionesElemento('promocionesTabs');
  if (tabs) {
    tabs.addEventListener('click', function (evento) {
      var boton = evento.target.closest ? evento.target.closest('[data-estado]') : null;
      if (!boton) {
        return;
      }
      promocionesEstado.filtro = boton.getAttribute('data-estado') || 'todas';
      promocionesCargar();
    });
  }

  var buscador = promocionesElemento('promo-buscar');
  if (buscador) {
    buscador.addEventListener('input', function () {
      window.clearTimeout(promocionesEstado.temporizador);
      promocionesEstado.temporizador = window.setTimeout(function () {
        promocionesEstado.texto = buscador.value.trim();
        promocionesCargar();
      }, 300);
    });
  }

  var selectorCategoria = promocionesElemento('promo-categoria');
  if (selectorCategoria) {
    selectorCategoria.addEventListener('change', function () {
      promocionesEstado.categoriaId = selectorCategoria.value ? Number(selectorCategoria.value) : null;
      if (promocionesEstado.paginacion) {
        promocionesEstado.paginacion.reiniciar();
      }
      promocionesCargar();
    });
  }

  var botonActualizar = promocionesElemento('btn-refrescar-promociones');
  if (botonActualizar) {
    botonActualizar.addEventListener('click', function () {
      promocionesCargarCategorias();
      promocionesCargar();
      promocionesCargarCupones();
    });
  }

  var anterior = promocionesElemento('promocionesPagAnterior');
  if (anterior) {
    anterior.addEventListener('click', function () {
      if (promocionesEstado.paginacion.anterior()) {
        promocionesCargar();
      }
    });
  }
  var siguiente = promocionesElemento('promocionesPagSiguiente');
  if (siguiente) {
    siguiente.addEventListener('click', function () {
      if (promocionesEstado.paginacion.siguiente()) {
        promocionesCargar();
      }
    });
  }

  promocionesCargarCategorias();
  promocionesCargar();
  promocionesCargarCupones();
});
