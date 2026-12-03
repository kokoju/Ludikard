
    (function syncSidebar() {
      const activeLink = document.querySelector('aside nav a[data-path="promociones-y-cupones"]');
      if (activeLink) {
        document.querySelectorAll('aside nav a').forEach(el => {
          el.className = 'px-space-xs py-2 rounded-lg text-outline-variant hover:bg-on-surface/10 hover:text-inverse-on-surface transition-all font-body-md text-body-md flex items-center justify-between';
        });
        activeLink.className = 'px-space-xs py-2 rounded-lg bg-tertiary-container text-on-tertiary-container font-bold shadow-sm transition-all font-body-md text-body-md flex items-center justify-between';
        if (!activeLink.querySelector('.status-dot')) {
          const dot = document.createElement('span');
          dot.className = 'w-2 h-2 rounded-full bg-tertiary-fixed inline-block animate-pulse ml-2 status-dot';
          activeLink.appendChild(dot);
        }
      }
    })();
  

    // Cambio de Tabs en Filtro de la Tabla
    function setActiveTab(button, status) {
      const container = document.getElementById('filterTabs');
      container.querySelectorAll('button').forEach(btn => {
        btn.className = 'px-3 py-1.5 rounded-lg bg-surface-container-low hover:bg-surface-container text-on-surface-variant font-label-md text-label-md whitespace-nowrap transition-colors';
      });
      button.className = 'px-3 py-1.5 rounded-lg bg-primary text-on-primary font-label-md text-label-md font-bold whitespace-nowrap transition-colors';

      const rows = document.querySelectorAll('#promoTable tbody tr');
      rows.forEach(row => {
        const rowStatus = row.getAttribute('data-status');
        if (status === 'all') {
          row.style.display = '';
        } else if (status === 'activos' && rowStatus === 'Activo') {
          row.style.display = '';
        } else if (status === 'programados' && rowStatus === 'Programado') {
          row.style.display = '';
        } else if (status === 'agotados' && (rowStatus === 'Agotado' || rowStatus === 'Expirado')) {
          row.style.display = '';
        } else {
          row.style.display = 'none';
        }
      });
    }

    // Buscador por Texto
    function filterCouponsTable(searchTerm) {
      const term = searchTerm.toLowerCase();
      const rows = document.querySelectorAll('#promoTable tbody tr');
      rows.forEach(row => {
        const text = row.innerText.toLowerCase();
        row.style.display = text.includes(term) ? '' : 'none';
      });
    }

    // Filtro por Tipo de Descuento
    function filterByType(type) {
      const rows = document.querySelectorAll('#promoTable tbody tr');
      rows.forEach(row => {
        const rowType = row.getAttribute('data-type');
        if (!type || rowType === type) {
          row.style.display = '';
        } else {
          row.style.display = 'none';
        }
      });
    }

    // Filtro por Alcance
    function filterByScope(scope) {
      const rows = document.querySelectorAll('#promoTable tbody tr');
      rows.forEach(row => {
        const rowScope = row.getAttribute('data-scope');
        if (!scope || rowScope === scope) {
          row.style.display = '';
        } else {
          row.style.display = 'none';
        }
      });
    }

    // Pestañas del Inspector Lateral
    function switchInspectorTab(tab) {
      const basicBtn = document.getElementById('tabBasic');
      const rulesBtn = document.getElementById('tabRules');
      const auditBtn = document.getElementById('tabAudit');

      const basicContent = document.getElementById('inspectorContentBasic');
      const rulesContent = document.getElementById('inspectorContentRules');
      const auditContent = document.getElementById('inspectorContentAudit');

      // Reset tabs
      [basicBtn, rulesBtn, auditBtn].forEach(btn => {
        btn.className = 'pb-2 px-2 text-on-surface-variant hover:text-on-surface transition-all';
      });
      [basicContent, rulesContent, auditContent].forEach(content => {
        content.classList.add('hidden');
      });

      if (tab === 'basic') {
        basicBtn.className = 'pb-2 px-2 text-primary border-b-2 border-primary font-bold transition-all';
        basicContent.classList.remove('hidden');
      } else if (tab === 'rules') {
        rulesBtn.className = 'pb-2 px-2 text-primary border-b-2 border-primary font-bold transition-all';
        rulesContent.classList.remove('hidden');
      } else if (tab === 'audit') {
        auditBtn.className = 'pb-2 px-2 text-primary border-b-2 border-primary font-bold transition-all';
        auditContent.classList.remove('hidden');
      }
    }

    // Generar Código Aleatorio de Cupón
    function generateRandomCoupon() {
      const prefixes = ['LDK', 'EXP', 'MEEPLE', 'DICE', 'CRI', 'GAME'];
      const randomPrefix = prefixes[Math.floor(Math.random() * prefixes.length)];
      const randomNum = Math.floor(10 + Math.random() * 90);
      const code = `${randomPrefix}-WINS-${randomNum}`;
      document.getElementById('couponCodeInput').value = code;
      document.getElementById('simCodePreview').innerText = code;
      showNotification(`Código generado: ${code}`);
    }

    // Actualizar simulador
    function updateSimValue() {
      const type = document.getElementById('couponTypeSelect').value;
      const val = parseFloat(document.getElementById('couponValueInput').value) || 0;
      const cartSubtotal = 45000;
      let discount = 0;

      if (type === 'Porcentaje') {
        discount = Math.round((cartSubtotal * val) / 100);
        document.getElementById('simLabelDesc').innerText = `Descuento Estimado (${val}%):`;
      } else if (type === 'Monto Fijo') {
        discount = Math.min(cartSubtotal, val);
        document.getElementById('simLabelDesc').innerText = `Descuento Fijo (CRC):`;
      } else {
        discount = 3500; // Valor del costo promedio de envío
        document.getElementById('simLabelDesc').innerText = `Envío GAM Bonificado:`;
      }

      // La base de datos no calcula IVA: los precios ya lo incluyen
      // (V1__structureBDLudikard.sql). El total es el mismo que devuelve
      // `sp_carrito_obtener`: subtotal - descuentos + envío.
      const taxableBase = Math.max(0, cartSubtotal - discount);
      const finalTotal = taxableBase;

      document.getElementById('simValueDesc').innerText = `-₡${discount.toLocaleString('es-CR')} CRC`;
      document.getElementById('simIvaDesc').innerText = 'Incluido';
      document.getElementById('simTotalFinal').innerText = `₡${finalTotal.toLocaleString('es-CR')} CRC`;
    }

    // Poblado desde la tabla hacia el inspector
    function populateInspector(code, value, type, min, limit) {
      document.getElementById('couponCodeInput').value = code;
      document.getElementById('couponValueInput').value = value;
      document.getElementById('couponMinInput').value = min;
      document.getElementById('couponLimitInput').value = limit;

      const typeSelect = document.getElementById('couponTypeSelect');
      if (type.includes('Porcentaje')) typeSelect.value = 'Porcentaje';
      else if (type.includes('Monto')) typeSelect.value = 'Monto Fijo';
      else typeSelect.value = 'Envío Gratis';

      updateSimValue();
      showNotification(`Cupón cargado en inspector: ${code}`);
      
      // Feedback visual en la tarjeta
      const card = document.getElementById('inspectorCard');
      card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }

    // Resetear formulario
    function resetInspectorForm() {
      document.getElementById('couponCodeInput').value = 'LDK-PROMO-NUEVA';
      document.getElementById('couponValueInput').value = '10';
      document.getElementById('couponMinInput').value = '20000';
      document.getElementById('couponLimitInput').value = '100';
      document.getElementById('couponTypeSelect').value = 'Porcentaje';
      updateSimValue();
      showNotification('Parámetros del inspector restablecidos.');
    }

    // Guardar Cupón (Simulación de COMMIT)
    function commitCouponTransaction() {
      const code = document.getElementById('couponCodeInput').value;
      showNotification(`BEGIN TRAN -> sp_Promociones_CrearOModificar ('${code}') -> COMMIT TRAN ejecutado.`);
    }

    // Foco en inspector
    function focusCouponForm() {
      generateRandomCoupon();
      const codeField = document.getElementById('couponCodeInput');
      codeField.focus();
      codeField.select();
    }

    // Simulación del Carrito
    function testCartSimulation() {
      showNotification('Ejecutando prueba de estrés: 25 consultas concurrentes a sp_CalcularCarritoDescuento... OK (0 deadlocks)');
    }

    // Copiar al portapapeles
    function copyToClipboard(text) {
      if (navigator.clipboard) {
        navigator.clipboard.writeText(text);
        showNotification(`Código copiado al portapapeles: ${text}`);
      }
    }

    // Mostrar Notificación Toast
    function showNotification(msg) {
      const toast = document.getElementById('toastNotification');
      const toastMsg = document.getElementById('toastMessage');
      toastMsg.innerText = msg;

      toast.classList.remove('translate-y-24', 'opacity-0');
      toast.classList.add('translate-y-0', 'opacity-100');

      setTimeout(() => {
        toast.classList.remove('translate-y-0', 'opacity-100');
        toast.classList.add('translate-y-24', 'opacity-0');
      }, 3500);
    }

    // Inicialización del simulador
    document.addEventListener('DOMContentLoaded', () => {
      updateSimValue();
    });
    updateSimValue();
  