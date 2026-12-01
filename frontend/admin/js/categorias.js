
  function toggleDrawer(open) {
    const backdrop = document.getElementById('categoryDrawerBackdrop');
    const drawer = document.getElementById('categoryDrawer');
    if (open) {
      backdrop.classList.remove('opacity-0', 'pointer-events-none');
      backdrop.classList.add('opacity-100');
      drawer.classList.remove('translate-x-full');
    } else {
      backdrop.classList.add('opacity-0', 'pointer-events-none');
      backdrop.classList.remove('opacity-100');
      drawer.classList.add('translate-x-full');
      resetDrawerForm();
    }
  }

  function toggleModalTree() {
    const modal = document.getElementById('treeModal');
    const isOpen = !modal.classList.contains('pointer-events-none');
    if (isOpen) {
      modal.classList.add('opacity-0', 'pointer-events-none');
    } else {
      modal.classList.remove('opacity-0', 'pointer-events-none');
    }
  }

  function autoGenerateSlug(text) {
    const slug = text
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)+/g, "");
    document.getElementById('formCategoriaSlug').value = slug;
    document.getElementById('sqlPreviewNombre').textContent = text || '...';
    document.getElementById('sqlPreviewSlug').textContent = slug || '...';
  }

  function editCategory(codigo, nombre, slug, tipo, padre, desc, menu, filtro) {
    document.getElementById('drawerTitle').textContent = `Editar Taxonomía (${codigo})`;
    document.getElementById('formCategoriaCodigo').value = codigo;
    document.getElementById('formCategoriaNombre').value = nombre;
    document.getElementById('formCategoriaSlug').value = slug;
    document.getElementById('formCategoriaTipo').value = tipo;
    document.getElementById('formCategoriaPadre').value = padre || "";
    document.getElementById('formCategoriaDesc').value = desc || "";
    document.getElementById('formCheckMenu').checked = menu;
    document.getElementById('formCheckFiltro').checked = filtro;
    
    document.getElementById('sqlPreviewNombre').textContent = nombre;
    document.getElementById('sqlPreviewSlug').textContent = slug;
    document.getElementById('sqlPreviewTipo').textContent = tipo;

    toggleDrawer(true);
  }

  function resetDrawerForm() {
    document.getElementById('drawerTitle').textContent = "+ Nueva Categoría / Mecánica";
    document.getElementById('categoryForm').reset();
    document.getElementById('formCategoriaCodigo').value = "CAT-06";
    document.getElementById('sqlPreviewNombre').textContent = "...";
    document.getElementById('sqlPreviewSlug').textContent = "...";
  }

  function handleFormSubmit(event) {
    event.preventDefault();
    const nombre = document.getElementById('formCategoriaNombre').value;
    const codigo = document.getElementById('formCategoriaCodigo').value;
    toggleDrawer(false);
    showToast('Transacción COMMIT', `Taxonomía '${nombre}' (${codigo}) sincronizada exitosamente en dbo.Categorias.`);
  }

  function viewSkus(codigo, nombre, skus) {
    showToast(`SKUs Vinculados (${codigo})`, `La categoría '${nombre}' tiene ${skus} productos activos en dbo.Productos.`);
  }

  function confirmDelete(codigo, nombre) {
    if (confirm(`¿Confirma ejecutar DELETE sobre la categoría ${codigo} (${nombre})?\n\nVerificación RDBMS: 0 referencias foráneas activas. La operación COMMIT será exitosa.`)) {
      showToast('DELETE Exitoso', `Categoría ${codigo} eliminada. 0 SKUs huérfanos generados (Integridad RDBMS satisfecha).`);
    }
  }

  function triggerExportNotice() {
    showToast('Exportación de Esquema', 'Generando script SQL de inserción y exportando taxonomías en formato CSV...');
  }

  function showToast(title, message) {
    const toast = document.getElementById('toastNotification');
    document.getElementById('toastTitle').textContent = title;
    document.getElementById('toastMessage').textContent = message;

    toast.classList.remove('translate-y-20', 'opacity-0');
    toast.classList.add('translate-y-0', 'opacity-100');

    setTimeout(() => {
      toast.classList.add('translate-y-20', 'opacity-0');
      toast.classList.remove('translate-y-0', 'opacity-100');
    }, 4000);
  }

  function filterTable() {
    const search = document.getElementById('categoriaSearchInput').value.toLowerCase();
    const tipo = document.getElementById('tipoFilter').value;
    const estado = document.getElementById('estadoFilter').value;
    const rows = document.querySelectorAll('#categoriasTableBody tr');
    let visible = 0;

    rows.forEach(row => {
      const text = row.textContent.toLowerCase();
      const rowTipo = row.getAttribute('data-tipo');
      const rowEstado = row.getAttribute('data-estado');

      const matchSearch = text.includes(search);
      const matchTipo = (tipo === 'todos') || (rowTipo === tipo);
      const matchEstado = (estado === 'todos') || (rowEstado === estado);

      if (matchSearch && matchTipo && matchEstado) {
        row.style.display = '';
        visible++;
      } else {
        row.style.display = 'none';
      }
    });

    document.getElementById('visibleCount').textContent = visible;
  }

  function sortTable() {
    const orden = document.getElementById('ordenFilter').value;
    const tbody = document.getElementById('categoriasTableBody');
    const rows = Array.from(tbody.querySelectorAll('tr'));

    rows.sort((a, b) => {
      if (orden === 'desc') {
        return parseInt(b.getAttribute('data-skus')) - parseInt(a.getAttribute('data-skus'));
      } else if (orden === 'asc') {
        return parseInt(a.getAttribute('data-skus')) - parseInt(b.getAttribute('data-skus'));
      } else if (orden === 'nombre') {
        return a.getAttribute('data-nombre').localeCompare(b.getAttribute('data-nombre'));
      } else if (orden === 'codigo') {
        return a.getAttribute('data-codigo').localeCompare(b.getAttribute('data-codigo'));
      }
      return 0;
    });

    rows.forEach(row => tbody.appendChild(row));
  }

  function resetFilters() {
    document.getElementById('categoriaSearchInput').value = '';
    document.getElementById('tipoFilter').value = 'todos';
    document.getElementById('estadoFilter').value = 'todos';
    document.getElementById('ordenFilter').value = 'desc';
    filterTable();
    sortTable();
  }
