
    (function initCatalogInteractions() {
      const toast = document.getElementById('liveFeedbackToast');
      const toastTitle = document.getElementById('toastTitle');
      const toastMeta = document.getElementById('toastMeta');
      let toastTimer = null;

      function triggerToast(title, meta) {
        if (!toast) return;
        toastTitle.textContent = title;
        toastMeta.textContent = meta;
        toast.classList.remove('translate-y-32', 'opacity-0');
        toast.classList.add('translate-y-0', 'opacity-100');

        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => {
          toast.classList.add('translate-y-32', 'opacity-0');
          toast.classList.remove('translate-y-0', 'opacity-100');
        }, 3200);
      }

      // Add to cart buttons
      document.querySelectorAll('.add-to-cart-btn').forEach(btn => {
        btn.addEventListener('click', function(e) {
          e.preventDefault();
          const sku = this.getAttribute('data-sku') || 'SKU-00';
          const name = this.getAttribute('data-name') || 'Juego de Mesa';
          triggerToast(`Agregado: ${name}`, `EXEC sp_AgregarItemCarrito @sku='${sku}', @cantidad=1`);
        });
      });

      // Preorder buttons
      document.querySelectorAll('.preorder-btn').forEach(btn => {
        btn.addEventListener('click', function(e) {
          e.preventDefault();
          const sku = this.getAttribute('data-sku') || 'PRE-00';
          const name = this.getAttribute('data-name') || 'Preventa';
          triggerToast(`Reservado: ${name}`, `EXEC sp_RegistrarReservaPreventa @sku='${sku}', @anticipo=0`);
        });
      });

      // Category chip active toggle
      document.querySelectorAll('.category-chip').forEach(chip => {
        chip.addEventListener('click', function() {
          document.querySelectorAll('.category-chip').forEach(c => {
            c.classList.remove('bg-primary', 'text-on-primary', 'shadow-sm');
            c.classList.add('bg-surface-container-low', 'text-on-surface-variant');
          });
          this.classList.remove('bg-surface-container-low', 'text-on-surface-variant');
          this.classList.add('bg-primary', 'text-on-primary', 'shadow-sm');
          
          const cat = this.getAttribute('data-filter') || 'todos';
          triggerToast(`Filtro: ${cat.toUpperCase()}`, `EXEC sp_ConsultarCatalogoProductos @filtro_tag='${cat}'`);
        });
      });

      // Price slider feedback
      const priceSlider = document.getElementById('priceSlider');
      if (priceSlider) {
        priceSlider.addEventListener('input', function() {
          const val = Number(this.value).toLocaleString('es-CR');
          // live feedback if desired
        });
      }

      // Clear filters button
      const clearBtn = document.getElementById('clearFiltersBtn');
      if (clearBtn) {
        clearBtn.addEventListener('click', function() {
          triggerToast('Filtros reiniciados', 'EXEC sp_ConsultarCatalogoProductos @reset=1');
        });
      }
    })();
  