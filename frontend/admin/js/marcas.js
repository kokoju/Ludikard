/* =====================================================================
   Ludikard · Admin · Marcas y Editoriales (A3)
   ---------------------------------------------------------------------
   Pantalla conectada a la API real:

   | Acción             | Endpoint                        |
   |--------------------|---------------------------------|
   | Listar             | `GET /marcas`                   |
   | Crear              | `POST /marcas`                  |
   | Editar             | `PUT /marcas/{id}`              |
   | Activar/desactivar | `PUT /marcas/{id}/estado`       |
   | Conteo de títulos  | `GET /productos/admin/listar`   |

   **Lo que el contrato no tiene.** `MarcaRespuesta` solo expone `id`,
   `name`, `web_url`, `slug`, `logo_url`, `description` e `is_active`: el
   país de origen, la sede, el contacto B2B, la excepción T-SQL de
   integridad referencial y la exportación **no existen**. Esos bloques se
   ocultaron en vez de inventar datos. El conteo de títulos por marca se
   **compone en el cliente** con `brand` del listado de productos.

   Los controles que el HTML invoca (`openDrawer`, `closeDrawer`,
   `handleSaveBrand`) son globales porque el HTML los llama desde
   `onclick=`.
   ===================================================================== */

/* ------------------------------------------------------------------ */
/* Estado                                                              */
/* ------------------------------------------------------------------ */

/** Estado de la pantalla. */
var marcasEstado = {
  paginacion: null,
  busqueda: '',
  isActive: '',
  editandoId: null,
  marcas: [],
  productos: [],
  temporizador: null
};

/** Filas por página (máximo del API para marcas: 100). */
var MARCAS_TAMANO = 100;

/* ------------------------------------------------------------------ */
/* Utilidades                                                          */
/* ------------------------------------------------------------------ */

function marcasElemento(id) {
  return document.getElementById(id);
}

/** Mensaje legible de un `ApiError`. */
function marcasMensaje(error, porDefecto) {
  if (error && error.mensaje) {
    return error.mensaje;
  }
  return porDefecto || 'No se pudo completar la operación.';
}

/** Conteo de títulos por marca (composición en cliente). */
function marcasConteoTitulos() {
  var mapa = {};
  (marcasEstado.productos || []).forEach(function (producto) {
    var id = producto.brand;
    if (id === null || id === undefined) {
      return;
    }
    mapa[id] = (mapa[id] || 0) + 1;
  });
  return mapa;
}

/** Iniciales para el avatar de la marca. */
function marcasIniciales(nombre) {
  var partes = String(nombre || '?').trim().split(/\s+/);
  var texto = partes.slice(0, 2).map(function (parte) {
    return parte.charAt(0);
  }).join('');
  return (texto || '?').toUpperCase();
}

/* ------------------------------------------------------------------ */
/* Datos                                                               */
/* ------------------------------------------------------------------ */

/** Carga el catálogo de productos para componer el conteo de títulos. */
function marcasCargarProductos() {
  return Ludikard.api.request('GET', '/productos/admin/listar', {
    query: {offset: 0, limit: 200}
  }).then(function (productos) {
    marcasEstado.productos = Array.isArray(productos) ? productos : [];
    return marcasEstado.productos;
  }).catch(function () {
    marcasEstado.productos = [];
    return [];
  });
}

/* ------------------------------------------------------------------ */
/* Pintado                                                             */
/* ------------------------------------------------------------------ */

/** Pinta una fila de la tabla. */
function marcasFila(marca, conteos) {
  var escapar = Ludikard.ui.escapar;
  var activo = marca.is_active !== false;
  var titulos = conteos[marca.id] || 0;
  var sitio = marca.web_url
    ? '<a class="font-code-sql text-code-sql text-primary hover:underline truncate block" href="' + escapar(marca.web_url) + '" rel="noopener noreferrer" target="_blank">' + escapar(marca.web_url) + '</a>'
    : '<span class="text-outline font-code-sql text-[11px]">Sin sitio web</span>';

  var insignia = activo
    ? '<span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold font-code-sql bg-tertiary-fixed text-tertiary">' +
      '<span class="w-1.5 h-1.5 rounded-full bg-tertiary"></span>ACTIVA</span>'
    : '<span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold font-code-sql bg-surface-container text-on-surface-variant">' +
      '<span class="w-1.5 h-1.5 rounded-full bg-outline"></span>INACTIVA</span>';

  var botonEstado = activo
    ? '<button class="p-1.5 rounded-lg hover:bg-amber-50 hover:text-amber-600 text-on-surface-variant transition-colors" data-accion="estado" data-id="' + escapar(marca.id) + '" title="Desactivar marca">' +
      '<span class="material-symbols-outlined text-[20px]">pause_circle</span></button>'
    : '<button class="p-1.5 rounded-lg hover:bg-emerald-50 hover:text-emerald-600 text-on-surface-variant transition-colors" data-accion="estado" data-id="' + escapar(marca.id) + '" title="Activar marca">' +
      '<span class="material-symbols-outlined text-[20px]">play_circle</span></button>';

  return '<tr class="hover:bg-surface-container-low/40 transition-colors" data-id="' + escapar(marca.id) + '">' +
    '<td class="py-space-md px-space-md">' +
      '<div class="flex items-center gap-space-sm">' +
        '<div class="w-11 h-11 rounded-xl bg-surface-container flex items-center justify-center font-title-sm font-bold text-primary flex-shrink-0 shadow-sm">' + escapar(marcasIniciales(marca.name)) + '</div>' +
        '<div class="min-w-0">' +
          '<div class="font-title-sm text-title-sm font-bold text-on-surface truncate">' + escapar(marca.name) + '</div>' +
          '<div class="font-code-sql text-[11px] text-on-surface-variant truncate">' + escapar(marca.slug || '') + '</div>' +
        '</div>' +
      '</div>' +
    '</td>' +
    '<td class="py-space-md px-space-md">' +
      '<div class="flex flex-col gap-0.5">' + sitio +
        (marca.description
          ? '<span class="font-body-sm text-body-sm text-on-surface-variant truncate">' + escapar(marca.description) + '</span>'
          : '<span class="font-body-sm text-body-sm text-outline truncate">Sin descripción</span>') +
      '</div>' +
    '</td>' +
    '<td class="py-space-md px-space-md text-center">' +
      '<span class="font-code-sql text-code-sql font-bold text-on-surface">' + escapar(Ludikard.format.numero(titulos)) + '</span>' +
    '</td>' +
    '<td class="py-space-md px-space-md">' + insignia + '</td>' +
    '<td class="py-space-md px-space-md text-right">' +
      '<div class="flex items-center justify-end gap-1">' +
        '<button class="p-1.5 rounded-lg hover:bg-surface-container text-primary transition-colors" data-accion="editar" data-id="' + escapar(marca.id) + '" title="Editar marca">' +
          '<span class="material-symbols-outlined text-[20px]">edit</span></button>' +
        '<button class="p-1.5 rounded-lg hover:bg-surface-container text-on-surface-variant transition-colors" data-accion="catalogo" data-id="' + escapar(marca.id) + '" title="Ver catálogo de la marca">' +
          '<span class="material-symbols-outlined text-[20px]">inventory_2</span></button>' +
        botonEstado +
      '</div>' +
    '</td>' +
  '</tr>';
}

/** Pinta los KPIs de la pantalla. */
function marcasPintarKpis(marcas, productos) {
  var activas = marcas.filter(function (marca) {
    return marca.is_active !== false;
  }).length;
  var inactivas = marcas.length - activas;
  var conProductos = Object.keys(marcasConteoTitulos()).length;

  var total = marcasElemento('kpi-marcas-total');
  var activasEl = marcasElemento('kpi-marcas-activas');
  var inactivasEl = marcasElemento('kpi-marcas-inactivas');
  var productosEl = marcasElemento('kpi-marcas-productos');

  if (total) { total.textContent = Ludikard.format.numero(marcas.length); }
  if (activasEl) { activasEl.textContent = Ludikard.format.numero(activas) + ' activas'; }
  if (inactivasEl) { inactivasEl.textContent = Ludikard.format.numero(inactivas); }
  if (productosEl) { productosEl.textContent = Ludikard.format.numero(conProductos); }
}

/* ------------------------------------------------------------------ */
/* Carga principal                                                     */
/* ------------------------------------------------------------------ */

/** Carga las marcas según los filtros y las pinta. */
function marcasCargar(recargarProductos) {
  var cuerpo = marcasElemento('tableBody');
  if (!cuerpo) {
    return Promise.resolve();
  }

  if (!marcasEstado.paginacion) {
    marcasEstado.paginacion = Ludikard.paginacion.crear({
      clave: 'marcas',
      tamano: MARCAS_TAMANO
    });
  }

  Ludikard.ui.cargando(cuerpo, {mensaje: 'Cargando marcas…'});

  var cargaProductos = recargarProductos || !marcasEstado.productos.length
    ? marcasCargarProductos()
    : Promise.resolve(marcasEstado.productos);

  var consulta = {
    query: Object.assign({}, marcasEstado.paginacion.query(), {
      busqueda: marcasEstado.busqueda || undefined,
      is_active: marcasEstado.isActive || undefined
    })
  };

  return Promise.all([
    Ludikard.api.request('GET', '/marcas', consulta),
    cargaProductos
  ]).then(function (resultados) {
    var filas = Array.isArray(resultados[0]) ? resultados[0] : [];
    var productos = Array.isArray(resultados[1]) ? resultados[1] : [];
    var visibles = marcasEstado.paginacion.aplicar(filas);
    marcasEstado.marcas = filas;

    if (!visibles.length) {
      Ludikard.ui.vacio(cuerpo, {
        mensaje: 'No hay marcas que coincidan con el filtro',
        detalle: 'Ajusta la búsqueda o el estado para ver resultados.'
      });
    } else {
      var conteos = marcasConteoTitulos();
      cuerpo.innerHTML = visibles.map(function (marca) {
        return marcasFila(marca, conteos);
      }).join('');
    }

    var visiblesEl = marcasElemento('marcasVisibleCount');
    if (visiblesEl) {
      visiblesEl.textContent = Ludikard.format.numero(visibles.length);
    }
    var paginaEl = marcasElemento('marcasPagActual');
    if (paginaEl) {
      paginaEl.textContent = String(marcasEstado.paginacion.pagina);
    }
    var anterior = marcasElemento('marcasPagAnterior');
    var siguiente = marcasElemento('marcasPagSiguiente');
    if (anterior) { anterior.disabled = !marcasEstado.paginacion.hayAnterior; }
    if (siguiente) { siguiente.disabled = !marcasEstado.paginacion.haySiguiente; }

    marcasPintarKpis(filas, productos);
    return visibles;
  }).catch(function (error) {
    Ludikard.ui.error(cuerpo, {
      mensaje: marcasMensaje(error, 'No se pudieron cargar las marcas'),
      reintentar: function () { marcasCargar(true); }
    });
    return [];
  });
}

/* ------------------------------------------------------------------ */
/* Drawer                                                              */
/* ------------------------------------------------------------------ */

/**
 * Abre el drawer de marcas.
 * @param {string} modo `new` para el alta, `edit` para editar.
 * @param {number|string} [id] id real de la marca (modo `edit`).
 */
function openDrawer(modo, id) {
  var overlay = marcasElemento('drawerOverlay');
  var contenido = marcasElemento('drawerContent');
  var titulo = marcasElemento('drawerTitle');
  if (!overlay || !contenido) {
    return;
  }

  overlay.classList.remove('opacity-0', 'pointer-events-none');
  overlay.classList.add('opacity-100');
  contenido.classList.remove('translate-x-full');

  var aviso = marcasElemento('drawerTitlesCountNotice');
  var cuenta = marcasElemento('linkedTitlesCount');
  marcasEstado.editandoId = null;
  Ludikard.ui.limpiarErroresValidacion({
    name: '#brandName',
    slug: '#brandSlug'
  });

  if (modo === 'edit' && id !== undefined && id !== null) {
    var marca = marcasEstado.marcas.find(function (item) {
      return Number(item.id) === Number(id);
    });
    if (!marca) {
      return;
    }
    marcasEstado.editandoId = marca.id;
    if (titulo) { titulo.textContent = 'Editar Marca: ' + marca.name; }
    marcasAsignar('brandName', marca.name);
    marcasAsignar('brandSlug', marca.slug);
    marcasAsignar('brandWeb', marca.web_url || '');
    marcasAsignar('brandLogo', marca.logo_url || '');
    marcasAsignar('brandContact', marca.description || '');
    if (aviso) { aviso.classList.remove('hidden'); }
    if (cuenta) {
      cuenta.textContent = Ludikard.format.numero(marcasConteoTitulos()[marca.id] || 0) + ' títulos';
    }
    return;
  }

  if (titulo) { titulo.textContent = 'Registrar Nueva Marca / Editorial'; }
  marcasAsignar('brandName', '');
  marcasAsignar('brandSlug', '');
  marcasAsignar('brandWeb', '');
  marcasAsignar('brandLogo', '');
  marcasAsignar('brandContact', '');
  if (aviso) { aviso.classList.add('hidden'); }
}

/** Escribe un valor en un input del drawer. */
function marcasAsignar(id, valor) {
  var campo = marcasElemento(id);
  if (campo) {
    campo.value = valor === null || valor === undefined ? '' : valor;
  }
}

/** Cierra el drawer. */
function closeDrawer(evento, forzar) {
  if (!forzar && evento && evento.target && evento.target.id !== 'drawerOverlay') {
    return;
  }
  var overlay = marcasElemento('drawerOverlay');
  var contenido = marcasElemento('drawerContent');
  if (contenido) { contenido.classList.add('translate-x-full'); }
  if (overlay) {
    overlay.classList.remove('opacity-100');
    overlay.classList.add('opacity-0', 'pointer-events-none');
  }
  marcasEstado.editandoId = null;
}

/* ------------------------------------------------------------------ */
/* Acciones                                                            */
/* ------------------------------------------------------------------ */

/** Guarda la marca (alta o edición). */
function handleSaveBrand(evento) {
  if (evento) {
    evento.preventDefault();
  }
  var campos = {
    name: '#brandName',
    slug: '#brandSlug'
  };
  Ludikard.ui.limpiarErroresValidacion(campos);

  var nombre = marcasElemento('brandName');
  var slug = marcasElemento('brandSlug');
  var web = marcasElemento('brandWeb');
  var logo = marcasElemento('brandLogo');
  var descripcion = marcasElemento('brandContact');

  var cuerpo = {
    name: nombre ? nombre.value.trim() : '',
    slug: slug ? slug.value.trim() : '',
    web_url: web && web.value.trim() ? web.value.trim() : null,
    logo_url: logo && logo.value.trim() ? logo.value.trim() : null,
    description: descripcion && descripcion.value.trim() ? descripcion.value.trim() : null
  };

  var editando = marcasEstado.editandoId;
  var peticion = editando
    ? Ludikard.api.request('PUT', '/marcas/' + editando, {body: cuerpo})
    : Ludikard.api.request('POST', '/marcas', {body: cuerpo});

  peticion.then(function (marca) {
    closeDrawer(null, true);
    Ludikard.ui.exito(editando
      ? 'Marca «' + (marca.name || cuerpo.name) + '» actualizada.'
      : 'Marca «' + (marca.name || cuerpo.name) + '» creada.');
    return marcasCargar(true);
  }).catch(function (error) {
    if (error && error.status === 422) {
      Ludikard.ui.pintarErroresValidacion(error, campos);
    }
    Ludikard.ui.fallo(marcasMensaje(error, 'No se pudo guardar la marca'));
  });
}

/** Activa o desactiva una marca. */
function marcasCambiarEstado(id) {
  var marca = marcasEstado.marcas.find(function (item) {
    return Number(item.id) === Number(id);
  });
  if (!marca) {
    return;
  }
  var activar = marca.is_active === false;
  var accion = activar ? 'activar' : 'desactivar';
  if (!window.confirm('¿Desea ' + accion + ' la marca «' + (marca.name || '') + '»?')) {
    return;
  }
  Ludikard.api.request('PUT', '/marcas/' + marca.id + '/estado', {
    body: {is_active: activar}
  }).then(function () {
    Ludikard.ui.exito('Marca ' + (activar ? 'activada' : 'desactivada') + '.');
    return marcasCargar(true);
  }).catch(function (error) {
    Ludikard.ui.fallo(marcasMensaje(error, 'No se pudo cambiar el estado de la marca'));
  });
}

/** Abre el catálogo de productos filtrado por la marca. */
function marcasVerCatalogo(id) {
  window.location.href = 'productos.html?marca_id=' + encodeURIComponent(id);
}

/* ------------------------------------------------------------------ */
/* Arranque                                                            */
/* ------------------------------------------------------------------ */

document.addEventListener('DOMContentLoaded', function () {
  if (!Ludikard.auth.requerirAdmin()) {
    return;
  }

  marcasEstado.paginacion = Ludikard.paginacion.crear({
    clave: 'marcas',
    tamano: MARCAS_TAMANO
  });

  var busqueda = marcasElemento('searchInput');
  if (busqueda) {
    busqueda.addEventListener('input', function () {
      window.clearTimeout(marcasEstado.temporizador);
      marcasEstado.temporizador = window.setTimeout(function () {
        marcasEstado.busqueda = busqueda.value.trim();
        if (marcasEstado.paginacion) {
          marcasEstado.paginacion.reiniciar();
        }
        marcasCargar();
      }, 350);
    });
  }

  var estado = marcasElemento('statusFilter');
  if (estado) {
    estado.addEventListener('change', function () {
      marcasEstado.isActive = estado.value;
      if (marcasEstado.paginacion) {
        marcasEstado.paginacion.reiniciar();
      }
      marcasCargar();
    });
  }

  var cuerpo = marcasElemento('tableBody');
  if (cuerpo) {
    cuerpo.addEventListener('click', function (evento) {
      var boton = evento.target.closest ? evento.target.closest('[data-accion]') : null;
      if (!boton) {
        return;
      }
      var id = boton.getAttribute('data-id');
      var accion = boton.getAttribute('data-accion');
      if (accion === 'editar') {
        openDrawer('edit', id);
      } else if (accion === 'estado') {
        marcasCambiarEstado(id);
      } else if (accion === 'catalogo') {
        marcasVerCatalogo(id);
      }
    });
  }

  var anterior = marcasElemento('marcasPagAnterior');
  if (anterior) {
    anterior.addEventListener('click', function () {
      if (marcasEstado.paginacion.anterior()) {
        marcasCargar();
      }
    });
  }

  var siguiente = marcasElemento('marcasPagSiguiente');
  if (siguiente) {
    siguiente.addEventListener('click', function () {
      if (marcasEstado.paginacion.siguiente()) {
        marcasCargar();
      }
    });
  }

  marcasCargar(true);
});
