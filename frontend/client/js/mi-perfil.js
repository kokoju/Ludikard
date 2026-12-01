
    function previewAvatar() {
      const urlInput = document.getElementById('avatarInputUrl').value.trim();
      const avatarImg = document.getElementById('avatarDisplay');
      if (urlInput) {
        avatarImg.src = urlInput;
        // Efecto táctil sutil
        avatarImg.classList.add('scale-105');
        setTimeout(() => avatarImg.classList.remove('scale-105'), 300);
      }
    }

    function handleFormSubmit(e) {
      e.preventDefault();
      const btn = document.getElementById('btnSubmit');
      const originalHTML = btn.innerHTML;
      
      btn.disabled = true;
      btn.innerHTML = '<span class="material-symbols-outlined text-[20px] animate-spin">sync</span><span>Ejecutando COMMIT...</span>';
      
      setTimeout(() => {
        btn.disabled = false;
        btn.innerHTML = originalHTML;
        
        const toast = document.getElementById('toastNotification');
        toast.classList.remove('hidden');
        window.scrollTo({ top: 0, behavior: 'smooth' });
        
        setTimeout(() => {
          toast.classList.add('hidden');
        }, 6000);
      }, 750);
    }
  