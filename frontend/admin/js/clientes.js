/* =====================================================================
   Ludikard · Admin · Clientes y usuarios (A9)
   ---------------------------------------------------------------------
   Pantalla conectada a la API real:

   | Acción                     | Endpoint                              |
   |----------------------------|---------------------------------------|
   | Directorio de clientes     | `GET /clientes`                       |
   | Ficha del cliente          | `GET /clientes/{id}`                  |
   | Editar cliente             | `PUT /clientes/{id}`                  |
   | Activar / desactivar       | `PUT /clientes/{id}/estado`           |
   | Pedidos del cliente        | `GET /pedidos/admin/listar?cliente_id=`|
   | Usuarios del sistema       | `GET /usuarios`                       |
   | Rol de un usuario          | `GET /usuarios/{id}`                  |
   | Cambiar el rol             | `PUT /usuarios/{id}/rol` (cuerpo plano)|
   | Registrar un usuario       | `POST /usuarios/registro`             |
   | Top de clientes por monto  | `GET /reportes/r1/top-clientes`       |

   **Lo que el contrato no tiene.** `users` no tiene cédula, ni puntos
   (Ludipuntos), ni tiers, ni reputación, ni registro de auditoría por
   cliente, ni exportación del directorio; y las cinco rutas de
   `/direcciones` son «mis direcciones», así que un admin **no** puede
   leer las direcciones de otro cliente. Todo eso se **ocultó** en vez de
   inventar datos.

   **Dos listados, dos fuentes.** `GET /clientes` solo devuelve usuarios con
   `role = 'client'` (el SP filtra por rol) y trae el historial de compras
   (`total_pedidos`, `total_comprado`). `GET /usuarios` devuelve todos los
   usuarios **con su rol**, y es la lista donde se administra el rol.

   **Alta de administradores.** El registro público siempre crea clientes
   (`POST /usuarios/registro` sin `role`: mandarlo es un 422). Para crear un
   administrador, la pantalla registra al usuario y luego lo promueve con
   `PUT /usuarios/{id}/rol`, cuyo cuerpo es un JSON **plano**: `"admin"`.

   Todo el texto que viene de la API entra con `Ludikard.ui.escapar`.
   ===================================================================== */

/* ------------------------------------------------------------------ */
/* Estado                                                              */
/* ------------------------------------------------------------------ */

/** Estado de la pantalla. */
var clientesEstado = {
  paginacion: null,
  busqueda: '',
  isActive: null,
  clientes: [],
  seleccionado: null,
  pestana: 'datos',
  pedidos: null,
  pedidosError: false,
  rolUsuario: null,
  rolError: false,
  usuariosPaginacion: null,
  usuariosBusqueda: '',
  usuariosRole: '',
  usuarios: [],
  top: [],
  temporizador: null
};

/** Filas por página del directorio de clientes. */
var CLIENTES_TAMANO = 10;

/** Filas por página del listado de usuarios. */
var USUARIOS_TAMANO = 10;

/* ------------------------------------------------------------------ */
/* Utilidades                                                          */
/* ------------------------------------------------------------------ */

function clientesElemento(id) {
  return document.getElementById(id);
}

/** Mensaje legible de un `ApiError`. */
function clientesMensaje(error, porDefecto) {
  if (error && error.mensaje) {
    return error.mensaje;
  }
  return porDefecto || 'No se pudo completar la operación.';
}

/** Nombre completo de un cliente. */
function clientesNombre(cliente) {
  if (!cliente) {
    return '—';
  }
  var partes = [cliente.first_name, cliente.last_name].filter(Boolean);
  return partes.length ? partes.join(' ') : (cliente.username || '—');
}

/** Iniciales para el avatar de la tabla. */
function clientesIniciales(cliente) {
  var primero = (cliente && (cliente.first_name || cliente.username)) || '?';
  var segundo = (cliente && cliente.last_name) || '';
  return (primero.charAt(0) + segundo.charAt(0)).toUpperCase();
}

/** Texto del estado de la cuenta. */
function clientesEstadoTexto(activo) {
  return activo ? 'Activo' : 'Inactivo';
}

/** Clases de la insignia del estado. */
function clientesEstadoClases(activo) {
  if (activo) {
    return 'bg-tertiary-container/15 text-tertiary';
  }
  return 'bg-error-container/40 text-error';
}

/** Etiqueta del rol de un usuario. */
function clientesRolTexto(rol) {
  if (rol === 'admin') {
    return 'Administrador';
  }
  if (rol === 'client') {
    return 'Cliente';
  }
  return '—';
}

/** Clases de la insignia del rol. */
function clientesRolClases(rol) {
  if (rol === 'admin') {
    return 'bg-primary-container text-on-primary';
  }
  return 'bg-surface-container-high text-on-surface-variant';
}

/** Pinta una celda de estado (vacío o error) dentro de la tabla. */
function clientesPintarEstadoTabla(cuerpo, tipo, mensaje, detalle, reintentar) {
  var fila = document.createElement('tr');
  var celda = document.createElement('td');
  celda.colSpan = 5;
  celda.className = 'p-0';
  fila.appendChild(celda);
  cuerpo.innerHTML = '';
  cuerpo.appendChild(fila);

  if (tipo === 'vacio') {
    Ludikard.ui.vacio(celda, {mensaje: mensaje, detalle: detalle});
  } else {
    Ludikard.ui.error(celda, {
      mensaje: mensaje,
      reintentar: reintentar
    });
  }
}

/* ------------------------------------------------------------------ */
/* Directorio de clientes                                             */
/* ------------------------------------------------------------------ */

/** Carga el directorio de clientes. */
function clientesCargar() {
  var cuerpo = clientesElemento('clientes-tbody');
  if (!cuerpo) {
    return Promise.resolve([]);
  }

  if (!clientesEstado.paginacion) {
    clientesEstado.paginacion = Ludikard.paginacion.crear({
      clave: 'default',
      tamano: CLIENTES_TAMANO
    });
  }

  clientesPintarEstadoTabla(cuerpo, 'vacio', 'Cargando clientes…', '');

  var consulta = Object.assign({}, clientesEstado.paginacion.query(), {
    busqueda: clientesEstado.busqueda || undefined,
    is_active: clientesEstado.isActive === null ? undefined : clientesEstado.isActive
  });

  return Ludikard.api.request('GET', '/clientes', {query: consulta})
    .then(function (filas) {
      var todas = Array.isArray(filas) ? filas : [];
      var visibles = clientesEstado.paginacion.aplicar(todas);
      clientesEstado.clientes = visibles;

      if (!visibles.length) {
        clientesPintarEstadoTabla(
          cuerpo,
          'vacio',
          clientesEstado.busqueda ? 'Ningún cliente coincide con la búsqueda' : 'No hay clientes para mostrar',
          clientesEstado.busqueda
            ? 'La búsqueda de la API cubre nombre, usuario y correo.'
            : 'Pruebe con otro filtro o registre un cliente nuevo.',
          null
        );
      } else {
        cuerpo.innerHTML = visibles.map(clientesFila).join('');
      }

      clientesPintarKpis(visibles);
      clientesPintarTabs(visibles);

      var resumen = clientesElemento('clientes-resumen');
      if (resumen) {
        resumen.textContent = 'Mostrando ' + Ludikard.format.numero(visibles.length) +
          ' clientes en esta página';
      }
      var pagina = clientesElemento('clientes-pag-actual');
      if (pagina) {
        pagina.textContent = String(clientesEstado.paginacion.pagina);
      }
      var anterior = clientesElemento('clientes-pag-anterior');
      if (anterior) { anterior.disabled = !clientesEstado.paginacion.hayAnterior; }
      var siguiente = clientesElemento('clientes-pag-siguiente');
      if (siguiente) { siguiente.disabled = !clientesEstado.paginacion.haySiguiente; }
      return visibles;
    })
    .catch(function (error) {
      clientesPintarEstadoTabla(
        cuerpo,
        'error',
        clientesMensaje(error, 'No se pudieron cargar los clientes'),
        '',
        function () { clientesCargar(); }
      );
      return [];
    });
}

/** Pinta una fila del directorio. */
function clientesFila(cliente) {
  var escapar = Ludikard.ui.escapar;
  var id = cliente.id;
  var nombre = clientesNombre(cliente);
  var seleccionado = clientesEstado.seleccionado &&
    Number(clientesEstado.seleccionado.id) === Number(id);
  var claseFila = seleccionado
    ? 'bg-primary-fixed/20 hover:bg-primary-fixed/30 transition-colors cursor-pointer'
    : 'hover:bg-surface-container-low transition-colors cursor-pointer';

  var telefono = cliente.phone_number
    ? '<span class="text-on-surface-variant">' + escapar(cliente.phone_number) + '</span>'
    : '<span class="text-outline">Sin teléfono</span>';

  var acceso = cliente.last_login
    ? 'Últ. acceso: ' + escapar(Ludikard.format.fechaHora(cliente.last_login))
    : 'Últ. acceso: nunca';

  var botonVer = '<button class="p-1.5 rounded-lg bg-surface-container text-primary hover:bg-primary hover:text-on-primary transition-all shadow-sm" data-accion="ver-cliente" data-id="' +
    escapar(id) + '" title="Ver ficha" type="button"><span class="material-symbols-outlined text-[18px]">visibility</span></button>';
  var botonEditar = '<button class="p-1.5 rounded-lg bg-surface-container text-on-surface-variant hover:bg-surface-container-high transition-all shadow-sm" data-accion="editar-cliente" data-id="' +
    escapar(id) + '" title="Editar registro" type="button"><span class="material-symbols-outlined text-[18px]">edit</span></button>';
  var botonPedidos = '<button class="p-1.5 rounded-lg bg-surface-container text-on-surface-variant hover:bg-surface-container-high transition-all shadow-sm" data-accion="pedidos-cliente" data-id="' +
    escapar(id) + '" title="Ver historial de pedidos" type="button"><span class="material-symbols-outlined text-[18px]">receipt_long</span></button>';

  return '<tr class="' + claseFila + '" data-cliente-id="' + escapar(id) + '">' +
    '<td class="py-3.5 px-space-md">' +
      '<div class="flex items-center gap-space-xs">' +
        '<div class="w-9 h-9 rounded-full bg-surface-container text-on-surface font-bold text-sm flex items-center justify-center shadow-sm">' +
          escapar(clientesIniciales(cliente)) +
        '</div>' +
        '<div class="flex flex-col min-w-0">' +
          '<div class="flex items-center gap-1.5">' +
            '<span class="font-title-sm text-title-sm font-bold text-on-surface truncate">' + escapar(nombre) + '</span>' +
            '<span class="font-code-sql text-[10px] text-outline font-bold">' +
              escapar(Ludikard.format.codigo(id, {prefijo: 'CLI'})) +
            '</span>' +
          '</div>' +
          '<span class="font-code-sql text-[11px] text-on-surface-variant truncate">' + escapar(cliente.email || '—') + '</span>' +
          '<span class="font-code-sql text-[10px] text-outline">Reg: ' +
            escapar(Ludikard.format.fecha(cliente.joined_at) || '—') + '</span>' +
        '</div>' +
      '</div>' +
    '</td>' +
    '<td class="py-3.5 px-space-md">' +
      '<div class="flex flex-col font-code-sql text-[12px]">' +
        '<span class="text-on-surface font-bold flex items-center gap-1">' +
          '<span class="material-symbols-outlined text-[14px] text-tertiary">person</span> @' +
          escapar(cliente.username || '—') +
        '</span>' +
        telefono +
        '<span class="text-[10px] text-outline">' + acceso + '</span>' +
      '</div>' +
    '</td>' +
    '<td class="py-3.5 px-space-md">' +
      '<div class="flex flex-col font-code-sql text-[12px]">' +
        '<span class="font-bold text-on-surface">' + escapar(Ludikard.format.numero(cliente.total_pedidos || 0)) + ' pedidos</span>' +
        '<span class="text-primary font-semibold">' + escapar(Ludikard.format.dinero(cliente.total_comprado || 0)) + '</span>' +
      '</div>' +
    '</td>' +
    '<td class="py-3.5 px-space-md">' +
      '<span class="px-2.5 py-1 rounded-full ' + clientesEstadoClases(cliente.is_active) +
        ' font-label-sm text-[11px] font-bold inline-flex items-center gap-1.5">' +
        '<span class="w-1.5 h-1.5 rounded-full bg-current inline-block"></span>' +
        escapar(clientesEstadoTexto(cliente.is_active)) +
      '</span>' +
    '</td>' +
    '<td class="py-3.5 px-space-md text-right">' +
      '<div class="flex items-center justify-end gap-1">' + botonVer + botonEditar + botonPedidos + '</div>' +
    '</td>' +
  '</tr>';
}

/** Pinta los KPIs con los datos de la página cargada. */
function clientesPintarKpis(lista) {
  var clientes = lista || [];
  var activos = 0;
  var monto = 0;
  var pedidos = 0;

  clientes.forEach(function (cliente) {
    if (cliente.is_active) { activos += 1; }
    monto += Number(cliente.total_comprado || 0);
    pedidos += Number(cliente.total_pedidos || 0);
  });

  var total = clientesElemento('kpi-clientes-total');
  if (total) { total.textContent = Ludikard.format.numero(clientes.length); }

  var detalle = clientesElemento('kpi-clientes-total-detalle');
  if (detalle) {
    detalle.textContent = clientesEstado.isActive === null
      ? 'GET /clientes (todos)'
      : 'GET /clientes?is_active=' + clientesEstado.isActive;
  }

  var elActivos = clientesElemento('kpi-clientes-activos');
  if (elActivos) { elActivos.textContent = Ludikard.format.numero(activos); }

  var inactivos = clientesElemento('kpi-clientes-inactivos');
  if (inactivos) { inactivos.textContent = Ludikard.format.numero(clientes.length - activos); }

  var elMonto = clientesElemento('kpi-clientes-monto');
  if (elMonto) { elMonto.textContent = Ludikard.format.dinero(monto); }

  var elPedidos = clientesElemento('kpi-clientes-pedidos');
  if (elPedidos) {
    elPedidos.textContent = Ludikard.format.numero(pedidos) + ' pedidos en la página';
  }
}

/** Actualiza los contadores y la pestaña activa. */
function clientesPintarTabs(lista) {
  var clientes = lista || [];
  var activos = clientes.filter(function (cliente) { return cliente.is_active; }).length;

  var todos = clientesElemento('tab-clientes-todos');
  if (todos) { todos.textContent = Ludikard.format.numero(clientes.length); }
  var elActivos = clientesElemento('tab-clientes-activos');
  if (elActivos) { elActivos.textContent = Ludikard.format.numero(activos); }
  var inactivos = clientesElemento('tab-clientes-inactivos');
  if (inactivos) { inactivos.textContent = Ludikard.format.numero(clientes.length - activos); }

  var tabs = clientesElemento('clientesTabs');
  if (!tabs) {
    return;
  }
  Array.prototype.forEach.call(tabs.querySelectorAll('[data-activo]'), function (boton) {
    var valor = boton.getAttribute('data-activo');
    var activo = (valor === '' ? null : valor === 'true') === clientesEstado.isActive;
    boton.classList.toggle('bg-primary-container', activo);
    boton.classList.toggle('text-on-primary', activo);
    boton.classList.toggle('shadow-sm', activo);
    boton.classList.toggle('bg-surface-container-lowest', !activo);
    boton.classList.toggle('text-on-surface-variant', !activo);
  });
}

/* ------------------------------------------------------------------ */
/* Inspector master-detail                                             */
/* ------------------------------------------------------------------ */

/** Pinta el inspector vacío. */
function clientesPintarInspectorVacio() {
  var panel = clientesElemento('clientes-inspector');
  if (!panel) {
    return;
  }
  panel.innerHTML =
    '<div class="p-space-md flex flex-col items-center justify-center gap-space-sm py-space-lg text-center" data-ludikard-estado="vacio">' +
      '<span class="material-symbols-outlined text-[28px] text-outline">manage_accounts</span>' +
      '<p class="font-title-sm text-title-sm text-on-surface">Seleccioná un cliente</p>' +
      '<p class="font-body-sm text-body-sm text-on-surface-variant">La ficha se pide con GET /clientes/{id}.</p>' +
    '</div>';
}

/** Repinta las filas de la tabla (para marcar la fila seleccionada). */
function clientesRepintarTabla() {
  var cuerpo = clientesElemento('clientes-tbody');
  if (!cuerpo || !clientesEstado.clientes.length) {
    return;
  }
  cuerpo.innerHTML = clientesEstado.clientes.map(clientesFila).join('');
}

/** Selecciona un cliente y carga su ficha. */
function clientesSeleccionar(id, pestana) {
  var cliente = clientesEstado.clientes.filter(function (item) {
    return Number(item.id) === Number(id);
  })[0];
  if (!cliente) {
    return Promise.resolve(null);
  }

  clientesEstado.seleccionado = cliente;
  clientesEstado.pedidos = null;
  clientesEstado.pedidosError = false;
  clientesEstado.rolUsuario = null;
  clientesEstado.rolError = false;
  if (pestana) {
    clientesEstado.pestana = pestana;
  }
  clientesPintarInspector();
  clientesRepintarTabla();

  return Ludikard.api.request('GET', '/clientes/' + id)
    .then(function (ficha) {
      if (clientesEstado.seleccionado && Number(clientesEstado.seleccionado.id) === Number(id)) {
        clientesEstado.seleccionado = ficha;
        clientesPintarInspector();
        clientesRepintarTabla();
      }
      return ficha;
    })
    .catch(function (error) {
      if (error && error.status === 404) {
        Ludikard.ui.fallo(clientesMensaje(error, 'El cliente ya no existe en el directorio.'));
        clientesEstado.seleccionado = null;
        clientesPintarInspectorVacio();
        return clientesCargar();
      }
      Ludikard.ui.fallo(clientesMensaje(error, 'No se pudo cargar la ficha del cliente'));
      return null;
    });
}

/** Pinta el inspector completo. */
function clientesPintarInspector() {
  var panel = clientesElemento('clientes-inspector');
  if (!panel) {
    return;
  }
  var cliente = clientesEstado.seleccionado;
  if (!cliente) {
    clientesPintarInspectorVacio();
    return;
  }

  var escapar = Ludikard.ui.escapar;
  var nombre = clientesNombre(cliente);

  var pestanas = ['datos', 'pedidos', 'rol', 'estado'];
  var titulos = {datos: 'Datos', pedidos: 'Pedidos', rol: 'Rol', estado: 'Estado'};
  var botones = '';
  pestanas.forEach(function (pestana) {
    var activo = clientesEstado.pestana === pestana;
    botones += '<button class="flex-1 py-1.5 px-2 rounded-lg ' +
      (activo
        ? 'bg-primary-container text-on-primary'
        : 'bg-surface-container text-on-surface hover:bg-surface-container-high transition-colors') +
      ' font-label-sm text-label-sm font-bold text-center" data-pestana="' + pestana + '" type="button">' +
      escapar(titulos[pestana]) + '</button>';
  });

  panel.innerHTML =
    '<div class="p-space-md bg-inverse-surface text-inverse-on-surface flex items-center justify-between">' +
      '<div class="flex items-center gap-space-xs">' +
        '<span class="material-symbols-outlined text-tertiary-fixed text-[20px]">manage_accounts</span>' +
        '<div>' +
          '<span class="font-label-sm text-label-sm text-outline-variant uppercase tracking-wider block font-bold">INSPECTOR MASTER-DETAIL</span>' +
          '<span class="font-title-sm text-title-sm text-inverse-on-surface font-bold">Ficha de Cliente ' +
            escapar(Ludikard.format.codigo(cliente.id, {prefijo: 'CLI'})) +
          '</span>' +
        '</div>' +
      '</div>' +
      '<span class="px-2 py-0.5 rounded font-code-sql text-[10px] bg-tertiary text-tertiary-fixed font-bold uppercase">' +
        escapar(clientesEstadoTexto(cliente.is_active)) +
      '</span>' +
    '</div>' +
    '<div class="p-space-md flex flex-col gap-space-md">' +
      '<div class="flex items-start gap-space-sm p-space-sm rounded-xl bg-surface-container-low">' +
        '<div class="w-14 h-14 rounded-2xl bg-primary-container text-on-primary flex items-center justify-center font-bold text-xl shadow-md shrink-0">' +
          escapar(clientesIniciales(cliente)) +
        '</div>' +
        '<div class="flex flex-col min-w-0">' +
          '<div class="flex items-center gap-2">' +
            '<span class="font-title-md text-title-md font-bold text-on-surface truncate">' + escapar(nombre) + '</span>' +
          '</div>' +
          '<div class="flex items-center gap-1.5 mt-0.5">' +
            '<span class="px-2 py-0.2 rounded-full bg-surface-container-high text-on-surface-variant font-bold font-label-sm text-[10px]">@' +
              escapar(cliente.username || '—') +
            '</span>' +
            '<span class="font-code-sql text-[10px] text-tertiary font-bold">is_active = ' +
              (cliente.is_active ? '1' : '0') + '</span>' +
          '</div>' +
          '<span class="font-code-sql text-[11px] text-on-surface-variant mt-1 flex items-center gap-1">' +
            '<span class="material-symbols-outlined text-[14px] text-tertiary">shopping_bag</span>' +
            escapar(Ludikard.format.numero(cliente.total_pedidos || 0)) + ' pedidos · ' +
            escapar(Ludikard.format.dinero(cliente.total_comprado || 0)) +
          '</span>' +
        '</div>' +
      '</div>' +
      '<div class="grid grid-cols-2 gap-2 p-space-xs rounded-xl bg-surface-container">' +
        '<div class="flex flex-col p-2 text-center rounded-lg bg-surface-container-lowest shadow-sm">' +
          '<span class="font-label-sm text-[10px] text-outline uppercase font-bold">Correo</span>' +
          '<span class="font-code-sql text-[11px] text-on-surface font-bold mt-0.5 truncate">' + escapar(cliente.email || '—') + '</span>' +
        '</div>' +
        '<div class="flex flex-col p-2 text-center rounded-lg bg-surface-container-lowest shadow-sm">' +
          '<span class="font-label-sm text-[10px] text-outline uppercase font-bold">Registro</span>' +
          '<span class="font-code-sql text-[11px] text-on-surface font-bold mt-0.5">' +
            escapar(Ludikard.format.fecha(cliente.joined_at) || '—') +
          '</span>' +
        '</div>' +
      '</div>' +
      '<div class="flex items-center gap-1 border-b-0 pb-1" id="inspectorTabs">' + botones + '</div>' +
      '<div id="inspectorContenido">' + clientesPintarPestana() + '</div>' +
    '</div>';
}

/** Pinta el contenido de la pestaña activa del inspector. */
function clientesPintarPestana() {
  var cliente = clientesEstado.seleccionado;
  if (!cliente) {
    return '';
  }
  var escapar = Ludikard.ui.escapar;

  if (clientesEstado.pestana === 'pedidos') {
    return clientesPintarPedidos(cliente);
  }
  if (clientesEstado.pestana === 'rol') {
    return clientesPintarRol(cliente);
  }
  if (clientesEstado.pestana === 'estado') {
    return clientesPintarEstado(cliente);
  }

  return '<div class="flex flex-col gap-space-sm">' +
    '<div class="grid grid-cols-2 gap-2">' +
      '<div class="flex flex-col gap-1">' +
        '<label class="font-label-sm text-[11px] text-outline font-bold" for="cliente-first-name">Nombre</label>' +
        '<input class="w-full px-3 py-1.5 rounded-lg bg-surface-container-low font-code-sql text-[12px] text-on-surface focus:outline-none focus:ring-1 focus:ring-primary" id="cliente-first-name" type="text" value="' +
          escapar(cliente.first_name || '') + '">' +
      '</div>' +
      '<div class="flex flex-col gap-1">' +
        '<label class="font-label-sm text-[11px] text-outline font-bold" for="cliente-last-name">Apellido</label>' +
        '<input class="w-full px-3 py-1.5 rounded-lg bg-surface-container-low font-code-sql text-[12px] text-on-surface focus:outline-none focus:ring-1 focus:ring-primary" id="cliente-last-name" type="text" value="' +
          escapar(cliente.last_name || '') + '">' +
      '</div>' +
    '</div>' +
    '<div class="flex flex-col gap-1">' +
      '<label class="font-label-sm text-[11px] text-outline font-bold" for="cliente-phone">Teléfono Móvil</label>' +
      '<input class="w-full px-3 py-1.5 rounded-lg bg-surface-container-low font-code-sql text-[12px] text-on-surface focus:outline-none focus:ring-1 focus:ring-primary" id="cliente-phone" type="text" value="' +
        escapar(cliente.phone_number || '') + '">' +
    '</div>' +
    '<div class="flex flex-col gap-1">' +
      '<label class="font-label-sm text-[11px] text-outline font-bold" for="cliente-email">Correo Electrónico (Login Auth)</label>' +
      '<input class="w-full px-3 py-1.5 rounded-lg bg-surface-container font-code-sql text-[12px] text-on-surface" id="cliente-email" type="email" value="' +
        escapar(cliente.email || '') + '" readonly>' +
      '<span class="font-code-sql text-[10px] text-outline">PUT /clientes/{id} no admite el correo: es de solo lectura.</span>' +
    '</div>' +
    '<div class="flex flex-col gap-2 pt-2">' +
      '<button class="w-full py-2.5 rounded-xl bg-primary-container text-on-primary font-title-sm text-title-sm font-bold hover:bg-primary transition-all flex items-center justify-center gap-2 shadow-sm" data-accion="guardar-cliente" type="button">' +
        '<span class="material-symbols-outlined text-[18px]">save</span>' +
        '<span>Guardar Cambios</span>' +
      '</button>' +
    '</div>' +
  '</div>';
}

/** Contenido de la pestaña «Pedidos». */
function clientesPintarPedidos(cliente) {
  var escapar = Ludikard.ui.escapar;
  if (clientesEstado.pedidos === null) {
    return '<div class="flex flex-col items-center justify-center gap-space-sm py-space-md text-center" data-ludikard-estado="cargando">' +
      '<span class="w-2 h-2 rounded-full bg-primary animate-pulse"></span>' +
      '<span class="font-code-sql text-[12px] text-on-surface-variant">Cargando pedidos…</span>' +
    '</div>';
  }

  if (clientesEstado.pedidosError) {
    return '<div class="flex flex-col items-center justify-center gap-space-sm py-space-md text-center" data-ludikard-estado="error">' +
      '<span class="material-symbols-outlined text-[24px] text-error">error</span>' +
      '<p class="font-title-sm text-title-sm text-on-surface">No se pudieron cargar los pedidos</p>' +
    '</div>';
  }

  var pedidos = clientesEstado.pedidos;
  if (!pedidos.length) {
    return '<div class="flex flex-col items-center justify-center gap-space-sm py-space-md text-center" data-ludikard-estado="vacio">' +
      '<span class="material-symbols-outlined text-[24px] text-outline">receipt_long</span>' +
      '<p class="font-title-sm text-title-sm text-on-surface">Este cliente no tiene pedidos</p>' +
      '<p class="font-code-sql text-[11px] text-on-surface-variant">GET /pedidos/admin/listar?cliente_id=' +
        escapar(cliente.id) + '</p>' +
    '</div>';
  }

  var html = '<div class="flex flex-col gap-1.5">';
  pedidos.forEach(function (pedido) {
    html += '<div class="flex items-center justify-between p-2 rounded-lg bg-surface-container-low text-[12px] font-code-sql">' +
      '<div class="flex flex-col">' +
        '<span class="font-bold text-on-surface">' + escapar(Ludikard.format.codigo(pedido.id)) + '</span>' +
        '<span class="text-outline text-[11px]">' + escapar(Ludikard.format.fechaHora(pedido.created_at)) + '</span>' +
      '</div>' +
      '<div class="flex flex-col items-end">' +
        '<span class="font-bold text-primary">' + escapar(Ludikard.format.dinero(pedido.total_price || 0)) + '</span>' +
        '<span class="text-tertiary font-bold text-[10px] uppercase">' + escapar(pedido.status || '—') + '</span>' +
      '</div>' +
    '</div>';
  });
  html += '</div>';
  html += '<a class="mt-1 font-code-sql text-[11px] text-primary hover:underline" href="pedidos.html">Ver todos los pedidos del admin</a>';
  return html;
}

/** Contenido de la pestaña «Rol». */
function clientesPintarRol(cliente) {
  var escapar = Ludikard.ui.escapar;
  if (clientesEstado.rolUsuario === null && !clientesEstado.rolError) {
    return '<div class="flex flex-col items-center justify-center gap-space-sm py-space-md text-center" data-ludikard-estado="cargando">' +
      '<span class="w-2 h-2 rounded-full bg-primary animate-pulse"></span>' +
      '<span class="font-code-sql text-[12px] text-on-surface-variant">Cargando el rol…</span>' +
    '</div>';
  }

  var usuario = clientesEstado.rolUsuario;
  if (!usuario) {
    return '<div class="flex flex-col items-center justify-center gap-space-sm py-space-md text-center" data-ludikard-estado="error">' +
      '<span class="material-symbols-outlined text-[24px] text-outline">manage_accounts</span>' +
      '<p class="font-title-sm text-title-sm text-on-surface">El usuario no existe</p>' +
    '</div>';
  }

  var esAdmin = usuario.role === 'admin';
  var boton = esAdmin
    ? '<button class="w-full py-2.5 rounded-xl bg-surface-container text-on-surface hover:bg-surface-container-high transition-all font-label-md text-label-md flex items-center justify-center gap-1" data-accion="cambiar-rol" data-rol="client" data-id="' +
        escapar(usuario.id) + '" type="button">' +
        '<span class="material-symbols-outlined text-[16px]">person</span><span>Quitar el rol de administrador</span></button>'
    : '<button class="w-full py-2.5 rounded-xl bg-primary-container text-on-primary hover:bg-primary transition-all font-label-md text-label-md flex items-center justify-center gap-1" data-accion="cambiar-rol" data-rol="admin" data-id="' +
        escapar(usuario.id) + '" type="button">' +
        '<span class="material-symbols-outlined text-[16px]">shield_person</span><span>Promover a administrador</span></button>';

  return '<div class="flex flex-col gap-space-sm">' +
    '<div class="flex flex-col gap-2 p-space-sm rounded-xl bg-surface-container-low">' +
      '<div class="flex items-center justify-between text-[12px] font-body-sm">' +
        '<span class="text-on-surface-variant">Usuario:</span>' +
        '<span class="font-code-sql text-on-surface font-bold">@' + escapar(usuario.username || '—') + '</span>' +
      '</div>' +
      '<div class="flex items-center justify-between text-[12px] font-body-sm">' +
        '<span class="text-on-surface-variant">Rol actual:</span>' +
        '<span class="px-2 py-0.5 rounded-full font-bold font-label-sm text-[10px] ' +
          clientesRolClases(usuario.role) + '">' + escapar(clientesRolTexto(usuario.role)) + '</span>' +
      '</div>' +
      '<div class="flex items-center justify-between text-[12px] font-body-sm">' +
        '<span class="text-on-surface-variant">Cuenta:</span>' +
        '<span class="font-code-sql text-on-surface font-bold">' +
          escapar(clientesEstadoTexto(usuario.is_active)) + '</span>' +
      '</div>' +
    '</div>' +
    '<p class="font-code-sql text-[10px] text-outline">' +
      'PUT /usuarios/{id}/rol · cuerpo plano: "' + escapar(usuario.role) + '"' +
    '</p>' +
    boton +
  '</div>';
}

/** Contenido de la pestaña «Estado». */
function clientesPintarEstado(cliente) {
  var escapar = Ludikard.ui.escapar;
  var activo = cliente.is_active;

  var motivo = '<div class="flex flex-col gap-1">' +
    '<label class="font-label-sm text-[11px] text-outline font-bold" for="cliente-motivo">Motivo (opcional)</label>' +
    '<input class="w-full px-3 py-1.5 rounded-lg bg-surface-container-low font-code-sql text-[12px] text-on-surface focus:outline-none focus:ring-1 focus:ring-primary" id="cliente-motivo" type="text" maxlength="500" placeholder="Motivo de la desactivación">' +
  '</div>';

  var boton = activo
    ? '<button class="w-full py-2.5 rounded-xl bg-error-container/30 text-error hover:bg-error hover:text-on-error transition-all font-label-md text-label-md flex items-center justify-center gap-1" data-accion="desactivar-cliente" data-id="' +
        escapar(cliente.id) + '" type="button">' +
        '<span class="material-symbols-outlined text-[16px]">person_off</span><span>Desactivar cuenta</span></button>'
    : '<button class="w-full py-2.5 rounded-xl bg-tertiary-container text-on-tertiary-container hover:bg-tertiary hover:text-on-tertiary transition-all font-label-md text-label-md flex items-center justify-center gap-1" data-accion="activar-cliente" data-id="' +
        escapar(cliente.id) + '" type="button">' +
        '<span class="material-symbols-outlined text-[16px]">how_to_reg</span><span>Reactivar cuenta</span></button>';

  return '<div class="flex flex-col gap-space-sm">' +
    '<div class="flex flex-col gap-2 p-space-sm rounded-xl bg-surface-container-low">' +
      '<div class="flex items-center justify-between text-[12px] font-body-sm">' +
        '<span class="text-on-surface-variant">Estado de la cuenta:</span>' +
        '<span class="px-2 py-0.5 rounded-full font-bold font-label-sm text-[10px] ' +
          clientesEstadoClases(activo) + '">' + escapar(clientesEstadoTexto(activo)) + '</span>' +
      '</div>' +
      '<div class="flex items-center justify-between text-[12px] font-code-sql">' +
        '<span class="text-on-surface-variant">Último acceso:</span>' +
        '<span class="text-on-surface font-bold">' +
          escapar(cliente.last_login ? Ludikard.format.fechaHora(cliente.last_login) : 'nunca') + '</span>' +
      '</div>' +
    '</div>' +
    (activo ? motivo : '') +
    boton +
    '<p class="font-code-sql text-[10px] text-outline">PUT /clientes/{id}/estado · body {is_active, motivo}</p>' +
  '</div>';
}

/* ------------------------------------------------------------------ */
/* Acciones del cliente                                                */
/* ------------------------------------------------------------------ */

/** Guarda los datos editables del cliente. */
function clientesGuardar() {
  var cliente = clientesEstado.seleccionado;
  if (!cliente) {
    return Promise.resolve(false);
  }

  var cuerpo = {
    first_name: (clientesElemento('cliente-first-name').value || '').trim(),
    last_name: (clientesElemento('cliente-last-name').value || '').trim(),
    phone_number: (clientesElemento('cliente-phone').value || '').trim()
  };

  var campos = {
    first_name: '#cliente-first-name',
    last_name: '#cliente-last-name',
    phone_number: '#cliente-phone'
  };
  Ludikard.ui.limpiarErroresValidacion(campos);

  return Ludikard.api.request('PUT', '/clientes/' + cliente.id, {body: cuerpo})
    .then(function (actualizado) {
      Ludikard.ui.exito('Cliente actualizado.');
      clientesEstado.seleccionado = actualizado;
      clientesPintarInspector();
      return clientesCargar();
    })
    .catch(function (error) {
      if (error && error.status === 422) {
        var marcados = Ludikard.ui.pintarErroresValidacion(error, campos);
        if (!marcados) {
          Ludikard.ui.fallo(clientesMensaje(error, 'Los datos enviados no son válidos.'));
        }
        return false;
      }
      Ludikard.ui.fallo(clientesMensaje(error, 'No se pudo guardar el cliente'));
      return false;
    });
}

/** Activa o desactiva la cuenta del cliente seleccionado. */
function clientesCambiarEstado(activo) {
  var cliente = clientesEstado.seleccionado;
  if (!cliente) {
    return Promise.resolve(false);
  }

  var motivo = '';
  var campoMotivo = clientesElemento('cliente-motivo');
  if (campoMotivo) {
    motivo = campoMotivo.value.trim();
  }

  var pregunta = activo
    ? '¿Reactivar la cuenta de «' + clientesNombre(cliente) + '»?'
    : '¿Desactivar la cuenta de «' + clientesNombre(cliente) + '»? No podrá iniciar sesión.';
  if (!window.confirm(pregunta)) {
    return Promise.resolve(false);
  }

  var cuerpo = {is_active: activo};
  if (!activo && motivo) {
    cuerpo.motivo = motivo;
  }

  return Ludikard.api.request('PUT', '/clientes/' + cliente.id + '/estado', {body: cuerpo})
    .then(function (actualizado) {
      Ludikard.ui.exito(activo ? 'Cuenta reactivada.' : 'Cuenta desactivada.');
      clientesEstado.seleccionado = actualizado;
      clientesPintarInspector();
      return clientesCargar();
    })
    .catch(function (error) {
      if (error && error.status === 404) {
        Ludikard.ui.fallo(clientesMensaje(error, 'El cliente no existe.'));
        clientesEstado.seleccionado = null;
        clientesPintarInspectorVacio();
        return clientesCargar();
      }
      Ludikard.ui.fallo(clientesMensaje(error, 'No se pudo cambiar el estado de la cuenta'));
      return false;
    });
}

/** Cambia el rol de un usuario (cuerpo JSON plano). */
function clientesCambiarRol(id, rol) {
  var usuario = clientesEstado.usuarios.filter(function (item) {
    return Number(item.id) === Number(id);
  })[0];
  if (!usuario && clientesEstado.rolUsuario &&
      Number(clientesEstado.rolUsuario.id) === Number(id)) {
    usuario = clientesEstado.rolUsuario;
  }
  if (!usuario && clientesEstado.seleccionado &&
      Number(clientesEstado.seleccionado.id) === Number(id)) {
    usuario = clientesEstado.seleccionado;
  }
  var nombre = usuario
    ? (clientesNombre(usuario) + ' (' + (usuario.email || usuario.username) + ')')
    : id;
  var esAdmin = rol === 'admin';

  if (!window.confirm('¿' + (esAdmin ? 'Dar permisos de administrador a' : 'Quitar los permisos de administrador a') +
      ' «' + nombre + '»?')) {
    return Promise.resolve(false);
  }

  return Ludikard.api.request('PUT', '/usuarios/' + id + '/rol', {body: rol})
    .then(function (actualizado) {
      Ludikard.ui.exito(esAdmin ? 'Usuario promovido a administrador.' : 'Usuario vuelve a ser cliente.');
      var eraSeleccionado = clientesEstado.seleccionado &&
        Number(clientesEstado.seleccionado.id) === Number(id);
      return Promise.all([clientesCargar(), usuariosCargar(), clientesCargarTop()])
        .then(function () {
          if (eraSeleccionado && esAdmin) {
            clientesEstado.seleccionado = null;
            clientesPintarInspectorVacio();
            Ludikard.ui.toast('GET /clientes solo lista clientes: la cuenta salió del directorio.', 'info');
          } else if (eraSeleccionado) {
            return clientesSeleccionar(id, 'rol');
          }
          return true;
        });
    })
    .catch(function (error) {
      if (error && error.status === 404) {
        Ludikard.ui.fallo(clientesMensaje(error, 'El usuario no existe.'));
        return false;
      }
      Ludikard.ui.fallo(clientesMensaje(error, 'No se pudo cambiar el rol'));
      return false;
    });
}

/* ------------------------------------------------------------------ */
/* Usuarios y roles                                                    */
/* ------------------------------------------------------------------ */

/** Carga el listado de usuarios del sistema. */
function usuariosCargar() {
  var lista = clientesElemento('usuarios-lista');
  if (!lista) {
    return Promise.resolve([]);
  }

  if (!clientesEstado.usuariosPaginacion) {
    clientesEstado.usuariosPaginacion = Ludikard.paginacion.crear({
      clave: 'default',
      tamano: USUARIOS_TAMANO
    });
  }

  Ludikard.ui.cargando(lista, {mensaje: 'Cargando usuarios…'});

  var consulta = Object.assign({}, clientesEstado.usuariosPaginacion.query(), {
    busqueda: clientesEstado.usuariosBusqueda || undefined,
    role: clientesEstado.usuariosRole || undefined
  });

  return Ludikard.api.request('GET', '/usuarios', {query: consulta})
    .then(function (filas) {
      var todas = Array.isArray(filas) ? filas : [];
      var visibles = clientesEstado.usuariosPaginacion.aplicar(todas);
      clientesEstado.usuarios = visibles;

      if (!visibles.length) {
        Ludikard.ui.vacio(lista, {
          mensaje: 'No hay usuarios con ese filtro',
          detalle: 'Pruebe con otro rol o con otra búsqueda.'
        });
      } else {
        lista.innerHTML = visibles.map(usuariosFila).join('');
      }

      var resumen = clientesElemento('usuarios-resumen');
      if (resumen) {
        resumen.textContent = 'Mostrando ' + Ludikard.format.numero(visibles.length) +
          ' usuarios en esta página';
      }
      var pagina = clientesElemento('usuarios-pag-actual');
      if (pagina) {
        pagina.textContent = String(clientesEstado.usuariosPaginacion.pagina);
      }
      var anterior = clientesElemento('usuarios-pag-anterior');
      if (anterior) { anterior.disabled = !clientesEstado.usuariosPaginacion.hayAnterior; }
      var siguiente = clientesElemento('usuarios-pag-siguiente');
      if (siguiente) { siguiente.disabled = !clientesEstado.usuariosPaginacion.haySiguiente; }
      return visibles;
    })
    .catch(function (error) {
      Ludikard.ui.error(lista, {
        mensaje: clientesMensaje(error, 'No se pudieron cargar los usuarios'),
        reintentar: function () { usuariosCargar(); }
      });
      return [];
    });
}

/** Pinta una fila del listado de usuarios. */
function usuariosFila(usuario) {
  var escapar = Ludikard.ui.escapar;
  var esAdmin = usuario.role === 'admin';
  var boton = esAdmin
    ? '<button class="px-2 py-1 rounded-lg bg-surface-container text-on-surface hover:bg-surface-container-high transition-colors font-code-sql text-[11px] font-bold" data-accion="cambiar-rol" data-rol="client" data-id="' +
        escapar(usuario.id) + '" type="button">Quitar admin</button>'
    : '<button class="px-2 py-1 rounded-lg bg-primary-container text-on-primary hover:bg-primary transition-colors font-code-sql text-[11px] font-bold" data-accion="cambiar-rol" data-rol="admin" data-id="' +
        escapar(usuario.id) + '" type="button">Promover</button>';

  return '<div class="flex items-center justify-between gap-2 p-2 rounded-lg bg-surface-container-low">' +
    '<div class="flex items-center gap-2 min-w-0">' +
      '<div class="w-8 h-8 rounded-full bg-surface-container text-on-surface font-bold text-[11px] flex items-center justify-center shrink-0">' +
        escapar(clientesIniciales(usuario)) +
      '</div>' +
      '<div class="flex flex-col min-w-0">' +
        '<div class="flex items-center gap-1.5">' +
          '<span class="font-title-sm text-[13px] font-bold text-on-surface truncate">' + escapar(clientesNombre(usuario)) + '</span>' +
          '<span class="font-code-sql text-[10px] text-outline font-bold">' +
            escapar(Ludikard.format.codigo(usuario.id, {prefijo: 'USR'})) +
          '</span>' +
        '</div>' +
        '<span class="font-code-sql text-[11px] text-on-surface-variant truncate">' + escapar(usuario.email || '—') + '</span>' +
      '</div>' +
    '</div>' +
    '<div class="flex items-center gap-1.5 shrink-0">' +
      '<span class="px-2 py-0.5 rounded-full font-bold font-label-sm text-[10px] ' +
        clientesRolClases(usuario.role) + '">' + escapar(clientesRolTexto(usuario.role)) + '</span>' +
      '<span class="px-2 py-0.5 rounded-full font-bold font-label-sm text-[10px] ' +
        clientesEstadoClases(usuario.is_active) + '">' + escapar(clientesEstadoTexto(usuario.is_active)) + '</span>' +
      boton +
    '</div>' +
  '</div>';
}

/* ------------------------------------------------------------------ */
/* Top clientes (R1)                                                  */
/* ------------------------------------------------------------------ */

/** Carga el top de clientes por monto. */
function clientesCargarTop() {
  var lista = clientesElemento('r1-lista');
  if (!lista) {
    return Promise.resolve([]);
  }

  return Ludikard.api.request('GET', '/reportes/r1/top-clientes')
    .then(function (filas) {
      var top = Array.isArray(filas) ? filas : [];
      clientesEstado.top = top;

      if (!top.length) {
        Ludikard.ui.vacio(lista, {mensaje: 'El reporte R1 no tiene datos'});
      } else {
        lista.innerHTML = top.map(function (fila) {
          var escapar = Ludikard.ui.escapar;
          return '<div class="flex items-center justify-between p-2 rounded-lg bg-surface-container-low text-[12px] font-code-sql">' +
            '<div class="flex flex-col min-w-0">' +
              '<span class="font-bold text-on-surface truncate">' + escapar(fila.cliente_nombre || '—') + '</span>' +
              '<span class="text-outline text-[11px]">' +
                escapar(Ludikard.format.codigo(fila.cliente_id, {prefijo: 'CLI'})) + ' · ' +
                escapar(Ludikard.format.numero(fila.cantidad_pedidos || 0)) + ' pedidos' +
              '</span>' +
            '</div>' +
            '<span class="font-bold text-primary shrink-0">' + escapar(Ludikard.format.dinero(fila.monto_comprado || 0)) + '</span>' +
          '</div>';
        }).join('');
      }

      var elTop = clientesElemento('kpi-clientes-top');
      if (elTop) { elTop.textContent = top.length ? (top[0].cliente_nombre || '—') : '—'; }
      var elMonto = clientesElemento('kpi-clientes-top-monto');
      if (elMonto) {
        elMonto.textContent = top.length ? Ludikard.format.dinero(top[0].monto_comprado || 0) : '—';
      }
      return top;
    })
    .catch(function (error) {
      Ludikard.ui.error(lista, {
        mensaje: clientesMensaje(error, 'No se pudo cargar el reporte R1'),
        reintentar: function () { clientesCargarTop(); }
      });
      return [];
    });
}

/* ------------------------------------------------------------------ */
/* Alta de usuarios                                                    */
/* ------------------------------------------------------------------ */

/** Abre el modal de registro. */
function registroAbrir() {
  var modal = clientesElemento('modal-registro');
  if (!modal) {
    return;
  }
  modal.classList.remove('hidden');
  modal.classList.add('flex');
  var campos = registroCampos();
  Ludikard.ui.limpiarErroresValidacion(campos);
  var primero = clientesElemento('reg-username');
  if (primero) {
    primero.focus();
  }
}

/** Cierra el modal de registro. */
function registroCerrar() {
  var modal = clientesElemento('modal-registro');
  if (!modal) {
    return;
  }
  modal.classList.add('hidden');
  modal.classList.remove('flex');
}

/** Mapa de campos del formulario de registro (para los 422). */
function registroCampos() {
  return {
    username: '#reg-username',
    email: '#reg-email',
    first_name: '#reg-first-name',
    last_name: '#reg-last-name',
    phone_number: '#reg-phone',
    password: '#reg-password'
  };
}

/** Registra un usuario (cliente) y, si se pidió, lo promueve a administrador. */
function registroEnviar() {
  var cuerpo = {
    username: (clientesElemento('reg-username').value || '').trim(),
    first_name: (clientesElemento('reg-first-name').value || '').trim(),
    last_name: (clientesElemento('reg-last-name').value || '').trim(),
    email: (clientesElemento('reg-email').value || '').trim(),
    password: clientesElemento('reg-password').value || ''
  };
  var telefono = (clientesElemento('reg-phone').value || '').trim();
  if (telefono) {
    cuerpo.phone_number = telefono;
  }

  var campos = registroCampos();
  Ludikard.ui.limpiarErroresValidacion(campos);

  var quiereAdmin = clientesElemento('reg-admin').checked;
  var boton = clientesElemento('btn-enviar-registro');
  if (boton) {
    boton.disabled = true;
  }

  return Ludikard.api.request('POST', '/usuarios/registro', {body: cuerpo, auth: false})
    .then(function (usuario) {
      if (!quiereAdmin) {
        Ludikard.ui.exito('Cliente registrado: ' + (usuario.email || usuario.username));
        return registroFinalizar(usuario);
      }
      return Ludikard.api.request('PUT', '/usuarios/' + usuario.id + '/rol', {body: 'admin'})
        .then(function (promovido) {
          Ludikard.ui.exito('Administrador creado: ' + (promovido.email || promovido.username));
          return registroFinalizar(promovido);
        })
        .catch(function (error) {
          Ludikard.ui.fallo('El cliente se creó, pero no se pudo promover: ' +
            clientesMensaje(error, 'error al cambiar el rol'));
          return registroFinalizar(usuario);
        });
    })
    .catch(function (error) {
      if (error && error.status === 422) {
        var marcados = Ludikard.ui.pintarErroresValidacion(error, campos);
        if (!marcados) {
          Ludikard.ui.fallo(clientesMensaje(error, 'Los datos enviados no son válidos.'));
        }
        return false;
      }
      if (error && error.status === 409) {
        Ludikard.ui.fallo(clientesMensaje(error, 'Ya existe un usuario con ese correo.'));
        return false;
      }
      Ludikard.ui.fallo(clientesMensaje(error, 'No se pudo registrar el usuario'));
      return false;
    })
    .then(function (resultado) {
      if (boton) {
        boton.disabled = false;
      }
      return resultado;
    });
}

/** Cierra el modal y recarga los listados tras un alta. */
function registroFinalizar(usuario) {
  var form = clientesElemento('form-registro');
  if (form) {
    form.reset();
  }
  registroCerrar();
  return Promise.all([clientesCargar(), usuariosCargar(), clientesCargarTop()]);
}

/* ------------------------------------------------------------------ */
/* Arranque                                                            */
/* ------------------------------------------------------------------ */

document.addEventListener('DOMContentLoaded', function () {
  if (!Ludikard.auth.requerirAdmin()) {
    return;
  }

  clientesPintarInspectorVacio();

  /* --- Tabla de clientes ------------------------------------------- */
  var cuerpo = clientesElemento('clientes-tbody');
  if (cuerpo) {
    cuerpo.addEventListener('click', function (evento) {
      var boton = evento.target.closest ? evento.target.closest('[data-accion]') : null;
      if (boton) {
        var accion = boton.getAttribute('data-accion');
        var id = boton.getAttribute('data-id');
        if (accion === 'ver-cliente') {
          clientesSeleccionar(id, 'datos');
        } else if (accion === 'editar-cliente') {
          clientesSeleccionar(id, 'datos');
        } else if (accion === 'pedidos-cliente') {
          clientesSeleccionar(id, 'pedidos');
        }
        return;
      }
      var fila = evento.target.closest ? evento.target.closest('[data-cliente-id]') : null;
      if (fila) {
        clientesSeleccionar(fila.getAttribute('data-cliente-id'), 'datos');
      }
    });
  }

  /* --- Inspector ---------------------------------------------------- */
  var panel = clientesElemento('clientes-inspector');
  if (panel) {
    panel.addEventListener('click', function (evento) {
      var pestana = evento.target.closest ? evento.target.closest('[data-pestana]') : null;
      if (pestana) {
        clientesEstado.pestana = pestana.getAttribute('data-pestana');
        clientesEstado.pedidos = null;
        clientesEstado.pedidosError = false;
        clientesEstado.rolUsuario = null;
        clientesEstado.rolError = false;
        clientesPintarInspector();
        if (clientesEstado.pestana === 'pedidos') {
          clientesCargarPedidos();
        } else if (clientesEstado.pestana === 'rol') {
          clientesCargarRol();
        }
        return;
      }

      var boton = evento.target.closest ? evento.target.closest('[data-accion]') : null;
      if (!boton) {
        return;
      }
      var accion = boton.getAttribute('data-accion');
      var id = boton.getAttribute('data-id');
      if (accion === 'guardar-cliente') {
        clientesGuardar();
      } else if (accion === 'desactivar-cliente') {
        clientesCambiarEstado(false);
      } else if (accion === 'activar-cliente') {
        clientesCambiarEstado(true);
      } else if (accion === 'cambiar-rol') {
        clientesCambiarRol(id, boton.getAttribute('data-rol'));
      }
    });
  }

  /* --- Listado de usuarios ------------------------------------------ */
  var listaUsuarios = clientesElemento('usuarios-lista');
  if (listaUsuarios) {
    listaUsuarios.addEventListener('click', function (evento) {
      var boton = evento.target.closest ? evento.target.closest('[data-accion="cambiar-rol"]') : null;
      if (!boton) {
        return;
      }
      clientesCambiarRol(boton.getAttribute('data-id'), boton.getAttribute('data-rol'));
    });
  }

  /* --- Filtros ------------------------------------------------------ */
  var tabs = clientesElemento('clientesTabs');
  if (tabs) {
    tabs.addEventListener('click', function (evento) {
      var boton = evento.target.closest ? evento.target.closest('[data-activo]') : null;
      if (!boton) {
        return;
      }
      var valor = boton.getAttribute('data-activo');
      clientesEstado.isActive = valor === '' ? null : valor === 'true';
      if (clientesEstado.paginacion) {
        clientesEstado.paginacion.reiniciar();
      }
      clientesCargar();
    });
  }

  var buscador = clientesElemento('clientes-buscar');
  if (buscador) {
    buscador.addEventListener('input', function () {
      window.clearTimeout(clientesEstado.temporizador);
      clientesEstado.temporizador = window.setTimeout(function () {
        clientesEstado.busqueda = buscador.value.trim();
        if (clientesEstado.paginacion) {
          clientesEstado.paginacion.reiniciar();
        }
        clientesCargar();
      }, 300);
    });
  }

  var buscadorUsuarios = clientesElemento('usuarios-buscar');
  if (buscadorUsuarios) {
    buscadorUsuarios.addEventListener('input', function () {
      window.clearTimeout(clientesEstado.temporizador);
      clientesEstado.temporizador = window.setTimeout(function () {
        clientesEstado.usuariosBusqueda = buscadorUsuarios.value.trim();
        if (clientesEstado.usuariosPaginacion) {
          clientesEstado.usuariosPaginacion.reiniciar();
        }
        usuariosCargar();
      }, 300);
    });
  }

  var filtroRol = clientesElemento('usuarios-rol');
  if (filtroRol) {
    filtroRol.addEventListener('change', function () {
      clientesEstado.usuariosRole = filtroRol.value;
      if (clientesEstado.usuariosPaginacion) {
        clientesEstado.usuariosPaginacion.reiniciar();
      }
      usuariosCargar();
    });
  }

  ['btn-refrescar-clientes'].forEach(function (id) {
    var boton = clientesElemento(id);
    if (boton) {
      boton.addEventListener('click', function () {
        clientesCargar();
        usuariosCargar();
        clientesCargarTop();
      });
    }
  });

  var anterior = clientesElemento('clientes-pag-anterior');
  if (anterior) {
    anterior.addEventListener('click', function () {
      if (clientesEstado.paginacion.anterior()) {
        clientesCargar();
      }
    });
  }
  var siguiente = clientesElemento('clientes-pag-siguiente');
  if (siguiente) {
    siguiente.addEventListener('click', function () {
      if (clientesEstado.paginacion.siguiente()) {
        clientesCargar();
      }
    });
  }

  var anteriorUsuarios = clientesElemento('usuarios-pag-anterior');
  if (anteriorUsuarios) {
    anteriorUsuarios.addEventListener('click', function () {
      if (clientesEstado.usuariosPaginacion.anterior()) {
        usuariosCargar();
      }
    });
  }
  var siguienteUsuarios = clientesElemento('usuarios-pag-siguiente');
  if (siguienteUsuarios) {
    siguienteUsuarios.addEventListener('click', function () {
      if (clientesEstado.usuariosPaginacion.siguiente()) {
        usuariosCargar();
      }
    });
  }

  /* --- Alta de usuarios --------------------------------------------- */
  ['btn-abrir-registro', 'btn-abrir-registro-2'].forEach(function (id) {
    var boton = clientesElemento(id);
    if (boton) {
      boton.addEventListener('click', registroAbrir);
    }
  });

  var cerrar = clientesElemento('btn-cerrar-registro');
  if (cerrar) {
    cerrar.addEventListener('click', registroCerrar);
  }
  var cancelar = clientesElemento('btn-cancelar-registro');
  if (cancelar) {
    cancelar.addEventListener('click', registroCerrar);
  }

  var form = clientesElemento('form-registro');
  if (form) {
    form.addEventListener('submit', function (evento) {
      evento.preventDefault();
      registroEnviar();
    });
  }

  /* --- Carga inicial ------------------------------------------------ */
  clientesCargar();
  usuariosCargar();
  clientesCargarTop();
});

/* ------------------------------------------------------------------ */
/* Carga de datos de las pestañas del inspector                        */
/* ------------------------------------------------------------------ */

/** Carga los pedidos del cliente seleccionado. */
function clientesCargarPedidos() {
  var cliente = clientesEstado.seleccionado;
  if (!cliente) {
    return Promise.resolve([]);
  }
  return Ludikard.api.request('GET', '/pedidos/admin/listar', {
    query: {cliente_id: cliente.id, limit: 10}
  })
    .then(function (filas) {
      clientesEstado.pedidos = Array.isArray(filas) ? filas : [];
      clientesEstado.pedidosError = false;
      if (clientesEstado.pestana === 'pedidos') {
        clientesPintarInspector();
      }
      return clientesEstado.pedidos;
    })
    .catch(function (error) {
      clientesEstado.pedidos = [];
      clientesEstado.pedidosError = true;
      if (clientesEstado.pestana === 'pedidos') {
        clientesPintarInspector();
      }
      Ludikard.ui.fallo(clientesMensaje(error, 'No se pudieron cargar los pedidos del cliente'));
      return [];
    });
}

/** Carga el rol del usuario seleccionado. */
function clientesCargarRol() {
  var cliente = clientesEstado.seleccionado;
  if (!cliente) {
    return Promise.resolve(null);
  }
  return Ludikard.api.request('GET', '/usuarios/' + cliente.id)
    .then(function (usuario) {
      clientesEstado.rolUsuario = usuario;
      clientesEstado.rolError = false;
      if (clientesEstado.pestana === 'rol') {
        clientesPintarInspector();
      }
      return usuario;
    })
    .catch(function (error) {
      clientesEstado.rolUsuario = null;
      clientesEstado.rolError = true;
      if (clientesEstado.pestana === 'rol') {
        clientesPintarInspector();
      }
      Ludikard.ui.fallo(clientesMensaje(error, 'No se pudo cargar el rol del usuario'));
      return null;
    });
}
