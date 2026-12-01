
    (function initCheckoutInteractions() {
      const toggleAddressBtn = document.getElementById('toggle-address-selector');
      const addressPanel = document.getElementById('address-selection-panel');
      const btnCommit = document.getElementById('btn-trigger-commit');
      const btnRollback = document.getElementById('btn-trigger-rollback');
      const btnPrimary = document.getElementById('btn-primary-checkout');
      const modalCommit = document.getElementById('modal-commit');
      const modalRollback = document.getElementById('modal-rollback');

      if (toggleAddressBtn && addressPanel) {
        toggleAddressBtn.addEventListener('click', () => {
          addressPanel.classList.toggle('hidden');
          addressPanel.classList.toggle('flex');
        });
      }

      if (btnCommit && modalCommit) {
        btnCommit.addEventListener('click', () => {
          modalRollback.classList.add('hidden');
          modalCommit.classList.remove('hidden');
        });
      }

      if (btnPrimary && modalCommit) {
        btnPrimary.addEventListener('click', () => {
          modalRollback.classList.add('hidden');
          modalCommit.classList.remove('hidden');
        });
      }

      if (btnRollback && modalRollback) {
        btnRollback.addEventListener('click', () => {
          modalCommit.classList.add('hidden');
          modalRollback.classList.remove('hidden');
        });
      }
    })();
  