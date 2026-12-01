
  let currentQuantity = 1;
  const maxStock = 14;
  const unitPrice = 20800;
  let currentRating = 5;

  function changeGallery(thumbnailBtn, imagePrompt) {
    const mainImg = document.getElementById('mainGalleryImg');
    if (mainImg) {
      mainImg.setAttribute('data-alt', imagePrompt);
    }
    // Update thumbnail rings
    document.querySelectorAll('.gallery-thumb').forEach(btn => {
      btn.classList.remove('ring-2', 'ring-primary', 'opacity-100');
      btn.classList.add('opacity-70');
    });
    thumbnailBtn.classList.remove('opacity-70');
    thumbnailBtn.classList.add('ring-2', 'ring-primary', 'opacity-100');
  }

  function updateQty(delta) {
    const newQty = currentQuantity + delta;
    if (newQty >= 1 && newQty <= maxStock) {
      currentQuantity = newQty;
      const qtyElem = document.getElementById('qtyVal');
      const addBtnElem = document.getElementById('addBtnLabel');
      
      if (qtyElem) qtyElem.textContent = currentQuantity;
      
      const totalPrice = (currentQuantity * unitPrice).toLocaleString('es-CR');
      if (addBtnElem) {
        addBtnElem.textContent = `Agregar al Carrito (₡${totalPrice})`;
      }

      // Check boundary states
      const btnDec = document.getElementById('btnDecrease');
      const btnInc = document.getElementById('btnIncrease');
      if (btnDec) btnDec.disabled = (currentQuantity === 1);
      if (btnInc) btnInc.disabled = (currentQuantity === maxStock);
    }
  }

  function showToast(message) {
    const toast = document.getElementById('cartToast');
    if (toast) {
      if (message) {
        const textElem = toast.querySelector('.text-body-sm');
        if (textElem) textElem.textContent = message;
      }
      toast.classList.remove('translate-y-32', 'opacity-0');
      toast.classList.add('translate-y-0', 'opacity-100');
      setTimeout(() => {
        toast.classList.remove('translate-y-0', 'opacity-100');
        toast.classList.add('translate-y-32', 'opacity-0');
      }, 4000);
    }
  }

  function triggerAddToCart() {
    showToast(`✓ Se agregaron ${currentQuantity} unidad(es) de Isla de Monstruos: Expansión Abismo al carrito de Carlos Mora.`);
  }

  function triggerFastBuy() {
    showToast(`✓ Iniciando checkout express por ₡${(currentQuantity * unitPrice).toLocaleString('es-CR')}...`);
  }

  function triggerCrossSellAdd(title, price) {
    showToast(`✓ Se agregó "${title}" (₡${price.toLocaleString('es-CR')}) al carrito.`);
  }

  function setRating(val) {
    currentRating = val;
    const buttons = document.querySelectorAll('#starPicker .star-btn');
    const label = document.getElementById('ratingLabel');
    const descriptions = {
      1: "1 de 5 estrellas (Pobre)",
      2: "2 de 5 estrellas (Regular)",
      3: "3 de 5 estrellas (Bueno)",
      4: "4 de 5 estrellas (Muy bueno)",
      5: "5 de 5 estrellas (Excelente)"
    };

    buttons.forEach((btn, idx) => {
      const icon = btn.querySelector('.material-symbols-outlined');
      if (idx < val) {
        icon.style.fontVariationSettings = "'FILL' 1";
        icon.classList.remove('text-outline-variant');
        icon.classList.add('text-secondary');
      } else {
        icon.style.fontVariationSettings = "'FILL' 0";
        icon.classList.remove('text-secondary');
        icon.classList.add('text-outline-variant');
      }
    });

    if (label) {
      label.textContent = descriptions[val] || `${val} de 5 estrellas`;
    }
  }

  function updateCharCounter(textarea) {
    const counter = document.getElementById('charCounter');
    if (counter) {
      counter.textContent = `${textarea.value.length} / máx. 500 caracteres`;
    }
  }

  function submitReview(e) {
    e.preventDefault();
    const btn = document.getElementById('submitReviewBtn');
    if (btn) {
      btn.disabled = true;
      btn.innerHTML = `<span class="material-symbols-outlined text-[18px] animate-spin">sync</span> Validando con SQL Server...`;
      
      setTimeout(() => {
        btn.innerHTML = `<span class="material-symbols-outlined text-[18px]">verified</span> Reseña Registrada`;
        btn.classList.remove('bg-primary');
        btn.classList.add('bg-tertiary', 'text-on-tertiary');
        showToast("✓ Reseña verificada y persistida en tabla dbo.Resenas (COMMIT TRAN exitoso).");
      }, 1200);
    }
  }
