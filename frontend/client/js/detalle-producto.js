/* =====================================================================
   Ludikard · Cliente · detalle-producto.js
   ---------------------------------------------------------------------
   C3 · Detalle de producto contra la API real.

   - `GET /productos/{id}` (el id va en `?id=` de la URL).
   - `GET /resenas/producto/{id}` para las reseñas y el histograma.
   - `GET /productos?categoria_id=…` para los juegos relacionados.
   - `POST /carrito/items` y `POST /resenas` **solo con sesión de cliente**;
     sin sesión se invita a iniciar sesión.

   Todo el texto que viene de la API se inserta con `textContent` (o con
   `Ludikard.ui.escapar`); nunca crudo en `innerHTML`.
   ===================================================================== */

(function () {
  'use strict';

  var L = window.Ludikard;
  var format = L.format;
  var ui = L.ui;

  var estado = {
    producto: null,
    cantidad: 1,
    calificacion: 5,
    imagenes: [],
    preventa: null
  };

  /* ------------------------------------------------------------------ */
  /* Elementos de la pantalla                                             */
  /* ------------------------------------------------------------------ */

  var detalleEstado = document.getElementById('detalle-estado');

  var mainGalleryImg = document.getElementById('mainGalleryImg');
  var galeriaThumbs = document.getElementById('galeria-thumbs');
  var plantillaMiniatura = document.getElementById('plantilla-miniatura');
  var badgeExpansion = document.getElementById('badge-expansion');
  var badgeDescuento = document.getElementById('badge-descuento');

  var migaProducto = document.getElementById('miga-producto');
  var productoGtin = document.getElementById('producto-gtin');
  var productoMarca = document.getElementById('producto-marca');
  var productoEditorial = document.getElementById('producto-editorial');
  var productoStock = document.getElementById('producto-stock');
  var productoStockTexto = document.getElementById('producto-stock-texto');
  var productoNombre = document.getElementById('producto-nombre');
  var productoEstrellas = document.getElementById('producto-estrellas');
  var productoCalificacion = document.getElementById('producto-calificacion');
  var productoResenasCount = document.getElementById('producto-resenas-count');

  var avisoExpansion = document.getElementById('aviso-expansion');
  var enlaceJuegoBase = document.getElementById('enlace-juego-base');
  var enlaceJuegoBaseTexto = document.getElementById('enlace-juego-base-texto');

  var productoPrecio = document.getElementById('producto-precio');
  var productoPrecioOriginal = document.getElementById('producto-precio-original');
  var productoAhorro = document.getElementById('producto-ahorro');
  var productoDescripcion = document.getElementById('producto-descripcion');
  var productoCodigo = document.getElementById('producto-codigo');

  var stockLimite = document.getElementById('stock-limite');
  var qtyVal = document.getElementById('qtyVal');
  var btnDecrease = document.getElementById('btnDecrease');
  var btnIncrease = document.getElementById('btnIncrease');
  var btnAgregarCarrito = document.getElementById('btn-agregar-carrito');
  var addBtnLabel = document.getElementById('addBtnLabel');

  var crossSellEstado = document.getElementById('cross-sell-estado');
  var crossSellGrid = document.getElementById('cross-sell-grid');
  var plantillaCrossSell = document.getElementById('plantilla-cross-sell');
  var enlaceColeccion = document.getElementById('enlace-coleccion');
  var enlaceColeccionTexto = document.getElementById('enlace-coleccion-texto');

  var resenasPromedio = document.getElementById('resenas-promedio');
  var resenasEstrellas = document.getElementById('resenas-estrellas');
  var resenasTitulo = document.getElementById('resenas-titulo');
  var resenasRecomienda = document.getElementById('resenas-recomienda');
  var resenasEstado = document.getElementById('resenas-estado');
  var resenasGrid = document.getElementById('resenas-grid');
  var plantillaResena = document.getElementById('plantilla-resena');

  var reviewForm = document.getElementById('reviewForm');
  var starPicker = document.getElementById('starPicker');
  var ratingLabel = document.getElementById('ratingLabel');
  var reviewText = document.getElementById('reviewText');
  var charCounter = document.getElementById('charCounter');
  var submitReviewBtn = document.getElementById('submitReviewBtn');

  var avisoPreventa = document.getElementById('aviso-preventa');
  var preventaTitulo = document.getElementById('preventa-titulo');
  var preventaDetalle = document.getElementById('preventa-detalle');
  var btnNotificarme = document.getElementById('btn-notificarme');
  var btnNotificarmeLabel = document.getElementById('btn-notificarme-label');

  var buscador = document.getElementById('busqueda-header');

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

  function numero(valor) {
    var n = Number(valor);
    return isFinite(n) ? n : null;
  }

  function mensajeError(error, porDefecto) {
    if (error && error.mensaje) {
      return error.mensaje;
    }
    return porDefecto || 'Ocurrió un error inesperado.';
  }

  function esCliente() {
    return L.auth.esCliente();
  }

  /** `price` es el precio regular; el descuento es una fracción (0..1). */
  function precioRegular(producto) {
    return numero(producto.price) || 0;
  }

  function fraccionDescuento(producto) {
    var d = numero(producto.discount);
    return d && d > 0 ? d : 0;
  }

  function precioFinal(producto) {
    return Math.round(precioRegular(producto) * (1 - fraccionDescuento(producto)));
  }

  function porcentajeDescuento(producto) {
    var fraccion = fraccionDescuento(producto);
    return fraccion ? format.fraccionAPorcentaje(fraccion) : 0;
  }

  function stock(producto) {
    var s = numero(producto.stock_total);
    if (s === null) {
      s = numero(producto.disponibilidad);
    }
    return s === null ? 0 : s;
  }

  /** Dibuja las estrellas (rellenas / vacías) de una calificación. */
  function pintarEstrellas(contenedor, valor, clase) {
    if (!contenedor) {
      return;
    }
    contenedor.innerHTML = '';
    var puntos = valor === null || valor === undefined ? 0 : Number(valor);
    for (var i = 1; i <= 5; i += 1) {
      var icono = document.createElement('span');
      icono.className = 'material-symbols-outlined ' + (clase || 'text-[18px]');
      icono.style.fontVariationSettings = "'FILL' " + (puntos >= i - 0.25 ? '1' : '0');
      icono.textContent = 'star';
      contenedor.appendChild(icono);
    }
  }

  function iniciales(nombre) {
    var partes = String(nombre || '').trim().split(/\s+/).filter(Boolean);
    if (!partes.length) {
      return '—';
    }
    var primera = partes[0].charAt(0);
    var segunda = partes.length > 1 ? partes[1].charAt(0) : '';
    return (primera + segunda).toUpperCase();
  }

  /* ------------------------------------------------------------------ */
  /* Preventa: botón «Notificarme»                                        */
  /* ------------------------------------------------------------------ */

  /**
   * El producto admite preventa cuando el backend lo marca como
   * `is_preorder` o cuando su lanzamiento es futuro.
   */
  function admitePreventa(producto) {
    if (!producto) {
      return false;
    }
    if (producto.is_preorder) {
      return true;
    }
    if (producto.release_date) {
      var lanzamiento = new Date(producto.release_date + 'Z');
      return !isNaN(lanzamiento.getTime()) && lanzamiento.getTime() > Date.now();
    }
    return false;
  }

  function pintarEstadoPreventa(suscripcion) {
    if (!avisoPreventa) {
      return;
    }
    if (suscripcion) {
      texto(preventaTitulo, 'Ya estás en la lista de este lanzamiento');
      texto(preventaDetalle, 'Estado: ' + (suscripcion.estado || 'pendiente') +
        (suscripcion.fecha_registro ? ' · ' + format.fecha(suscripcion.fecha_registro) : '') +
        '. Te avisamos cuando salga.');
      texto(btnNotificarmeLabel, 'Ya estás suscrito');
      if (btnNotificarme) {
        btnNotificarme.disabled = true;
      }
      return;
    }
    texto(preventaTitulo, '¿Quieres que te avisemos cuando salga?');
    texto(preventaDetalle, 'Déjanos tu correo y te notificamos el lanzamiento.');
    texto(btnNotificarmeLabel, 'Notificarme');
    if (btnNotificarme) {
      btnNotificarme.disabled = false;
    }
  }

  /** `GET /preventas/mias`: ya inscrito → se muestra el estado. */
  function cargarEstadoPreventa(productoId) {
    if (!esCliente()) {
      return Promise.resolve(null);
    }
    return L.api.request('GET', '/preventas/mias').then(function (preventas) {
      var lista = Array.isArray(preventas) ? preventas : [];
      var suscripcion = lista.filter(function (preventa) {
        return Number(preventa.product_id) === Number(productoId);
      })[0] || null;
      estado.preventa = suscripcion;
      pintarEstadoPreventa(suscripcion);
      return suscripcion;
    }).catch(function () {
      return null;
    });
  }

  function notificarme() {
    if (!estado.producto) {
      return;
    }
    if (!esCliente()) {
      ui.fallo('Inicia sesión para recibir el aviso de la preventa.');
      return;
    }
    var usuario = L.auth.getUsuario() || {};
    if (btnNotificarme) {
      btnNotificarme.disabled = true;
    }
    L.api.request('POST', '/preventas', {
      body: {
        product_id: estado.producto.id,
        canal_preferido: 'correo',
        correo: usuario.email || null
      }
    }).then(function () {
      ui.exito('Te avisaremos cuando salga el producto.');
      return cargarEstadoPreventa(estado.producto.id);
    }).catch(function (error) {
      if (error && error.status === 409) {
        ui.toast('Ya estás suscrito a esta preventa.', 'info');
        return cargarEstadoPreventa(estado.producto.id);
      }
      ui.fallo(mensajeError(error, 'No se pudo registrar la preventa.'));
      if (btnNotificarme) {
        btnNotificarme.disabled = false;
      }
    });
  }

  if (btnNotificarme) {
    btnNotificarme.addEventListener('click', notificarme);
  }

  if (buscador) {
    buscador.addEventListener('keydown', function (evento) {
      if (evento.key !== 'Enter') {
        return;
      }
      evento.preventDefault();
      var termino = buscador.value.trim();
      window.location.href = termino
        ? 'catalogo.html?busqueda=' + encodeURIComponent(termino)
        : 'catalogo.html';
    });
  }

  /* ------------------------------------------------------------------ */
  /* Galería                                                              */
  /* ------------------------------------------------------------------ */

  function pintarGaleria(urls) {
    estado.imagenes = Array.isArray(urls) ? urls.filter(Boolean) : [];
    if (!mainGalleryImg) {
      return;
    }
    if (!estado.imagenes.length) {
      mainGalleryImg.removeAttribute('src');
      mainGalleryImg.setAttribute('alt', 'Sin imágenes disponibles');
      mainGalleryImg.classList.add('hidden');
      if (galeriaThumbs) {
        galeriaThumbs.innerHTML = '';
      }
      return;
    }
    mainGalleryImg.classList.remove('hidden');
    mainGalleryImg.setAttribute('src', estado.imagenes[0]);
    mainGalleryImg.setAttribute('alt', estado.producto ? estado.producto.name : '');
    mainGalleryImg.setAttribute('data-alt', estado.producto ? estado.producto.name : '');
    mainGalleryImg.onerror = function () {
      ui.imagenRespaldo(this);
    };

    if (!galeriaThumbs || !plantillaMiniatura) {
      return;
    }
    galeriaThumbs.innerHTML = '';
    estado.imagenes.slice(0, 4).forEach(function (url, indice) {
      var clon = plantillaMiniatura.content.cloneNode(true);
      var boton = clon.querySelector('.gallery-thumb');
      var imagen = clon.querySelector('img');
      boton.setAttribute('data-imagen-indice', String(indice));
      imagen.setAttribute('src', url);
      imagen.setAttribute('alt', (estado.producto ? estado.producto.name : '') + ' (imagen ' + (indice + 1) + ')');
      imagen.setAttribute('data-alt', estado.producto ? estado.producto.name : '');
      imagen.onerror = function () {
        ui.imagenRespaldo(this);
      };
      if (indice === 0) {
        boton.classList.remove('opacity-70');
        boton.classList.add('ring-2', 'ring-primary', 'opacity-100');
      }
      galeriaThumbs.appendChild(clon);
    });
  }

  if (galeriaThumbs) {
    galeriaThumbs.addEventListener('click', function (evento) {
      var boton = evento.target.closest('.gallery-thumb');
      if (!boton || !mainGalleryImg) {
        return;
      }
      var indice = Number(boton.getAttribute('data-imagen-indice')) || 0;
      var url = estado.imagenes[indice];
      if (!url) {
        return;
      }
      mainGalleryImg.setAttribute('src', url);
      galeriaThumbs.querySelectorAll('.gallery-thumb').forEach(function (otro) {
        otro.classList.remove('ring-2', 'ring-primary', 'opacity-100');
        otro.classList.add('opacity-70');
      });
      boton.classList.remove('opacity-70');
      boton.classList.add('ring-2', 'ring-primary', 'opacity-100');
    });
  }

  /* ------------------------------------------------------------------ */
  /* Producto                                                             */
  /* ------------------------------------------------------------------ */

  function pintarCantidad() {
    texto(qtyVal, format.numero(estado.cantidad));
    var producto = estado.producto;
    if (producto) {
      var total = precioFinal(producto) * estado.cantidad;
      texto(addBtnLabel, 'Agregar al Carrito (' + format.dinero(total) + ')');
    }
    if (btnDecrease) {
      btnDecrease.disabled = estado.cantidad <= 1;
    }
    if (btnIncrease) {
      btnIncrease.disabled = !producto || estado.cantidad >= stock(producto);
    }
  }

  function cambiarCantidad(delta) {
    var producto = estado.producto;
    if (!producto) {
      return;
    }
    var nueva = estado.cantidad + delta;
    var maximo = stock(producto);
    if (maximo > 0 && nueva > maximo) {
      nueva = maximo;
    }
    if (nueva < 1) {
      nueva = 1;
    }
    estado.cantidad = nueva;
    pintarCantidad();
  }

  if (btnDecrease) {
    btnDecrease.addEventListener('click', function () {
      cambiarCantidad(-1);
    });
  }
  if (btnIncrease) {
    btnIncrease.addEventListener('click', function () {
      cambiarCantidad(1);
    });
  }

  function pintarProducto(producto) {
    estado.producto = producto;

    texto(migaProducto, producto.name);
    texto(productoNombre, producto.name);
    document.title = producto.name + ' | Ludikard';

    texto(productoGtin, 'GTIN: ' + (producto.gtin || 'no disponible'));
    texto(productoCodigo, 'GTIN: ' + (producto.gtin || 'no disponible'));

    if (producto.brand_name) {
      texto(productoMarca, 'Editorial: ' + producto.brand_name);
      texto(enlaceColeccionTexto, 'Ver más de ' + producto.brand_name);
      if (productoEditorial) {
        productoEditorial.setAttribute('href', 'catalogo.html?marca_id=' + encodeURIComponent(producto.brand));
      }
      if (enlaceColeccion) {
        enlaceColeccion.setAttribute('href', 'catalogo.html?marca_id=' + encodeURIComponent(producto.brand));
      }
    }

    var unidades = stock(producto);
    if (unidades > 0) {
      texto(productoStockTexto, 'En Stock: ' + format.numero(unidades) + ' unidades disponibles');
      mostrar(productoStock);
    } else {
      ocultar(productoStock);
    }
    texto(stockLimite, unidades > 0 ? 'Límite stock: ' + format.numero(unidades) + ' máx.' : 'Sin stock disponible');

    if (producto.is_expansion) {
      mostrar(badgeExpansion);
    }
    var descuento = fraccionDescuento(producto);
    if (descuento) {
      texto(badgeDescuento, '-' + format.numero(porcentajeDescuento(producto)) + '% DESCUENTO');
      mostrar(badgeDescuento);
    }

    var calificacion = numero(producto.calificacion_promedio);
    pintarEstrellas(productoEstrellas, calificacion, 'text-[18px]');
    texto(productoCalificacion, calificacion === null ? '—' : calificacion.toFixed(1));

    var totalResenas = numero(producto.resenas_count) || 0;
    texto(productoResenasCount, totalResenas
      ? format.numero(totalResenas) + (totalResenas === 1 ? ' valoración' : ' valoraciones')
      : 'Sin valoraciones');

    texto(productoPrecio, format.dinero(precioFinal(producto)));
    if (descuento) {
      texto(productoPrecioOriginal, format.dinero(precioRegular(producto)));
      mostrar(productoPrecioOriginal);
      texto(productoAhorro, 'Ahorras ' + format.dinero(precioRegular(producto) - precioFinal(producto)) +
        ' (-' + format.numero(porcentajeDescuento(producto)) + '%)');
      mostrar(productoAhorro);
    } else {
      ocultar(productoPrecioOriginal);
      ocultar(productoAhorro);
    }

    texto(productoDescripcion, producto.description || 'Descripción no disponible.');

    if (producto.is_expansion && producto.base_game_id) {
      mostrar(avisoExpansion);
      texto(enlaceJuegoBaseTexto, 'Ver Juego Base');
      if (enlaceJuegoBase) {
        enlaceJuegoBase.setAttribute('href', 'detalle-producto.html?id=' + encodeURIComponent(producto.base_game_id));
      }
      L.api.request('GET', '/productos/' + encodeURIComponent(producto.base_game_id))
        .then(function (base) {
          texto(enlaceJuegoBaseTexto, 'Ver Juego Base (' + format.dinero(precioFinal(base)) + ')');
        })
        .catch(function () {
          texto(enlaceJuegoBaseTexto, 'Ver Juego Base');
        });
    } else {
      ocultar(avisoExpansion);
    }

    pintarGaleria(producto.image_urls);

    estado.cantidad = 1;
    pintarCantidad();

    if (!unidades) {
      if (btnAgregarCarrito) {
        btnAgregarCarrito.disabled = true;
        btnAgregarCarrito.classList.remove('bg-primary', 'hover:bg-primary-container', 'text-on-primary');
        btnAgregarCarrito.classList.add('bg-surface-container', 'text-outline', 'cursor-not-allowed');
      }
      texto(addBtnLabel, 'Agotado');
    }

    // Preventa / lanzamiento futuro: botón «Notificarme».
    if (avisoPreventa) {
      if (admitePreventa(producto)) {
        avisoPreventa.classList.remove('hidden');
        avisoPreventa.classList.add('flex');
        pintarEstadoPreventa(estado.preventa);
        if (!estado.preventa) {
          cargarEstadoPreventa(producto.id);
        }
      } else {
        avisoPreventa.classList.add('hidden');
        avisoPreventa.classList.remove('flex');
      }
    }
  }

  /* ------------------------------------------------------------------ */
  /* Carrito                                                              */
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

  if (btnAgregarCarrito) {
    btnAgregarCarrito.addEventListener('click', function () {
      if (!estado.producto) {
        return;
      }
      agregarAlCarrito(estado.producto.id, estado.cantidad);
    });
  }

  /* ------------------------------------------------------------------ */
  /* Juegos relacionados                                                  */
  /* ------------------------------------------------------------------ */

  function pintarRelacionado(producto, etiqueta, subtitulo) {
    if (!plantillaCrossSell) {
      return null;
    }
    var clon = plantillaCrossSell.content.cloneNode(true);
    var tarjeta = clon.querySelector('[data-producto-relacionado]');
    tarjeta.setAttribute('data-producto-relacionado', producto.id);

    var imagen = clon.querySelector('[data-imagen]');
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

    texto(clon.querySelector('[data-etiqueta-relacionado]'), etiqueta || 'RELACIONADO');
    texto(clon.querySelector('[data-stock-relacionado]'), 'STOCK: ' + format.numero(stock(producto)) + ' UNID.');
    texto(clon.querySelector('[data-subtitulo-relacionado]'), subtitulo || '');
    texto(clon.querySelector('[data-nombre-relacionado]'), producto.name);
    texto(clon.querySelector('[data-descripcion-relacionado]'), producto.description || 'Sin descripción.');
    texto(clon.querySelector('[data-precio-relacionado]'), format.dinero(precioFinal(producto)));

    var boton = clon.querySelector('[data-agregar-relacionado]');
    boton.setAttribute('data-agregar-relacionado', producto.id);

    return clon;
  }

  function cargarRelacionados() {
    if (!crossSellGrid) {
      return;
    }
    ui.cargando(crossSellEstado, {mensaje: 'Cargando juegos relacionados…'});

    var producto = estado.producto;
    var consultas = [];

    if (producto && producto.base_game_id) {
      consultas.push(L.api.request('GET', '/productos/' + encodeURIComponent(producto.base_game_id))
        .then(function (base) {
          return {producto: base, etiqueta: 'JUEGO BASE', subtitulo: 'Obligatorio para expansiones'};
        })
        .catch(function () {
          return null;
        }));
    }

    var categoriaId = producto && Array.isArray(producto.category_ids) && producto.category_ids.length
      ? producto.category_ids[0]
      : null;
    if (categoriaId) {
      consultas.push(L.api.request('GET', '/productos', {
        query: {categoria_id: categoriaId, limit: 9, offset: 0}
      }).then(function (lista) {
        var otros = (Array.isArray(lista) ? lista : []).filter(function (otro) {
          return !producto || otro.id !== producto.id;
        }).slice(0, 3);
        return otros.map(function (otro) {
          return {
            producto: otro,
            etiqueta: otro.is_expansion ? 'EXPANSIÓN' : 'RELACIONADO',
            subtitulo: (otro.category_names || []).join(' · ')
          };
        });
      }).catch(function () {
        return [];
      }));
    }

    if (!consultas.length) {
      crossSellEstado.innerHTML = '';
      ui.vacio(crossSellEstado, {mensaje: 'No hay juegos relacionados'});
      return;
    }

    Promise.all(consultas).then(function (resultados) {
      var tarjetas = [];
      resultados.forEach(function (resultado) {
        if (!resultado) {
          return;
        }
        if (Array.isArray(resultado)) {
          tarjetas = tarjetas.concat(resultado);
        } else {
          tarjetas.push(resultado);
        }
      });

      crossSellEstado.innerHTML = '';
      crossSellGrid.innerHTML = '';
      if (!tarjetas.length) {
        ui.vacio(crossSellEstado, {mensaje: 'No hay juegos relacionados'});
        return;
      }
      tarjetas.forEach(function (tarjeta) {
        var clon = pintarRelacionado(tarjeta.producto, tarjeta.etiqueta, tarjeta.subtitulo);
        if (clon) {
          crossSellGrid.appendChild(clon);
        }
      });
    }).catch(function (error) {
      crossSellEstado.innerHTML = '';
      ui.error(crossSellEstado, {
        mensaje: 'No se pudieron cargar los juegos relacionados',
        detalle: mensajeError(error, 'Intenta de nuevo en unos segundos.'),
        reintentar: cargarRelacionados
      });
    });
  }

  if (crossSellGrid) {
    crossSellGrid.addEventListener('click', function (evento) {
      var boton = evento.target.closest('[data-agregar-relacionado]');
      if (boton) {
        evento.preventDefault();
        agregarAlCarrito(boton.getAttribute('data-agregar-relacionado'), 1);
        return;
      }
      var tarjeta = evento.target.closest('[data-producto-relacionado]');
      if (tarjeta) {
        var id = tarjeta.getAttribute('data-producto-relacionado');
        if (id) {
          window.location.href = 'detalle-producto.html?id=' + encodeURIComponent(id);
        }
      }
    });
  }

  /* ------------------------------------------------------------------ */
  /* Reseñas                                                              */
  /* ------------------------------------------------------------------ */

  function pintarHistograma(resenas) {
    var conteo = {1: 0, 2: 0, 3: 0, 4: 0, 5: 0};
    var total = 0;
    (resenas || []).forEach(function (resena) {
      var score = Number(resena.score);
      if (score >= 1 && score <= 5) {
        conteo[score] += 1;
        total += 1;
      }
    });

    for (var estrellas = 1; estrellas <= 5; estrellas += 1) {
      var porcentaje = total ? Math.round((conteo[estrellas] / total) * 100) : 0;
      var barra = document.getElementById('hist-barra-' + estrellas);
      var etiqueta = document.getElementById('hist-pct-' + estrellas);
      if (barra) {
        barra.style.width = porcentaje + '%';
      }
      texto(etiqueta, porcentaje + '%');
    }
    return {conteo: conteo, total: total};
  }

  function pintarResenas(resenas) {
    var lista = Array.isArray(resenas) ? resenas : [];

    var histograma = pintarHistograma(lista);
    var promedio = lista.length
      ? lista.reduce(function (suma, resena) {
        return suma + (Number(resena.score) || 0);
      }, 0) / lista.length
      : null;

    texto(resenasPromedio, promedio === null ? '—' : promedio.toFixed(1));
    pintarEstrellas(resenasEstrellas, promedio, 'text-[16px]');

    if (!lista.length) {
      texto(resenasTitulo, 'Sin reseñas aún');
      texto(resenasRecomienda, 'Todavía no hay reseñas de otros jugadores.');
    } else {
      var positivas = histograma.conteo[4] + histograma.conteo[5];
      var porcentajeRecomendacion = Math.round((positivas / histograma.total) * 100);
      texto(resenasTitulo, lista.length + (lista.length === 1 ? ' reseña publicada' : ' reseñas publicadas'));
      texto(resenasRecomienda, porcentajeRecomendacion + '% de los jugadores que reseñaron recomiendan este producto.');
    }

    if (!resenasGrid || !plantillaResena) {
      return;
    }

    resenasEstado.innerHTML = '';
    resenasGrid.innerHTML = '';
    if (!lista.length) {
      ui.vacio(resenasEstado, {
        mensaje: 'Este producto todavía no tiene reseñas',
        detalle: 'Sé la primera persona en opinar.'
      });
      return;
    }

    lista.forEach(function (resena) {
      var clon = plantillaResena.content.cloneNode(true);
      texto(clon.querySelector('[data-iniciales-resena]'), iniciales(resena.user_name));
      texto(clon.querySelector('[data-autor-resena]'), resena.user_name || 'Usuario');
      texto(clon.querySelector('[data-fecha-resena]'), format.fecha(resena.created_at));
      var estrellas = clon.querySelector('[data-estrellas-resena]');
      pintarEstrellas(estrellas, Number(resena.score), 'text-[18px]');
      texto(clon.querySelector('[data-contenido-resena]'), resena.content || 'Sin comentario.');
      texto(clon.querySelector('[data-metrica-resena]'), Number(resena.score) + ' de 5 estrellas');
      resenasGrid.appendChild(clon);
    });
  }

  function cargarResenas(productoId) {
    if (!resenasEstado) {
      return;
    }
    ui.cargando(resenasEstado, {mensaje: 'Cargando reseñas…'});
    L.api.request('GET', '/resenas/producto/' + encodeURIComponent(productoId))
      .then(function (resenas) {
        pintarResenas(resenas);
      })
      .catch(function (error) {
        resenasEstado.innerHTML = '';
        ui.error(resenasEstado, {
          mensaje: 'No se pudieron cargar las reseñas',
          detalle: mensajeError(error, 'Intenta de nuevo en unos segundos.'),
          reintentar: function () {
            cargarResenas(productoId);
          }
        });
      });
  }

  /* ------------------------------------------------------------------ */
  /* Formulario de reseña                                                 */
  /* ------------------------------------------------------------------ */

  var DESCRIPCIONES_ESTRELLAS = {
    1: '1 de 5 estrellas (Pobre)',
    2: '2 de 5 estrellas (Regular)',
    3: '3 de 5 estrellas (Bueno)',
    4: '4 de 5 estrellas (Muy bueno)',
    5: '5 de 5 estrellas (Excelente)'
  };

  function marcarCalificacion() {
    if (!starPicker) {
      return;
    }
    starPicker.querySelectorAll('.star-btn').forEach(function (boton, indice) {
      var icono = boton.querySelector('.material-symbols-outlined');
      if (!icono) {
        return;
      }
      icono.style.fontVariationSettings = "'FILL' " + (indice < estado.calificacion ? '1' : '0');
      icono.classList.toggle('text-secondary', indice < estado.calificacion);
      icono.classList.toggle('text-outline-variant', indice >= estado.calificacion);
    });
    texto(ratingLabel, DESCRIPCIONES_ESTRELLAS[estado.calificacion] ||
      estado.calificacion + ' de 5 estrellas');
  }

  if (starPicker) {
    starPicker.addEventListener('click', function (evento) {
      var boton = evento.target.closest('.star-btn');
      if (!boton) {
        return;
      }
      estado.calificacion = Number(boton.getAttribute('data-score')) || 1;
      marcarCalificacion();
    });
  }

  if (reviewText) {
    reviewText.addEventListener('input', function () {
      texto(charCounter, reviewText.value.length + ' / máx. 500 caracteres');
    });
  }

  if (reviewForm) {
    reviewForm.addEventListener('submit', function (evento) {
      evento.preventDefault();
      publicarResena();
    });
  }

  function publicarResena() {
    if (!estado.producto) {
      return;
    }
    if (!esCliente()) {
      ui.fallo('Inicia sesión como cliente para publicar una reseña.');
      return;
    }
    var contenido = reviewText ? reviewText.value.trim() : '';
    if (!contenido) {
      ui.fallo('Escribe tu opinión antes de publicar la reseña.');
      if (reviewText) {
        reviewText.focus();
      }
      return;
    }

    if (submitReviewBtn) {
      submitReviewBtn.disabled = true;
    }
    L.api.request('POST', '/resenas', {
      body: {
        score: estado.calificacion,
        content: contenido,
        product_id: estado.producto.id
      }
    }).then(function () {
      ui.exito('¡Reseña publicada!');
      if (reviewText) {
        reviewText.value = '';
      }
      texto(charCounter, '0 / máx. 500 caracteres');
      if (submitReviewBtn) {
        submitReviewBtn.disabled = false;
      }
      cargarResenas(estado.producto.id);
      cargarProducto(true);
    }).catch(function (error) {
      if (submitReviewBtn) {
        submitReviewBtn.disabled = false;
      }
      var mensaje = mensajeError(error, 'No se pudo publicar la reseña.');
      if (error && error.status === 409) {
        mensaje = 'No se puede publicar la reseña: solo se admite una reseña por producto y compra (' +
          (error.code || 'regla del negocio') + ').';
      }
      ui.fallo(mensaje);
    });
  }

  /* ------------------------------------------------------------------ */
  /* Carga principal                                                      */
  /* ------------------------------------------------------------------ */

  function leerIdProducto() {
    var parametros = new URLSearchParams(window.location.search);
    var id = parametros.get('id') || parametros.get('producto_id') || parametros.get('product_id');
    return id && /^\d+$/.test(id) ? Number(id) : null;
  }

  function cargarProducto(silencioso) {
    var id = leerIdProducto();
    if (!id) {
      if (detalleEstado) {
        detalleEstado.innerHTML = '';
        ui.error(detalleEstado, {
          mensaje: 'No se indicó qué producto ver',
          detalle: 'El enlace debe traer el identificador del producto (por ejemplo: detalle-producto.html?id=13).'
        });
      }
      if (resenasEstado) {
        resenasEstado.innerHTML = '';
      }
      return;
    }

    if (!silencioso && detalleEstado) {
      ui.cargando(detalleEstado, {mensaje: 'Cargando producto…'});
    }

    L.api.request('GET', '/productos/' + encodeURIComponent(id))
      .then(function (producto) {
        if (detalleEstado) {
          detalleEstado.innerHTML = '';
        }
        pintarProducto(producto);
        cargarRelacionados();
        cargarResenas(producto.id);
      })
      .catch(function (error) {
        if (detalleEstado) {
          detalleEstado.innerHTML = '';
          ui.error(detalleEstado, {
            mensaje: 'No se pudo cargar el producto',
            detalle: mensajeError(error, 'Verifica el enlace o intenta de nuevo.'),
            reintentar: function () {
              cargarProducto();
            }
          });
        }
        if (resenasEstado) {
          resenasEstado.innerHTML = '';
          ui.vacio(resenasEstado, {mensaje: 'No hay reseñas para mostrar'});
        }
      });
  }

  /* ------------------------------------------------------------------ */
  /* Arranque                                                             */
  /* ------------------------------------------------------------------ */

  marcarCalificacion();
  cargarProducto();
})();
