/* Controles de edición y borrado compartidos por el detalle y el perfil. */
(function () {
  'use strict';

  var L = window.Ludikard;
  var ui = L.ui;
  var plantillas = document.createElement('template');
  plantillas.innerHTML = `<template id="plantilla-acciones-resena">
<div class="flex justify-end gap-1">
<button type="button" data-editar-resena aria-label="Editar mi reseña" class="rounded-lg p-2 text-primary hover:bg-surface-container"><span aria-hidden="true" class="material-symbols-outlined text-[20px]">edit</span></button>
<button type="button" data-eliminar-resena aria-label="Eliminar mi reseña" class="rounded-lg p-2 text-error hover:bg-error-container"><span aria-hidden="true" class="material-symbols-outlined text-[20px]">delete</span></button>
</div>
</template>
<template id="plantilla-editar-resena">
<form>
<fieldset class="flex min-w-0 flex-col gap-3">
<label class="flex items-center gap-2">Calificación
<select name="score" class="rounded-lg bg-surface-container-low p-2">
<option value="1">1 estrella</option>
<option value="2">2 estrellas</option>
<option value="3">3 estrellas</option>
<option value="4">4 estrellas</option>
<option value="5">5 estrellas</option>
</select>
</label>
<label class="flex flex-col gap-1">Tu reseña
<textarea name="content" class="w-full rounded-xl bg-surface-container-low p-3" rows="4" maxlength="500" required></textarea>
</label>
<p role="alert" class="text-error text-sm" data-error-resena></p>
<div class="flex flex-wrap gap-2">
<button type="submit" class="rounded-lg bg-primary px-4 py-2 text-on-primary disabled:opacity-60">Guardar</button>
<button type="button" data-cancelar-resena class="rounded-lg bg-surface-container px-4 py-2">Cancelar</button>
</div>
</fieldset>
</form>
</template>
<template id="plantilla-confirmar-resena">
<form>
<fieldset class="flex min-w-0 flex-col gap-3 rounded-lg bg-surface-container-low p-3">
<legend class="font-bold">¿Eliminar tu reseña?</legend>
<p>Dejará de mostrarse en este producto.</p>
<p role="alert" class="text-error text-sm" data-error-resena></p>
<div class="flex flex-wrap gap-2">
<button type="submit" class="rounded-lg bg-error px-4 py-2 text-on-error disabled:opacity-60">Eliminar reseña</button>
<button type="button" data-cancelar-resena class="rounded-lg bg-surface-container px-4 py-2">Cancelar</button>
</div>
</fieldset>
</form>
</template>`;
  plantillas = plantillas.content;

  function fecha(resena) {
    var editada = resena.updated_at && resena.updated_at !== resena.created_at;
    return (editada ? 'Editada ' : '') + L.format.fecha(editada ? resena.updated_at : resena.created_at);
  }

  function texto(nodo, valor) {
    nodo.textContent = valor;
  }

  function accionesDeResena(clon, resena, actualizar) {
    var usuario = L.auth.getUsuario();
    if (!L.auth.esCliente() || !usuario || Number(usuario.id) !== Number(resena.user_id)) {
      return;
    }
    var acciones = clon.querySelector('[data-acciones-resena]');
    var panel = clon.querySelector('[data-edicion-resena]');
    acciones.appendChild(plantillas.querySelector('#plantilla-acciones-resena').content.cloneNode(true));
    var editar = acciones.querySelector('[data-editar-resena]');
    var eliminar = acciones.querySelector('[data-eliminar-resena]');

    function abrirFormulario(borrar, origen) {
      var plantilla = borrar ? 'plantilla-confirmar-resena' : 'plantilla-editar-resena';
      panel.replaceChildren(plantillas.querySelector("#" + plantilla).content.cloneNode(true));
      acciones.classList.add('hidden');
      var formulario = panel.querySelector('form');
      var campos = formulario.querySelector('fieldset');
      var errorVisible = formulario.querySelector('[data-error-resena]');
      var cancelar = formulario.querySelector('[data-cancelar-resena]');
      if (borrar) {
        cancelar.focus();
      } else {
        formulario.elements.score.value = String(resena.score);
        formulario.elements.content.value = resena.content || '';
        formulario.elements.content.focus();
      }
      cancelar.addEventListener('click', function () {
        panel.replaceChildren();
        acciones.classList.remove('hidden');
        origen.focus();
      });
      formulario.addEventListener('submit', async function (evento) {
        evento.preventDefault();
        if (campos.disabled) {
          return;
        }
        var cuerpo;
        if (!borrar) {
          var comentario = formulario.elements.content.value.trim();
          if (!comentario) {
            texto(errorVisible, 'Escribe tu opinión antes de guardar la reseña.');
            formulario.elements.content.focus();
            return;
          }
          cuerpo = {score: Number(formulario.elements.score.value), content: comentario};
        }
        texto(errorVisible, '');
        campos.disabled = true;
        try {
          var actualizada = await L.api.request(borrar ? 'DELETE' : 'PUT',
            '/resenas/' + encodeURIComponent(resena.id), {body: cuerpo, timeoutMs: 12000});
          await actualizar(actualizada, borrar);
          ui.exito(borrar ? 'Reseña eliminada.' : 'Reseña actualizada.');
        } catch (error) {
          texto(errorVisible, error.mensaje || 'No se pudo guardar el cambio.');
          if (!borrar && error.status === 422) {
            ui.pintarErroresValidacion(error, {
              'body.score': formulario.elements.score,
              'body.content': formulario.elements.content
            });
          }
        } finally {
          campos.disabled = false;
        }
      });
    }
    editar.addEventListener('click', function () { abrirFormulario(false, editar); });
    eliminar.addEventListener('click', function () { abrirFormulario(true, eliminar); });
  }

  L.resenasCliente = {acciones: accionesDeResena, fecha: fecha};
})();
