/* =====================================================================
   Ludikard · Admin · Categorías y Mecánicas (A4)
   ---------------------------------------------------------------------
   Pantalla conectada a la API real:

   | Acción             | Endpoint                                   |
   |--------------------|--------------------------------------------|
   | Listar             | `GET /categorias`                          |
   | Crear              | `POST /categorias`                         |
   | Editar             | `PUT /categorias/{id}`                     |
   | Activar/desactivar | `PUT /categorias/{id}/estado`              |
   | Conteo de títulos  | `GET /productos/admin/listar` (composición)|

   **Lo que el contrato no tiene.** `CategoriaRespuesta` solo expone `id`,
   `name` e `is_active`: el código (`CAT-01`), el slug, el tipo, la
   categoría padre, la descripción y las banderas de despliegue en la
   tienda **no existen**. Por eso la tabla y el drawer no los muestran ni
   los inventan; el código que se ve es derivado del id real con
   `Ludikard.format.codigo()`. Tampoco existe `DELETE /categorias/{id}`:
   la baja es lógica con `PUT /categorias/{id}/estado`.

   El conteo de títulos por categoría se **compone en el cliente** con
   `category_ids[]` del listado de productos (la API no tiene un endpoint
   de títulos por categoría).

   Los controles que el HTML invoca (`toggleDrawer`, `handleFormSubmit`,
   `resetFilters`) son globales porque el HTML los llama desde `onclick=`.
   ===================================================================== */

/* ------------------------------------------------------------------ */
/* Estado                                                              */
/* ------------------------------------------------------------------ */

/** Estado de la pantalla. */
var categoriasEstado = {
  paginacion: null,
  busqueda: '',
  isActive: '',
  editandoId: null,
  productos: [],
  temporizador: null
};

/** Filas por página (máximo del API para categorías: 100). */
var CATEGORIAS_TAMANO = 100;

/* ------------------------------------------------------------------ */
/* Utilidades                                                          */
/* ------------------------------------------------------------------ */

function categoriasElemento(id) {
  return document.getElementById(id);
}

/** Mensaje legible de un `ApiError`. */
function categoriasMensaje(error, porDefecto) {
  if (error && error.mensaje) {
    return error.mensaje;
  }
  return porDefecto || 'No se pudo completar la operación.';
}

/** Conteo de títulos por categoría (composición en cliente). */
function categoriasConteoTitulos() {
  var mapa = {};
  (categoriasEstado.productos || []).forEach(function (producto) {
    (producto.category_ids || []).forEach(function (id) {
      mapa[id] = (mapa[id] || 0) + 1;
    });
  });
  return mapa;
}

/** Texto de estado legible. */
function categoriasEstadoTexto(categoria) {
  return categoria && categoria.is_active === false ? 'INACTIVA' : 'ACTIVA';
}

/* ------------------------------------------------------------------ */
/* Datos                                                               */
/* ------------------------------------------------------------------ */

/**
 * Carga el catálogo de productos para componer el conteo de títulos.
 * Si falla, el conteo queda en cero pero la tabla sigue funcionando.
 */
function categoriasCargarProductos() {
  return Ludikard.api.request('GET', '/productos/admin/listar', {
    query: {offset: 0, limit: 200}
  }).then(function (productos) {
    categoriasEstado.productos = Array.isArray(productos) ? productos : [];
    return categoriasEstado.productos;
  }).catch(function () {
    categoriasEstado.productos = [];
    return [];
  });
}

/* ------------------------------------------------------------------ */
/* Pintado                                                             */
/* ------------------------------------------------------------------ */

/** Pinta una fila de la tabla. */
function categoriasFila(categoria, conteos) {
  var escapar = Ludikard.ui.escapar;
  var activo = categoria.is_active !== false;
  var codigo = Ludikard.format.codigo(categoria.id, {prefijo: 'CAT', digitos: 3});
  var titulos = conteos[categoria.id] || 0;
  var iniciales = escapar(categoria.name || '?').slice(0, 3).toUpperCase();

  var insignia = activo
    ? '<span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-100">' +
      '<span class="w-1.5 h-1.5 rounded-full bg-emerald-600 inline-block"></span>Activa</span>'
    : '<span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-500 border border-slate-200">' +
      '<span class="w-1.5 h-1.5 rounded-full bg-slate-400 inline-block"></span>Inactiva</span>';

  var botonEstado = activo
    ? '<button class="w-8 h-8 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-amber-50 hover:text-amber-600 transition-colors flex items-center justify-center shadow-xs" data-accion="estado" data-id="' + escapar(categoria.id) + '" title="Desactivar categoría">' +
      '<span class="material-symbols-outlined text-[16px]">pause_circle</span></button>'
    : '<button class="w-8 h-8 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-emerald-50 hover:text-emerald-600 transition-colors flex items-center justify-center shadow-xs" data-accion="estado" data-id="' + escapar(categoria.id) + '" title="Activar categoría">' +
      '<span class="material-symbols-outlined text-[16px]">play_circle</span></button>';

  return '<tr class="hover:bg-slate-50/70 transition-colors group" data-id="' + escapar(categoria.id) + '">' +
    '<td class="py-4 px-5">' +
      '<div class="flex items-center gap-3">' +
        '<div class="w-10 h-10 rounded-xl bg-indigo-50 border border-indigo-100/70 text-indigo-600 flex items-center justify-center font-bold text-xs shrink-0 shadow-xs">' + iniciales + '</div>' +
        '<div class="min-w-0">' +
          '<div class="flex items-center gap-2">' +
            '<span class="font-bold text-sm text-slate-900 truncate">' + escapar(categoria.name) + '</span>' +
            '<span class="font-code-sql text-[10px] bg-indigo-50 text-indigo-700 px-1.5 py-0.5 rounded font-semibold border border-indigo-100">' + escapar(codigo) + '</span>' +
          '</div>' +
          '<div class="font-code-sql text-[11px] text-slate-400 mt-0.5">ID ' + escapar(categoria.id) + '</div>' +
        '</div>' +
      '</div>' +
    '</td>' +
    '<td class="py-4 px-4 text-center whitespace-nowrap">' +
      '<span class="text-xs font-bold text-slate-900">' + escapar(Ludikard.format.numero(titulos)) + (titulos === 1 ? ' título' : ' títulos') + '</span>' +
    '</td>' +
    '<td class="py-4 px-4 whitespace-nowrap">' + insignia + '</td>' +
    '<td class="py-4 px-5 text-right whitespace-nowrap">' +
      '<div class="flex items-center justify-end gap-1.5">' +
        '<button class="w-8 h-8 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-indigo-600 transition-colors flex items-center justify-center shadow-xs" data-accion="editar" data-id="' + escapar(categoria.id) + '" title="Editar categoría">' +
          '<span class="material-symbols-outlined text-[16px]">edit</span></button>' +
        '<button class="w-8 h-8 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-indigo-600 transition-colors flex items-center justify-center shadow-xs" data-accion="titulos" data-id="' + escapar(categoria.id) + '" title="Ver títulos de la categoría">' +
          '<span class="material-symbols-outlined text-[16px]">visibility</span></button>' +
        botonEstado +
      '</div>' +
    '</td>' +
  '</tr>';
}

/** Pinta los KPIs de la pantalla. */
function categoriasPintarKpis(categorias, totalProductos) {
  var activas = categorias.filter(function (categoria) {
    return categoria.is_active !== false;
  }).length;
  var inactivas = categorias.length - activas;

  var total = categoriasElemento('kpi-categorias-total');
  var activasEl = categoriasElemento('kpi-categorias-activas');
  var inactivasEl = categoriasElemento('kpi-categorias-inactivas');
  var titulosEl = categoriasElemento('kpi-categorias-titulos');

  if (total) { total.textContent = Ludikard.format.numero(categorias.length); }
  if (activasEl) { activasEl.textContent = Ludikard.format.numero(activas) + ' activas'; }
  if (inactivasEl) { inactivasEl.textContent = Ludikard.format.numero(inactivas); }
  if (titulosEl) { titulosEl.textContent = Ludikard.format.numero(totalProductos); }
}

/* ------------------------------------------------------------------ */
/* Carga principal                                                     */
/* ------------------------------------------------------------------ */

/**
 * Carga las categorías según los filtros y las pinta.
 * @param {boolean} [recargarProductos] vuelve a pedir el catálogo de productos.
 */
function categoriasCargar(recargarProductos) {
  var cuerpo = categoriasElemento('categoriasTableBody');
  if (!cuerpo) {
    return Promise.resolve();
  }

  if (!categoriasEstado.paginacion) {
    categoriasEstado.paginacion = Ludikard.paginacion.crear({
      clave: 'categorias',
      tamano: CATEGORIAS_TAMANO
    });
  }

  Ludikard.ui.cargando(cuerpo, {mensaje: 'Cargando categorías…'});

  var cargaProductos = recargarProductos || !categoriasEstado.productos.length
    ? categoriasCargarProductos()
    : Promise.resolve(categoriasEstado.productos);

  var consulta = {
    query: Object.assign({}, categoriasEstado.paginacion.query(), {
      busqueda: categoriasEstado.busqueda || undefined,
      is_active: categoriasEstado.isActive || undefined
    })
  };

  return Promise.all([
    Ludikard.api.request('GET', '/categorias', consulta),
    cargaProductos
  ]).then(function (resultados) {
    var filas = Array.isArray(resultados[0]) ? resultados[0] : [];
    var productos = Array.isArray(resultados[1]) ? resultados[1] : [];
    var visibles = categoriasEstado.paginacion.aplicar(filas);
    categoriasEstado.categorias = filas;

    if (!visibles.length) {
      Ludikard.ui.vacio(cuerpo, {
        mensaje: 'No hay categorías que coincidan con el filtro',
        detalle: 'Ajusta la búsqueda o el estado para ver resultados.'
      });
    } else {
      var conteos = categoriasConteoTitulos();
      cuerpo.innerHTML = visibles.map(function (categoria) {
        return categoriasFila(categoria, conteos);
      }).join('');
    }

    var visiblesEl = categoriasElemento('visibleCount');
    if (visiblesEl) {
      visiblesEl.textContent = Ludikard.format.numero(visibles.length);
    }
    var paginaEl = categoriasElemento('categoriasPagActual');
    if (paginaEl) {
      paginaEl.textContent = String(categoriasEstado.paginacion.pagina);
    }
    var anterior = categoriasElemento('categoriasPagAnterior');
    var siguiente = categoriasElemento('categoriasPagSiguiente');
    if (anterior) { anterior.disabled = !categoriasEstado.paginacion.hayAnterior; }
    if (siguiente) { siguiente.disabled = !categoriasEstado.paginacion.haySiguiente; }

    categoriasPintarKpis(filas, productos.length);
    return visibles;
  }).catch(function (error) {
    Ludikard.ui.error(cuerpo, {
      mensaje: categoriasMensaje(error, 'No se pudieron cargar las categorías'),
      reintentar: function () { categoriasCargar(true); }
    });
    return [];
  });
}

/* ------------------------------------------------------------------ */
/* Acciones                                                            */
/* ------------------------------------------------------------------ */

/** Abre el drawer en modo alta o edición. */
function toggleDrawer(abrir, categoria) {
  var fondo = categoriasElemento('categoryDrawerBackdrop');
  var drawer = categoriasElemento('categoryDrawer');
  if (!fondo || !drawer) {
    return;
  }
  if (abrir) {
    var titulo = categoriasElemento('drawerTitle');
    var nombre = categoriasElemento('formCategoriaNombre');
    categoriasEstado.editandoId = null;
    if (nombre) { nombre.value = ''; }
    if (titulo) {
      titulo.textContent = categoria ? 'Editar Categoría' : '+ Nueva Categoría';
    }
    fondo.classList.remove('opacity-0', 'pointer-events-none');
    drawer.classList.remove('translate-x-full');
    if (nombre) { nombre.focus(); }
    return;
  }
  fondo.classList.add('opacity-0', 'pointer-events-none');
  drawer.classList.add('translate-x-full');
  categoriasEstado.editandoId = null;
  Ludikard.ui.limpiarErroresValidacion({name: '#formCategoriaNombre'});
}

/** Abre el drawer para editar una categoría (por id real). */
function editarCategoria(id) {
  var categoria = categoriasEstado.categorias.find(function (item) {
    return Number(item.id) === Number(id);
  });
  if (!categoria) {
    return;
  }
  categoriasEstado.editandoId = categoria.id;
  var nombre = categoriasElemento('formCategoriaNombre');
  if (nombre) { nombre.value = categoria.name || ''; }
  var titulo = categoriasElemento('drawerTitle');
  if (titulo) { titulo.textContent = 'Editar Categoría'; }
  var fondo = categoriasElemento('categoryDrawerBackdrop');
  var drawer = categoriasElemento('categoryDrawer');
  if (fondo && drawer) {
    fondo.classList.remove('opacity-0', 'pointer-events-none');
    drawer.classList.remove('translate-x-full');
  }
  if (nombre) { nombre.focus(); }
}

/** Guarda la categoría (alta o edición). */
function handleFormSubmit(evento) {
  if (evento) {
    evento.preventDefault();
  }
  var entrada = categoriasElemento('formCategoriaNombre');
  var campos = {name: '#formCategoriaNombre'};
  Ludikard.ui.limpiarErroresValidacion(campos);

  var nombre = entrada ? entrada.value.trim() : '';
  if (!nombre) {
    if (entrada) { entrada.focus(); }
    return;
  }

  var editando = categoriasEstado.editandoId;
  var peticion = editando
    ? Ludikard.api.request('PUT', '/categorias/' + editando, {body: {name: nombre}})
    : Ludikard.api.request('POST', '/categorias', {body: {name: nombre}});

  peticion.then(function (categoria) {
    toggleDrawer(false);
    Ludikard.ui.exito(editando
      ? 'Categoría «' + (categoria.name || nombre) + '» actualizada.'
      : 'Categoría «' + (categoria.name || nombre) + '» creada.');
    return categoriasCargar(true);
  }).catch(function (error) {
    if (error && error.status === 422) {
      Ludikard.ui.pintarErroresValidacion(error, campos);
    }
    Ludikard.ui.fallo(categoriasMensaje(error, 'No se pudo guardar la categoría'));
  });
}

/** Activa o desactiva una categoría (baja lógica). */
function categoriasCambiarEstado(id) {
  var categoria = categoriasEstado.categorias.find(function (item) {
    return Number(item.id) === Number(id);
  });
  if (!categoria) {
    return;
  }
  var activar = categoria.is_active === false;
  var accion = activar ? 'activar' : 'desactivar';
  if (!window.confirm('¿Desea ' + accion + ' la categoría «' + (categoria.name || '') + '»?')) {
    return;
  }
  Ludikard.api.request('PUT', '/categorias/' + categoria.id + '/estado', {
    body: {is_active: activar}
  }).then(function () {
    Ludikard.ui.exito('Categoría ' + (activar ? 'activada' : 'desactivada') + '.');
    return categoriasCargar(true);
  }).catch(function (error) {
    Ludikard.ui.fallo(categoriasMensaje(error, 'No se pudo cambiar el estado de la categoría'));
  });
}

/** Abre la pantalla de productos filtrada por la categoría. */
function categoriasVerTitulos(id) {
  window.location.href = 'productos.html?categoria_id=' + encodeURIComponent(id);
}

/** Limpia los filtros de la pantalla. */
function resetFilters() {
  categoriasEstado.busqueda = '';
  categoriasEstado.isActive = '';
  var busqueda = categoriasElemento('categoriaSearchInput');
  if (busqueda) { busqueda.value = ''; }
  var estado = categoriasElemento('estadoFilter');
  if (estado) { estado.value = ''; }
  if (categoriasEstado.paginacion) {
    categoriasEstado.paginacion.reiniciar();
  }
  categoriasCargar(true);
}

/* ------------------------------------------------------------------ */
/* Arranque                                                            */
/* ------------------------------------------------------------------ */

document.addEventListener('DOMContentLoaded', function () {
  if (!Ludikard.auth.requerirAdmin()) {
    return;
  }

  categoriasEstado.categorias = [];
  categoriasEstado.paginacion = Ludikard.paginacion.crear({
    clave: 'categorias',
    tamano: CATEGORIAS_TAMANO
  });

  var busqueda = categoriasElemento('categoriaSearchInput');
  if (busqueda) {
    busqueda.addEventListener('input', function () {
      window.clearTimeout(categoriasEstado.temporizador);
      categoriasEstado.temporizador = window.setTimeout(function () {
        categoriasEstado.busqueda = busqueda.value.trim();
        if (categoriasEstado.paginacion) {
          categoriasEstado.paginacion.reiniciar();
        }
        categoriasCargar();
      }, 350);
    });
  }

  var estado = categoriasElemento('estadoFilter');
  if (estado) {
    estado.addEventListener('change', function () {
      categoriasEstado.isActive = estado.value;
      if (categoriasEstado.paginacion) {
        categoriasEstado.paginacion.reiniciar();
      }
      categoriasCargar();
    });
  }

  var cuerpo = categoriasElemento('categoriasTableBody');
  if (cuerpo) {
    cuerpo.addEventListener('click', function (evento) {
      var boton = evento.target.closest ? evento.target.closest('[data-accion]') : null;
      if (!boton) {
        return;
      }
      var id = boton.getAttribute('data-id');
      var accion = boton.getAttribute('data-accion');
      if (accion === 'editar') {
        editarCategoria(id);
      } else if (accion === 'estado') {
        categoriasCambiarEstado(id);
      } else if (accion === 'titulos') {
        categoriasVerTitulos(id);
      }
    });
  }

  var anterior = categoriasElemento('categoriasPagAnterior');
  if (anterior) {
    anterior.addEventListener('click', function () {
      if (categoriasEstado.paginacion.anterior()) {
        categoriasCargar();
      }
    });
  }

  var siguiente = categoriasElemento('categoriasPagSiguiente');
  if (siguiente) {
    siguiente.addEventListener('click', function () {
      if (categoriasEstado.paginacion.siguiente()) {
        categoriasCargar();
      }
    });
  }

  categoriasCargar(true);
});
