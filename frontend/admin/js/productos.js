/* =====================================================================
   Ludikard · Admin · Gestión de Productos y Catálogo Maestro (A2)
   ---------------------------------------------------------------------
   Pantalla conectada a la API real:

   | Acción              | Endpoint                                             |
   |---------------------|------------------------------------------------------|
   | Listar              | `GET /productos/admin/listar`                        |
   | Crear               | `POST /productos`                                    |
   | Editar              | `PUT /productos/{id}`                                |
   | Activar/desactivar  | `PUT /productos/{id}/estado`                         |
   | Asignar categoría   | `POST /productos/{id}/categorias/{categoria_id}`     |
   | Quitar categoría    | `DELETE /productos/{id}/categorias/{categoria_id}`   |
   | Agregar imagen      | `POST /productos/{id}/imagenes`                      |
   | Existencias         | `GET /inventario/stock`                              |
   | Preventas           | `GET /preventas/productos/{id}` · `POST /preventas/{suscripcion_id}/notificar` |
   | Auditoría           | `GET /auditoria?entidad=products`                    |

   **Lo que el contrato no tiene.** `ProductoRespuesta` solo expone
   `gtin` (el único código de identidad), `price` (el precio regular: la
   base de datos no guarda impuestos), `discount` como fracción, `brand`,
   `category_ids[]`,
   `is_expansion`, `base_game_id`, `is_preorder`, `release_date`,
   `image_urls[]`, `is_active`, `stock_total`… La ficha lúdica
   (jugadores, duración, edad), el punto de reorden, el costo de
   adquisición y la exportación del catálogo **no existen**: se ocultaron
   en vez de inventar datos. El código de la columna de identidad es el
   **GTIN real**; cuando la pantalla muestra un código con formato se
   deriva del id real con `Ludikard.format.codigo()`.

   `ProductoActualizar` tiene `extra="forbid"` y **no** admite
   `category_ids` ni `image_urls`: las categorías se cambian con los
   endpoints dedicados y las imágenes con `POST /productos/{id}/imagenes`.

   Las preventas: `POST /preventas/{suscripcion_id}/notificar` **solo
   registra** que la preventa fue notificada (`estado = "notificado"`);
   la API **no** envía correos ni SMS. La pantalla lo dice de forma
   explícita para que nadie confíe en un envío que no ocurre.

   Los controles que el HTML invoca son globales porque el HTML los llama
   desde `onclick=`.
   ===================================================================== */

/* ------------------------------------------------------------------ */
/* Estado                                                              */
/* ------------------------------------------------------------------ */

/** Estado de la pantalla. */
var productosEstado = {
  paginacion: null,
  busqueda: '',
  marcaId: '',
  categoriaId: '',
  isActive: '',
  situacion: '',
  orden: 'nombre_asc',
  productos: [],
  catalogo: [],
  categorias: [],
  marcas: [],
  stock: {},
  bajoMinimo: [],
  editandoId: null,
  preventasProductoId: null,
  temporizador: null
};

/** Filas por página del listado de productos. */
var PRODUCTOS_TAMANO = 50;

/* ------------------------------------------------------------------ */
/* Utilidades                                                          */
/* ------------------------------------------------------------------ */

function productosElemento(id) {
  return document.getElementById(id);
}

/** Mensaje legible de un `ApiError`. */
function productosMensaje(error, porDefecto) {
  if (error && error.mensaje) {
    return error.mensaje;
  }
  return porDefecto || 'No se pudo completar la operación.';
}

/** Mapa `product_id → producto` del catálogo completo (composición). */
function productosMapaCatalogo() {
  var mapa = {};
  (productosEstado.catalogo || []).forEach(function (producto) {
    mapa[producto.id] = producto;
  });
  return mapa;
}

/** Mapa `product_id → existencias` (composición con inventario). */
function productosMapaStock() {
  var mapa = {};
  Object.keys(productosEstado.stock || {}).forEach(function (id) {
    mapa[id] = productosEstado.stock[id];
  });
  return mapa;
}

/** Cantidad de expansiones que apuntan a un juego base. */
function productosExpansionesDe(baseId) {
  return (productosEstado.catalogo || []).filter(function (producto) {
    return producto.is_expansion === true && Number(producto.base_game_id) === Number(baseId);
  }).length;
}

/** Nombre del juego base (o `null` si no tiene). */
function productosNombreBase(producto) {
  if (!producto.base_game_id) {
    return null;
  }
  var base = productosMapaCatalogo()[producto.base_game_id];
  return base ? base.name : ('Producto ' + producto.base_game_id);
}

/* ------------------------------------------------------------------ */
/* Datos                                                               */
/* ------------------------------------------------------------------ */

/** Carga el catálogo completo (para componer bases, expansiones y KPIs). */
function productosCargarCatalogo() {
  return Ludikard.api.request('GET', '/productos/admin/listar', {
    query: {offset: 0, limit: 200}
  }).then(function (productos) {
    productosEstado.catalogo = Array.isArray(productos) ? productos : [];
    return productosEstado.catalogo;
  }).catch(function () {
    productosEstado.catalogo = [];
    return [];
  });
}

/** Carga las marcas (filtro y formulario). */
function productosCargarMarcas() {
  return Ludikard.api.request('GET', '/marcas', {query: {limit: 100}}).then(function (marcas) {
    productosEstado.marcas = Array.isArray(marcas) ? marcas : [];
    productosPintarSelectMarcas();
    return productosEstado.marcas;
  }).catch(function () {
    productosEstado.marcas = [];
    return [];
  });
}

/** Carga las categorías (filtro y formulario). */
function productosCargarCategorias() {
  return Ludikard.api.request('GET', '/categorias', {query: {limit: 100}}).then(function (categorias) {
    productosEstado.categorias = Array.isArray(categorias) ? categorias : [];
    productosPintarSelectCategorias();
    return productosEstado.categorias;
  }).catch(function () {
    productosEstado.categorias = [];
    return [];
  });
}

/** Carga las existencias (por bodega) y los productos bajo mínimo. */
function productosCargarInventario() {
  return Promise.all([
    Ludikard.api.request('GET', '/inventario/stock', {query: {offset: 0, limit: 100}}),
    Ludikard.api.request('GET', '/inventario/bajo-minimo')
  ]).then(function (resultados) {
    var mapa = {};
    (Array.isArray(resultados[0]) ? resultados[0] : []).forEach(function (fila) {
      if (!mapa[fila.product_id]) {
        mapa[fila.product_id] = [];
      }
      mapa[fila.product_id].push(fila);
    });
    productosEstado.stock = mapa;
    productosEstado.bajoMinimo = Array.isArray(resultados[1]) ? resultados[1] : [];
    return productosEstado.stock;
  }).catch(function () {
    productosEstado.stock = {};
    productosEstado.bajoMinimo = [];
    return {};
  });
}

/* ------------------------------------------------------------------ */
/* Selects                                                             */
/* ------------------------------------------------------------------ */

/** Llena el select de marcas (filtro y formulario). */
function productosPintarSelectMarcas() {
  var filtro = productosElemento('productosMarca');
  if (filtro && !filtro.dataset.cargado) {
    var opciones = ['<option value="">Editorial: Todas</option>'].concat(
      productosEstado.marcas.map(function (marca) {
        return '<option value="' + Ludikard.ui.escapar(marca.id) + '">' + Ludikard.ui.escapar(marca.name) + '</option>';
      })
    );
    filtro.innerHTML = opciones.join('');
    filtro.dataset.cargado = '1';
  }

  var formulario = productosElemento('prodMarca');
  if (formulario && !formulario.dataset.cargado) {
    var opcionesFormulario = (productosEstado.marcas || []).map(function (marca) {
      return '<option value="' + Ludikard.ui.escapar(marca.id) + '">' + Ludikard.ui.escapar(marca.name) + '</option>';
    });
    formulario.innerHTML = opcionesFormulario.join('') || '<option value="">Sin marcas</option>';
    formulario.dataset.cargado = '1';
  }
}

/** Llena el select de categorías (filtro, formulario y vínculo). */
function productosPintarSelectCategorias() {
  var filtro = productosElemento('productosCategoria');
  if (filtro && !filtro.dataset.cargado) {
    var opciones = ['<option value="">Categoría: Todas</option>'].concat(
      productosEstado.categorias.map(function (categoria) {
        return '<option value="' + Ludikard.ui.escapar(categoria.id) + '">' + Ludikard.ui.escapar(categoria.name) + '</option>';
      })
    );
    filtro.innerHTML = opciones.join('');
    filtro.dataset.cargado = '1';
  }

  var formulario = productosElemento('prodCategorias');
  if (formulario && !formulario.dataset.cargado) {
    var opcionesFormulario = (productosEstado.categorias || []).map(function (categoria) {
      return '<option value="' + Ludikard.ui.escapar(categoria.id) + '">' + Ludikard.ui.escapar(categoria.name) + '</option>';
    });
    formulario.innerHTML = opcionesFormulario.join('');
    formulario.dataset.cargado = '1';
  }

  var agregar = productosElemento('prodCategoriaAgregar');
  if (agregar && !agregar.dataset.cargado) {
    var opcionesAgregar = (productosEstado.categorias || []).map(function (categoria) {
      return '<option value="' + Ludikard.ui.escapar(categoria.id) + '">' + Ludikard.ui.escapar(categoria.name) + '</option>';
    });
    agregar.innerHTML = opcionesAgregar.join('');
    agregar.dataset.cargado = '1';
  }
}

/** Llena el select de juegos base (para vincular expansiones). */
function productosPintarSelectBases(forzar) {
  var formulario = productosElemento('prodJuegoBase');
  if (formulario && (forzar || !formulario.dataset.cargado)) {
    var opciones = ['<option value="">Sin juego base</option>'].concat(
      (productosEstado.catalogo || []).filter(function (producto) {
        return producto.is_expansion !== true;
      }).map(function (producto) {
        return '<option value="' + Ludikard.ui.escapar(producto.id) + '">' +
          Ludikard.ui.escapar(producto.name) + ' (ID ' + Ludikard.ui.escapar(producto.id) + ')</option>';
      })
    );
    formulario.innerHTML = opciones.join('');
    formulario.dataset.cargado = '1';
  }

  var panel = productosElemento('productoBaseSelect');
  if (panel && (forzar || !panel.dataset.cargado)) {
    var opcionesPanel = ['<option value="">Selecciona el juego base…</option>'].concat(
      (productosEstado.catalogo || []).filter(function (producto) {
        return producto.is_expansion !== true;
      }).map(function (producto) {
        return '<option value="' + Ludikard.ui.escapar(producto.id) + '">' +
          Ludikard.ui.escapar(producto.name) + ' (ID ' + Ludikard.ui.escapar(producto.id) + ')</option>';
      })
    );
    panel.innerHTML = opcionesPanel.join('');
    panel.dataset.cargado = '1';
  }

  var expansiones = productosElemento('productoExpansionSelect');
  if (expansiones && (forzar || !expansiones.dataset.cargado)) {
    var opcionesExpansiones = ['<option value="">Selecciona la expansión…</option>'].concat(
      (productosEstado.catalogo || []).filter(function (producto) {
        return producto.is_expansion === true;
      }).map(function (producto) {
        return '<option value="' + Ludikard.ui.escapar(producto.id) + '">' +
          Ludikard.ui.escapar(producto.name) + ' (ID ' + Ludikard.ui.escapar(producto.id) + ')</option>';
      })
    );
    expansiones.innerHTML = opcionesExpansiones.join('');
    expansiones.dataset.cargado = '1';
  }
}

/* ------------------------------------------------------------------ */
/* Pintado                                                             */
/* ------------------------------------------------------------------ */

/** Pinta una fila de la tabla. */
function productosFila(producto) {
  var escapar = Ludikard.ui.escapar;
  var formato = Ludikard.format;
  var precioFinal = Math.round((Number(producto.price) || 0) * (1 - (Number(producto.discount) || 0)));
  var descuento = formato.fraccionAPorcentaje(producto.discount);
  var tipo = producto.is_expansion ? 'Expansión' : 'Juego Base';
  var insigniaTipo = producto.is_expansion
    ? 'bg-secondary-fixed text-on-secondary-fixed-variant'
    : 'bg-primary-fixed text-on-primary-fixed';
  var nombreBase = productosNombreBase(producto);
  var expansiones = producto.is_expansion !== true ? productosExpansionesDe(producto.id) : 0;
  var existencias = producto.stock_total || 0;
  var bajoMinimo = (productosEstado.bajoMinimo || []).some(function (item) {
    return Number(item.product_id) === Number(producto.id);
  });

  var relacion = producto.is_expansion
    ? (nombreBase
      ? '<div class="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-primary-fixed/50 text-on-primary-fixed-variant font-code-sql text-[11px] font-semibold">' +
        '<span class="material-symbols-outlined text-[14px]">link</span>' + escapar('FK: ' + nombreBase) + '</div>'
      : '<div class="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-error-container text-error font-code-sql text-[11px] font-semibold">' +
        '<span class="material-symbols-outlined text-[14px]">warning</span>Sin juego base</div>')
    : (expansiones > 0
      ? '<div class="flex items-center gap-1.5"><span class="material-symbols-outlined text-[16px] text-primary">account_tree</span>' +
        '<span class="px-2 py-0.5 rounded-full bg-primary/10 text-primary font-code-sql text-[11px] font-bold">' + escapar(expansiones) + (expansiones === 1 ? ' Expansión' : ' Expansiones') + '</span></div>'
      : '<span class="font-code-sql text-[11px] text-outline-variant">Sin expansiones</span>');

  var estadoStock = existencias <= 0
    ? '<span class="inline-flex items-center gap-1.5 px-2 py-1 rounded-full bg-error-container text-error font-code-sql text-[11px] font-bold">' +
      '<span class="w-2 h-2 rounded-full bg-error"></span>' + escapar(Ludikard.format.numero(existencias)) + ' un. (Agotado)</span>'
    : (bajoMinimo
      ? '<span class="inline-flex items-center gap-1.5 px-2 py-1 rounded-full bg-secondary-fixed/40 text-secondary font-code-sql text-[11px] font-bold">' +
        '<span class="w-2 h-2 rounded-full bg-secondary"></span>' + escapar(Ludikard.format.numero(existencias)) + ' un. (Bajo mínimo)</span>'
      : '<span class="inline-flex items-center gap-1.5 px-2 py-1 rounded-full bg-tertiary-container/15 text-tertiary font-code-sql text-[11px] font-bold">' +
        '<span class="w-2 h-2 rounded-full bg-tertiary"></span>' + escapar(Ludikard.format.numero(existencias)) + ' un. (Stock OK)</span>');

  var estado = producto.is_active === false
    ? '<span class="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-surface-container text-on-surface-variant">Inactivo</span>'
    : '<span class="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-tertiary-fixed text-on-tertiary-fixed-variant">Activo</span>';

  var preventa = producto.is_preorder
    ? '<span class="px-1.5 py-0.2 rounded text-[10px] font-bold bg-primary-container text-on-primary-container uppercase tracking-wide">Preventa</span>'
    : '';

  var botonEstado = producto.is_active === false
    ? '<button class="w-8 h-8 rounded-lg text-on-surface-variant hover:text-tertiary hover:bg-tertiary-container/30 flex items-center justify-center transition-colors" data-accion="estado" data-id="' + escapar(producto.id) + '" title="Reactivar producto" type="button">' +
      '<span class="material-symbols-outlined text-[18px]">power_settings_new</span></button>'
    : '<button class="w-8 h-8 rounded-lg text-on-surface-variant hover:text-error hover:bg-error-container/30 flex items-center justify-center transition-colors" data-accion="estado" data-id="' + escapar(producto.id) + '" title="Desactivar producto" type="button">' +
      '<span class="material-symbols-outlined text-[18px]">delete</span></button>';

  return '<tr class="hover:bg-surface-container-low/60 transition-colors" data-id="' + escapar(producto.id) + '">' +
    '<td class="py-3.5 px-4 font-code-sql text-code-sql">' +
      '<div class="font-bold text-primary">' + escapar(producto.gtin) + '</div>' +
      '<div class="text-[10px] text-outline">' + escapar(formato.codigo(producto.id)) + '</div>' +
    '</td>' +
    '<td class="py-3.5 px-4">' +
      '<div class="flex items-center gap-3">' +
        '<div class="min-w-0">' +
          '<div class="font-title-sm text-title-sm font-bold truncate text-on-surface flex items-center gap-1.5">' +
            escapar(producto.name) + preventa +
            '<span class="px-1.5 py-0.2 rounded text-[10px] font-bold uppercase tracking-wide ' + insigniaTipo + '">' + tipo + '</span>' +
          '</div>' +
          '<div class="text-[12px] text-on-surface-variant flex items-center gap-1">' +
            '<span>' + escapar(producto.brand_name || ('Marca ' + producto.brand)) + '</span>' +
            '<span>•</span>' +
            '<span class="font-code-sql text-[11px]">ID ' + escapar(producto.id) + '</span>' +
          '</div>' +
        '</div>' +
      '</div>' +
    '</td>' +
    '<td class="py-3.5 px-4">' + relacion + '</td>' +
    '<td class="py-3.5 px-4 text-right">' +
      '<div class="font-price-sm text-price-sm text-on-surface">' + escapar(formato.dinero(precioFinal)) + '</div>' +
      (descuento
        ? '<div class="text-[10px] font-code-sql text-on-surface-variant">Precio regular ' + escapar(formato.dinero(producto.price)) + ' · −' + escapar(formato.porcentaje(descuento)) + '</div>'
        : '<div class="text-[10px] font-code-sql text-on-surface-variant">Precio regular ' + escapar(formato.dinero(producto.price)) + '</div>') +
    '</td>' +
    '<td class="py-3.5 px-4 text-center">' + estadoStock + '</td>' +
    '<td class="py-3.5 px-4 text-center">' + estado + '</td>' +
    '<td class="py-3.5 px-4 text-right">' +
      '<div class="flex items-center justify-end gap-1">' +
        '<button class="w-8 h-8 rounded-lg text-on-surface-variant hover:text-primary hover:bg-surface-container flex items-center justify-center transition-colors" data-accion="editar" data-id="' + escapar(producto.id) + '" title="Editar producto" type="button">' +
          '<span class="material-symbols-outlined text-[18px]">edit</span></button>' +
        '<button class="w-8 h-8 rounded-lg text-on-surface-variant hover:text-primary hover:bg-surface-container flex items-center justify-center transition-colors" data-accion="jerarquia" data-id="' + escapar(producto.id) + '" title="Gestionar juego base" type="button">' +
          '<span class="material-symbols-outlined text-[18px]">hub</span></button>' +
        '<button class="w-8 h-8 rounded-lg text-on-surface-variant hover:text-primary hover:bg-surface-container flex items-center justify-center transition-colors" data-accion="preventas" data-id="' + escapar(producto.id) + '" title="Preventas del producto" type="button">' +
          '<span class="material-symbols-outlined text-[18px]">campaign</span></button>' +
        botonEstado +
      '</div>' +
    '</td>' +
  '</tr>';
}

/** Pinta los KPIs de la pantalla. */
function productosPintarKpis(catalogo) {
  var total = catalogo.length;
  var expansiones = catalogo.filter(function (producto) {
    return producto.is_expansion === true;
  }).length;
  var base = total - expansiones;
  var promedio = total
    ? Math.round(catalogo.reduce(function (suma, producto) {
      return suma + (Number(producto.price) || 0);
    }, 0) / total)
    : 0;
  var huerfanos = catalogo.filter(function (producto) {
    return producto.is_expansion === true && !producto.base_game_id;
  }).length;
  var activos = catalogo.filter(function (producto) {
    return producto.is_active !== false;
  }).length;

  var totalEl = productosElemento('kpi-productos-total');
  var baseEl = productosElemento('kpi-productos-base');
  var expansionesEl = productosElemento('kpi-productos-expansiones');
  var promedioEl = productosElemento('kpi-productos-precio-promedio');
  var huerfanosEl = productosElemento('kpi-productos-huerfanos');
  var activosEl = productosElemento('kpi-productos-activos');
  var inactivosEl = productosElemento('kpi-productos-inactivos');

  if (totalEl) { totalEl.textContent = Ludikard.format.numero(total); }
  if (baseEl) { baseEl.textContent = Ludikard.format.numero(base); }
  if (expansionesEl) { expansionesEl.textContent = Ludikard.format.numero(expansiones); }
  if (promedioEl) { promedioEl.textContent = Ludikard.format.dinero(promedio); }
  if (huerfanosEl) { huerfanosEl.textContent = Ludikard.format.numero(huerfanos); }
  if (activosEl) { activosEl.textContent = Ludikard.format.numero(activos); }
  if (inactivosEl) { inactivosEl.textContent = Ludikard.format.numero(total - activos); }
}

/** Pinta los pills de filtros activos. */
function productosPintarFiltrosActivos() {
  var contenedor = productosElemento('productosFiltrosActivos');
  if (!contenedor) {
    return;
  }
  var pills = [];
  if (productosEstado.busqueda) {
    pills.push('Búsqueda: ' + productosEstado.busqueda);
  }
  if (productosEstado.marcaId) {
    var marca = productosEstado.marcas.find(function (item) {
      return Number(item.id) === Number(productosEstado.marcaId);
    });
    pills.push('Editorial: ' + (marca ? marca.name : productosEstado.marcaId));
  }
  if (productosEstado.categoriaId) {
    var categoria = productosEstado.categorias.find(function (item) {
      return Number(item.id) === Number(productosEstado.categoriaId);
    });
    pills.push('Categoría: ' + (categoria ? categoria.name : productosEstado.categoriaId));
  }
  if (productosEstado.isActive === 'true') { pills.push('Estado: Activos'); }
  if (productosEstado.isActive === 'false') { pills.push('Estado: Inactivos'); }
  if (productosEstado.situacion === 'critico') { pills.push('Stock: Bajo mínimo'); }
  if (productosEstado.situacion === 'agotado') { pills.push('Stock: Agotados'); }

  if (!pills.length) {
    contenedor.innerHTML = '<span class="font-code-sql text-[11px] text-outline">Sin filtros aplicados</span>';
    return;
  }
  contenedor.innerHTML = pills.map(function (pildora) {
    return '<span class="px-2 py-0.5 rounded-full bg-surface-container font-code-sql text-[11px] text-on-surface flex items-center gap-1">' +
      Ludikard.ui.escapar(pildora) +
      '<button class="hover:text-error" data-accion="quitar-filtro" type="button"><span class="material-symbols-outlined text-[14px]">close</span></button></span>';
  }).join('');
}

/* ------------------------------------------------------------------ */
/* Carga principal                                                     */
/* ------------------------------------------------------------------ */

/** Carga el listado de productos y los datos de apoyo. */
function productosCargar(recargarAuxiliares) {
  var cuerpo = productosElemento('productosTableBody');
  if (!cuerpo) {
    return Promise.resolve();
  }

  if (!productosEstado.paginacion) {
    productosEstado.paginacion = Ludikard.paginacion.crear({
      clave: 'default',
      tamano: PRODUCTOS_TAMANO
    });
  }

  Ludikard.ui.cargando(cuerpo, {mensaje: 'Cargando catálogo…'});

  var auxiliares = recargarAuxiliares
    ? Promise.all([
      productosCargarCatalogo(),
      productosCargarMarcas(),
      productosCargarCategorias(),
      productosCargarInventario()
    ])
    : Promise.resolve([]);

  var consulta = {
    query: Object.assign({}, productosEstado.paginacion.query(), {
      busqueda: productosEstado.busqueda || undefined,
      marca_id: productosEstado.marcaId || undefined,
      categoria_id: productosEstado.categoriaId || undefined,
      is_active: productosEstado.isActive || undefined,
      orden: productosEstado.orden || undefined
    })
  };

  return Promise.all([
    Ludikard.api.request('GET', '/productos/admin/listar', consulta),
    auxiliares
  ]).then(function (resultados) {
    var filas = Array.isArray(resultados[0]) ? resultados[0] : [];
    var visibles = productosEstado.paginacion.aplicar(filas);
    productosEstado.productos = filas;

    // El filtro de stock no es un parámetro de la API: se compone en el
    // cliente con `GET /inventario/bajo-minimo` y `stock_total`.
    if (productosEstado.situacion === 'agotado') {
      visibles = visibles.filter(function (producto) {
        return !producto.stock_total;
      });
    } else if (productosEstado.situacion === 'critico') {
      var ids = (productosEstado.bajoMinimo || []).map(function (item) {
        return Number(item.product_id);
      });
      visibles = visibles.filter(function (producto) {
        return ids.indexOf(Number(producto.id)) !== -1;
      });
    }

    if (!visibles.length) {
      Ludikard.ui.vacio(cuerpo, {
        mensaje: 'No hay productos que coincidan con el filtro',
        detalle: 'Ajusta la búsqueda, la editorial, la categoría o el estado.'
      });
    } else {
      cuerpo.innerHTML = visibles.map(function (producto) {
        return productosFila(producto);
      }).join('');
    }

    var conteo = productosElemento('productosConteo');
    if (conteo) {
      var desde = productosEstado.paginacion.pagina === 1
        ? 1
        : (productosEstado.paginacion.pagina - 1) * productosEstado.paginacion.tamano + 1;
      var hasta = desde + visibles.length - 1;
      conteo.textContent = visibles.length
        ? ('Mostrando ' + desde + '-' + hasta + ' (' + visibles.length + ' en esta página)')
        : 'Sin resultados';
    }
    var paginaEl = productosElemento('productosPagActual');
    if (paginaEl) {
      paginaEl.textContent = String(productosEstado.paginacion.pagina);
    }
    var anterior = productosElemento('productosPagAnterior');
    var siguiente = productosElemento('productosPagSiguiente');
    if (anterior) { anterior.disabled = !productosEstado.paginacion.hayAnterior; }
    if (siguiente) { siguiente.disabled = !productosEstado.paginacion.haySiguiente; }

    productosPintarSelectBases(true);
    productosPintarKpis(productosEstado.catalogo);
    productosPintarFiltrosActivos();
    productosPintarHuerfanos();
    return visibles;
  }).catch(function (error) {
    Ludikard.ui.error(cuerpo, {
      mensaje: productosMensaje(error, 'No se pudo cargar el catálogo'),
      reintentar: function () { productosCargar(true); }
    });
    return [];
  });
}

/** Pinta la lista de expansiones sin juego base. */
function productosPintarHuerfanos() {
  var contenedor = productosElemento('productosHuerfanosLista');
  if (!contenedor) {
    return;
  }
  var huerfanos = (productosEstado.catalogo || []).filter(function (producto) {
    return producto.is_expansion === true && !producto.base_game_id;
  });
  if (!huerfanos.length) {
    contenedor.innerHTML = '<p class="font-body-sm text-body-sm text-on-surface-variant">No hay expansiones sin juego base.</p>';
    return;
  }
  contenedor.innerHTML = huerfanos.map(function (producto) {
    return '<div class="flex items-center justify-between gap-2 py-1">' +
      '<span class="font-code-sql text-[11px] text-on-surface truncate">' + Ludikard.ui.escapar(producto.name) + '</span>' +
      '<button class="px-2 py-0.5 rounded bg-primary-container text-on-primary-container font-code-sql text-[10px] font-bold" data-accion="corregir" data-id="' + Ludikard.ui.escapar(producto.id) + '" type="button">Vincular ahora</button>' +
    '</div>';
  }).join('');
}

/* ------------------------------------------------------------------ */
/* Modal de producto                                                   */
/* ------------------------------------------------------------------ */

/** Abre el modal de alta o edición. */
function abrirModalProducto(id) {
  var modal = productosElemento('modalNewProduct');
  if (!modal) {
    return;
  }
  var titulo = productosElemento('productoModalTitulo');
  var subtitulo = productosElemento('productoModalSubtitulo');
  var formulario = productosElemento('productoForm');
  if (formulario) {
    formulario.reset();
  }
  Ludikard.ui.limpiarErroresValidacion({
    gtin: '#prodGtin',
    name: '#prodNombre',
    price: '#prodPrecio',
    brand: '#prodMarca'
  });

  productosEstado.editandoId = null;
  var bloqueCategorias = productosElemento('productoCategoriasAlta');
  var bloqueCategoriasActual = productosElemento('productoCategoriasActual');
  var bloqueImagenesAlta = productosElemento('productoImagenesAlta');
  var bloqueImagenesActual = productosElemento('productoImagenesActual');
  var seccionBase = productosElemento('productoSeccionBase');

  if (id === undefined || id === null) {
    if (titulo) { titulo.textContent = 'Nuevo Producto'; }
    if (subtitulo) { subtitulo.textContent = 'POST /productos · Categorías e imágenes se envían en el alta'; }
    if (bloqueCategorias) { bloqueCategorias.classList.remove('hidden'); }
    if (bloqueCategoriasActual) { bloqueCategoriasActual.classList.add('hidden'); }
    if (bloqueImagenesAlta) { bloqueImagenesAlta.classList.remove('hidden'); }
    if (bloqueImagenesActual) { bloqueImagenesActual.classList.add('hidden'); }
    if (seccionBase) { seccionBase.classList.remove('hidden'); }
    modal.classList.remove('hidden');
    return;
  }

  var producto = productosEstado.catalogo.find(function (item) {
    return Number(item.id) === Number(id);
  }) || productosEstado.productos.find(function (item) {
    return Number(item.id) === Number(id);
  });
  if (!producto) {
    return;
  }
  productosEstado.editandoId = producto.id;

  if (titulo) { titulo.textContent = 'Editar Producto: ' + producto.name; }
  if (subtitulo) { subtitulo.textContent = 'PUT /productos/' + producto.id + ' · Las categorías y las imágenes se editan aparte'; }

  productosAsignar('prodNombre', producto.name);
  productosAsignar('prodGtin', producto.gtin);
  productosAsignar('prodPrecio', producto.price);
  productosAsignar('prodDescuento', Ludikard.format.fraccionAPorcentaje(producto.discount) || 0);
  productosAsignar('prodDescripcion', producto.description || '');
  productosAsignar('prodMarca', producto.brand);
  productosAsignar('prodJuegoBase', producto.base_game_id || '');
  productosAsignar('prodFechaLanzamiento', producto.release_date ? String(producto.release_date).slice(0, 10) : '');

  var expansion = productosElemento('prodEsExpansion');
  if (expansion) { expansion.checked = producto.is_expansion === true; }
  var preventa = productosElemento('prodEsPreventa');
  if (preventa) { preventa.checked = producto.is_preorder === true; }

  if (bloqueCategorias) { bloqueCategorias.classList.add('hidden'); }
  if (bloqueCategoriasActual) { bloqueCategoriasActual.classList.remove('hidden'); }
  if (bloqueImagenesAlta) { bloqueImagenesAlta.classList.add('hidden'); }
  if (bloqueImagenesActual) { bloqueImagenesActual.classList.remove('hidden'); }
  if (seccionBase) { seccionBase.classList.remove('hidden'); }

  productosPintarCategoriasActuales(producto);
  productosPintarCategoriasParaAgregar(producto);
  productosPintarImagenesActuales(producto);

  modal.classList.remove('hidden');
}

/** Escribe un valor en un campo del modal. */
function productosAsignar(id, valor) {
  var campo = productosElemento(id);
  if (campo) {
    campo.value = valor === null || valor === undefined ? '' : valor;
  }
}

/** Pinta las categorías actuales del producto en edición. */
function productosPintarCategoriasActuales(producto) {
  var contenedor = productosElemento('productoCategoriasChips');
  if (!contenedor) {
    return;
  }
  var nombres = producto.category_names || [];
  var ids = producto.category_ids || [];
  if (!ids.length) {
    contenedor.innerHTML = '<p class="font-body-sm text-body-sm text-on-surface-variant">Este producto no tiene categorías asignadas.</p>';
    return;
  }
  contenedor.innerHTML = ids.map(function (id, indice) {
    return '<span class="px-2 py-1 rounded-full bg-surface-container font-code-sql text-[11px] flex items-center gap-1">' +
      Ludikard.ui.escapar(nombres[indice] || ('ID ' + id)) +
      '<button class="text-error hover:text-error/70" data-accion="quitar-categoria" data-categoria="' + Ludikard.ui.escapar(id) + '" title="Quitar categoría" type="button">' +
      '<span class="material-symbols-outlined text-[14px]">close</span></button></span>';
  }).join('');
}

/** Pinta las imágenes actuales del producto en edición. */
function productosPintarImagenesActuales(producto) {
  var contenedor = productosElemento('productoImagenesLista');
  if (!contenedor) {
    return;
  }
  var urls = producto.image_urls || [];
  if (!urls.length) {
    contenedor.innerHTML = '<p class="font-body-sm text-body-sm text-on-surface-variant">Este producto no tiene imágenes registradas.</p>';
    return;
  }
  contenedor.innerHTML = urls.map(function (url, indice) {
    return '<li class="font-code-sql text-[11px] text-on-surface-variant truncate">' +
      Ludikard.ui.escapar(url) + '</li>';
  }).join('');
}

/** Guarda el producto (alta o edición). */
function guardarProducto(evento) {
  if (evento) {
    evento.preventDefault();
  }
  var campos = {
    gtin: '#prodGtin',
    name: '#prodNombre',
    price: '#prodPrecio',
    brand: '#prodMarca'
  };
  Ludikard.ui.limpiarErroresValidacion(campos);

  var nombre = productosElemento('prodNombre');
  var gtin = productosElemento('prodGtin');
  var precio = productosElemento('prodPrecio');
  var descuento = productosElemento('prodDescuento');
  var descripcion = productosElemento('prodDescripcion');
  var marca = productosElemento('prodMarca');
  var categorias = productosElemento('prodCategorias');
  var expansion = productosElemento('prodEsExpansion');
  var base = productosElemento('prodJuegoBase');
  var preventa = productosElemento('prodEsPreventa');
  var lanzamiento = productosElemento('prodFechaLanzamiento');
  var imagenes = productosElemento('prodImagenes');

  var cuerpo = {
    name: nombre ? nombre.value.trim() : '',
    gtin: gtin ? gtin.value.trim() : '',
    price: Number(precio ? precio.value : 0),
    brand: Number(marca ? marca.value : 0),
    discount: Ludikard.format.porcentajeAFraccion(descuento ? descuento.value : 0) || '0',
    description: descripcion && descripcion.value.trim() ? descripcion.value.trim() : null,
    is_expansion: Boolean(expansion && expansion.checked),
    base_game_id: base && base.value ? Number(base.value) : null,
    is_preorder: Boolean(preventa && preventa.checked),
    release_date: lanzamiento && lanzamiento.value ? lanzamiento.value : null
  };

  var editando = productosEstado.editandoId;
  var peticion;
  if (editando) {
    // `ProductoActualizar` no admite `category_ids` ni `image_urls`.
    peticion = Ludikard.api.request('PUT', '/productos/' + editando, {body: cuerpo});
  } else {
    cuerpo.category_ids = categorias
      ? Array.prototype.slice.call(categorias.selectedOptions || []).map(function (opcion) {
        return Number(opcion.value);
      })
      : [];
    cuerpo.image_urls = imagenes && imagenes.value.trim()
      ? imagenes.value.split('\n').map(function (linea) { return linea.trim(); }).filter(Boolean)
      : [];
    peticion = Ludikard.api.request('POST', '/productos', {body: cuerpo});
  }

  peticion.then(function (producto) {
    var modal = productosElemento('modalNewProduct');
    if (modal) { modal.classList.add('hidden'); }
    Ludikard.ui.exito(editando
      ? 'Producto «' + (producto.name || cuerpo.name) + '» actualizado.'
      : 'Producto «' + (producto.name || cuerpo.name) + '» creado.');
    return productosCargar(true);
  }).catch(function (error) {
    if (error && error.status === 422) {
      Ludikard.ui.pintarErroresValidacion(error, campos);
    }
    Ludikard.ui.fallo(productosMensaje(error, 'No se pudo guardar el producto'));
  });
}

/** Activa o desactiva un producto. */
function productosCambiarEstado(id) {
  var producto = productosEstado.productos.find(function (item) {
    return Number(item.id) === Number(id);
  }) || productosEstado.catalogo.find(function (item) {
    return Number(item.id) === Number(id);
  });
  if (!producto) {
    return;
  }
  var activar = producto.is_active === false;
  var accion = activar ? 'reactivar' : 'desactivar';
  if (!window.confirm('¿Desea ' + accion + ' el producto «' + (producto.name || '') + '»?')) {
    return;
  }
  Ludikard.api.request('PUT', '/productos/' + producto.id + '/estado', {
    body: {is_active: activar}
  }).then(function () {
    Ludikard.ui.exito('Producto ' + (activar ? 'reactivado' : 'desactivado') + '.');
    return productosCargar(true);
  }).catch(function (error) {
    Ludikard.ui.fallo(productosMensaje(error, 'No se pudo cambiar el estado del producto'));
  });
}

/** Llena el select de categorías para agregar, quitando las ya asignadas. */
function productosPintarCategoriasParaAgregar(producto) {
  var select = productosElemento('prodCategoriaAgregar');
  if (!select) {
    return;
  }
  var asignadas = (producto && producto.category_ids) || [];
  var opciones = (productosEstado.categorias || []).filter(function (categoria) {
    return asignadas.indexOf(Number(categoria.id)) === -1;
  }).map(function (categoria) {
    return '<option value="' + Ludikard.ui.escapar(categoria.id) + '">' +
      Ludikard.ui.escapar(categoria.name) + '</option>';
  });
  select.innerHTML = opciones.join('') || '<option value="">Sin categorías disponibles</option>';
  select.dataset.cargado = '1';
}

/** Vuelve a pintar las categorías y las imágenes del producto en edición. */
function productosRefrescarModal(productoId) {
  var producto = productosEstado.catalogo.find(function (item) {
    return Number(item.id) === Number(productoId);
  }) || productosEstado.productos.find(function (item) {
    return Number(item.id) === Number(productoId);
  });
  if (!producto) {
    return;
  }
  productosPintarCategoriasActuales(producto);
  productosPintarCategoriasParaAgregar(producto);
  productosPintarImagenesActuales(producto);
}

/** Agrega una categoría al producto en edición. */
function productosAgregarCategoria() {
  var id = productosEstado.editandoId;
  var select = productosElemento('prodCategoriaAgregar');
  if (!id || !select || !select.value) {
    Ludikard.ui.fallo('Elige la categoría que quieres asignar.');
    return;
  }
  var categoriaId = Number(select.value);
  Ludikard.api.request('POST', '/productos/' + id + '/categorias/' + categoriaId).then(function () {
    Ludikard.ui.exito('Categoría asignada.');
    return productosCargar(true).then(function () {
      productosRefrescarModal(id);
    });
  }).catch(function (error) {
    Ludikard.ui.fallo(productosMensaje(error, 'No se pudo asignar la categoría'));
  });
}

/** Quita una categoría del producto en edición. */
function productosQuitarCategoria(categoriaId) {
  var id = productosEstado.editandoId;
  if (!id) {
    return;
  }
  if (!window.confirm('¿Desea quitar esta categoría del producto?')) {
    return;
  }
  Ludikard.api.request('DELETE', '/productos/' + id + '/categorias/' + categoriaId).then(function () {
    Ludikard.ui.exito('Categoría quitada.');
    return productosCargar(true).then(function () {
      productosRefrescarModal(id);
    });
  }).catch(function (error) {
    Ludikard.ui.fallo(productosMensaje(error, 'No se pudo quitar la categoría'));
  });
}

/** Agrega una imagen al producto en edición. */
function productosAgregarImagen() {
  var id = productosEstado.editandoId;
  var url = productosElemento('prodImagenUrl');
  var numero = productosElemento('prodImagenNumero');
  if (!id || !url || !url.value.trim()) {
    Ludikard.ui.fallo('Escribe la URL de la imagen.');
    return;
  }
  var cuerpo = {
    image_url: url.value.trim(),
    number_image: Number(numero && numero.value ? numero.value : 1)
  };
  Ludikard.api.request('POST', '/productos/' + id + '/imagenes', {body: cuerpo}).then(function () {
    Ludikard.ui.exito('Imagen agregada.');
    url.value = '';
    return productosCargar(true).then(function () {
      productosRefrescarModal(id);
    });
  }).catch(function (error) {
    Ludikard.ui.fallo(productosMensaje(error, 'No se pudo agregar la imagen'));
  });
}

/* ------------------------------------------------------------------ */
/* Jerarquía (juego base)                                              */
/* ------------------------------------------------------------------ */

/** Vincula una expansión a un juego base. */
function productosVincularBase() {
  var expansion = productosElemento('productoExpansionSelect');
  var base = productosElemento('productoBaseSelect');
  if (!expansion || !base || !expansion.value || !base.value) {
    Ludikard.ui.fallo('Elige la expansión y el juego base.');
    return;
  }
  Ludikard.api.request('PUT', '/productos/' + expansion.value, {
    body: {base_game_id: Number(base.value)}
  }).then(function () {
    Ludikard.ui.exito('Juego base vinculado.');
    return productosCargar(true);
  }).catch(function (error) {
    Ludikard.ui.fallo(productosMensaje(error, 'No se pudo vincular el juego base'));
  });
}

/** Desvincula una expansión de su juego base. */
function productosDesvincularBase() {
  var expansion = productosElemento('productoExpansionSelect');
  if (!expansion || !expansion.value) {
    Ludikard.ui.fallo('Elige la expansión que quieres desvincular.');
    return;
  }
  if (!window.confirm('¿Desea desvincular la expansión de su juego base?')) {
    return;
  }
  Ludikard.api.request('PUT', '/productos/' + expansion.value, {
    body: {base_game_id: null}
  }).then(function () {
    Ludikard.ui.exito('Juego base desvinculado.');
    return productosCargar(true);
  }).catch(function (error) {
    Ludikard.ui.fallo(productosMensaje(error, 'No se pudo desvincular el juego base'));
  });
}

/* ------------------------------------------------------------------ */
/* Preventas                                                           */
/* ------------------------------------------------------------------ */

/** Abre el panel de preventas de un producto. */
function abrirPreventas(productoId) {
  var modal = productosElemento('modalPreventas');
  var lista = productosElemento('preventasLista');
  var titulo = productosElemento('preventasTitulo');
  if (!modal || !lista) {
    return;
  }
  productosEstado.preventasProductoId = productoId;
  var producto = productosEstado.catalogo.find(function (item) {
    return Number(item.id) === Number(productoId);
  }) || productosEstado.productos.find(function (item) {
    return Number(item.id) === Number(productoId);
  });
  if (titulo) {
    titulo.textContent = 'Preventas: ' + (producto ? producto.name : ('Producto ' + productoId));
  }
  modal.classList.remove('hidden');
  Ludikard.ui.cargando(lista, {mensaje: 'Cargando preventas…'});

  Ludikard.api.request('GET', '/preventas/productos/' + productoId).then(function (preventas) {
    productosPintarPreventas(Array.isArray(preventas) ? preventas : []);
  }).catch(function (error) {
    Ludikard.ui.error(lista, {
      mensaje: productosMensaje(error, 'No se pudieron cargar las preventas'),
      reintentar: function () { abrirPreventas(productoId); }
    });
  });
}

/** Pinta la lista de preventas inscritas. */
function productosPintarPreventas(preventas) {
  var lista = productosElemento('preventasLista');
  if (!lista) {
    return;
  }
  if (!preventas.length) {
    Ludikard.ui.vacio(lista, {mensaje: 'Nadie está inscrito en la preventa de este producto', icono: 'campaign'});
    return;
  }
  lista.innerHTML = preventas.map(function (preventa) {
    var escapar = Ludikard.ui.escapar;
    var contacto = preventa.correo || preventa.email || preventa.telefono || 'Sin contacto';
    var canal = preventa.canal_preferido || '';
    // La API solo tiene tres estados (`ck_preventa_suscripcion_estado`):
    // `pendiente`, `notificado` y `cancelado`. Cada uno se muestra tal cual.
    var notificado = preventa.estado === 'notificado';
    var cancelado = preventa.estado === 'cancelado';
    var estado = notificado
      ? '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-tertiary-fixed text-tertiary">Notificada</span>'
      : (cancelado
        ? '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-surface-container-high text-on-surface-variant">Cancelada</span>'
        : '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-secondary-fixed/40 text-secondary">Pendiente</span>');
    var boton = notificado
      ? '<span class="font-code-sql text-[10px] text-outline">Notificada el ' + escapar(Ludikard.format.fecha(preventa.fecha_notificacion)) + '</span>'
      : (cancelado
        ? '<span class="font-code-sql text-[10px] text-outline">Cancelada por el cliente</span>'
        : '<button class="px-2 py-1 rounded-lg bg-primary text-on-primary font-code-sql text-[10px] font-bold" data-accion="notificar" data-suscripcion="' + escapar(preventa.id) + '" type="button">Marcar como notificado</button>');

    return '<div class="p-space-sm rounded-lg bg-surface-container-low flex flex-col gap-1">' +
      '<div class="flex items-center justify-between gap-2">' +
        '<span class="font-title-sm text-title-sm font-bold text-on-surface truncate">' +
          escapar(preventa.usuario_nombre || ('Usuario ' + preventa.user_id)) + '</span>' +
        estado +
      '</div>' +
      '<div class="font-code-sql text-[11px] text-on-surface-variant truncate">' +
        escapar(contacto) + (canal ? ' · canal: ' + escapar(canal) : '') +
      '</div>' +
      '<div class="font-code-sql text-[10px] text-outline">Inscrita: ' + escapar(Ludikard.format.fechaHora(preventa.fecha_registro)) + '</div>' +
      '<div class="flex items-center justify-between gap-2 pt-1">' + boton + '</div>' +
    '</div>';
  }).join('');
}

/** Marca una preventa como notificada (solo registra; no envía correo ni SMS). */
function productosNotificarPreventa(suscripcionId) {
  if (!window.confirm('¿Desea marcar esta preventa como notificada?\n\nLa API solo registra la notificación: no se envían correos ni SMS reales.')) {
    return;
  }
  Ludikard.api.request('POST', '/preventas/' + suscripcionId + '/notificar').then(function () {
    Ludikard.ui.exito('Preventa marcada como notificada (queda registrada; no se envió correo ni SMS).');
    if (productosEstado.preventasProductoId) {
      abrirPreventas(productosEstado.preventasProductoId);
    }
    return productosCargar(true);
  }).catch(function (error) {
    Ludikard.ui.fallo(productosMensaje(error, 'No se pudo marcar la preventa como notificada'));
  });
}

/* ------------------------------------------------------------------ */
/* Auditoría                                                           */
/* ------------------------------------------------------------------ */

/** Abre el modal de auditoría del catálogo. */
function abrirAuditoria() {
  var modal = productosElemento('modalAuditoria');
  var lista = productosElemento('auditoriaLista');
  if (!modal || !lista) {
    return;
  }
  modal.classList.remove('hidden');
  Ludikard.ui.cargando(lista, {mensaje: 'Cargando auditoría…'});
  Ludikard.api.request('GET', '/auditoria', {
    query: {entidad: 'products', limit: 100}
  }).then(function (registros) {
    var listaRegistros = Array.isArray(registros) ? registros : [];
    if (!listaRegistros.length) {
      Ludikard.ui.vacio(lista, {mensaje: 'No hay cambios auditados del catálogo', icono: 'history'});
      return;
    }
    lista.innerHTML = listaRegistros.map(function (registro) {
      var escapar = Ludikard.ui.escapar;
      return '<div class="p-space-xs rounded-lg bg-surface-container-low flex flex-col gap-0.5">' +
        '<div class="font-code-sql text-[11px] text-on-surface">' +
          escapar(registro.entity_name) + ' #' + escapar(registro.entity_id) +
          ' · <span class="text-primary">' + escapar(registro.field_name) + '</span>' +
        '</div>' +
        '<div class="font-code-sql text-[10px] text-on-surface-variant">' +
          escapar(registro.old_value === null || registro.old_value === undefined ? '—' : registro.old_value) +
          ' → ' +
          escapar(registro.new_value === null || registro.new_value === undefined ? '—' : registro.new_value) +
        '</div>' +
        '<div class="font-code-sql text-[10px] text-outline">' + escapar(Ludikard.format.fechaHora(registro.changed_at)) + '</div>' +
      '</div>';
    }).join('');
  }).catch(function (error) {
    Ludikard.ui.error(lista, {
      mensaje: productosMensaje(error, 'No se pudo cargar la auditoría'),
      reintentar: abrirAuditoria
    });
  });
}

/* ------------------------------------------------------------------ */
/* Arranque                                                            */
/* ------------------------------------------------------------------ */

document.addEventListener('DOMContentLoaded', function () {
  if (!Ludikard.auth.requerirAdmin()) {
    return;
  }

  productosEstado.paginacion = Ludikard.paginacion.crear({
    clave: 'default',
    tamano: PRODUCTOS_TAMANO
  });

  // Filtros que llegan por la URL (por ejemplo, desde «ver títulos»).
  var parametros = new URLSearchParams(window.location.search);
  if (parametros.get('categoria_id')) {
    productosEstado.categoriaId = parametros.get('categoria_id');
  }
  if (parametros.get('marca_id')) {
    productosEstado.marcaId = parametros.get('marca_id');
  }

  var busqueda = productosElemento('productosBusqueda');
  if (busqueda) {
    busqueda.addEventListener('input', function () {
      window.clearTimeout(productosEstado.temporizador);
      productosEstado.temporizador = window.setTimeout(function () {
        productosEstado.busqueda = busqueda.value.trim();
        if (productosEstado.paginacion) {
          productosEstado.paginacion.reiniciar();
        }
        productosCargar();
      }, 350);
    });
  }

  [
    ['productosMarca', 'marcaId'],
    ['productosCategoria', 'categoriaId'],
    ['productosEstado', 'isActive'],
    ['productosStock', 'situacion'],
    ['productosOrden', 'orden']
  ].forEach(function (par) {
    var control = productosElemento(par[0]);
    if (!control) {
      return;
    }
    control.addEventListener('change', function () {
      productosEstado[par[1]] = control.value;
      if (productosEstado.paginacion) {
        productosEstado.paginacion.reiniciar();
      }
      productosCargar();
    });
  });

  var reiniciar = productosElemento('productosResetFiltros');
  if (reiniciar) {
    reiniciar.addEventListener('click', function () {
      productosEstado.busqueda = '';
      productosEstado.marcaId = '';
      productosEstado.categoriaId = '';
      productosEstado.isActive = '';
      productosEstado.situacion = '';
      productosEstado.orden = 'nombre_asc';
      if (busqueda) { busqueda.value = ''; }
      ['productosMarca', 'productosCategoria', 'productosEstado', 'productosStock', 'productosOrden'].forEach(function (id) {
        var control = productosElemento(id);
        if (control) { control.value = id === 'productosOrden' ? 'nombre_asc' : ''; }
      });
      if (productosEstado.paginacion) {
        productosEstado.paginacion.reiniciar();
      }
      productosCargar(true);
    });
  }

  var cuerpo = productosElemento('productosTableBody');
  if (cuerpo) {
    cuerpo.addEventListener('click', function (evento) {
      var boton = evento.target.closest ? evento.target.closest('[data-accion]') : null;
      if (!boton) {
        return;
      }
      var accion = boton.getAttribute('data-accion');
      var id = boton.getAttribute('data-id');
      if (accion === 'editar') {
        abrirModalProducto(id);
      } else if (accion === 'estado') {
        productosCambiarEstado(id);
      } else if (accion === 'preventas') {
        abrirPreventas(id);
      } else if (accion === 'jerarquia') {
        var producto = productosEstado.catalogo.find(function (item) {
          return Number(item.id) === Number(id);
        });
        if (producto && producto.is_expansion === true) {
          var expansiones = productosElemento('productoExpansionSelect');
          if (expansiones) { expansiones.value = String(producto.id); }
          var panel = productosElemento('productoPanelJerarquia');
          if (panel && panel.scrollIntoView) {
            panel.scrollIntoView({behavior: 'smooth', block: 'center'});
          }
        } else {
          abrirModalProducto(id);
        }
      }
    });
  }

  var pills = productosElemento('productosFiltrosActivos');
  if (pills) {
    pills.addEventListener('click', function (evento) {
      var boton = evento.target.closest ? evento.target.closest('[data-accion="quitar-filtro"]') : null;
      if (!boton) {
        return;
      }
      productosEstado.busqueda = '';
      productosEstado.marcaId = '';
      productosEstado.categoriaId = '';
      productosEstado.isActive = '';
      productosEstado.situacion = '';
      if (busqueda) { busqueda.value = ''; }
      ['productosMarca', 'productosCategoria', 'productosEstado', 'productosStock'].forEach(function (id) {
        var control = productosElemento(id);
        if (control) { control.value = ''; }
      });
      productosPintarFiltrosActivos();
      productosCargar();
    });
  }

  var formulario = productosElemento('productoForm');
  if (formulario) {
    formulario.addEventListener('submit', guardarProducto);
  }

  var agregarCategoria = productosElemento('prodCategoriaAgregarBtn');
  if (agregarCategoria) {
    agregarCategoria.addEventListener('click', productosAgregarCategoria);
  }

  var quitarCategoria = productosElemento('productoCategoriasActual');
  if (quitarCategoria) {
    quitarCategoria.addEventListener('click', function (evento) {
      var boton = evento.target.closest ? evento.target.closest('[data-accion="quitar-categoria"]') : null;
      if (boton) {
        productosQuitarCategoria(boton.getAttribute('data-categoria'));
      }
    });
  }

  var agregarImagen = productosElemento('prodImagenAgregarBtn');
  if (agregarImagen) {
    agregarImagen.addEventListener('click', productosAgregarImagen);
  }

  var vincular = productosElemento('btnVincularBase');
  if (vincular) {
    vincular.addEventListener('click', productosVincularBase);
  }

  var desvincular = productosElemento('btnDesvincularBase');
  if (desvincular) {
    desvincular.addEventListener('click', productosDesvincularBase);
  }

  var huerfanos = productosElemento('productosHuerfanosLista');
  if (huerfanos) {
    huerfanos.addEventListener('click', function (evento) {
      var boton = evento.target.closest ? evento.target.closest('[data-accion="corregir"]') : null;
      if (!boton) {
        return;
      }
      var expansiones = productosElemento('productoExpansionSelect');
      if (expansiones) { expansiones.value = boton.getAttribute('data-id'); }
      var panel = productosElemento('productoPanelJerarquia');
      if (panel && panel.scrollIntoView) {
        panel.scrollIntoView({behavior: 'smooth', block: 'center'});
      }
    });
  }

  var anterior = productosElemento('productosPagAnterior');
  if (anterior) {
    anterior.addEventListener('click', function () {
      if (productosEstado.paginacion.anterior()) {
        productosCargar();
      }
    });
  }

  var siguiente = productosElemento('productosPagSiguiente');
  if (siguiente) {
    siguiente.addEventListener('click', function () {
      if (productosEstado.paginacion.siguiente()) {
        productosCargar();
      }
    });
  }

  var preventas = productosElemento('preventasLista');
  if (preventas) {
    preventas.addEventListener('click', function (evento) {
      var boton = evento.target.closest ? evento.target.closest('[data-accion="notificar"]') : null;
      if (boton) {
        productosNotificarPreventa(boton.getAttribute('data-suscripcion'));
      }
    });
  }

  // Filtros que llegan por la URL: se aplican a los selects.
  var aplicarFiltroUrl = function () {
    if (productosEstado.categoriaId) {
      var selectCategoria = productosElemento('productosCategoria');
      if (selectCategoria) { selectCategoria.value = productosEstado.categoriaId; }
    }
    if (productosEstado.marcaId) {
      var selectMarca = productosElemento('productosMarca');
      if (selectMarca) { selectMarca.value = productosEstado.marcaId; }
    }
  };
  aplicarFiltroUrl();

  productosCargar(true).then(aplicarFiltroUrl);
});
