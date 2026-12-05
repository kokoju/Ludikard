/* =====================================================================
   Ludikard · Cliente · catalogo.js
   ---------------------------------------------------------------------
   C2 · Catálogo contra la API real.

   - `GET /productos` con los filtros que sí soporta el contrato
     (`busqueda`, `marca_id`, `categoria_id`, `precio_min`, `precio_max`,
     `orden`, `offset`, `limit`).
   - `GET /categorias` y `GET /marcas` para los filtros.
   - `GET /productos/ofertas` y `GET /promociones` para los banners.
   - Paginación con `Ludikard.paginacion` (pide `limit + 1` filas).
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

  var estado = {
    filtros: {
      busqueda: '',
      categoria_id: '',
      marca_id: '',
      precio_min: '',
      precio_max: '',
      orden: 'nombre_asc'
    },
    modo: 'productos',
    paginaMaximaConocida: 1
  };

  var paginacion = L.paginacion.crear({clave: 'default', tamano: TAMANO_PAGINA});

  /* ------------------------------------------------------------------ */
  /* Elementos de la pantalla                                             */
  /* ------------------------------------------------------------------ */

  var grid = document.getElementById('productos-grid');
  var contenedorEstado = document.getElementById('productos-estado');
  var plantillaProducto = document.getElementById('plantilla-producto');
  var plantillaCategoria = document.getElementById('plantilla-categoria');
  var plantillaMarca = document.getElementById('plantilla-marca');

  var chips = document.getElementById('category-chips');
  var listaMarcas = document.getElementById('marcas-lista');

  var inputBusqueda = document.getElementById('busqueda-header');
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

  var usuarioNombre = document.getElementById('usuario-nombre');
  var usuarioNombreMenu = document.getElementById('usuario-nombre-menu');
  var usuarioRol = document.getElementById('usuario-rol');
  var usuarioRolMenu = document.getElementById('usuario-rol-menu');
  var carritoCantidad = document.getElementById('carrito-cantidad');
  var carritoTotal = document.getElementById('carrito-total');
  var cerrarSesion = document.getElementById('cerrar-sesion');

  var ofertaTitulo = document.getElementById('oferta-titulo');
  var ofertaVigencia = document.getElementById('oferta-vigencia');
  var ofertaDescuento = document.getElementById('oferta-descuento');
  var promoCodigo = document.getElementById('promo-codigo');
  var preventaTitulo = document.getElementById('preventa-titulo');
  var preventaDescripcion = document.getElementById('preventa-descripcion');
  var preventaPrecio = document.getElementById('preventa-precio');
  var preventaProductoId = null;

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
  /* Sesión (header)                                                     */
  /* ------------------------------------------------------------------ */

  function pintarSesion() {
    var usuario = L.auth.getUsuario();
    if (usuario) {
      var nombre = [usuario.first_name, usuario.last_name].filter(Boolean).join(' ') || usuario.email;
      var rol = usuario.role === 'admin' ? 'Rol: Administrador' : 'Rol: Cliente';
      texto(usuarioNombre, nombre);
      texto(usuarioNombreMenu, nombre);
      texto(usuarioRol, rol);
      texto(usuarioRolMenu, rol);
    } else {
      texto(usuarioNombre, 'Invitado');
      texto(usuarioNombreMenu, 'Invitado');
      texto(usuarioRol, 'Sin sesión');
      texto(usuarioRolMenu, 'Sin sesión');
    }
  }

  function cargarCarrito() {
    if (!esCliente()) {
      texto(carritoCantidad, '0');
      texto(carritoTotal, format.dinero(0));
      return;
    }
    L.api.request('GET', '/carrito').then(function (carrito) {
      var items = (carrito && carrito.items) || [];
      var unidades = items.reduce(function (suma, item) {
        return suma + (numero(item.quantity) || 0);
      }, 0);
      texto(carritoCantidad, format.numero(unidades));
      // con el carrito vacío el API devuelve solo el envío (₡2 000): se muestra ₡0
      var total = items.length && carrito && carrito.total !== undefined ? carrito.total : 0;
      texto(carritoTotal, format.dinero(total));
    }).catch(function () {
      texto(carritoCantidad, '0');
      texto(carritoTotal, format.dinero(0));
    });
  }

  if (cerrarSesion) {
    cerrarSesion.addEventListener('click', function (evento) {
      evento.preventDefault();
      L.auth.logout();
    });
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
        lista.forEach(function (marca) {
          var clon = plantillaMarca.content.cloneNode(true);
          var etiqueta = clon.querySelector('label');
          var input = clon.querySelector('input');
          input.setAttribute('data-marca-id', marca.id);
          if (estado.filtros.marca_id && Number(estado.filtros.marca_id) === Number(marca.id)) {
            input.checked = true;
          }
          texto(clon.querySelector('[data-marca-nombre]'), marca.name);
          etiqueta.setAttribute('title', marca.name);
          listaMarcas.appendChild(clon);
        });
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
        this.classList.add('hidden');
      };
    } else {
      imagen.removeAttribute('src');
      imagen.classList.add('hidden');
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
    if (estado.filtros.busqueda) {
      etiquetas.push({clave: 'busqueda', texto: 'Búsqueda: ' + estado.filtros.busqueda});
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
        if (etiqueta.clave === 'precio_min' && inputPrecioMin) {
          inputPrecioMin.value = '';
        }
        if (etiqueta.clave === 'precio_max' && inputPrecioMax) {
          inputPrecioMax.value = '';
        }
        if (etiqueta.clave === 'marca_id') {
          var entrada = document.querySelector('#marcas-lista input[data-marca-id="' + etiqueta.valor + '"]');
          if (entrada) {
            entrada.checked = false;
          }
        }
        marcarChipActivo();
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

  function pintarPaginacion(totalVisibles) {
    if (!contenedorNumeros) {
      return;
    }
    contenedorNumeros.innerHTML = '';

    var pagina = paginacion.pagina;
    var maximo = estado.paginaMaximaConocida;

    for (var numeroPagina = 1; numeroPagina <= maximo; numeroPagina += 1) {
      (function (n) {
        var boton = document.createElement('button');
        boton.type = 'button';
        boton.textContent = String(n);
        boton.className = 'w-9 h-9 rounded-lg font-label-md text-label-md font-bold transition-colors';
        if (n === pagina) {
          boton.classList.add('bg-primary', 'text-on-primary', 'shadow-sm');
        } else {
          boton.classList.add('bg-surface-container-low', 'hover:bg-surface-container', 'text-on-surface');
        }
        boton.addEventListener('click', function () {
          paginacion.irA(n);
          cargarProductos();
        });
        contenedorNumeros.appendChild(boton);
      })(numeroPagina);
    }

    if (btnAnterior) {
      btnAnterior.disabled = !paginacion.hayAnterior;
    }
    if (btnSiguiente) {
      btnSiguiente.disabled = !paginacion.haySiguiente;
    }

    var desde = totalVisibles ? (pagina - 1) * TAMANO_PAGINA + 1 : 0;
    var hasta = desde + totalVisibles - 1;
    texto(etiquetaMostrando, 'Mostrando ' + format.numero(desde) + '-' + format.numero(hasta));
    if (etiquetaTotal) {
      texto(etiquetaTotal, 'juegos de mesa en esta página');
    }
  }

  function cargarProductos() {
    if (!grid) {
      return;
    }
    ui.cargando(contenedorEstado, {mensaje: 'Cargando productos…'});

    var esOfertas = estado.modo === 'ofertas';
    var peticion;
    if (esOfertas) {
      peticion = L.api.request('GET', '/productos/ofertas', {query: {cantidad: 8}});
    } else {
      var query = {
        busqueda: estado.filtros.busqueda || undefined,
        marca_id: estado.filtros.marca_id || undefined,
        categoria_id: estado.filtros.categoria_id || undefined,
        precio_min: estado.filtros.precio_min || undefined,
        precio_max: estado.filtros.precio_max || undefined,
        orden: estado.filtros.orden,
        offset: paginacion.query().offset,
        limit: paginacion.query().limit
      };
      peticion = L.api.request('GET', '/productos', {query: query});
    }

    peticion.then(function (productos) {
      var lista = Array.isArray(productos) ? productos : [];
      var visibles = esOfertas ? lista : paginacion.aplicar(lista);
      if (!esOfertas && paginacion.haySiguiente) {
        estado.paginaMaximaConocida = Math.max(estado.paginaMaximaConocida, paginacion.pagina + 1);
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
      pintarPaginacion(visibles.length);
      pintarFiltrosActivos();
    }).catch(function (error) {
      grid.innerHTML = '';
      ui.error(contenedorEstado, {
        mensaje: 'No se pudo cargar el catálogo',
        detalle: mensajeError(error, 'Intenta de nuevo en unos segundos.'),
        reintentar: cargarProductos
      });
    });
  }

  function recargar() {
    paginacion.reiniciar();
    estado.paginaMaximaConocida = 1;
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
    L.api.request('GET', '/productos', {query: {limit: 500, offset: 0}})
      .then(function (productos) {
        var lista = Array.isArray(productos) ? productos : [];
        var preventa = lista.filter(function (producto) { return producto.is_preorder; })[0];
        if (!preventa) {
          preventaProductoId = null;
          texto(preventaTitulo, 'Sin preventas por ahora');
          texto(preventaDescripcion, 'No hay preventas disponibles en este momento.');
          texto(preventaPrecio, 'no disponible');
          if (btnPreventa) {
            btnPreventa.disabled = true;
          }
          return;
        }
        preventaProductoId = preventa.id;
        texto(preventaTitulo, preventa.name);
        texto(preventaDescripcion, preventa.description || 'Reserva este título antes de su lanzamiento.');
        texto(preventaPrecio, format.dinero(precioFinal(preventa)));
        if (preventa.release_date) {
          texto(preventaDescripcion, 'Lanzamiento: ' + format.fechaCalendario(preventa.release_date) + '. ' +
            (preventa.description || 'Reserva antes del lanzamiento.'));
        }
        if (btnPreventa) {
          btnPreventa.disabled = false;
        }
      })
      .catch(function () {
        preventaProductoId = null;
        texto(preventaTitulo, 'Preventas no disponibles');
        texto(preventaPrecio, 'no disponible');
        if (btnPreventa) {
          btnPreventa.disabled = true;
        }
      });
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
      cargarCarrito();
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
      ui.fallo('Inicia sesión para reservar una preventa.');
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
    }).catch(function (error) {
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
      estado.filtros.marca_id = input.checked ? input.getAttribute('data-marca-id') : '';
      recargar();
    });
  }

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
      estado.filtros.busqueda = '';
      estado.filtros.categoria_id = '';
      estado.filtros.marca_id = '';
      estado.filtros.precio_min = '';
      estado.filtros.precio_max = '';
      estado.filtros.orden = 'nombre_asc';
      if (inputBusqueda) {
        inputBusqueda.value = '';
      }
      if (inputPrecioMin) {
        inputPrecioMin.value = '';
      }
      if (inputPrecioMax) {
        inputPrecioMax.value = '';
      }
      if (selectOrden) {
        selectOrden.value = 'nombre_asc';
      }
      listaMarcas.querySelectorAll('input[data-marca-id]').forEach(function (input) {
        input.checked = false;
      });
      marcarChipActivo();
      recargar();
    });
  }

  if (selectOrden) {
    selectOrden.addEventListener('change', function () {
      estado.filtros.orden = selectOrden.value || 'nombre_asc';
      recargar();
    });
  }

  var temporizadorBusqueda = null;
  if (inputBusqueda) {
    inputBusqueda.addEventListener('input', function () {
      window.clearTimeout(temporizadorBusqueda);
      temporizadorBusqueda = window.setTimeout(function () {
        estado.filtros.busqueda = inputBusqueda.value.trim();
        recargar();
      }, 400);
    });
  }

  if (btnOfertas) {
    btnOfertas.addEventListener('click', function () {
      estado.modo = estado.modo === 'ofertas' ? 'productos' : 'ofertas';
      recargar();
      grid.scrollIntoView({behavior: 'smooth', block: 'start'});
    });
  }

  if (btnPreventa) {
    btnPreventa.addEventListener('click', reservarPreventa);
  }

  if (btnAnterior) {
    btnAnterior.addEventListener('click', function () {
      if (paginacion.anterior()) {
        cargarProductos();
      }
    });
  }

  if (btnSiguiente) {
    btnSiguiente.addEventListener('click', function () {
      if (paginacion.siguiente()) {
        estado.paginaMaximaConocida = Math.max(estado.paginaMaximaConocida, paginacion.pagina + 1);
        cargarProductos();
      }
    });
  }

  /* ------------------------------------------------------------------ */
  /* Parámetros de la URL                                                 */
  /* ------------------------------------------------------------------ */

  function leerParametros() {
    var parametros = new URLSearchParams(window.location.search);
    var busqueda = parametros.get('busqueda');
    var categoria = parametros.get('categoria_id');
    var marca = parametros.get('marca_id');
    var orden = parametros.get('orden');

    if (busqueda) {
      estado.filtros.busqueda = busqueda;
      if (inputBusqueda) {
        inputBusqueda.value = busqueda;
      }
    }
    if (categoria) {
      estado.filtros.categoria_id = categoria;
    }
    if (marca) {
      estado.filtros.marca_id = marca;
    }
    if (orden && ['nombre_asc', 'nombre_desc', 'precio_asc', 'precio_desc'].indexOf(orden) !== -1) {
      estado.filtros.orden = orden;
      if (selectOrden) {
        selectOrden.value = orden;
      }
    }
  }

  /* ------------------------------------------------------------------ */
  /* Arranque                                                             */
  /* ------------------------------------------------------------------ */

  pintarSesion();
  cargarCarrito();
  leerParametros();
  marcarChipActivo();
  cargarCategorias();
  cargarMarcas();
  cargarOfertas();
  cargarPromociones();
  cargarPreventa();
  cargarProductos();
})();
