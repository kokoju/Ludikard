/* =====================================================================
   Ludikard · Cliente · mis-pedidos.js
   ---------------------------------------------------------------------
   C6 · Mis pedidos contra la API real.

   - `GET /pedidos` con filtro de estado, rango de fechas y paginación
     (`limit + 1` para saber si hay página siguiente).
   - `GET /pedidos/{id}` pinta el detalle (líneas, envío, pago, historial
     y el resumen financiero).
   - `PUT /pedidos/{id}/cancelar` cancela el pedido con un motivo.
   - `POST /devoluciones` solicita la devolución (líneas + cantidades +
     motivo) en pedidos entregados o completados.
   - `GET /devoluciones` muestra el estado de las devoluciones.
   - `GET /pedidos/{id}/pdf` se descarga con `Ludikard.api.descargar`
     (exige cabecera `Authorization`).

   Todos los montos vienen del backend; el texto de la API entra con
   `textContent` (o `Ludikard.ui.escapar`).
   ===================================================================== */

(function () {
  'use strict';

  var L = window.Ludikard;
  var format = L.format;
  var ui = L.ui;

  var TAMANO_PAGINA = 10;

  var ESTADOS = {
    pending: 'Pendiente',
    confirmed: 'Confirmado',
    processing: 'En preparación',
    shipped: 'Enviado',
    delivered: 'Entregado',
    completed: 'Completado',
    cancelled: 'Cancelado',
    refunded: 'Reembolsado'
  };

  /* Estados del envío (`dbo.shipping.status`). */
  var ESTADOS_ENVIO = {
    pending: 'Pendiente',
    preparing: 'En preparación',
    shipped: 'Enviado',
    delivered: 'Entregado',
    failed: 'Fallido',
    returned: 'Devuelto'
  };

  /* Estados del pago (`dbo.payment.status`). */
  var ESTADOS_PAGO = {
    pending: 'Pendiente',
    approved: 'Aprobado',
    rejected: 'Rechazado',
    refunded: 'Reembolsado'
  };

  /* Métodos de pago (`dbo.payment.method`). */
  var METODOS_PAGO = {
    credit_card: 'Tarjeta',
    paypal: 'PayPal',
    bank_transfer: 'Transferencia (SINPE)',
    cash_on_delivery: 'Contra entrega'
  };

  var estado = {
    filtros: {estado: '', desde: '', hasta: ''},
    pedidos: [],
    pedidoAbierto: null,
    detalles: {},
    devoluciones: []
  };

  var paginacion = L.paginacion.crear({clave: 'default', tamano: TAMANO_PAGINA});

  /* ------------------------------------------------------------------ */
  /* Elementos de la pantalla                                             */
  /* ------------------------------------------------------------------ */

  var clienteNombre = document.getElementById('cliente-nombre');
  var clienteAvatar = document.getElementById('cliente-avatar');
  var historialAvatares = document.getElementById('pedidos-avatares');
  var plantillaAvatar = document.getElementById('pedidos-avatar-plantilla');
  var consultaAvatar = 0;
  var clienteId = document.getElementById('cliente-id');
  var clienteEmail = document.getElementById('cliente-email');

  var fechaInicio = document.getElementById('fechaInicio');
  var fechaFin = document.getElementById('fechaFin');
  var btnAplicarFiltro = document.getElementById('btn-aplicar-filtro');

  var tablaBody = document.getElementById('pedidos-tbody');
  var plantillaFila = document.getElementById('plantilla-pedido-fila');
  var pedidosConteo = document.getElementById('pedidos-conteo');
  var pedidosResumen = document.getElementById('pedidos-resumen');
  var paginacionResumen = document.getElementById('paginacion-resumen');
  var btnAnterior = document.getElementById('btn-pagina-anterior');
  var btnSiguiente = document.getElementById('btn-pagina-siguiente');

  var detalleTitulo = document.getElementById('detalle-titulo');
  var detalleEstado = document.getElementById('detalle-estado');
  var detalleFecha = document.getElementById('detalle-fecha');
  var detalleHistorial = document.getElementById('detalle-historial');
  var detalleEnvio = document.getElementById('detalle-envio');
  var detallePago = document.getElementById('detalle-pago');
  var detalleLineas = document.getElementById('detalle-lineas');
  var detalleLineasConteo = document.getElementById('detalle-lineas-conteo');
  var plantillaLinea = document.getElementById('plantilla-detalle-linea');
  var detalleSubtotal = document.getElementById('detalle-subtotal');
  var detalleDescuento = document.getElementById('detalle-descuento');
  var detalleEnvioCosto = document.getElementById('detalle-envio-costo');
  var detalleTotal = document.getElementById('detalle-total');

  var btnCancelar = document.getElementById('btnOpenCancelModal');
  var btnComprobante = document.getElementById('btn-descargar-comprobante');
  var btnDevolucion = document.getElementById('btn-solicitar-devolucion');

  var modalCancelacion = document.getElementById('cancellationModal');
  var motivoCancelacion = document.getElementById('motivo-cancelacion');
  var btnConfirmarCancelacion = document.getElementById('btn-confirmar-cancelacion');
  var cancelacionError = document.getElementById('cancelacion-error');
  var cancelacionCodigo = document.getElementById('cancelacion-codigo');
  var cancelacionReferencia = document.getElementById('cancelacion-referencia');

  var modalDevolucion = document.getElementById('devolucionModal');
  var devolucionLineas = document.getElementById('devolucion-lineas');
  var motivoDevolucion = document.getElementById('motivo-devolucion');
  var btnConfirmarDevolucion = document.getElementById('btn-confirmar-devolucion');
  var devolucionCodigo = document.getElementById('devolucion-codigo');
  var plantillaDevolucionLinea = document.getElementById('plantilla-devolucion-linea');

  var devolucionesLista = document.getElementById('devoluciones-lista');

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

  function estadoLegible(status) {
    return ESTADOS[status] || (status ? String(status) : '—');
  }

  function estadoEnvioLegible(status) {
    return ESTADOS_ENVIO[status] || (status ? String(status) : '—');
  }

  function estadoPagoLegible(status) {
    return ESTADOS_PAGO[status] || (status ? String(status) : '—');
  }

  function metodoPagoLegible(metodo) {
    return METODOS_PAGO[metodo] || (metodo ? String(metodo) : '—');
  }

  /* ------------------------------------------------------------------ */
  /* Cliente (encabezado)                                                 */
  /* ------------------------------------------------------------------ */

  function pintarCliente() {
    var usuario = L.auth.getUsuario() || {};
    var nombre = [usuario.first_name, usuario.last_name].filter(Boolean).join(' ') || usuario.email || 'Cliente';
    texto(clienteNombre, nombre);
    L.avatarCliente.pintar(clienteAvatar, usuario.avatar_url, nombre);
    texto(clienteId, 'ID: ' + format.codigo(usuario.id, {prefijo: 'CLI', digitos: 0}));
    texto(clienteEmail, usuario.email || '—');
  }

  async function cargarAvatares() {
    var consulta = ++consultaAvatar;
    var usuario = L.auth.getUsuario();
    pintarCliente();
    if (!usuario) {
      historialAvatares.replaceChildren();
      return;
    }
    L.ui.cargando(historialAvatares, {mensaje: 'Cargando avatares…'});
    try {
      var filas = await L.api.request('GET', '/usuarios/perfil/avatares', {timeoutMs: 12000});
      if (consulta !== consultaAvatar) {
        return;
      }
      historialAvatares.replaceChildren();
      if (!filas.length) {
        L.ui.vacio(historialAvatares, {mensaje: 'Aún no has guardado ningún avatar'});
        return;
      }
      var nombre = [usuario.first_name, usuario.last_name].filter(Boolean).join(' ');
      filas.forEach(function (avatar) {
        var clon = plantillaAvatar.content.cloneNode(true);
        var figura = clon.firstElementChild;
        figura.dataset.avatarActivo = String(avatar.is_active);
        if (avatar.is_active) figura.classList.add('ring-2', 'ring-primary');
        texto(clon.querySelector('[data-historial-estado]'), avatar.is_active ? 'Activo' : 'Anterior');
        texto(clon.querySelector('[data-historial-fecha]'), format.fechaHora(avatar.uploaded_at));
        historialAvatares.appendChild(clon);
        L.avatarCliente.pintar(figura.querySelector('[data-historial-avatar]'), avatar.avatar_url, nombre);
      });
    } catch (error) {
      if (consulta === consultaAvatar) {
        L.ui.error(historialAvatares, {mensaje: mensajeError(error, 'No se pudieron cargar tus avatares.'), reintentar: cargarAvatares});
      }
    }
  }

  /* ------------------------------------------------------------------ */
  /* Listado                                                               */
  /* ------------------------------------------------------------------ */

  function pintarFila(pedido) {
    var clon = plantillaFila.content.cloneNode(true);
    var fila = clon.querySelector('[data-pedido-fila]');
    fila.setAttribute('data-pedido-id', pedido.id);
    texto(clon.querySelector('[data-pedido-codigo]'), format.codigo(pedido.id));
    texto(clon.querySelector('[data-pedido-fecha]'), format.fechaHora(pedido.created_at));
    texto(clon.querySelector('[data-pedido-estado]'), estadoLegible(pedido.status));
    texto(clon.querySelector('[data-pedido-lineas]'), '—');
    texto(clon.querySelector('[data-pedido-total]'), format.dinero(pedido.total_price));
    clon.querySelector('[data-pedido-ver]').addEventListener('click', function () {
      abrirPedido(pedido.id);
    });
    return clon;
  }

  function cargarPedidos() {
    if (!tablaBody) {
      return Promise.resolve();
    }
    ui.cargando(tablaBody, {mensaje: 'Cargando tus pedidos…'});
    tablaBody.innerHTML = '';
    var query = {
      estado: estado.filtros.estado || undefined,
      desde: estado.filtros.desde || undefined,
      hasta: estado.filtros.hasta || undefined,
      offset: paginacion.query().offset,
      limit: paginacion.query().limit
    };
    return L.api.request('GET', '/pedidos', {query: query, timeoutMs: 12000}).then(function (pedidos) {
      var lista = Array.isArray(pedidos) ? pedidos : [];
      var visibles = paginacion.aplicar(lista);
      estado.pedidos = visibles;
      tablaBody.innerHTML = '';
      if (!visibles.length) {
        var celda = document.createElement('td');
        celda.className = 'px-space-md py-space-lg';
        celda.colSpan = 6;
        tablaBody.appendChild(celda);
        ui.vacio(celda, {
          mensaje: 'No hay pedidos para este filtro',
          detalle: 'Probá con otro estado o quitá el rango de fechas.',
          icono: 'package_2'
        });
      } else {
        visibles.forEach(function (pedido) {
          tablaBody.appendChild(pintarFila(pedido));
        });
      }
      texto(pedidosConteo, format.numero(visibles.length) + ' pedidos cargados');
      texto(pedidosResumen, 'Página ' + format.numero(paginacion.pagina) + ' · ' +
        format.numero(visibles.length) + ' pedidos cargados');
      texto(paginacionResumen, 'Mostrando ' + format.numero(visibles.length) +
        ' pedidos (página ' + format.numero(paginacion.pagina) + ')');
      if (btnAnterior) {
        btnAnterior.disabled = !paginacion.hayAnterior;
      }
      if (btnSiguiente) {
        btnSiguiente.disabled = !paginacion.haySiguiente;
      }
    }).catch(function (error) {
      tablaBody.innerHTML = '';
      var celda = document.createElement('td');
      celda.className = 'px-space-md py-space-lg';
      celda.colSpan = 6;
      tablaBody.appendChild(celda);
      ui.error(celda, {
        mensaje: 'No se pudieron cargar tus pedidos',
        detalle: mensajeError(error, 'Intenta de nuevo en unos segundos.'),
        reintentar: cargarPedidos
      });
    });
  }

  /* ------------------------------------------------------------------ */
  /* Detalle                                                               */
  /* ------------------------------------------------------------------ */

  function pintarHistorial(historial) {
    if (!detalleHistorial) {
      return;
    }
    detalleHistorial.innerHTML = '';
    var lista = Array.isArray(historial) ? historial : [];
    if (!lista.length) {
      ui.vacio(detalleHistorial, {mensaje: 'Sin historial de estados', icono: 'history'});
      return;
    }
    lista.forEach(function (evento) {
      var fila = document.createElement('div');
      fila.className = 'flex items-start gap-space-sm';
      var punto = document.createElement('span');
      punto.className = 'w-2 h-2 rounded-full bg-primary mt-2 flex-shrink-0';
      fila.appendChild(punto);
      var cuerpo = document.createElement('div');
      cuerpo.className = 'flex flex-col';
      var titulo = document.createElement('span');
      titulo.className = 'font-title-sm text-body-md text-on-surface font-semibold';
      titulo.textContent = estadoLegible(evento.status);
      cuerpo.appendChild(titulo);
      var fecha = document.createElement('span');
      fecha.className = 'font-body-sm text-body-sm text-on-surface-variant';
      fecha.textContent = format.fechaHora(evento.date);
      cuerpo.appendChild(fecha);
      fila.appendChild(cuerpo);
      detalleHistorial.appendChild(fila);
    });
  }

  function pintarEnvioPago(pedido) {
    if (detalleEnvio) {
      detalleEnvio.innerHTML = '';
      var envio = pedido.shipping;
      var tituloEnvio = document.createElement('span');
      tituloEnvio.className = 'font-title-sm text-body-md text-on-surface font-semibold';
      tituloEnvio.textContent = 'Envío';
      detalleEnvio.appendChild(tituloEnvio);
      if (envio) {
        var direccion = document.createElement('span');
        direccion.className = 'font-body-sm text-body-sm';
        direccion.textContent = [envio.province, envio.city, envio.zip_code, envio.line_1]
          .filter(Boolean).join(', ') + ' · ' + estadoEnvioLegible(envio.status);
        detalleEnvio.appendChild(direccion);
        var costo = document.createElement('span');
        costo.className = 'font-body-sm text-body-sm';
        costo.textContent = 'Costo: ' + format.dinero(envio.shipping_cost);
        detalleEnvio.appendChild(costo);
      } else {
        var sinEnvio = document.createElement('span');
        sinEnvio.className = 'font-body-sm text-body-sm';
        sinEnvio.textContent = 'Sin información de envío.';
        detalleEnvio.appendChild(sinEnvio);
      }
    }
    if (detallePago) {
      detallePago.innerHTML = '';
      var pago = pedido.payment;
      var tituloPago = document.createElement('span');
      tituloPago.className = 'font-title-sm text-body-md text-on-surface font-semibold';
      tituloPago.textContent = 'Pago';
      detallePago.appendChild(tituloPago);
      if (pago) {
        var metodo = document.createElement('span');
        metodo.className = 'font-body-sm text-body-sm';
        metodo.textContent = metodoPagoLegible(pago.method) + ' · ' + estadoPagoLegible(pago.status);
        detallePago.appendChild(metodo);
        var referencia = document.createElement('span');
        referencia.className = 'font-body-sm text-body-sm font-code-sql text-code-sql';
        referencia.textContent = 'Referencia: ' + (pago.reference || '—');
        detallePago.appendChild(referencia);
      } else {
        var sinPago = document.createElement('span');
        sinPago.className = 'font-body-sm text-body-sm';
        sinPago.textContent = 'Sin información de pago.';
        detallePago.appendChild(sinPago);
      }
    }
  }

  function pintarLineas(pedido) {
    if (!detalleLineas) {
      return;
    }
    var lineas = (pedido && pedido.details) || [];
    detalleLineas.innerHTML = '';
    texto(detalleLineasConteo, format.numero(lineas.length) + ' renglones');
    if (!lineas.length) {
      ui.vacio(detalleLineas, {mensaje: 'El pedido no tiene líneas'});
      return;
    }
    var ids = lineas.map(function (linea) { return linea.product_id; });
    Promise.all(ids.map(function (id) {
      if (estado.detalles[id]) {
        return Promise.resolve(estado.detalles[id]);
      }
      return L.api.request('GET', '/productos/' + encodeURIComponent(id))
        .then(function (producto) {
          estado.detalles[id] = producto;
          return producto;
        })
        .catch(function () {
          estado.detalles[id] = null;
          return null;
        });
    })).then(function (productos) {
      lineas.forEach(function (linea, indice) {
        var clon = plantillaLinea.content.cloneNode(true);
        var producto = productos[indice] || null;
        var imagen = clon.querySelector('[data-linea-imagen]');
        var urls = producto && Array.isArray(producto.image_urls) ? producto.image_urls : [];
        if (urls.length) {
          imagen.setAttribute('src', urls[0]);
          imagen.setAttribute('alt', linea.name || '');
          imagen.onerror = function () {
            ui.imagenRespaldo(this);
          };
        } else {
          ui.imagenRespaldo(imagen);
        }
        texto(clon.querySelector('[data-linea-nombre]'), linea.name || 'Producto');
        texto(clon.querySelector('[data-linea-gtin]'), 'GTIN: ' + ((producto && producto.gtin) || 'no disponible'));
        texto(clon.querySelector('[data-linea-cantidad]'), format.numero(linea.quantity) + ' unidad(es)');
        texto(clon.querySelector('[data-linea-precio]'), format.dinero(linea.price));
        detalleLineas.appendChild(clon);
      });
    });
  }

  function pintarDetalle(pedido) {
    estado.pedidoAbierto = pedido;
    texto(detalleTitulo, 'Detalle del pedido ' + format.codigo(pedido.id));
    texto(detalleEstado, estadoLegible(pedido.status));
    texto(detalleFecha, 'Registrado el ' + format.fechaHora(pedido.created_at));
    texto(detalleSubtotal, format.dinero(pedido.subtotal));
    texto(detalleDescuento, '-' + format.dinero(pedido.discount_amount));
    texto(detalleEnvioCosto, format.dinero(pedido.shipping_cost));
    texto(detalleTotal, format.dinero(pedido.total_price));

    pintarHistorial(pedido.status_history);
    pintarEnvioPago(pedido);
    pintarLineas(pedido);

    var puedeCancelar = ['pending', 'confirmed', 'processing'].indexOf(pedido.status) !== -1;
    var puedeDevolver = ['delivered', 'completed'].indexOf(pedido.status) !== -1;
    if (btnCancelar) {
      if (puedeCancelar) {
        mostrar(btnCancelar);
      } else {
        ocultar(btnCancelar);
      }
    }
    if (btnDevolucion) {
      if (puedeDevolver) {
        mostrar(btnDevolucion);
      } else {
        ocultar(btnDevolucion);
      }
    }
    if (btnComprobante) {
      mostrar(btnComprobante);
    }

    // Actualiza el contador de líneas de la fila en la tabla.
    var fila = tablaBody ? tablaBody.querySelector('[data-pedido-id="' + pedido.id + '"]') : null;
    if (fila) {
      texto(fila.querySelector('[data-pedido-lineas]'), format.numero((pedido.details || []).length));
    }
  }

  function abrirPedido(pedidoId) {
    if (detalleLineas) {
      ui.cargando(detalleLineas, {mensaje: 'Cargando el detalle…'});
    }
    L.api.request('GET', '/pedidos/' + encodeURIComponent(pedidoId)).then(function (pedido) {
      pintarDetalle(pedido);
      var seccion = document.getElementById('detalle-pedido');
      if (seccion) {
        seccion.scrollIntoView({behavior: 'smooth', block: 'start'});
      }
    }).catch(function (error) {
      if (detalleLineas) {
        detalleLineas.innerHTML = '';
        ui.error(detalleLineas, {
          mensaje: 'No se pudo cargar el detalle del pedido',
          detalle: mensajeError(error, 'Intenta de nuevo en unos segundos.')
        });
      }
    });
  }

  /* ------------------------------------------------------------------ */
  /* Cancelación                                                           */
  /* ------------------------------------------------------------------ */

  function abrirCancelacion() {
    if (!estado.pedidoAbierto) {
      return;
    }
    var codigo = format.codigo(estado.pedidoAbierto.id);
    texto(cancelacionError, '');
    texto(cancelacionCodigo, codigo);
    texto(cancelacionReferencia, codigo);
    if (motivoCancelacion) {
      motivoCancelacion.value = '';
    }
    mostrar(modalCancelacion);
    motivoCancelacion.focus();
  }

  function confirmarCancelacion() {
    if (!estado.pedidoAbierto || btnConfirmarCancelacion.disabled) {
      return;
    }
    texto(cancelacionError, '');
    var cuerpo = {};
    var motivo = motivoCancelacion ? motivoCancelacion.value.trim() : '';
    if (motivo) {
      cuerpo.motivo = motivo;
    }
    if (btnConfirmarCancelacion) {
      btnConfirmarCancelacion.disabled = true;
    }
    L.api.request('PUT', '/pedidos/' + encodeURIComponent(estado.pedidoAbierto.id) + '/cancelar', {body: cuerpo, timeoutMs: 12000})
      .then(function (pedido) {
        ocultar(modalCancelacion);
        ui.exito('Pedido cancelado.');
        pintarDetalle(pedido);
        if (estado.filtros.estado && estado.filtros.estado !== pedido.status) {
          seleccionarEstado(pedido.status);
        }
        return cargarPedidos();
      })
      .catch(function (error) {
        if (error && error.status === 409) {
          var mensaje = mensajeError(error, 'No se pudo cancelar el pedido.');
          texto(cancelacionError, mensaje);
          ui.fallo(mensaje);
        } else if (error && error.status === 422) {
          ui.pintarErroresValidacion(error, {'body.motivo': '#motivo-cancelacion'});
          ui.fallo(mensajeError(error, 'El motivo no es válido.'));
        } else {
          var detalle = error && error.code === 'tiempo_agotado'
            ? 'La API tardó demasiado. Revisa el estado del pedido antes de volver a intentar.'
            : mensajeError(error, 'No se pudo cancelar el pedido.');
          texto(cancelacionError, detalle);
          ui.fallo(detalle);
        }
      })
      .finally(function () {
        if (btnConfirmarCancelacion) {
          btnConfirmarCancelacion.disabled = false;
        }
      });
  }

  /* ------------------------------------------------------------------ */
  /* Devoluciones                                                          */
  /* ------------------------------------------------------------------ */

  function pintarDevoluciones(devoluciones) {
    if (!devolucionesLista) {
      return;
    }
    devolucionesLista.innerHTML = '';
    var lista = Array.isArray(devoluciones) ? devoluciones : [];
    if (!lista.length) {
      ui.vacio(devolucionesLista, {
        mensaje: 'Todavía no tenés devoluciones registradas',
        detalle: 'Podés solicitar una devolución en un pedido entregado.',
        icono: 'assignment_return'
      });
      return;
    }
    lista.forEach(function (devolucion) {
      var tarjeta = document.createElement('div');
      tarjeta.className = 'p-space-md rounded-xl bg-surface-container-low flex flex-col gap-1';

      var fila = document.createElement('div');
      fila.className = 'flex items-center justify-between flex-wrap gap-2';
      var titulo = document.createElement('span');
      titulo.className = 'font-title-sm text-title-sm font-bold text-on-surface';
      titulo.textContent = 'Devolución ' + format.codigo(devolucion.id) + ' · pedido ' + format.codigo(devolucion.order_id);
      fila.appendChild(titulo);
      var estadoDev = document.createElement('span');
      estadoDev.className = 'px-2.5 py-0.5 rounded-full bg-surface-container text-on-surface-variant font-label-sm text-label-sm font-bold';
      estadoDev.textContent = estadoLegible(devolucion.status);
      fila.appendChild(estadoDev);
      tarjeta.appendChild(fila);

      var motivo = document.createElement('p');
      motivo.className = 'font-body-sm text-body-sm text-on-surface-variant';
      motivo.textContent = devolucion.reason || 'Sin motivo';
      tarjeta.appendChild(motivo);

      var fecha = document.createElement('span');
      fecha.className = 'font-code-sql text-code-sql text-outline';
      fecha.textContent = 'Solicitada: ' + format.fechaHora(devolucion.requested_at) +
        ' · Total: ' + format.dinero(devolucion.total_amount);
      tarjeta.appendChild(fecha);

      devolucionesLista.appendChild(tarjeta);
    });
  }

  function cargarDevoluciones() {
    return L.api.request('GET', '/devoluciones').then(function (devoluciones) {
      estado.devoluciones = Array.isArray(devoluciones) ? devoluciones : [];
      pintarDevoluciones(estado.devoluciones);
    }).catch(function () {
      if (devolucionesLista) {
        devolucionesLista.innerHTML = '';
        ui.vacio(devolucionesLista, {mensaje: 'No se pudieron cargar tus devoluciones'});
      }
    });
  }

  function abrirDevolucion() {
    if (!estado.pedidoAbierto || !devolucionLineas) {
      return;
    }
    texto(devolucionCodigo, format.codigo(estado.pedidoAbierto.id));
    devolucionLineas.innerHTML = '';
    var lineas = (estado.pedidoAbierto.details) || [];
    lineas.forEach(function (linea) {
      var clon = plantillaDevolucionLinea.content.cloneNode(true);
      texto(clon.querySelector('[data-dev-nombre]'), linea.name || 'Producto');
      texto(clon.querySelector('[data-dev-disponible]'), 'Comprado: ' + format.numero(linea.quantity) + ' unidad(es)');
      var input = clon.querySelector('[data-dev-cantidad]');
      input.max = String(linea.quantity);
      input.value = '0';
      input.setAttribute('data-producto-id', linea.product_id);
      input.setAttribute('data-disponible', String(linea.quantity));
      devolucionLineas.appendChild(clon);
    });
    if (motivoDevolucion) {
      motivoDevolucion.value = '';
    }
    mostrar(modalDevolucion);
  }

  function confirmarDevolucion() {
    if (!estado.pedidoAbierto) {
      return;
    }
    var motivo = motivoDevolucion ? motivoDevolucion.value.trim() : '';
    if (motivo.length < 3 || motivo.length > 500) {
      ui.fallo('El motivo debe tener entre 3 y 500 caracteres.');
      if (motivoDevolucion) {
        motivoDevolucion.focus();
      }
      return;
    }
    var detalle = [];
    devolucionLineas.querySelectorAll('[data-dev-cantidad]').forEach(function (input) {
      var cantidad = Number(input.value) || 0;
      var disponible = Number(input.getAttribute('data-disponible')) || 0;
      if (cantidad > disponible) {
        cantidad = disponible;
      }
      if (cantidad > 0) {
        detalle.push({
          product_id: Number(input.getAttribute('data-producto-id')),
          quantity: cantidad
        });
      }
    });
    if (!detalle.length) {
      ui.fallo('Seleccioná al menos una unidad a devolver.');
      return;
    }
    if (btnConfirmarDevolucion) {
      btnConfirmarDevolucion.disabled = true;
    }
    L.api.request('POST', '/devoluciones', {
      body: {
        order_id: Number(estado.pedidoAbierto.id),
        reason: motivo,
        detail: detalle
      }
    }).then(function () {
      ocultar(modalDevolucion);
      ui.exito('Devolución solicitada.');
      return cargarDevoluciones();
    }).catch(function (error) {
      if (error && error.status === 422) {
        ui.pintarErroresValidacion(error, {
          'body.reason': '#motivo-devolucion',
          'body.detail': '#devolucion-lineas'
        });
      }
      ui.fallo(mensajeError(error, 'No se pudo solicitar la devolución.'));
    }).then(function () {
      if (btnConfirmarDevolucion) {
        btnConfirmarDevolucion.disabled = false;
      }
    });
  }

  /* ------------------------------------------------------------------ */
  /* Comprobante (PDF)                                                     */
  /* ------------------------------------------------------------------ */

  function descargarComprobante() {
    if (!estado.pedidoAbierto) {
      return;
    }
    var id = estado.pedidoAbierto.id;
    if (btnComprobante) {
      btnComprobante.disabled = true;
    }
    L.api.descargar('/pedidos/' + encodeURIComponent(id) + '/pdf', 'comprobante-pedido-' + id + '.pdf')
      .then(function () {
        ui.exito('Comprobante descargado.');
      })
      .catch(function (error) {
        ui.fallo(mensajeError(error, 'No se pudo descargar el comprobante.'));
      })
      .then(function () {
        if (btnComprobante) {
          btnComprobante.disabled = false;
        }
      });
  }

  /* ------------------------------------------------------------------ */
  /* Filtros y eventos                                                     */
  /* ------------------------------------------------------------------ */

  function aplicarFiltros() {
    estado.filtros.estado = '';
    estado.filtros.desde = fechaInicio ? fechaInicio.value : '';
    estado.filtros.hasta = fechaFin ? fechaFin.value : '';
    paginacion.reiniciar();
    cargarPedidos();
  }

  function seleccionarEstado(nuevoEstado) {
    document.querySelectorAll('[data-filter-estado]').forEach(function (boton) {
      var activo = boton.getAttribute('data-filter-estado') === nuevoEstado;
      ['bg-primary', 'text-on-primary', 'shadow-sm'].forEach(function (clase) {
        boton.classList.toggle(clase, activo);
      });
      ['bg-surface-container', 'text-on-surface-variant'].forEach(function (clase) {
        boton.classList.toggle(clase, !activo);
      });
    });
    estado.filtros.estado = nuevoEstado;
    paginacion.reiniciar();
  }

  document.querySelectorAll('[data-filter-estado]').forEach(function (boton) {
    boton.addEventListener('click', function () {
      seleccionarEstado(boton.getAttribute('data-filter-estado') || '');
      cargarPedidos();
    });
  });

  if (btnAplicarFiltro) {
    btnAplicarFiltro.addEventListener('click', aplicarFiltros);
  }
  if (btnAnterior) {
    btnAnterior.addEventListener('click', function () {
      if (paginacion.anterior()) {
        cargarPedidos();
      }
    });
  }
  if (btnSiguiente) {
    btnSiguiente.addEventListener('click', function () {
      if (paginacion.siguiente()) {
        cargarPedidos();
      }
    });
  }
  if (btnCancelar) {
    btnCancelar.addEventListener('click', abrirCancelacion);
  }
  if (btnConfirmarCancelacion) {
    btnConfirmarCancelacion.addEventListener('click', confirmarCancelacion);
  }
  if (btnDevolucion) {
    btnDevolucion.addEventListener('click', abrirDevolucion);
  }
  if (btnConfirmarDevolucion) {
    btnConfirmarDevolucion.addEventListener('click', confirmarDevolucion);
  }
  if (btnComprobante) {
    btnComprobante.addEventListener('click', descargarComprobante);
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
  cargarAvatares();
  window.addEventListener('ludikard:usuario', cargarAvatares);
  window.addEventListener('storage', function (evento) {
    if (evento.key === L.config.STORAGE_KEY || evento.key === null) cargarAvatares();
  });
  window.addEventListener('pageshow', function (evento) {
    if (evento.persisted) cargarAvatares();
  });
  cargarPedidos();
  cargarDevoluciones();
})();
