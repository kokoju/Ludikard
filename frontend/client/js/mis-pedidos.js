
    function scrollToDetail() {
      const el = document.getElementById('detalle-pedido');
      if (el) {
        el.scrollIntoView({ behavior: 'smooth' });
      }
    }

    function openCancellationModal() {
      const modal = document.getElementById('cancellationModal');
      const card = document.getElementById('modalCard');
      modal.classList.remove('hidden');
      setTimeout(() => {
        modal.classList.remove('opacity-0');
        card.classList.remove('scale-95');
        card.classList.add('scale-100');
      }, 10);
    }

    function closeCancellationModal() {
      const modal = document.getElementById('cancellationModal');
      const card = document.getElementById('modalCard');
      card.classList.remove('scale-100');
      card.classList.add('scale-95');
      modal.classList.add('opacity-0');
      setTimeout(() => {
        modal.classList.add('hidden');
      }, 200);
    }

    function triggerSqlExecution() {
      showToast("Filtro aplicado: SELECT * FROM dbo.PedidoEncabezado WHERE FechaRegistro BETWEEN @Desde AND @Hasta;");
    }

    function confirmOrderCancellation() {
      closeCancellationModal();
      showToast("BEGIN TRANSACTION -> sp_CancelarPedidoCliente -> Retorno de existencias ejecutado -> COMMIT TRANSACTION.");
    }

    function showToast(message) {
      const toast = document.getElementById('sqlNotificationToast');
      const text = document.getElementById('sqlNotificationMessage');
      if (toast && text) {
        text.innerText = message;
        toast.classList.remove('translate-y-32', 'opacity-0');
        toast.classList.add('translate-y-0', 'opacity-100');
        setTimeout(() => {
          dismissNotification();
        }, 6000);
      }
    }

    function dismissNotification() {
      const toast = document.getElementById('sqlNotificationToast');
      if (toast) {
        toast.classList.remove('translate-y-0', 'opacity-100');
        toast.classList.add('translate-y-32', 'opacity-0');
      }
    }

    function filterByState(state) {
      const buttons = document.querySelectorAll('.status-filter-btn');
      buttons.forEach(btn => {
        if (btn.getAttribute('data-filter') === state) {
          btn.className = 'status-filter-btn px-3 py-1.5 rounded-full font-label-md text-label-md transition-all bg-primary text-on-primary shadow-sm';
        } else {
          btn.className = 'status-filter-btn px-3 py-1.5 rounded-full font-label-md text-label-md transition-all bg-surface-container text-on-surface-variant hover:bg-surface-container-high';
        }
      });
      showToast("WHERE EstadoTransaccional = '" + state + "'");
    }
  