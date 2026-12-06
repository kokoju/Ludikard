/* =====================================================================
   Ludikard · Cliente · carrito.js
   ---------------------------------------------------------------------
   C4 · Carrito contra la API real.

   - `GET /carrito` pinta las líneas, el cupón y el resumen.
   - `PUT /carrito/items/{producto_id}` cambia la cantidad (1..999).
   - `DELETE /carrito/items/{producto_id}` elimina una línea.
   - `DELETE /carrito` vacía el carrito (pregunta antes).
   - `POST /carrito/cupon` (cuerpo = **string JSON plano**) y
     `DELETE /carrito/cupon` gestionan el cupón.
   - `GET /productos/destacados` alimenta el cross-sell y
     `POST /carrito/items` agrega desde ahí.

   **Todos los montos** (subtotal, discount_amount, shipping_cost, total)
   salen del backend: el cliente no recalcula nada. El texto de la API
   entra siempre con `textContent` (o `Ludikard.ui.escapar`).
   ===================================================================== */

(function () {
  'use strict';

  var L = window.Ludikard;
  var format = L.format;
  var ui = L.ui;

  var MAXIMO_CANTIDAD = 999;

  var estado = {
    carrito: null,
    detalles: {},
    cargando: false
  };

  /* ------------------------------------------------------------------ */
  /* Elementos de la pantalla                                             */
  /* ------------------------------------------------------------------ */

  var contenedorItems = document.getElementById('carrito-items');
  var plantillaItem = document.getElementById('plantilla-item-carrito');
  var tituloConteo = document.getElementById('carrito-conteo');

  var inputCupon = document.getElementById('cupon-codigo');
  var btnAplicarCupon = document.getElementById('btn-aplicar-cupon');
  var btnQuitarCupon = document.getElementById('btn-quitar-cupon');
  var cuponEstado = document.getElementById('cupon-estado');
  var cuponError = document.getElementById('cupon-error');
  var quitandoCupon = false;

  var resumenConteo = document.getElementById('resumen-conteo');
  var resumenSubtotal = document.getElementById('resumen-subtotal');
  var resumenDescuento = document.getElementById('resumen-descuento');
  var resumenEnvio = document.getElementById('resumen-envio');
  var resumenTotal = document.getElementById('resumen-total');
  var resumenCupon = document.getElementById('resumen-cupon');

  var btnVaciar = document.getElementById('btn-vaciar-carrito');
  var btnCheckout = document.getElementById('btn-checkout');

  var crossSellGrid = document.getElementById('cross-sell-grid');
  var plantillaCrossSell = document.getElementById('plantilla-cross-sell');

  /* ------------------------------------------------------------------ */
  /* Utilidades                                                           */
  /* ------------------------------------------------------------------ */

  function texto(elemento, valor) {
    if (elemento) {
      elemento.textContent = valor === null || valor === undefined ? '' : String(valor);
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

  /* ------------------------------------------------------------------ */
  /* Pintado de las líneas                                                */
  /* ------------------------------------------------------------------ */

  function unidades(items) {
    return (items || []).reduce(function (suma, item) {
      return suma + (numero(item.quantity) || 0);
    }, 0);
  }

  function pintarLinea(item) {
    var clon = plantillaItem.content.cloneNode(true);
    var linea = clon.querySelector('[data-item-carrito]');
    var productoId = item.product_id;
    linea.setAttribute('data-producto-id', productoId);

    var detalle = estado.detalles[productoId] || null;

    var imagen = clon.querySelector('[data-item-imagen]');
    var urls = detalle && Array.isArray(detalle.image_urls) ? detalle.image_urls : [];
    if (urls.length) {
      imagen.setAttribute('src', urls[0]);
      imagen.setAttribute('alt', item.product_name || '');
      imagen.onerror = function () {
        ui.imagenRespaldo(this);
      };
    } else {
      ui.imagenRespaldo(imagen);
    }

    texto(clon.querySelector('[data-item-marca]'), (detalle && detalle.brand_name) || 'Sin marca');
    texto(clon.querySelector('[data-item-gtin]'), 'GTIN: ' + ((detalle && detalle.gtin) || 'no disponible'));
    texto(clon.querySelector('[data-item-nombre]'), item.product_name || 'Producto');

    var stock = detalle ? numero(detalle.stock_total) : null;
    texto(clon.querySelector('[data-item-stock]'),
      stock === null ? 'Disponibilidad no disponible' : 'Disponible (Stock: ' + format.numero(stock) + ')');

    // El precio y el subtotal de la línea los calcula el backend.
    texto(clon.querySelector('[data-item-precio]'), format.dinero(item.current_price));
    texto(clon.querySelector('[data-item-cantidad]'), format.numero(item.quantity));
    texto(clon.querySelector('[data-item-subtotal]'), format.dinero(item.subtotal));

    clon.querySelector('[data-item-menos]').addEventListener('click', function () {
      cambiarCantidad(productoId, (numero(item.quantity) || 1) - 1);
    });
    clon.querySelector('[data-item-mas]').addEventListener('click', function () {
      cambiarCantidad(productoId, (numero(item.quantity) || 1) + 1);
    });
    clon.querySelector('[data-item-eliminar]').addEventListener('click', function () {
      eliminarLinea(productoId);
    });

    return clon;
  }

  function pintarItems(items) {
    if (!contenedorItems) {
      return;
    }
    contenedorItems.innerHTML = '';
    if (!items.length) {
      ui.vacio(contenedorItems, {
        mensaje: 'Tu carrito está vacío',
        detalle: 'Explora el catálogo y agrega tus juegos favoritos.',
        icono: 'shopping_cart'
      });
      var enlace = document.createElement('a');
      enlace.className = 'inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-primary text-on-primary font-title-sm text-title-sm';
      enlace.href = 'catalogo.html';
      enlace.textContent = 'Ir al catálogo';
      contenedorItems.appendChild(enlace);
      return;
    }
    items.forEach(function (item) {
      contenedorItems.appendChild(pintarLinea(item));
    });
  }

  /* ------------------------------------------------------------------ */
  /* Resumen (los montos vienen del backend)                              */
  /* ------------------------------------------------------------------ */

  function pintarResumen(carrito) {
    var items = (carrito && carrito.items) || [];
    var total = unidades(items);

    texto(tituloConteo, '(' + format.numero(total) + (total === 1 ? ' producto' : ' productos') + ')');
    texto(resumenConteo, format.numero(total) + (total === 1 ? ' Ítem' : ' Ítems'));
    texto(resumenSubtotal, format.dinero(carrito.subtotal));
    texto(resumenDescuento, '-' + format.dinero(carrito.discount_amount));
    texto(resumenEnvio, format.dinero(carrito.shipping_cost));
    // El envío y el total los calcula el backend con la regla de envío; con
    // el carrito vacío ambos son ₡0.
    texto(resumenTotal, format.dinero(carrito.total));
    texto(resumenCupon, carrito.coupon_code ? 'Cupón ' + carrito.coupon_code : 'Sin cupón');

    if (btnCheckout) {
      if (items.length) {
        btnCheckout.classList.remove('pointer-events-none', 'opacity-60');
        btnCheckout.removeAttribute('aria-disabled');
      } else {
        btnCheckout.classList.add('pointer-events-none', 'opacity-60');
        btnCheckout.setAttribute('aria-disabled', 'true');
      }
    }
    if (btnVaciar) {
      btnVaciar.disabled = !items.length;
    }
  }

  function pintarCupon(carrito) {
    var codigo = carrito && carrito.coupon_code ? carrito.coupon_code : null;
    if (inputCupon) {
      inputCupon.value = codigo || '';
    }
    if (btnQuitarCupon) {
      btnQuitarCupon.disabled = quitandoCupon || !codigo;
    }
    if (cuponEstado) {
      texto(cuponEstado, codigo
        ? 'Cupón aplicado: ' + codigo
        : 'Aplica un código de cupón vigente para ver el descuento en el resumen.');
    }
  }

  /* ------------------------------------------------------------------ */
  /* Carga                                                                 */
  /* ------------------------------------------------------------------ */

  function cargarDetalles(items) {
    var peticiones = items.map(function (item) {
      return L.api.request('GET', '/productos/' + encodeURIComponent(item.product_id))
        .then(function (producto) {
          estado.detalles[item.product_id] = producto;
        })
        .catch(function () {
          estado.detalles[item.product_id] = null;
        });
    });
    return Promise.all(peticiones);
  }

  function cargarCarrito(silencioso) {
    if (!esCliente()) {
      return Promise.resolve(null);
    }
    if (!silencioso && contenedorItems) {
      ui.cargando(contenedorItems, {mensaje: 'Cargando tu carrito…'});
    }
    return L.api.request('GET', '/carrito').then(function (carrito) {
      estado.carrito = carrito;
      var items = (carrito && carrito.items) || [];
      return cargarDetalles(items).then(function () {
        pintarItems(items);
        pintarResumen(carrito);
        pintarCupon(carrito);
        if (L.headerCliente) {
          L.headerCliente.pintarCarrito(carrito);
        }
        return carrito;
      });
    }).catch(function (error) {
      if (contenedorItems) {
        contenedorItems.innerHTML = '';
        ui.error(contenedorItems, {
          mensaje: 'No se pudo cargar tu carrito',
          detalle: mensajeError(error, 'Intenta de nuevo en unos segundos.'),
          reintentar: function () {
            cargarCarrito();
          }
        });
      }
      return null;
    });
  }

  /* ------------------------------------------------------------------ */
  /* Acciones                                                             */
  /* ------------------------------------------------------------------ */

  function guardarCarrito(carrito) {
    estado.carrito = carrito;
    var items = (carrito && carrito.items) || [];
    return cargarDetalles(items).then(function () {
      pintarItems(items);
      pintarResumen(carrito);
      pintarCupon(carrito);
      if (L.headerCliente) {
        L.headerCliente.pintarCarrito(carrito);
      }
    });
  }

  function cambiarCantidad(productoId, cantidad) {
    if (cantidad < 1) {
      eliminarLinea(productoId);
      return;
    }
    if (cantidad > MAXIMO_CANTIDAD) {
      ui.fallo('La cantidad máxima por línea es ' + format.numero(MAXIMO_CANTIDAD) + '.');
      return;
    }
    L.api.request('PUT', '/carrito/items/' + encodeURIComponent(productoId), {
      body: {quantity: Number(cantidad)}
    }).then(function (carrito) {
      return guardarCarrito(carrito);
    }).catch(function (error) {
      ui.fallo(mensajeError(error, 'No se pudo cambiar la cantidad.'));
    });
  }

  function eliminarLinea(productoId) {
    L.api.request('DELETE', '/carrito/items/' + encodeURIComponent(productoId))
      .then(function (carrito) {
        ui.exito('Producto eliminado del carrito.');
        return guardarCarrito(carrito);
      })
      .catch(function (error) {
        ui.fallo(mensajeError(error, 'No se pudo eliminar el producto.'));
      });
  }

  function vaciarCarrito() {
    if (!window.confirm('¿Deseas vaciar por completo el carrito?')) {
      return;
    }
    L.api.request('DELETE', '/carrito')
      .then(function (carrito) {
        ui.exito('Carrito vacío.');
        return guardarCarrito(carrito);
      })
      .catch(function (error) {
        ui.fallo(mensajeError(error, 'No se pudo vaciar el carrito.'));
      });
  }

  function mostrarErrorCupon(mensaje) {
    texto(cuponError, mensaje);
    cuponError.classList.toggle('hidden', !mensaje);
    if (mensaje) {
      inputCupon.setAttribute('aria-invalid', 'true');
    } else {
      L.ui.limpiarErroresValidacion({'body': '#cupon-codigo'});
    }
  }

  inputCupon.addEventListener('input', function () { mostrarErrorCupon(''); });

  function aplicarCupon() {
    mostrarErrorCupon('');
    var codigo = inputCupon ? inputCupon.value.trim().toUpperCase() : '';
    if (!codigo) {
      mostrarErrorCupon('Escribe el código del cupón.');
      if (inputCupon) {
        inputCupon.focus();
      }
      return;
    }
    if (btnAplicarCupon) {
      btnAplicarCupon.disabled = true;
    }
    // El endpoint espera el código como **string JSON plano**: "LUDI10".
    L.api.request('POST', '/carrito/cupon', {body: codigo})
      .then(function (carrito) {
        ui.exito('Cupón aplicado.');
        return guardarCarrito(carrito);
      })
      .catch(function (error) {
        if (error && error.status === 422) {
          ui.pintarErroresValidacion(error, {'body': '#cupon-codigo'});
        } else {
          mostrarErrorCupon(mensajeError(error, 'El cupón no es válido.'));
        }
        ui.fallo(mensajeError(error, 'El cupón no es válido.'));
      })
      .then(function () {
        if (btnAplicarCupon) {
          btnAplicarCupon.disabled = false;
        }
      });
  }

  function quitarCupon() {
    mostrarErrorCupon('');
    quitandoCupon = true;
    if (btnQuitarCupon) {
      btnQuitarCupon.disabled = true;
    }
    L.api.request('DELETE', '/carrito/cupon')
      .then(function (carrito) {
        ui.exito('Cupón removido.');
        return guardarCarrito(carrito);
      })
      .catch(function (error) {
        ui.fallo(mensajeError(error, 'No se pudo remover el cupón.'));
      }).finally(function () {
        quitandoCupon = false;
        btnQuitarCupon.disabled = !(estado.carrito && estado.carrito.coupon_code);
      });
  }

  function agregarAlCarrito(productoId, cantidad) {
    L.api.request('POST', '/carrito/items', {
      body: {product_id: Number(productoId), quantity: Number(cantidad) || 1}
    }).then(function (carrito) {
      ui.exito('Producto agregado al carrito.');
      return guardarCarrito(carrito);
    }).catch(function (error) {
      ui.fallo(mensajeError(error, 'No se pudo agregar al carrito.'));
    });
  }

  /* ------------------------------------------------------------------ */
  /* Cross-sell                                                           */
  /* ------------------------------------------------------------------ */

  function pintarCrossSell(productos) {
    if (!crossSellGrid) {
      return;
    }
    crossSellGrid.innerHTML = '';
    if (!productos.length) {
      ui.vacio(crossSellGrid, {mensaje: 'No hay productos destacados por ahora'});
      return;
    }
    productos.forEach(function (producto) {
      var clon = plantillaCrossSell.content.cloneNode(true);
      var imagen = clon.querySelector('[data-cross-imagen]');
      var urls = Array.isArray(producto.image_urls) ? producto.image_urls : [];
      if (urls.length) {
        imagen.setAttribute('src', urls[0]);
        imagen.setAttribute('alt', producto.name);
        imagen.onerror = function () {
          ui.imagenRespaldo(this);
        };
      } else {
        ui.imagenRespaldo(imagen);
      }
      texto(clon.querySelector('[data-cross-marca]'), producto.brand_name || 'Sin marca');
      texto(clon.querySelector('[data-cross-nombre]'), producto.name);
      var precio = numero(producto.price) || 0;
      var descuento = numero(producto.discount) || 0;
      texto(clon.querySelector('[data-cross-precio]'),
        format.dinero(Math.round(precio * (1 - (descuento > 0 ? descuento : 0)))));
      var boton = clon.querySelector('[data-cross-agregar]');
      boton.setAttribute('data-producto-id', producto.id);
      crossSellGrid.appendChild(clon);
    });
  }

  function cargarCrossSell() {
    if (!crossSellGrid) {
      return;
    }
    L.api.request('GET', '/productos/destacados', {query: {cantidad: 4}})
      .then(function (productos) {
        pintarCrossSell(Array.isArray(productos) ? productos : []);
      })
      .catch(function () {
        crossSellGrid.innerHTML = '';
        ui.vacio(crossSellGrid, {mensaje: 'No se pudieron cargar los productos destacados'});
      });
  }

  /* ------------------------------------------------------------------ */
  /* Eventos                                                               */
  /* ------------------------------------------------------------------ */

  if (btnAplicarCupon) {
    btnAplicarCupon.addEventListener('click', aplicarCupon);
  }
  if (btnQuitarCupon) {
    btnQuitarCupon.addEventListener('click', quitarCupon);
  }
  if (inputCupon) {
    inputCupon.addEventListener('keydown', function (evento) {
      if (evento.key === 'Enter') {
        evento.preventDefault();
        aplicarCupon();
      }
    });
  }
  if (btnVaciar) {
    btnVaciar.addEventListener('click', vaciarCarrito);
  }
  if (crossSellGrid) {
    crossSellGrid.addEventListener('click', function (evento) {
      var boton = evento.target.closest('[data-cross-agregar]');
      if (!boton) {
        return;
      }
      evento.preventDefault();
      if (!esCliente()) {
        ui.fallo('Inicia sesión para agregar productos al carrito.');
        return;
      }
      agregarAlCarrito(boton.getAttribute('data-producto-id'), 1);
    });
  }

  /* ------------------------------------------------------------------ */
  /* Arranque                                                             */
  /* ------------------------------------------------------------------ */

  if (!L.auth.requerirCliente()) {
    return;
  }
  cargarCarrito();
  cargarCrossSell();
})();
