/* =====================================================================
   Ludikard · Capa común · politicas-cliente.js
   ---------------------------------------------------------------------
   Modal real de «Políticas & Ayuda» para las siete pantallas del cliente.

   El footer de todas las páginas del cliente enlaza dos políticas:

     · Tiempos y Tarifas de Envío → modal con la regla vigente
     · Términos del Servicio       → modal con los términos redactados

   La regla de envío **no está escrita en el frontend**: se pide a la API
   (`GET /envios/regla`, ruta pública) y se muestran la tasa y los ejemplos
   que calcula la base de datos. Todo texto que viene de la API entra con
   `textContent`.

   Se carga después de `ui.js` y antes del JS de la pantalla:

       <script src="/shared/js/politicas-cliente.js" defer></script>
   ===================================================================== */

(function () {
  'use strict';

  var Raiz = window.Ludikard || (window.Ludikard = {});
  var ui = Raiz.ui;
  var format = Raiz.format;
  var API = Raiz.api;

  /* ------------------------------------------------------------------ */
  /* Contenido redactado (texto del proyecto, no datos de la API)      */
  /* ------------------------------------------------------------------ */

  var TERMINOS = [
    {
      titulo: 'Uso del sitio',
      texto: 'Ludikard es una tienda en línea de juegos de mesa, cartas y accesorios. Al usar el sitio aceptás estos términos y te comprometés a comprar de forma lícita y a registrar datos veraces.'
    },
    {
      titulo: 'Cuentas',
      texto: 'Para comprar necesitás una cuenta con un correo válido. Sos responsable de mantenerla segura y de la información que registrás. Una cuenta puede suspenderse por uso indebido o por un requerimiento legal; en ese caso te avisamos por correo.'
    },
    {
      titulo: 'Precios y pagos',
      texto: 'Los precios se muestran en colones costarricenses (₡) e incluyen el IVA. El pago se registra al confirmar el pedido y la confirmación queda sujeta a la disponibilidad de existencias. En esta versión el pago es simulado: no se procesa un cargo real.'
    },
    {
      titulo: 'Pedidos y envíos',
      texto: 'Cada pedido se prepara con la dirección que registrás. El costo de envío se calcula con la regla vigente publicada en «Tiempos y Tarifas de Envío» y se aplica una sola vez sobre el subtotal del pedido.'
    },
    {
      titulo: 'Cancelaciones y devoluciones',
      texto: 'Podés cancelar un pedido mientras no haya sido enviado: al cancelarlo se libera el stock reservado y se refleja la reversión del pago. Una vez entregado el pedido, los productos defectuosos se atienden por el proceso de devoluciones.'
    },
    {
      titulo: 'Preventas',
      texto: 'Una preventa es una reserva con fecha de disponibilidad estimada, no un producto en stock. Si el fabricante cambia la fecha de lanzamiento o cancela la preventa, te avisamos y se libera el pago asociado.'
    },
    {
      titulo: 'Privacidad',
      texto: 'Usamos tus datos únicamente para gestionar cuentas, pedidos, envíos y soporte. No vendemos ni cedemos tu información a terceros.'
    },
    {
      titulo: 'Modificaciones',
      texto: 'Podemos actualizar estos términos. Los cambios se publican en esta página y se aplican a los pedidos realizados después de su publicación.'
    }
  ];

  var PLAZOS = [
    { titulo: 'Gran Area Metropolitana', texto: '1 a 2 días hábiles.' },
    { titulo: 'Resto del país', texto: '2 a 5 días hábiles.' },
    { titulo: 'Productos en preventa', texto: 'Se entregan cuando el fabricante libera la edición; la fecha estimada aparece en la ficha del producto.' }
  ];

  /* ------------------------------------------------------------------ */
  /* Modal                                                                */
  /* ------------------------------------------------------------------ */

  var overlay = null;
  var titulo = null;
  var cuerpo = null;
  var ultimoFoco = null;

  /** Crea el modal una sola vez y lo engancha al `document.body`. */
  function crearModal() {
    if (overlay) {
      return;
    }

    overlay = document.createElement('div');
    overlay.className = 'fixed inset-0 z-50 flex items-center justify-center p-4 bg-inverse-surface/50 backdrop-blur-sm hidden';
    overlay.id = 'modal-politicas';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-labelledby', 'modal-politicas-titulo');

    var panel = document.createElement('div');
    panel.className = 'bg-surface-container-lowest max-w-2xl w-full rounded-2xl shadow-2xl p-space-xl flex flex-col gap-space-lg relative animate-fade-in max-h-[85vh] overflow-y-auto';

    var botonCerrar = document.createElement('button');
    botonCerrar.type = 'button';
    botonCerrar.className = 'absolute top-4 right-4 text-outline hover:text-on-surface';
    botonCerrar.setAttribute('aria-label', 'Cerrar');
    var icono = document.createElement('span');
    icono.className = 'material-symbols-outlined text-[24px]';
    icono.textContent = 'close';
    botonCerrar.appendChild(icono);

    titulo = document.createElement('h2');
    titulo.id = 'modal-politicas-titulo';
    titulo.className = 'font-headline-sm text-headline-sm text-on-surface font-extrabold pr-space-xl';

    cuerpo = document.createElement('div');
    cuerpo.className = 'flex flex-col gap-space-md font-body-md text-body-md text-on-surface-variant';

    var pie = document.createElement('div');
    pie.className = 'flex items-center justify-end pt-space-xs';
    var aceptar = document.createElement('button');
    aceptar.type = 'button';
    aceptar.className = 'px-space-lg py-2.5 rounded-xl bg-tertiary text-on-tertiary font-title-sm text-body-md font-bold hover:opacity-90 transition-opacity';
    aceptar.textContent = 'Cerrar';
    pie.appendChild(aceptar);

    panel.appendChild(botonCerrar);
    panel.appendChild(titulo);
    panel.appendChild(cuerpo);
    panel.appendChild(pie);
    overlay.appendChild(panel);
    document.body.appendChild(overlay);

    botonCerrar.addEventListener('click', cerrar);
    aceptar.addEventListener('click', cerrar);
    overlay.addEventListener('click', function (evento) {
      if (evento.target === overlay) {
        cerrar();
      }
    });
    document.addEventListener('keydown', function (evento) {
      if (evento.key === 'Escape' && overlay && !overlay.classList.contains('hidden')) {
        cerrar();
      }
    });
  }

  /** Abre el modal con el contenido indicado. */
  function abrir(nombre, contenido) {
    crearModal();
    ultimoFoco = document.activeElement;
    titulo.textContent = nombre;
    cuerpo.innerHTML = '';
    contenido(cuerpo);
    overlay.classList.remove('hidden');
    overlay.classList.add('flex');
    var cerrarBoton = overlay.querySelector('button');
    if (cerrarBoton) {
      cerrarBoton.focus();
    }
  }

  /** Cierra el modal. */
  function cerrar() {
    if (!overlay) {
      return;
    }
    overlay.classList.add('hidden');
    overlay.classList.remove('flex');
    if (ultimoFoco && typeof ultimoFoco.focus === 'function') {
      ultimoFoco.focus();
    }
  }

  /* ------------------------------------------------------------------ */
  /* Helpers de contenido                                                 */
  /* ------------------------------------------------------------------ */

  /** Crea un párrafo con texto plano. */
  function parrafo(texto) {
    var elemento = document.createElement('p');
    elemento.className = 'font-body-md text-body-md text-on-surface-variant';
    elemento.textContent = texto;
    return elemento;
  }

  /** Crea un subtítulo. */
  function subtitulo(texto) {
    var elemento = document.createElement('h3');
    elemento.className = 'font-title-sm text-title-sm text-on-surface font-bold';
    elemento.textContent = texto;
    return elemento;
  }

  /** Crea una lista de pares «etiqueta → texto». */
  function lista(pares) {
    var ul = document.createElement('ul');
    ul.className = 'flex flex-col gap-space-sm list-disc pl-space-md';
    pares.forEach(function (par) {
      var li = document.createElement('li');
      var fuerte = document.createElement('span');
      fuerte.className = 'font-title-sm text-title-sm text-on-surface font-bold';
      fuerte.textContent = par.titulo + ': ';
      var texto = document.createElement('span');
      texto.textContent = par.texto;
      li.appendChild(fuerte);
      li.appendChild(texto);
      ul.appendChild(li);
    });
    return ul;
  }

  /** Tabla simple de ejemplos (subtotal → envío). */
  function tablaEjemplos(ejemplos) {
    var tabla = document.createElement('table');
    tabla.className = 'w-full text-left border-collapse';

    var cabecera = document.createElement('thead');
    var filaCabecera = document.createElement('tr');
    ['Subtotal del pedido', 'Costo de envío'].forEach(function (texto) {
      var th = document.createElement('th');
      th.className = 'font-title-sm text-title-sm text-on-surface font-bold py-space-xs';
      th.textContent = texto;
      filaCabecera.appendChild(th);
    });
    cabecera.appendChild(filaCabecera);
    tabla.appendChild(cabecera);

    var cuerpoTabla = document.createElement('tbody');
    ejemplos.forEach(function (ejemplo) {
      var fila = document.createElement('tr');
      var celdaSubtotal = document.createElement('td');
      celdaSubtotal.className = 'font-code-sql text-code-sql text-on-surface py-space-xs';
      celdaSubtotal.textContent = format.dinero(ejemplo.subtotal);
      var celdaEnvio = document.createElement('td');
      celdaEnvio.className = 'font-code-sql text-code-sql text-primary font-bold py-space-xs';
      celdaEnvio.textContent = format.dinero(ejemplo.costo);
      fila.appendChild(celdaSubtotal);
      fila.appendChild(celdaEnvio);
      cuerpoTabla.appendChild(fila);
    });
    tabla.appendChild(cuerpoTabla);
    return tabla;
  }

  /* ------------------------------------------------------------------ */
  /* Contenido de las dos políticas                                        */
  /* ------------------------------------------------------------------ */

  /** Términos del Servicio: texto redactado para el proyecto. */
  function abrirTerminos() {
    abrir('Términos del Servicio', function (destino) {
      destino.appendChild(parrafo(
        'Estos términos rigen el uso del sitio y las compras realizadas en Ludikard Costa Rica. ' +
        'Al navegar el sitio o confirmar un pedido aceptás estas condiciones.'
      ));
      destino.appendChild(lista(TERMINOS));
    });
  }

  /** Tiempos y Tarifas de Envío: la regla llega desde la API. */
  function abrirEnvio() {
    abrir('Tiempos y Tarifas de Envío', function (destino) {
      ui.cargando(destino, {mensaje: 'Consultando la regla de envío…'});
      API.request('GET', '/envios/regla', {auth: false}).then(function (regla) {
        destino.innerHTML = '';

        var tasa = format.porcentaje(format.fraccionAPorcentaje(regla.tasa));
        destino.appendChild(subtitulo('Cómo se calcula el envío'));
        destino.appendChild(parrafo(
          'El costo de envío es el ' + tasa + ' del subtotal del pedido, redondeado al colón entero más cercano. ' +
          'Cuando el resultado queda exactamente en medio (por ejemplo 800,5), el redondeo es hacia arriba. ' +
          'La regla es la misma para todo el país: la zona de entrega define si llega a ese destino, no cuánto cuesta.'
        ));

        var ejemplos = Array.isArray(regla.ejemplos) ? regla.ejemplos : [];
        if (ejemplos.length) {
          destino.appendChild(subtitulo('Ejemplos'));
          destino.appendChild(tablaEjemplos(ejemplos));
        }

        destino.appendChild(subtitulo('Tiempos de entrega'));
        destino.appendChild(lista(PLAZOS));

        destino.appendChild(parrafo(
          'El costo de envío se calcula una sola vez por pedido y no cambia al aplicar un cupón: el cupón reduce el subtotal que se paga, no la base del envío.'
        ));
      }).catch(function (error) {
        destino.innerHTML = '';
        ui.error(destino, {
          mensaje: 'No se pudo consultar la regla de envío.',
          detalle: (error && error.mensaje) || 'Intentá de nuevo en unos segundos.'
        });
      });
    });
  }

  /* ------------------------------------------------------------------ */
  /* Arranque                                                             */
  /* ------------------------------------------------------------------ */

  /** Enlaza los enlaces del footer con el modal. */
  function enlazar() {
    var enlaces = document.querySelectorAll(
      'a[data-path="politicas-envio"], a[data-path="terminos-servicio"]'
    );
    Array.prototype.forEach.call(enlaces, function (enlace) {
      enlace.addEventListener('click', function (evento) {
        evento.preventDefault();
        if (enlace.getAttribute('data-path') === 'terminos-servicio') {
          abrirTerminos();
        } else {
          abrirEnvio();
        }
      });
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () {
      enlazar();
    });
  } else {
    enlazar();
  }

  Raiz.politicasCliente = {
    abrirTerminos: abrirTerminos,
    abrirEnvio: abrirEnvio
  };
})();
