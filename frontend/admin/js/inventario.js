
  function fillQuickForm(sku, title, warehouse) {
    const skuSelect = document.getElementById('form-sku');
    if (skuSelect) {
      skuSelect.value = sku;
    }
    const origSelect = document.getElementById('form-warehouse-orig');
    if (origSelect) {
      origSelect.value = warehouse;
    }
    const docInput = document.getElementById('form-doc');
    if (docInput) {
      docInput.value = 'AJUSTE-MANUAL-' + sku.split('-')[1] + '-AUDIT';
    }
    const btnSubmit = document.getElementById('btn-submit-tx');
    if (btnSubmit) {
      btnSubmit.classList.add('ring-2', 'ring-primary');
      setTimeout(() => btnSubmit.classList.remove('ring-2', 'ring-primary'), 800);
    }
  }

  function filterKardex(sku) {
    const searchInput = document.getElementById('sku-search-input');
    if (searchInput) {
      searchInput.value = sku;
      searchInput.dispatchEvent(new Event('input'));
    }
  }

  function submitMovement() {
    const feedback = document.getElementById('tx-feedback-banner');
    const skuVal = document.getElementById('form-sku').value;
    const qtyVal = document.getElementById('form-qty').value;
    const typeElem = document.querySelector('input[name="movement_type"]:checked');
    const typeVal = typeElem ? typeElem.value : 'MOV';

    if (feedback) {
      feedback.classList.remove('hidden');
      feedback.innerHTML = `
        <span class="flex items-center gap-1">
          <span class="material-symbols-outlined text-[14px]">check_circle</span>
          COMMIT TRAN OK • ${typeVal} +${qtyVal} un. en ${skuVal} registrada en dbo.MovimientosInventario
        </span>
        <span class="text-[10px] text-tertiary font-bold">1.2ms</span>
      `;
      setTimeout(() => {
        feedback.classList.add('hidden');
      }, 5000);
    }

    // Prepend item to mini stream dynamically
    const stream = document.getElementById('kardex-stream-list');
    if (stream) {
      const newCard = document.createElement('div');
      newCard.className = 'p-space-xs rounded-lg bg-tertiary-container/10 border-l-2 border-tertiary flex items-center justify-between gap-2';
      newCard.innerHTML = `
        <div class="flex items-center gap-2 min-w-0">
          <div class="w-7 h-7 rounded-md bg-tertiary-container text-on-tertiary-container flex items-center justify-center shrink-0">
            <span class="material-symbols-outlined text-[14px]">check</span>
          </div>
          <div class="flex flex-col min-w-0">
            <div class="flex items-center gap-1 font-code-sql text-[11px]">
              <span class="font-bold text-on-surface">#MOV-9824</span>
              <span class="text-tertiary font-bold">${typeVal === 'SALIDA' || typeVal === 'MERMA' ? '-' : '+'}${qtyVal} un.</span>
              <span class="text-outline-variant text-[10px] truncate">${skuVal}</span>
            </div>
            <div class="font-code-sql text-[10px] text-outline-variant truncate">
              Registro Web • Saldo Actualizado • Justo ahora
            </div>
          </div>
        </div>
        <span class="px-1.5 py-0.5 rounded bg-surface-container text-on-surface-variant font-code-sql text-[9px] shrink-0">Admin Master</span>
      `;
      stream.insertBefore(newCard, stream.firstChild);
    }
  }

  // Interactive search filter
  document.addEventListener('DOMContentLoaded', () => {
    const searchInput = document.getElementById('sku-search-input');
    const tableBody = document.getElementById('inventory-tbody');

    if (searchInput && tableBody) {
      searchInput.addEventListener('input', (e) => {
        const query = e.target.value.toLowerCase().trim();
        const rows = tableBody.querySelectorAll('tr');
        rows.forEach(row => {
          const text = row.innerText.toLowerCase();
          if (text.includes(query)) {
            row.style.display = '';
          } else {
            row.style.display = 'none';
          }
        });
      });
    }

    const openBtn = document.getElementById('open-movement-btn');
    if (openBtn) {
      openBtn.addEventListener('click', () => {
        const formElem = document.getElementById('movement-form');
        if (formElem) {
          formElem.scrollIntoView({ behavior: 'smooth' });
          const qtyInput = document.getElementById('form-qty');
          if (qtyInput) qtyInput.focus();
        }
      });
    }
  });
