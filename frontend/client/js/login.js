
    (function initLudikardAuth() {
      const tabLogin = document.getElementById('tab-login');
      const tabRegister = document.getElementById('tab-register');
      const viewLogin = document.getElementById('view-login');
      const viewRegister = document.getElementById('view-register');

      const loginEmail = document.getElementById('login-email');
      const loginPassword = document.getElementById('login-password');
      const togglePassword = document.getElementById('toggle-password');
      const eyeIcon = document.getElementById('eye-icon');

      const btnDemoClient = document.getElementById('btn-demo-client');
      const btnDemoAdmin = document.getElementById('btn-demo-admin');
      const spBanner = document.getElementById('sp-feedback-banner');
      const spText = document.getElementById('sp-feedback-text');

      // Tabs Logic
      tabLogin.addEventListener('click', () => {
        tabLogin.classList.add('bg-surface-container-lowest', 'text-primary', 'shadow-sm');
        tabLogin.classList.remove('text-on-surface-variant');
        tabRegister.classList.remove('bg-surface-container-lowest', 'text-primary', 'shadow-sm');
        tabRegister.classList.add('text-on-surface-variant');
        viewLogin.classList.remove('hidden');
        viewRegister.classList.add('hidden');
      });

      tabRegister.addEventListener('click', () => {
        tabRegister.classList.add('bg-surface-container-lowest', 'text-primary', 'shadow-sm');
        tabRegister.classList.remove('text-on-surface-variant');
        tabLogin.classList.remove('bg-surface-container-lowest', 'text-primary', 'shadow-sm');
        tabLogin.classList.add('text-on-surface-variant');
        viewRegister.classList.remove('hidden');
        viewLogin.classList.add('hidden');
      });

      // Show/Hide Password
      togglePassword.addEventListener('click', () => {
        const isPassword = loginPassword.type === 'password';
        loginPassword.type = isPassword ? 'text' : 'password';
        eyeIcon.textContent = isPassword ? 'visibility_off' : 'visibility';
      });

      // Demo Fast Fill - Client
      btnDemoClient.addEventListener('click', () => {
        tabLogin.click();
        loginEmail.value = 'carlos.mora@ludikard.cr';
        loginPassword.value = 'Ludikard2025$Demo';
        
        spBanner.classList.remove('hidden');
        spText.textContent = "@Email = 'carlos.mora@ludikard.cr', @HashExpected = 0x8F90... [Rol: client]";
        
        loginEmail.classList.add('ring-2', 'ring-primary/30');
        setTimeout(() => loginEmail.classList.remove('ring-2', 'ring-primary/30'), 800);
      });

      // Demo Fast Fill - Admin
      btnDemoAdmin.addEventListener('click', () => {
        tabLogin.click();
        loginEmail.value = 'admin.master@ludikard.cr';
        loginPassword.value = 'DbaMaster$99SQL';
        
        spBanner.classList.remove('hidden');
        spText.textContent = "@Email = 'admin.master@ludikard.cr', @HashExpected = 0x1A2B... [Rol: admin]";
        
        loginEmail.classList.add('ring-2', 'ring-secondary/30');
        setTimeout(() => loginEmail.classList.remove('ring-2', 'ring-secondary/30'), 800);
      });

      // Simulated Submit feedback
      document.getElementById('form-login').addEventListener('submit', (e) => {
        e.preventDefault();
        spBanner.classList.remove('hidden');
        spText.textContent = "COMMIT TRAN: Credenciales validadas para " + loginEmail.value + ". Sesión iniciada.";
      });
    })();
  