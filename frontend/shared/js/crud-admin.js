
/* Listado y edición de catálogos administrativos con baja lógica. */
(function () {
  'use strict';

  var L = window.Ludikard;
  var boton = 'inline-flex items-center gap-1 rounded-lg px-3 py-2 text-sm font-semibold bg-surface-container text-on-surface hover:bg-surface-container-high disabled:opacity-50';
  var primario = 'inline-flex items-center gap-1 rounded-lg px-3 py-2 text-sm font-semibold bg-primary text-on-primary disabled:opacity-50';
  var campo = 'w-full rounded-lg px-3 py-2 bg-surface-container-low text-on-surface';

  function control(etiqueta, icono, accion) {
    var elemento = document.createElement('button');
    elemento.type = 'button';
    elemento.className = boton;
    var simbolo = document.createElement('span');
    simbolo.className = 'material-symbols-outlined text-[18px]';
    simbolo.setAttribute('aria-hidden', 'true');
    simbolo.textContent = icono;
    elemento.append(simbolo, etiqueta);
    elemento.addEventListener('click', accion);
    return elemento;
  }

  function iniciar(opciones) {
    var raiz = document.querySelector('[data-crud-admin]');
    raiz.innerHTML =
      '<div class="admin-page-heading"><div><h1 class="font-headline-md text-headline-md"></h1><p class="text-on-surface-variant"></p></div><div data-crear></div></div>' +
      '<section class="bg-surface-container-lowest rounded-xl shadow-sm">' +
      '<form data-filtros class="flex flex-wrap items-end gap-3 p-4">' +
      '<label class="flex-1 min-w-40">Buscar<input name="busqueda" type="search" class="' + campo + '"></label>' +
      '<label>Estado<select name="estado" class="' + campo + '"><option value="">Todos</option><option value="true">Activos</option><option value="false">Inactivos</option></select></label>' +
      '<button class="' + boton + '" type="submit"><span class="material-symbols-outlined text-[18px]" aria-hidden="true">search</span>Buscar</button></form>' +
      '<div class="admin-table-scroll"><table><thead><tr data-columnas class="bg-surface-container-low text-left"></tr></thead><tbody data-filas></tbody></table></div>' +
      '<div class="flex flex-wrap items-center justify-between gap-2 p-4"><button data-anterior class="' + boton + '" type="button">Anterior</button>' +
      '<span data-pagina></span><button data-siguiente class="' + boton + '" type="button">Siguiente</button></div></section>' +
      '<dialog class="rounded-xl bg-surface-container-lowest text-on-surface p-5 w-[min(32rem,95vw)] max-h-[90dvh] shadow-xl backdrop:bg-black/40" aria-labelledby="crud-titulo">' +
      '<form data-registro><h2 id="crud-titulo" class="font-title-lg text-title-lg mb-3"></h2><div data-campos class="grid gap-3"></div>' +
      '<div class="flex flex-wrap justify-end gap-2 mt-5"><button data-cancelar class="' + boton + '" type="button">Cancelar</button>' +
      '<button data-guardar class="' + primario + '" type="submit">Guardar</button></div></form></dialog>';

    function obtener(selector) { return raiz.querySelector(selector); }

    var filtros = obtener('[data-filtros]');
    var filas = obtener('[data-filas]');
    var dialogo = obtener('dialog');
    var formulario = obtener('[data-registro]');
    var guardar = obtener('[data-guardar]');
    var anterior = obtener('[data-anterior]');
    var siguiente = obtener('[data-siguiente]');
    var pagina = L.paginacion.crear({clave: 'default', tamano: 10});
    var edicion = null;
    var generacion = 0;
    var consulta = {};
    var mapaCampos = {};

    obtener('h1').textContent = opciones.titulo;
    obtener('p').textContent = opciones.descripcion;
    var crear = control('Agregar', 'add', function () { abrir(null); });
    crear.className = primario;
    obtener('[data-crear]').appendChild(crear);

    opciones.campos.forEach(function (definicion) {
      var etiqueta = document.createElement('label');
      etiqueta.textContent = definicion.etiqueta;
      var entrada = document.createElement(definicion.multilinea ? 'textarea' : 'input');
      entrada.id = 'crud-' + definicion.nombre;
      entrada.name = definicion.nombre;
      if (!definicion.multilinea) entrada.type = definicion.tipo || 'text';
      entrada.required = Boolean(definicion.requerido);
      entrada.maxLength = definicion.maximo;
      entrada.className = campo;
      etiqueta.appendChild(entrada);
      obtener('[data-campos]').appendChild(etiqueta);
      mapaCampos[definicion.nombre] = '#' + entrada.id;
    });

    opciones.campos.filter(function (c) { return c.columna; }).map(function (c) {
      return c.etiqueta;
    }).concat(['Estado', 'Acciones']).forEach(function (columna) {
      var th = document.createElement('th');
      th.className = 'p-3';
      th.scope = 'col';
      th.textContent = columna;
      obtener('[data-columnas]').appendChild(th);
    });

    function abrir(registro) {
      edicion = registro;
      L.ui.limpiarErroresValidacion(mapaCampos);
      obtener('h2').textContent = registro ? 'Editar ' + opciones.entidad : 'Agregar ' + opciones.entidad;
      opciones.campos.forEach(function (definicion) {
        formulario.elements[definicion.nombre].value = registro ? registro[definicion.nombre] || '' : '';
      });
      dialogo.showModal();
    }

    async function cambiarEstado(registro, accion) {
      var activo = !registro.is_active;
      if (!window.confirm('¿' + (activo ? 'Activar' : 'Desactivar') + ' «' + registro.name + '»?')) return;
      accion.disabled = true;
      try {
        await L.api.request('PUT', opciones.ruta + '/' + encodeURIComponent(registro.id) + '/estado', {body: {is_active: activo}});
        L.ui.exito('Estado actualizado.');
        await cargar();
      } catch (error) {
        L.ui.fallo(error.mensaje || 'No se pudo cambiar el estado.');
      } finally {
        accion.disabled = false;
      }
    }

    function pintarFila(registro) {
      var fila = document.createElement('tr');
      fila.className = 'border-b border-outline-variant/20';
      function celda(texto) {
        var td = fila.insertCell();
        td.className = 'p-3';
        td.textContent = texto;
        return td;
      }
      opciones.campos.filter(function (c) { return c.columna; }).forEach(function (columna) {
        celda(registro[columna.nombre] ?? '—');
      });
      celda(registro.is_active ? 'Activo' : 'Inactivo');
      var acciones = celda('');
      var grupo = document.createElement('div');
      grupo.className = 'flex flex-wrap gap-2';
      var ver = document.createElement('a');
      ver.className = boton;
      ver.href = 'productos.html?' + opciones.filtro + '=' + encodeURIComponent(registro.id);
      ver.textContent = 'Ver productos';
      var estado = control(registro.is_active ? 'Desactivar' : 'Activar', registro.is_active ? 'block' : 'check_circle',
        function () { cambiarEstado(registro, estado); });
      if (registro.is_active) estado.classList.add('text-error');
      grupo.append(control('Editar', 'edit', function () { abrir(registro); }), estado, ver);
      acciones.appendChild(grupo);
      return fila;
    }

    async function cargar() {
      var actual = ++generacion;
      anterior.disabled = siguiente.disabled = true;
      L.ui.cargando(filas, {mensaje: 'Cargando…'});
      try {
        var respuesta = await L.api.request('GET', opciones.ruta, {query: Object.assign({}, consulta, pagina.query())});
        if (actual !== generacion) return;
        var visibles = pagina.aplicar(respuesta);
        filas.replaceChildren.apply(filas, visibles.map(pintarFila));
        if (!visibles.length) L.ui.vacio(filas, {mensaje: 'Sin resultados'});
        anterior.disabled = !pagina.hayAnterior;
        siguiente.disabled = !pagina.haySiguiente;
        obtener('[data-pagina]').textContent = 'Página ' + pagina.pagina;
      } catch (error) {
        if (actual === generacion) L.ui.error(filas, {mensaje: error.mensaje || 'No se pudo cargar el listado.', reintentar: cargar});
      }
    }

    obtener('[data-cancelar]').addEventListener('click', function () { dialogo.close(); });
    dialogo.addEventListener('cancel', function (evento) { if (guardar.disabled) evento.preventDefault(); });
    formulario.addEventListener('submit', async function (evento) {
      evento.preventDefault();
      if (guardar.disabled) return;
      guardar.disabled = true;
      obtener('[data-cancelar]').disabled = true;
      L.ui.limpiarErroresValidacion(mapaCampos);
      var datos = {};
      opciones.campos.forEach(function (definicion) {
        var valor = formulario.elements[definicion.nombre].value.trim();
        datos[definicion.nombre] = definicion.requerido ? valor : valor || null;
      });
      try {
        await L.api.request(edicion ? 'PUT' : 'POST', opciones.ruta + (edicion ? '/' + encodeURIComponent(edicion.id) : ''), {body: datos});
        dialogo.close();
        L.ui.exito('Registro guardado.');
        await cargar();
      } catch (error) {
        if (error.status === 422) L.ui.pintarErroresValidacion(error, mapaCampos);
        L.ui.fallo(error.mensaje || 'No se pudo guardar el registro.');
      } finally {
        guardar.disabled = false;
        obtener('[data-cancelar]').disabled = false;
      }
    });
    filtros.addEventListener('submit', function (evento) {
      evento.preventDefault();
      consulta = {
        busqueda: filtros.elements.busqueda.value.trim() || undefined,
        is_active: filtros.elements.estado.value || undefined
      };
      pagina.reiniciar();
      cargar();
    });
    anterior.addEventListener('click', function () { pagina.anterior(); cargar(); });
    siguiente.addEventListener('click', function () { pagina.siguiente(); cargar(); });
    cargar();
  }

  L.crudAdmin = {iniciar: iniciar};
})();
