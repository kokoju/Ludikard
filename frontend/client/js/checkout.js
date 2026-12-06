/* =====================================================================
   Ludikard · Cliente · checkout.js
   ---------------------------------------------------------------------
   C5 · Checkout contra la API real.

   - `GET /carrito` pinta el resumen (los montos son del backend).
   - `GET /direcciones` lista las direcciones; la **primera** es la
     predeterminada (el contrato no tiene un campo «predeterminada»).
   - `POST /direcciones` da de alta una dirección nueva en línea.
   - `GET /envios/costo?provincia=&ciudad=&subtotal=` devuelve el costo de
     envío aplicando la regla de la base de datos (8 % del subtotal);
     un 409 (`ENVIO_SIN_ZONA`) bloquea el pedido con un mensaje claro.
   - `POST /pedidos/confirmar` registra el pedido con una referencia
     **simulada** (`SIM-<fecha>-<aleatorio>`).

   El modal de éxito muestra los datos reales del `PedidoDetalle`
   (`format.codigo`, estado, `total_price` y número de líneas). El modal
   de conflicto muestra el `error.mensaje` del backend (409).
   ===================================================================== */

(function () {
  'use strict';

  var L = window.Ludikard;
  var format = L.format;
  var ui = L.ui;

  var METODOS_PAGO = [
    {valor: 'bank_transfer', nombre: 'SINPE Móvil'},
    {valor: 'paypal', nombre: 'PayPal'},
    {valor: 'cash_on_delivery', nombre: 'Contra entrega'},
    {valor: 'credit_card', nombre: 'Tarjeta de crédito o débito'}
  ];

  var LATITUD_DEFECTO = '9.9281';
  var LONGITUD_DEFECTO = '-84.0907';

  var estado = {
    carrito: null,
    detalles: {},
    direcciones: [],
    direccionId: null,
    metodoPago: 'bank_transfer',
    referencia: '',
    envioSinZona: false,
    textoZona: null
  };

  /* ------------------------------------------------------------------ */
  /* Elementos de la pantalla                                             */
  /* ------------------------------------------------------------------ */

  var direccionActual = document.getElementById('direccion-actual');
  var listaDirecciones = document.getElementById('lista-direcciones');
  var toggleDirecciones = document.getElementById('toggle-address-selector');
  var panelDirecciones = document.getElementById('address-selection-panel');
  var btnNuevaDireccion = document.getElementById('btn-nueva-direccion');
  var formDireccion = document.getElementById('form-direccion');
  var btnCancelarDireccion = document.getElementById('btn-cancelar-direccion');

  var inputProvincia = document.getElementById('dir-provincia');
  var inputCiudad = document.getElementById('dir-ciudad');
  var inputCodigo = document.getElementById('dir-codigo');
  var inputLinea1 = document.getElementById('dir-linea1');
  var inputLinea2 = document.getElementById('dir-linea2');
  var inputLatitud = document.getElementById('dir-latitud');
  var inputLongitud = document.getElementById('dir-longitud');

  var pagoReferencia = document.getElementById('pago-referencia');
  var pagoMetodoNombre = document.getElementById('pago-metodo-nombre');
  var stepperDireccion = document.getElementById('stepper-direccion');
  var stepperPago = document.getElementById('stepper-pago');

  var checkoutItems = document.getElementById('checkout-items');
  var checkoutConteo = document.getElementById('checkout-conteo');
  var checkoutSubtotal = document.getElementById('checkout-subtotal');
  var checkoutDescuento = document.getElementById('checkout-descuento');
  var checkoutEnvio = document.getElementById('checkout-envio');
  var checkoutTotal = document.getElementById('checkout-total');
  var envioError = document.getElementById('envio-error');
  var btnConfirmar = document.getElementById('btn-primary-checkout');

  var modalCommit = document.getElementById('modal-commit');
  var modalRollback = document.getElementById('modal-rollback');
  var pedidoCodigo = document.getElementById('pedido-codigo');
  var pedidoEstado = document.getElementById('pedido-estado');
  var pedidoTotal = document.getElementById('pedido-total');
  var pedidoLineas = document.getElementById('pedido-lineas');
  var conflictoMensaje = document.getElementById('conflicto-mensaje');

  var plantillaDireccion = document.getElementById('plantilla-direccion');
  var plantillaItem = document.getElementById('plantilla-checkout-item');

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

  /** Referencia de pago simulada: `SIM-<AAAAMMDD>-<aleatorio>`. */
  function generarReferencia() {
    var ahora = new Date();
    var fecha = ahora.getFullYear() +
      String(ahora.getMonth() + 1).padStart(2, '0') +
      String(ahora.getDate()).padStart(2, '0');
    var aleatorio = String(Math.floor(Math.random() * 9000) + 1000);
    return 'SIM-' + fecha + '-' + aleatorio;
  }

  function direccionPorId(id) {
    var lista = estado.direcciones || [];
    for (var i = 0; i < lista.length; i += 1) {
      if (Number(lista[i].id) === Number(id)) {
        return lista[i];
      }
    }
    return null;
  }

  function tituloDireccion(direccion) {
    return [direccion.province, direccion.city].filter(Boolean).join(', ');
  }

  /* ------------------------------------------------------------------ */
  /* Carrito y resumen                                                    */
  /* ------------------------------------------------------------------ */

  function pintarItems(items) {
    if (!checkoutItems) {
      return;
    }
    checkoutItems.innerHTML = '';
    var total = 0;
    if (!items.length) {
      // Sin líneas no hay nada que pagar: se avisa y se ofrece el catálogo.
      ui.vacio(checkoutItems, {
        mensaje: 'Tu carrito está vacío',
        detalle: 'Agrega productos al carrito para poder confirmar el pedido.',
        icono: 'shopping_cart'
      });
      var enlace = document.createElement('a');
      enlace.className = 'inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-primary text-on-primary font-title-sm text-title-sm';
      enlace.href = 'carrito.html';
      enlace.textContent = 'Ir al carrito';
      checkoutItems.appendChild(enlace);
      texto(checkoutConteo, '0 Artículos');
      return;
    }
    items.forEach(function (item) {
      total += numero(item.quantity) || 0;
      var clon = plantillaItem.content.cloneNode(true);
      var detalle = estado.detalles[item.product_id] || null;
      var imagen = clon.querySelector('[data-checkout-imagen]');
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
      texto(clon.querySelector('[data-checkout-nombre]'), item.product_name || 'Producto');
      texto(clon.querySelector('[data-checkout-cantidad]'), 'Cant: ' + format.numero(item.quantity));
      var stock = detalle ? numero(detalle.stock_total) : null;
      texto(clon.querySelector('[data-checkout-stock]'),
        stock === null ? 'Stock: no disponible' : 'Stock: ' + format.numero(stock) + ' disp.');
      texto(clon.querySelector('[data-checkout-precio]'), format.dinero(item.subtotal));
      checkoutItems.appendChild(clon);
    });
    texto(checkoutConteo, format.numero(total) + (total === 1 ? ' Artículo' : ' Artículos'));
  }

  function pintarResumen(carrito) {
    var items = (carrito && carrito.items) || [];
    texto(checkoutSubtotal, format.dinero(carrito.subtotal));
    texto(checkoutDescuento, '-' + format.dinero(carrito.discount_amount));
    texto(checkoutEnvio, format.dinero(carrito.shipping_cost));
    // El envío y el total los calcula el backend con la regla de envío; con
    // el carrito vacío ambos son ₡0 (no hay nada que pagar).
    texto(checkoutTotal, format.dinero(carrito.total));
  }

  function cargarCarrito() {
    return L.api.request('GET', '/carrito').then(function (carrito) {
      estado.carrito = carrito;
      var items = (carrito && carrito.items) || [];
      var peticiones = items.map(function (item) {
        return L.api.request('GET', '/productos/' + encodeURIComponent(item.product_id))
          .then(function (producto) {
            estado.detalles[item.product_id] = producto;
          })
          .catch(function () {
            estado.detalles[item.product_id] = null;
          });
      });
      return Promise.all(peticiones).then(function () {
        pintarItems(items);
        pintarResumen(carrito);
        // El costo de envío depende del subtotal: se vuelve a consultar
        // cuando ya se conoce el carrito (el cargo y las direcciones se
        // cargan en paralelo).
        refrescarCostoEnvio();
        if (!items.length) {
          ocultar(btnConfirmar);
        } else {
          mostrar(btnConfirmar);
        }
      });
    });
  }

  /* ------------------------------------------------------------------ */
  /* Direcciones                                                           */
  /* ------------------------------------------------------------------ */

  function pintarDireccionActual() {
    var direccion = direccionPorId(estado.direccionId);
    if (!direccionActual) {
      return;
    }
    direccionActual.innerHTML = '';
    if (!direccion) {
      var aviso = document.createElement('p');
      aviso.className = 'font-body-md text-body-md text-on-surface-variant';
      aviso.textContent = 'No tenés direcciones registradas. Agregá una para poder confirmar el pedido.';
      direccionActual.appendChild(aviso);
      texto(stepperDireccion, 'Sin dirección');
      return;
    }

    var usuario = L.auth.getUsuario() || {};
    var nombre = [usuario.first_name, usuario.last_name].filter(Boolean).join(' ') || usuario.email || '';

    var fila = document.createElement('div');
    fila.className = 'flex items-center justify-between flex-wrap gap-2';
    var titulo = document.createElement('span');
    titulo.className = 'font-title-sm text-title-sm text-on-surface font-bold';
    titulo.textContent = tituloDireccion(direccion);
    fila.appendChild(titulo);
    if (estado.direccionId === (estado.direcciones[0] || {}).id) {
      var insignia = document.createElement('span');
      insignia.className = 'inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-tertiary-fixed text-on-tertiary-fixed font-label-sm text-label-sm font-bold';
      insignia.textContent = 'Predeterminada';
      fila.appendChild(insignia);
    }
    direccionActual.appendChild(fila);

    if (nombre) {
      var contacto = document.createElement('p');
      contacto.className = 'font-body-md text-body-md text-on-surface-variant';
      contacto.textContent = nombre + (usuario.phone_number ? ' · ' + usuario.phone_number : '');
      direccionActual.appendChild(contacto);
    }

    var detalle = document.createElement('p');
    detalle.className = 'font-body-md text-body-md text-on-surface mt-1';
    detalle.textContent = direccion.zip_code + ', ' + direccion.line_1 +
      (direccion.line_2 ? ', ' + direccion.line_2 : '');
    direccionActual.appendChild(detalle);

    var zona = document.createElement('div');
    zona.className = 'flex items-center gap-2 mt-2 pt-2 text-on-surface-variant font-code-sql text-code-sql';
    var textoZona = document.createElement('span');
    textoZona.className = 'text-tertiary font-bold';
    textoZona.textContent = 'Costo de envío a este destino: consultando…';
    zona.appendChild(textoZona);
    direccionActual.appendChild(zona);

    texto(stepperDireccion, tituloDireccion(direccion));
    estado.textoZona = textoZona;
    consultarCostoEnvio(direccion, textoZona);
  }

  function pintarListaDirecciones() {
    if (!listaDirecciones) {
      return;
    }
    listaDirecciones.innerHTML = '';
    if (!estado.direcciones.length) {
      ui.vacio(listaDirecciones, {
        mensaje: 'Todavía no tenés direcciones registradas',
        detalle: 'Usá el botón «Agregar nueva dirección de entrega».',
        icono: 'home_pin'
      });
      return;
    }
    estado.direcciones.forEach(function (direccion, indice) {
      var clon = plantillaDireccion.content.cloneNode(true);
      var label = clon.querySelector('label');
      var input = clon.querySelector('input');
      input.value = direccion.id;
      if (Number(direccion.id) === Number(estado.direccionId)) {
        input.checked = true;
      }
      var titulo = tituloDireccion(direccion) + (indice === 0 ? ' (predeterminada)' : '');
      texto(clon.querySelector('[data-dir-titulo]'), titulo);
      texto(clon.querySelector('[data-dir-detalle]'), direccion.zip_code + ', ' + direccion.line_1 +
        (direccion.line_2 ? ', ' + direccion.line_2 : ''));
      listaDirecciones.appendChild(clon);
    });
  }

  function cargarDirecciones() {
    return L.api.request('GET', '/direcciones').then(function (direcciones) {
      estado.direcciones = Array.isArray(direcciones) ? direcciones : [];
      // «Predeterminada» = la primera direccion registrada (el contrato no
      // tiene un campo `predeterminada`).
      estado.direccionId = estado.direcciones.length ? estado.direcciones[0].id : null;
      pintarListaDirecciones();
      pintarDireccionActual();
      return estado.direcciones;
    }).catch(function (error) {
      if (listaDirecciones) {
        listaDirecciones.innerHTML = '';
        ui.error(listaDirecciones, {
          mensaje: 'No se pudieron cargar tus direcciones',
          detalle: mensajeError(error, 'Intenta de nuevo en unos segundos.')
        });
      }
      return [];
    });
  }

  /**
   * Vuelve a consultar el costo de envío con el subtotal que ya conoce el
   * carrito. La dirección puede haberse pintado antes de que terminara de
   * cargar el carrito.
   */
  function refrescarCostoEnvio() {
    var direccion = direccionPorId(estado.direccionId);
    if (direccion && estado.textoZona) {
      consultarCostoEnvio(direccion, estado.textoZona);
    }
  }

  /**
   * `GET /envios/costo`: el backend aplica la regla de envío (8 % del
   * subtotal) y valida la cobertura del destino; un 409 (`ENVIO_SIN_ZONA`)
   * bloquea el pedido.
   */
  function consultarCostoEnvio(direccion, destino) {
    estado.envioSinZona = false;
    if (envioError) {
      envioError.textContent = '';
      ocultar(envioError);
    }
    if (!destino) {
      return;
    }
    destino.textContent = 'Costo de envío a este destino: consultando…';
    var subtotal = estado.carrito ? Number(estado.carrito.subtotal) || 0 : 0;
    L.api.request('GET', '/envios/costo', {
      query: {provincia: direccion.province, ciudad: direccion.city, subtotal: subtotal}
    }).then(function (datos) {
      destino.textContent = 'Costo de envío a este destino: ' + format.dinero(datos.costo);
    }).catch(function (error) {
      destino.textContent = 'Costo de envío a este destino: no disponible';
      estado.envioSinZona = true;
      if (envioError) {
        envioError.textContent = mensajeError(error,
          'No existe una zona de envío para el destino indicado. El pedido no puede confirmarse.');
        mostrar(envioError);
      }
    });
  }

  function guardarDireccion(evento) {
    evento.preventDefault();
    var cuerpo = {
      province: inputProvincia ? inputProvincia.value.trim() : '',
      city: inputCiudad ? inputCiudad.value.trim() : '',
      zip_code: inputCodigo ? inputCodigo.value.trim() : '',
      line_1: inputLinea1 ? inputLinea1.value.trim() : '',
      line_2: inputLinea2 && inputLinea2.value.trim() ? inputLinea2.value.trim() : null,
      latitude: inputLatitud && inputLatitud.value.trim() ? inputLatitud.value.trim() : LATITUD_DEFECTO,
      longitude: inputLongitud && inputLongitud.value.trim() ? inputLongitud.value.trim() : LONGITUD_DEFECTO
    };
    L.api.request('POST', '/direcciones', {body: cuerpo})
      .then(function (direccion) {
        ui.exito('Dirección guardada.');
        ocultar(formDireccion);
        return cargarDirecciones().then(function () {
          estado.direccionId = direccion.id;
          pintarListaDirecciones();
          pintarDireccionActual();
        });
      })
      .catch(function (error) {
        if (error && error.status === 422) {
          ui.pintarErroresValidacion(error, {
            'body.province': '#dir-provincia',
            'body.city': '#dir-ciudad',
            'body.zip_code': '#dir-codigo',
            'body.line_1': '#dir-linea1',
            'body.line_2': '#dir-linea2',
            'body.latitude': '#dir-latitud',
            'body.longitude': '#dir-longitud'
          });
        }
        ui.fallo(mensajeError(error, 'No se pudo guardar la dirección.'));
      });
  }

  /* ------------------------------------------------------------------ */
  /* Pago simulado                                                         */
  /* ------------------------------------------------------------------ */

  function metodoActual() {
    for (var i = 0; i < METODOS_PAGO.length; i += 1) {
      if (METODOS_PAGO[i].valor === estado.metodoPago) {
        return METODOS_PAGO[i];
      }
    }
    return METODOS_PAGO[0];
  }

  function pintarPago() {
    var metodo = metodoActual();
    texto(pagoMetodoNombre, metodo.nombre);
    texto(stepperPago, metodo.nombre);
    texto(pagoReferencia, estado.referencia);
  }

  function confirmarPedido() {
    if (!estado.direccionId) {
      ui.fallo('Agregá una dirección de entrega antes de confirmar.');
      return;
    }
    if (estado.envioSinZona) {
      ui.fallo('No hay zona de envío para la dirección elegida: elegí otra dirección.');
      return;
    }
    if (!estado.carrito || !(estado.carrito.items || []).length) {
      ui.fallo('Tu carrito está vacío.');
      return;
    }
    if (btnConfirmar) {
      btnConfirmar.disabled = true;
    }
    var cuerpo = {
      address_id: Number(estado.direccionId),
      method: estado.metodoPago,
      reference: estado.referencia,
      coupon_code: estado.carrito.coupon_code || null
    };
    L.api.request('POST', '/pedidos/confirmar', {body: cuerpo})
      .then(function (pedido) {
        mostrarPedidoConfirmado(pedido);
        if (L.headerCliente) {
          L.headerCliente.refrescarCarrito();
        }
        // El pedido ya quedó confirmado. Invalidar el carrito anterior evita
        // reenviar la compra aunque no se pueda refrescar el resumen.
        estado.carrito = null;
        return cargarCarrito().catch(function () {
          ui.fallo('El pedido se confirmó. No se pudo actualizar el carrito.');
        });
      }, function (error) {
        if (error && error.status === 409) {
          mostrarConflicto(error);
        } else if (error && error.status === 422) {
          ui.pintarErroresValidacion(error, {
            'body.address_id': '#direccion-actual',
            'body.method': '#pago-referencia',
            'body.reference': '#pago-referencia'
          });
          ui.fallo(mensajeError(error, 'Los datos del pedido no son válidos.'));
        } else {
          ui.fallo(mensajeError(error, 'No se pudo confirmar el pedido.'));
        }
      })
      .finally(function () {
        if (btnConfirmar) {
          btnConfirmar.disabled = !estado.carrito || !(estado.carrito.items || []).length;
        }
      });
  }

  function mostrarPedidoConfirmado(pedido) {
    var detalles = (pedido && pedido.details) || [];
    texto(pedidoCodigo, format.codigo(pedido.id));
    texto(pedidoEstado, estadoLegible(pedido.status));
    texto(pedidoTotal, format.dinero(pedido.total_price));
    texto(pedidoLineas, format.numero(detalles.length) + (detalles.length === 1 ? ' línea' : ' líneas'));
    mostrar(modalCommit);
  }

  function mostrarConflicto(error) {
    texto(conflictoMensaje, mensajeError(error, 'No se pudo confirmar el pedido por un conflicto con el estado actual.'));
    mostrar(modalRollback);
  }

  function estadoLegible(status) {
    var mapa = {
      pending: 'Pendiente',
      confirmed: 'Confirmado',
      processing: 'En preparación',
      shipped: 'Enviado',
      delivered: 'Entregado',
      completed: 'Completado',
      cancelled: 'Cancelado',
      refunded: 'Reembolsado'
    };
    return mapa[status] || (status ? String(status) : '—');
  }

  /* ------------------------------------------------------------------ */
  /* Eventos                                                               */
  /* ------------------------------------------------------------------ */

  if (toggleDirecciones && panelDirecciones) {
    toggleDirecciones.addEventListener('click', function () {
      panelDirecciones.classList.toggle('hidden');
      panelDirecciones.classList.toggle('flex');
    });
  }

  if (listaDirecciones) {
    listaDirecciones.addEventListener('change', function (evento) {
      var input = evento.target.closest('input[name="delivery_address"]');
      if (!input) {
        return;
      }
      estado.direccionId = input.value;
      pintarDireccionActual();
    });
  }

  if (btnNuevaDireccion) {
    btnNuevaDireccion.addEventListener('click', function () {
      if (formDireccion) {
        formDireccion.classList.remove('hidden');
        formDireccion.classList.add('flex');
        if (inputLinea1) {
          inputLinea1.focus();
        }
      }
    });
  }
  if (btnCancelarDireccion) {
    btnCancelarDireccion.addEventListener('click', function () {
      ocultar(formDireccion);
    });
  }
  if (formDireccion) {
    formDireccion.addEventListener('submit', guardarDireccion);
  }

  document.querySelectorAll('input[name="metodo_pago"]').forEach(function (input) {
    input.addEventListener('change', function () {
      estado.metodoPago = input.value;
      pintarPago();
    });
  });

  if (btnConfirmar) {
    btnConfirmar.addEventListener('click', confirmarPedido);
  }

  document.querySelectorAll('[data-cerrar-modal]').forEach(function (boton) {
    boton.addEventListener('click', function () {
      var modal = document.getElementById(boton.getAttribute('data-cerrar-modal'));
      ocultar(modal);
    });
  });

  /* ------------------------------------------------------------------ */
  /* Arranque                                                             */
  /* ------------------------------------------------------------------ */

  if (!L.auth.requerirCliente()) {
    return;
  }
  estado.referencia = generarReferencia();
  pintarPago();

  Promise.all([cargarCarrito(), cargarDirecciones()]).catch(function (error) {
    ui.fallo(mensajeError(error, 'No se pudo cargar el checkout.'));
  });
})();
