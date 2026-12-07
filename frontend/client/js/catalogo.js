/* =====================================================================
   Ludikard · Cliente · catalogo.js
   ---------------------------------------------------------------------
   C2 · Catálogo contra la API real.

   - `GET /productos` con los filtros que sí soporta el contrato
     (`q`, `marca_id`, `categoria_id`, `precio_min`, `precio_max`,
     `orden`, `offset`, `limit`).
   - `GET /categorias` y `GET /marcas` para los filtros.
   - `GET /productos/ofertas` y `GET /promociones` para los banners.
   - Paginación con total de SQL Server cuando se envía `pagina`.
   - `POST /carrito/items` y `POST /preventas` solo con sesión de cliente.

   El texto que viene de la API se inserta con `textContent` (o con
   `Ludikard.ui.escapar`); nunca crudo en `innerHTML`.
   ===================================================================== */

(function () {
  'use strict';

  var L = window.Ludikard;
  var format = L.format;
  var ui = L.ui;

  var TAMANO_PAGINA = 8;

  var filtrosIniciales = {
    q: '',
    categoria_id: '',
    marca_id: '',
    tipo: '',
    precio_min: '',
    precio_max: '',
    orden: 'nombre_asc'
  };
  var parametrosFiltros = {
    q: 'q', categoria_id: 'categoria_id', marca_id: 'marca', tipo: 'tipo',
    precio_min: 'precio_min', precio_max: 'precio_max', orden: 'orden'
  };
  var estado = {
    filtros: Object.assign({}, filtrosIniciales),
    modo: 'productos',
    pagina: 1,
    totalPaginas: 0
  };

  var consultaCatalogo = 0;
  var esperaBusqueda;

  /* ------------------------------------------------------------------ */
  /* Elementos de la pantalla                                             */
  /* ------------------------------------------------------------------ */

  var grid = document.getElementById('productos-grid');
  var contenedorEstado = document.getElementById('productos-estado');
  var plantillaProducto = document.getElementById('plantilla-producto');
  var plantillaCategoria = document.getElementById('plantilla-categoria');
  var plantillaMarca = document.getElementById('plantilla-marca');

  var chips = document.getElementById('category-chips');
  var filtroTipo = document.getElementById('filtro-tipo');
  var listaMarcas = document.getElementById('marcas-lista');

  var inputBusqueda = document.getElementById('busqueda-header');
  inputBusqueda.maxLength = 100;
  var selectOrden = document.getElementById('sortSelect');
  var inputPrecioMin = document.getElementById('precio-min');
  var inputPrecioMax = document.getElementById('precio-max');
  var sliderPrecio = document.getElementById('priceSlider');
  var btnRango = document.getElementById('btn-rango');
  var btnFiltrar = document.getElementById('btn-filtrar');
  var btnLimpiar = document.getElementById('clearFiltersBtn');
  var btnOfertas = document.getElementById('btn-ofertas');
  var btnPreventa = document.getElementById('preventa-btn');

  var etiquetaMostrando = document.getElementById('catalogo-mostrando');
  var etiquetaTotal = document.getElementById('catalogo-total');
  var contadorFiltros = document.getElementById('filtros-activos');
  var contenedorFiltros = document.getElementById('filtros-tags');
  var resumenFiltros = document.getElementById('filtros-resumen');

  var btnAnterior = document.getElementById('pagina-anterior');
  var btnSiguiente = document.getElementById('pagina-siguiente');
  var contenedorNumeros = document.getElementById('pagina-numeros');

  var ofertaTitulo = document.getElementById('oferta-titulo');
  var ofertaVigencia = document.getElementById('oferta-vigencia');
  var ofertaDescuento = document.getElementById('oferta-descuento');
  var promoCodigo = document.getElementById('promo-codigo');
  var preventaTitulo = document.getElementById('preventa-titulo');
  var preventaDescripcion = document.getElementById('preventa-descripcion');
  var preventaPrecio = document.getElementById('preventa-precio');
  var preventaMiniatura = document.getElementById('preventa-miniatura-nombre');
  var preventaProductoId = null;
  var preventaSuscrito = null;

  /* ------------------------------------------------------------------ */
  /* Utilidades                                                           */
  /* ------------------------------------------------------------------ */

  function texto(elemento, valor) {
    if (elemento) {
      elemento.textContent = valor === null || valor === undefined ? '' : String(valor);
    }
  }

  function mostrar(elemento) {
    if (elemento) {
      elemento.classList.remove('hidden');
    }
  }

  function ocultar(elemento) {
    if (elemento) {
      elemento.classList.add('hidden');
    }
  }

  function esCliente() {
    return L.auth.esCliente();
  }

  function numero(valor) {
    var n = Number(valor);
    return isFinite(n) ? n : null;
  }

  /** Precio regular del producto (el API devuelve `price` sin descuento). */
  function precioRegular(producto) {
    return numero(producto.price) || 0;
  }

  /** Fracción de descuento (0..1) del producto. */
  function fraccionDescuento(producto) {
    var d = numero(producto.discount);
    return d && d > 0 ? d : 0;
  }

  /** Precio final = precio regular - descuento. */
  function precioFinal(producto) {
    return Math.round(precioRegular(producto) * (1 - fraccionDescuento(producto)));
  }

  function porcentajeDescuento(producto) {
    var fraccion = fraccionDescuento(producto);
    if (!fraccion) {
      return 0;
    }
    return format.fraccionAPorcentaje(fraccion);
  }

  function stock(producto) {
    var s = numero(producto.stock_total);
    return s === null ? 0 : s;
  }

  function mensajeError(error, porDefecto) {
    if (error && error.mensaje) {
      return error.mensaje;
    }
    return porDefecto || 'Ocurrió un error inesperado.';
  }

  /* ------------------------------------------------------------------ */
  /* Categorías y marcas                                                  */
  /* ------------------------------------------------------------------ */

  function cargarCategorias() {
    if (!chips || !plantillaCategoria) {
      return;
    }
    L.api.request('GET', '/categorias', {query: {is_active: true, limit: 100}})
      .then(function (categorias) {
        var lista = Array.isArray(categorias) ? categorias : [];
        chips.querySelectorAll('[data-categoria-id]:not([data-categoria-id=""])').forEach(function (chip) {
          chip.remove();
        });
        lista.forEach(function (categoria) {
          var clon = plantillaCategoria.content.cloneNode(true);
          var chip = clon.querySelector('.category-chip');
          chip.setAttribute('data-categoria-id', categoria.id);
          texto(chip.querySelector('span'), categoria.name);
          chips.appendChild(clon);
        });
        marcarChipActivo();
        pintarFiltrosActivos();
      })
      .catch(function (error) {
        ui.fallo(mensajeError(error, 'No se pudieron cargar las categorías.'));
      });
  }

  function cargarMarcas() {
    if (!listaMarcas || !plantillaMarca) {
      return;
    }
    L.api.request('GET', '/marcas', {query: {is_active: true, limit: 100}})
      .then(function (marcas) {
        var lista = Array.isArray(marcas) ? marcas : [];
        listaMarcas.innerHTML = '';
        [{id: "", name: "Todas"}].concat(lista).forEach(function (marca) {
          var clon = plantillaMarca.content.cloneNode(true);
          var etiqueta = clon.querySelector('label');
          var input = clon.querySelector('input');
          input.setAttribute('data-marca-id', marca.id);
          input.checked = String(marca.id) === estado.filtros.marca_id;
          texto(clon.querySelector('[data-marca-nombre]'), marca.name);
          etiqueta.setAttribute('title', marca.name);
          listaMarcas.appendChild(clon);
        });
        pintarFiltrosActivos();
      })
      .catch(function (error) {
        ui.fallo(mensajeError(error, 'No se pudieron cargar las marcas.'));
      });
  }

  function marcarChipActivo() {
    if (!chips) {
      return;
    }
    chips.querySelectorAll('.category-chip').forEach(function (chip) {
      var id = chip.getAttribute('data-categoria-id') || '';
      var activo = id === (estado.filtros.categoria_id || '');
      chip.classList.toggle('bg-primary', activo);
      chip.classList.toggle('text-on-primary', activo);
      chip.classList.toggle('shadow-sm', activo);
      chip.classList.toggle('bg-surface-container-low', !activo);
      chip.classList.toggle('text-on-surface-variant', !activo);
    });
  }

  /* ------------------------------------------------------------------ */
  /* Pintado de los productos                                             */
  /* ------------------------------------------------------------------ */

  function pintarProducto(producto) {
    var clon = plantillaProducto.content.cloneNode(true);
    var articulo = clon.querySelector('article');
    var id = producto.id;

    articulo.setAttribute('data-product-id', id);

    var imagen = clon.querySelector('img');
    var urls = Array.isArray(producto.image_urls) ? producto.image_urls : [];
    if (urls.length) {
      imagen.setAttribute('src', urls[0]);
      imagen.setAttribute('alt', producto.name);
      imagen.setAttribute('data-alt', producto.name);
      imagen.onerror = function () {
        ui.imagenRespaldo(this);
      };
    } else {
      ui.imagenRespaldo(imagen);
    }

    var descuento = fraccionDescuento(producto);
    if (descuento) {
      var badge = clon.querySelector('[data-badge-descuento]');
      texto(badge, '-' + format.numero(porcentajeDescuento(producto)) + '%');
      mostrar(badge);
    }
    if (producto.is_expansion) {
      var badgeExpansion = clon.querySelector('[data-badge-expansion]');
      texto(badgeExpansion, 'Expansión');
      mostrar(badgeExpansion);
    }
    if (producto.is_preorder) {
      var badgePreventa = clon.querySelector('[data-badge-preventa]');
      texto(badgePreventa, 'Preventa');
      mostrar(badgePreventa);
    }

    var unidades = stock(producto);
    if (unidades <= 0) {
      var badgeAgotado = clon.querySelector('[data-badge-agotado]');
      texto(badgeAgotado, 'Agotado');
      mostrar(badgeAgotado);
    } else if (unidades <= 3) {
      var badgePocas = clon.querySelector('[data-badge-pocas]');
      texto(badgePocas, '¡Solo ' + format.numero(unidades) + ' disponibles!');
      mostrar(badgePocas);
    } else {
      var badgeDisponible = clon.querySelector('[data-badge-disponible]');
      texto(badgeDisponible, 'Disponible');
      mostrar(badgeDisponible);
    }

    texto(clon.querySelector('[data-producto-marca]'), producto.brand_name || 'Sin marca');
    texto(clon.querySelector('[data-producto-gtin]'), 'GTIN: ' + (producto.gtin || 'no disponible'));
    texto(clon.querySelector('[data-producto-nombre]'), producto.name);

    if (producto.is_expansion && producto.base_game_id) {
      mostrar(clon.querySelector('[data-producto-requiere-base]'));
    }
    if (producto.is_preorder && producto.release_date) {
      var lanzamiento = clon.querySelector('[data-producto-lanzamiento]');
      texto(clon.querySelector('[data-producto-lanzamiento-fecha]'), 'Lanzamiento: ' + format.fechaCalendario(producto.release_date));
      mostrar(lanzamiento);
    }
    var categorias = Array.isArray(producto.category_names) ? producto.category_names : [];
    if (categorias.length) {
      var etiquetaCategoria = clon.querySelector('[data-producto-categoria]');
      texto(etiquetaCategoria, categorias.join(' · '));
      mostrar(etiquetaCategoria);
    }

    var calificacion = numero(producto.calificacion_promedio);
    texto(clon.querySelector('[data-producto-calificacion]'), calificacion === null ? '—' : calificacion.toFixed(1));
    var resenas = numero(producto.resenas_count) || 0;
    texto(clon.querySelector('[data-producto-resenas]'), resenas ? '(' + format.numero(resenas) + ')' : 'Sin reseñas');

    var precio = clon.querySelector('[data-producto-precio]');
    texto(precio, format.dinero(precioFinal(producto)));
    if (descuento) {
      precio.classList.remove('text-primary');
      precio.classList.add('text-error');
      var original = clon.querySelector('[data-producto-precio-original]');
      texto(original, format.dinero(precioRegular(producto)));
      mostrar(original);
    }

    var boton = clon.querySelector('.add-to-cart-btn');
    boton.setAttribute('data-product-id', id);
    if (unidades <= 0) {
      boton.disabled = true;
      boton.classList.remove('bg-primary', 'hover:bg-primary-container', 'text-on-primary');
      boton.classList.add('bg-surface-container', 'text-outline', 'cursor-not-allowed');
      texto(clon.querySelector('[data-producto-accion]'), 'Agotado');
      articulo.classList.add('opacity-80');
      var nombre = clon.querySelector('[data-producto-nombre]');
      nombre.classList.remove('text-on-surface');
      nombre.classList.add('text-on-surface-variant');
    } else {
      texto(clon.querySelector('[data-producto-accion]'), 'Agregar');
    }

    return clon;
  }

  /* ------------------------------------------------------------------ */
  /* Listado                                                              */
  /* ------------------------------------------------------------------ */

  function pintarFiltrosActivos() {
    if (!contadorFiltros || !contenedorFiltros) {
      return;
    }
    var etiquetas = [];
    if (estado.filtros.q) {
      etiquetas.push({clave: 'q', texto: 'Búsqueda: ' + estado.filtros.q});
    }
    if (estado.filtros.categoria_id) {
      var chip = document.querySelector('.category-chip[data-categoria-id="' + estado.filtros.categoria_id + '"]');
      etiquetas.push({clave: 'categoria_id', texto: chip ? chip.textContent.trim() : 'Categoría #' + estado.filtros.categoria_id});
    }
    if (estado.filtros.marca_id) {
      var entrada = document.querySelector('#marcas-lista [data-marca-id="' + estado.filtros.marca_id + '"]');
      var nombreMarca = entrada && entrada.parentNode.querySelector('[data-marca-nombre]');
      etiquetas.push({
        clave: 'marca_id',
        valor: estado.filtros.marca_id,
        texto: nombreMarca ? nombreMarca.textContent.trim() : 'Marca #' + estado.filtros.marca_id
      });
    }
    if (estado.filtros.tipo) {
      etiquetas.push({clave: 'tipo', texto: estado.filtros.tipo === 'preventas' ? 'Preventas' : 'Expansiones'});
    }
    if (estado.filtros.precio_min) {
      etiquetas.push({clave: 'precio_min', texto: 'Desde ' + format.dinero(estado.filtros.precio_min)});
    }
    if (estado.filtros.precio_max) {
      etiquetas.push({clave: 'precio_max', texto: 'Hasta ' + format.dinero(estado.filtros.precio_max)});
    }

    texto(contadorFiltros, String(etiquetas.length));
    contenedorFiltros.innerHTML = '';
    etiquetas.forEach(function (etiqueta) {
      var chip = document.createElement('span');
      chip.className = 'inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-surface-container text-on-surface font-label-sm text-label-sm';
      var textoChip = document.createElement('span');
      textoChip.textContent = etiqueta.texto;
      var boton = document.createElement('button');
      boton.type = 'button';
      boton.className = 'hover:text-error ml-0.5';
      boton.setAttribute('aria-label', 'Quitar filtro ' + etiqueta.texto);
      boton.innerHTML = '<span class="material-symbols-outlined text-[14px]">close</span>';
      boton.addEventListener('click', function () {
        estado.filtros[etiqueta.clave] = '';
        sincronizarControles();
        recargar();
      });
      chip.appendChild(textoChip);
      chip.appendChild(boton);
      contenedorFiltros.appendChild(chip);
    });

    if (resumenFiltros) {
      texto(resumenFiltros, etiquetas.length ? 'Aplicar filtros (' + etiquetas.length + ')' : 'Aplicar filtros');
    }
  }

  function irAPagina(pagina) {
    estado.pagina = pagina;
    escribirParametros(false);
    cargarProductos();
  }

  function pintarPaginacion(totalVisibles, total) {
    contenedorNumeros.replaceChildren();
    var pagina = estado.pagina;
    var maximo = estado.totalPaginas;
    var paginas = maximo <= 7
      ? Array.from({length: maximo}, function (_, i) { return i + 1; })
      : Array.from(new Set([1, 2, pagina - 1, pagina, pagina + 1, maximo - 1, maximo]))
        .filter(function (n) { return n >= 1 && n <= maximo; })
        .sort(function (a, b) { return a - b; });
    paginas.forEach(function (n, indice) {
      if (indice > 0 && n - paginas[indice - 1] > 1) {
        var puntos = document.createElement('span');
        puntos.textContent = '…';
        contenedorNumeros.appendChild(puntos);
      }
      var boton = document.createElement('button');
      boton.type = 'button';
      boton.textContent = String(n);
      boton.className = 'w-9 h-9 rounded-lg font-label-md text-label-md font-bold transition-colors';
      boton.setAttribute('aria-label', 'Página ' + n);
      if (n === pagina) {
        boton.classList.add('bg-primary', 'text-on-primary', 'shadow-sm');
        boton.setAttribute('aria-current', 'page');
      } else {
        boton.classList.add('bg-surface-container-low', 'hover:bg-surface-container', 'text-on-surface');
      }
      boton.addEventListener('click', function () { irAPagina(n); });
      contenedorNumeros.appendChild(boton);
    });
    btnAnterior.disabled = pagina <= 1;
    btnSiguiente.disabled = pagina >= maximo;
    var desde = totalVisibles ? (pagina - 1) * TAMANO_PAGINA + 1 : 0;
    var hasta = totalVisibles ? desde + totalVisibles - 1 : 0;
    texto(etiquetaMostrando, 'Mostrando ' + format.numero(desde) + '–' + format.numero(hasta));
    texto(etiquetaTotal, 'de ' + format.numero(total) + ' resultados');
  }

  function cargarProductos() {
    if (!grid) {
      return;
    }
    pintarFiltrosActivos();
    ui.cargando(contenedorEstado, {mensaje: 'Cargando productos…'});

    var consulta = ++consultaCatalogo;
    var esOfertas = estado.modo === 'ofertas';
    var peticion;
    if (esOfertas) {
      peticion = L.api.request('GET', '/productos/ofertas', {query: {cantidad: 8}});
    } else {
      var query = {
        q: estado.filtros.q || undefined,
        marca_id: estado.filtros.marca_id || undefined,
        tipo: estado.filtros.tipo || undefined,
        categoria_id: estado.filtros.categoria_id || undefined,
        precio_min: estado.filtros.precio_min || undefined,
        precio_max: estado.filtros.precio_max || undefined,
        orden: estado.filtros.orden,
        pagina: estado.pagina,
        limit: TAMANO_PAGINA
      };
      peticion = L.api.request('GET', '/productos', {query: query});
    }

    peticion.then(function (productos) {
      if (consulta !== consultaCatalogo) {
        return;
      }
      var visibles = esOfertas ? productos : productos.items;
      var total = esOfertas ? visibles.length : productos.total;
      var paginaSolicitada = estado.pagina;
      estado.pagina = esOfertas ? 1 : productos.pagina;
      estado.totalPaginas = esOfertas ? Number(total > 0) : productos.total_paginas;
      if (!esOfertas && estado.pagina !== paginaSolicitada) {
        escribirParametros(true);
      }

      grid.innerHTML = '';
      if (!visibles.length) {
        contenedorEstado.innerHTML = '';
        ui.vacio(contenedorEstado, {
          mensaje: esOfertas ? 'No hay ofertas por ahora' : 'Sin resultados de búsqueda',
          detalle: esOfertas ? 'Vuelve más tarde.' : 'Prueba con otro término o quita los filtros.'
        });
      } else {
        contenedorEstado.innerHTML = '';
        visibles.forEach(function (producto) {
          grid.appendChild(pintarProducto(producto));
        });
      }
      pintarPaginacion(visibles.length, total);
    }).catch(function (error) {
      if (consulta !== consultaCatalogo) {
        return;
      }
      grid.innerHTML = '';
      ui.error(contenedorEstado, {
        mensaje: 'No se pudo cargar el catálogo',
        detalle: mensajeError(error, 'Intenta de nuevo en unos segundos.'),
        reintentar: cargarProductos
      });
    });
  }

  function recargar(mantenerModo) {
    cancelarEsperaBusqueda();
    if (mantenerModo !== true) {
      estado.modo = 'productos';
    }
    estado.pagina = 1;
    escribirParametros(false);
    cargarProductos();
  }

  /* ------------------------------------------------------------------ */
  /* Banners: ofertas, promociones y preventa                             */
  /* ------------------------------------------------------------------ */

  function cargarOfertas() {
    L.api.request('GET', '/productos/ofertas', {query: {cantidad: 8}})
      .then(function (ofertas) {
        var lista = Array.isArray(ofertas) ? ofertas : [];
        if (!lista.length) {
          texto(ofertaTitulo, 'Sin ofertas por ahora');
          texto(ofertaDescuento, '0%');
          return;
        }
        var mejor = lista.reduce(function (elegido, producto) {
          return fraccionDescuento(producto) > fraccionDescuento(elegido) ? producto : elegido;
        }, lista[0]);
        texto(ofertaTitulo, mejor.name);
        texto(ofertaDescuento, format.numero(porcentajeDescuento(mejor)) + '%');
      })
      .catch(function () {
        texto(ofertaTitulo, 'Ofertas no disponibles');
        texto(ofertaDescuento, 'no disponible');
      });
  }

  function cargarPromociones() {
    L.api.request('GET', '/promociones', {query: {limit: 100}})
      .then(function (promociones) {
        var lista = Array.isArray(promociones) ? promociones : [];
        if (!lista.length) {
          texto(promoCodigo, 'Sin promociones');
          return;
        }
        var promocion = lista[0];
        texto(promoCodigo, promocion.name + ' · ' + format.codigo(promocion.id));
        if (ofertaVigencia && promocion.end_date) {
          texto(ofertaVigencia, 'Hasta el ' + format.fechaCalendario(promocion.end_date));
        }
      })
      .catch(function () {
        texto(promoCodigo, 'Promociones no disponibles');
      });
  }

  function cargarPreventa() {
    L.api.request('GET', '/productos', {query: {tipo: 'preventas', limit: 1}})
      .then(function (productos) {
        var lista = Array.isArray(productos) ? productos : [];
        var preventa = lista[0];
        if (!preventa) {
          preventaProductoId = null;
          preventaSuscrito = null;
          texto(preventaTitulo, 'Sin preventas por ahora');
          texto(preventaDescripcion, 'No hay preventas disponibles en este momento.');
          texto(preventaPrecio, 'no disponible');
          texto(preventaMiniatura, '—');
          if (btnPreventa) {
            btnPreventa.disabled = true;
          }
          return;
        }
        preventaProductoId = preventa.id;
        texto(preventaTitulo, preventa.name);
        texto(preventaMiniatura, preventa.name);
        texto(preventaDescripcion, preventa.description || 'Reserva este título antes de su lanzamiento.');
        texto(preventaPrecio, format.dinero(precioFinal(preventa)));
        if (preventa.release_date) {
          texto(preventaDescripcion, 'Lanzamiento: ' + format.fechaCalendario(preventa.release_date) + '. ' +
            (preventa.description || 'Reserva antes del lanzamiento.'));
        }
        if (btnPreventa) {
          btnPreventa.disabled = false;
        }
        cargarEstadoPreventa(preventa.id);
      })
      .catch(function () {
        preventaProductoId = null;
        preventaSuscrito = null;
        texto(preventaTitulo, 'Preventas no disponibles');
        texto(preventaPrecio, 'no disponible');
        texto(preventaMiniatura, '—');
        if (btnPreventa) {
          btnPreventa.disabled = true;
        }
      });
  }

  /** `GET /preventas/mias`: si ya estás suscrito, se muestra el estado. */
  function cargarEstadoPreventa(productoId) {
    if (!esCliente()) {
      return Promise.resolve(null);
    }
    return L.api.request('GET', '/preventas/mias', {query: {solo_en_espera: true}}).then(function (preventas) {
      var lista = Array.isArray(preventas) ? preventas : [];
      preventaSuscrito = lista.filter(function (preventa) {
        return Number(preventa.product_id) === Number(productoId);
      })[0] || null;
      pintarEstadoPreventa();
      return preventaSuscrito;
    }).catch(function () {
      return null;
    });
  }

  function pintarEstadoPreventa() {
    if (!btnPreventa) {
      return;
    }
    var etiqueta = document.getElementById('preventa-btn-label');
    if (preventaSuscrito) {
      texto(etiqueta, 'Ya estás suscrito');
      btnPreventa.disabled = true;
      texto(preventaDescripcion, 'Ya estás en la lista de preventa. Estado: ' +
        (preventaSuscrito.estado || 'pendiente') +
        (preventaSuscrito.fecha_registro ? ' · ' + format.fecha(preventaSuscrito.fecha_registro) : '') + '.');
    } else {
      texto(etiqueta, 'Notificarme');
      btnPreventa.disabled = !preventaProductoId;
    }
  }

  /* ------------------------------------------------------------------ */
  /* Acciones                                                             */
  /* ------------------------------------------------------------------ */

  function agregarAlCarrito(productoId, cantidad) {
    if (!esCliente()) {
      ui.fallo('Inicia sesión para agregar productos al carrito.');
      return;
    }
    L.api.request('POST', '/carrito/items', {
      body: {product_id: Number(productoId), quantity: Number(cantidad) || 1}
    }).then(function () {
      ui.exito('Producto agregado al carrito.');
      if (L.headerCliente) {
        L.headerCliente.refrescarCarrito();
      }
    }).catch(function (error) {
      ui.fallo(mensajeError(error, 'No se pudo agregar al carrito.'));
    });
  }

  function reservarPreventa() {
    if (!preventaProductoId) {
      ui.fallo('No hay preventas disponibles.');
      return;
    }
    if (!esCliente()) {
      ui.fallo('Inicia sesión para recibir el aviso de la preventa.');
      return;
    }
    var usuario = L.auth.getUsuario() || {};
    L.api.request('POST', '/preventas', {
      body: {
        product_id: preventaProductoId,
        canal_preferido: 'correo',
        correo: usuario.email || null
      }
    }).then(function () {
      ui.exito('Preventa reservada. Te avisaremos por correo.');
      return cargarEstadoPreventa(preventaProductoId);
    }).catch(function (error) {
      if (error && error.status === 409) {
        ui.toast('Ya estás suscrito a esta preventa.', 'info');
        return cargarEstadoPreventa(preventaProductoId);
      }
      ui.fallo(mensajeError(error, 'No se pudo registrar la preventa.'));
    });
  }

  if (grid) {
    grid.addEventListener('click', function (evento) {
      var boton = evento.target.closest('.add-to-cart-btn');
      if (boton) {
        evento.preventDefault();
        agregarAlCarrito(boton.getAttribute('data-product-id'), 1);
        return;
      }
      // El resto de la tarjeta lleva al detalle del producto.
      var tarjeta = evento.target.closest('article[data-product-id]');
      if (tarjeta) {
        var id = tarjeta.getAttribute('data-product-id');
        if (id) {
          window.location.href = 'detalle-producto.html?id=' + encodeURIComponent(id);
        }
      }
    });
  }

  if (chips) {
    chips.addEventListener('click', function (evento) {
      var chip = evento.target.closest('.category-chip');
      if (!chip) {
        return;
      }
      estado.filtros.categoria_id = chip.getAttribute('data-categoria-id') || '';
      marcarChipActivo();
      recargar();
    });
  }

  if (listaMarcas) {
    listaMarcas.addEventListener('change', function (evento) {
      var input = evento.target.closest('input[data-marca-id]');
      if (!input) {
        return;
      }
      estado.filtros.marca_id = input.getAttribute('data-marca-id');
      recargar();
    });
  }

  filtroTipo.addEventListener('change', function () {
    estado.filtros.tipo = filtroTipo.value;
    recargar();
  });

  if (btnRango) {
    btnRango.addEventListener('click', function () {
      estado.filtros.precio_min = inputPrecioMin && inputPrecioMin.value ? inputPrecioMin.value : '';
      estado.filtros.precio_max = inputPrecioMax && inputPrecioMax.value ? inputPrecioMax.value : '';
      recargar();
    });
  }

  if (sliderPrecio) {
    sliderPrecio.addEventListener('change', function () {
      estado.filtros.precio_max = sliderPrecio.value;
      if (inputPrecioMax) {
        inputPrecioMax.value = sliderPrecio.value;
      }
      recargar();
    });
  }

  if (btnFiltrar) {
    btnFiltrar.addEventListener('click', function () {
      estado.filtros.precio_min = inputPrecioMin && inputPrecioMin.value ? inputPrecioMin.value : '';
      estado.filtros.precio_max = inputPrecioMax && inputPrecioMax.value ? inputPrecioMax.value : '';
      recargar();
    });
  }

  if (btnLimpiar) {
    btnLimpiar.addEventListener('click', function () {
      estado.filtros = Object.assign({}, filtrosIniciales);
      sincronizarControles();
      recargar();
    });
  }

  if (selectOrden) {
    selectOrden.addEventListener('change', function () {
      estado.filtros.orden = selectOrden.value || 'nombre_asc';
      recargar();
    });
  }

  function normalizarBusqueda(valor) {
    return valor.trim().slice(0, inputBusqueda.maxLength);
  }

  function cancelarEsperaBusqueda() {
    window.clearTimeout(esperaBusqueda);
    esperaBusqueda = undefined;
  }

  inputBusqueda.addEventListener('input', function (evento) {
    if (evento.isComposing) {
      return;
    }
    var termino = normalizarBusqueda(inputBusqueda.value);
    if (termino === estado.filtros.q) {
      return;
    }
    estado.filtros.q = termino;
    pintarFiltrosActivos();
    consultaCatalogo += 1;
    btnAnterior.disabled = true;
    btnSiguiente.disabled = true;
    contenedorNumeros.replaceChildren();
    window.clearTimeout(esperaBusqueda);
    esperaBusqueda = window.setTimeout(recargar, 300);
  });

  inputBusqueda.form.addEventListener('ludikard:buscar', function (evento) {
    var termino = normalizarBusqueda(evento.detail);
    inputBusqueda.value = termino;
    if (termino !== estado.filtros.q || esperaBusqueda !== undefined ||
        estado.pagina !== 1 || estado.modo !== 'productos') {
      estado.filtros.q = termino;
      recargar();
    }
  });

  if (btnOfertas) {
    btnOfertas.addEventListener('click', function () {
      estado.modo = estado.modo === 'ofertas' ? 'productos' : 'ofertas';
      recargar(true);
      grid.scrollIntoView({behavior: 'smooth', block: 'start'});
    });
  }

  if (btnPreventa) {
    btnPreventa.addEventListener('click', reservarPreventa);
  }

  btnAnterior.addEventListener('click', function () { irAPagina(estado.pagina - 1); });
  btnSiguiente.addEventListener('click', function () { irAPagina(estado.pagina + 1); });

  /* ------------------------------------------------------------------ */
  /* Parámetros de la URL                                                 */
  /* ------------------------------------------------------------------ */

  function leerParametros() {
    var parametros = new URLSearchParams(window.location.search);
    var tipo = parametros.get('tipo');
    var orden = parametros.get('orden');
    var marca = parametros.get('marca') ?? parametros.get('marca_id');
    var categoria = parametros.get('categoria_id');
    var pagina = Number(parametros.get('pagina'));

    estado.filtros = {
      q: normalizarBusqueda(parametros.get('q') ?? parametros.get('busqueda') ?? ''),
      categoria_id: /^[1-9]\d{0,14}$/.test(categoria || '') ? categoria : '',
      marca_id: /^[1-9]\d{0,14}$/.test(marca || '') ? marca : '',
      tipo: ['preventas', 'expansiones'].includes(tipo) ? tipo : '',
      precio_min: leerPrecio(parametros.get('precio_min')),
      precio_max: leerPrecio(parametros.get('precio_max')),
      orden: ['nombre_asc', 'nombre_desc', 'precio_asc', 'precio_desc'].includes(orden) ? orden : filtrosIniciales.orden
    };
    estado.pagina = Number.isInteger(pagina) && pagina > 0 ? Math.min(pagina, 2147483647) : 1;
    estado.modo = 'productos';
  }

  function leerPrecio(valor) {
    return /^\d+$/.test(valor || '') && Number(valor) <= 2147483647 ? valor : '';
  }

  function sincronizarControles() {
    inputBusqueda.value = estado.filtros.q;
    filtroTipo.value = estado.filtros.tipo;
    inputPrecioMin.value = estado.filtros.precio_min;
    inputPrecioMax.value = estado.filtros.precio_max;
    sliderPrecio.value = estado.filtros.precio_max || sliderPrecio.defaultValue;
    selectOrden.value = estado.filtros.orden;
    listaMarcas.querySelectorAll('input[data-marca-id]').forEach(function (input) {
      input.checked = input.dataset.marcaId === estado.filtros.marca_id;
    });
    marcarChipActivo();
  }

  function escribirParametros(reemplazar) {
    var url = new URL(window.location.href);
    url.searchParams.delete('marca_id');
    url.searchParams.delete('busqueda');
    Object.keys(parametrosFiltros).forEach(function (clave) {
      var parametro = parametrosFiltros[clave];
      var valor = estado.filtros[clave];
      if (valor !== filtrosIniciales[clave]) {
        url.searchParams.set(parametro, valor);
      } else {
        url.searchParams.delete(parametro);
      }
    });
    if (estado.pagina > 1) {
      url.searchParams.set('pagina', estado.pagina);
    } else {
      url.searchParams.delete('pagina');
    }
    if (url.href !== window.location.href) {
      if (reemplazar) {
        window.history.replaceState(null, '', url);
      } else {
        window.history.pushState(null, '', url);
      }
    }
  }

  window.addEventListener('popstate', function () {
    cancelarEsperaBusqueda();
    leerParametros();
    sincronizarControles();
    cargarProductos();
  });

  /* ------------------------------------------------------------------ */
  /* Arranque                                                             */
  /* ------------------------------------------------------------------ */

  leerParametros();
  sincronizarControles();
  escribirParametros(true);
  cargarCategorias();
  cargarMarcas();
  cargarOfertas();
  cargarPromociones();
  cargarPreventa();
  cargarProductos();
})();
