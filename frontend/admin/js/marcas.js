
  let currentTargetBrand = '';

  function openDrawer(mode, name, slug, country, web, contact, count) {
    const overlay = document.getElementById('drawerOverlay');
    const content = document.getElementById('drawerContent');
    const title = document.getElementById('drawerTitle');
    const form = document.getElementById('brandForm');
    const countNotice = document.getElementById('drawerTitlesCountNotice');

    overlay.classList.remove('opacity-0', 'pointer-events-none');
    overlay.classList.add('opacity-100');
    content.classList.remove('translate-x-full');

    if (mode === 'edit') {
      title.innerText = 'Editar Marca: ' + name;
      document.getElementById('brandName').value = name || '';
      document.getElementById('brandSlug').value = slug || '';
      document.getElementById('brandCountry').value = country || 'ES';
      document.getElementById('brandWeb').value = web || '';
      document.getElementById('brandContact').value = contact || '';
      countNotice.classList.remove('hidden');
      document.getElementById('linkedTitlesCount').innerText = count + ' ítems';
    } else {
      title.innerText = 'Registrar Nueva Marca / Editorial';
      form.reset();
      document.getElementById('brandSlug').value = '';
      countNotice.classList.add('hidden');
    }
  }

  function closeDrawer(e, force = false) {
    if (force || (e && e.target.id === 'drawerOverlay')) {
      const overlay = document.getElementById('drawerOverlay');
      const content = document.getElementById('drawerContent');
      content.classList.add('translate-x-full');
      overlay.classList.remove('opacity-100');
      overlay.classList.add('opacity-0', 'pointer-events-none');
    }
  }

  function handleSaveBrand(e) {
    e.preventDefault();
    const name = document.getElementById('brandName').value;
    closeDrawer(null, true);
    showToast('sp_GuardarEditorial ejecutado: Marca "' + name + '" guardada con éxito.', 'check_circle');
  }

  function triggerFKConstraintWarning(brandName, count) {
    currentTargetBrand = brandName;
    document.getElementById('fkBrandName').innerText = brandName;
    document.getElementById('fkBrandCount').innerText = count;
    const modal = document.getElementById('fkModal');
    modal.classList.remove('hidden');
    modal.classList.add('flex');
  }

  function closeFkModal() {
    const modal = document.getElementById('fkModal');
    modal.classList.add('hidden');
    modal.classList.remove('flex');
  }

  function applySoftDeleteFromModal() {
    closeFkModal();
    showToast('UPDATE dbo.Editoriales SET Estado=\'Inactiva\' para ' + currentTargetBrand, 'policy');
  }

  function promptSoftDelete(brandName) {
    if (confirm('¿Desea archivar la marca ' + brandName + ' (Soft-Delete sin conflicto relacional)?')) {
      showToast('dbo.sp_EliminarEditorial: Marca "' + brandName + '" archivada.', 'delete');
    }
  }

  function filterBrands() {
    const searchVal = document.getElementById('searchInput').value.toLowerCase();
    const countryVal = document.getElementById('countryFilter').value;
    const statusVal = document.getElementById('statusFilter').value;
    const rows = document.querySelectorAll('#tableBody tr');

    rows.forEach(row => {
      const text = row.innerText.toLowerCase();
      const country = row.getAttribute('data-country');
      const status = row.getAttribute('data-status');

      const matchesSearch = text.includes(searchVal);
      const matchesCountry = (countryVal === 'ALL' || country === countryVal);
      const matchesStatus = (statusVal === 'ALL' || status === statusVal);

      if (matchesSearch && matchesCountry && matchesStatus) {
        row.style.display = '';
      } else {
        row.style.display = 'none';
      }
    });
  }

  function showToast(message, iconName = 'check_circle') {
    const toast = document.getElementById('toastNotification');
    const toastMsg = document.getElementById('toastMessage');
    const toastIcon = document.getElementById('toastIcon');

    toastMsg.innerText = message;
    toastIcon.innerText = iconName;
    toast.classList.remove('opacity-0', 'translate-y-20', 'pointer-events-none');
    toast.classList.add('opacity-100', 'translate-y-0');

    setTimeout(() => {
      toast.classList.add('opacity-0', 'translate-y-20', 'pointer-events-none');
      toast.classList.remove('opacity-100', 'translate-y-0');
    }, 4000);
  }
