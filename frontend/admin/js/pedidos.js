
    (function () {
      const pedidosLink = document.querySelector('aside a[data-path="pedidos"]');
      if (pedidosLink) {
        pedidosLink.className = "px-space-xs py-2 rounded-lg bg-tertiary-container text-on-tertiary-container font-bold shadow-sm transition-all font-body-md text-body-md flex items-center justify-between";
        pedidosLink.innerHTML = `<span>Pedidos</span><span class="w-2 h-2 rounded-full bg-tertiary-fixed animate-pulse"></span>`;
      }
    })();
  

    function validateGuideRequirement(state) {
      const guiaInput = document.getElementById('input-guia');
      const courierSelect = document.getElementById('select-courier');
      const notice = document.getElementById('notice-sp');

      if (state === 'SHIP') {
        guiaInput.disabled = false;
        courierSelect.disabled = false;
        notice.innerHTML = `
          <span class="material-symbols-outlined text-[16px] text-tertiary mt-0.5">terminal</span>
          <div class="font-code-sql text-[11px] text-on-surface">
            <span class="font-bold text-tertiary">EXEC dbo.sp_Pedidos_ActualizarEstadoPedido</span>
            <div class="text-on-surface-variant">@PedidoID=8905, @NuevoEstado='SHIP', @Courier='${courierSelect.value}', @Guia='${guiaInput.value}'</div>
          </div>`;
      } else if (state === 'CANC') {
        notice.innerHTML = `
          <span class="material-symbols-outlined text-[16px] text-error mt-0.5">warning</span>
          <div class="font-code-sql text-[11px] text-error">
            <span class="font-bold">EXEC dbo.sp_RevertirReservaStock</span>
            <div class="text-on-surface-variant">@PedidoID=8905 • Se repondrán 1x DUNE-IMP-ES y 1x DUNE-EXP-IX en Kardex</div>
          </div>`;
      } else {
        notice.innerHTML = `
          <span class="material-symbols-outlined text-[16px] text-primary mt-0.5">terminal</span>
          <div class="font-code-sql text-[11px] text-on-surface">
            <span class="font-bold text-primary">EXEC dbo.sp_Pedidos_ActualizarEstadoPedido</span>
            <div class="text-on-surface-variant">@PedidoID=8905, @NuevoEstado='${state}'</div>
          </div>`;
      }
    }

    function triggerOrderStateCommit() {
      const state = document.getElementById('select-estado').value;
      const toast = document.createElement('div');
      toast.className = 'fixed bottom-6 right-6 bg-tertiary text-on-tertiary px-space-md py-space-sm rounded-xl shadow-xl flex items-center gap-space-sm z-50 font-title-sm text-title-sm animate-bounce';
      toast.innerHTML = `
        <span class="material-symbols-outlined text-[20px]">check_circle</span>
        <div>
          <div class="font-bold">COMMIT TRAN Exitoso (200 OK)</div>
          <div class="font-code-sql text-[11px] text-on-tertiary/80">Orden #LDK-2024-8905 actualizada a [${state}] en 1.2ms</div>
        </div>
      `;
      document.body.appendChild(toast);
      setTimeout(() => {
        toast.remove();
      }, 3500);
    }

    function confirmCancelOrder() {
      if (confirm('¿Confirmar cancelación transaccional? Esto ejecutará sp_RevertirReservaStock para reponer el inventario físico en bodega central.')) {
        document.getElementById('select-estado').value = 'CANC';
        validateGuideRequirement('CANC');
        triggerOrderStateCommit();
      }
    }

    function selectOrder(row) {
      document.querySelectorAll('tbody tr').forEach(r => {
        r.classList.remove('bg-primary/5', 'bg-primary/10');
      });
      row.classList.add('bg-primary/5');
    }
  