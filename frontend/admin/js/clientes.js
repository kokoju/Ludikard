
  // Script para resaltar el item del sidebar "Clientes" como activo según la especificación del shell
  document.addEventListener('DOMContentLoaded', function() {
    const navLinks = document.querySelectorAll('aside nav a');
    navLinks.forEach(link => {
      if (link.getAttribute('data-path') === 'clientes') {
        link.className = 'px-space-xs py-2 rounded-lg bg-tertiary-container text-on-tertiary-container font-bold shadow-sm transition-all font-body-md text-body-md flex items-center justify-between';
        if (!link.querySelector('.badge-active')) {
          const badge = document.createElement('span');
          badge.className = 'badge-active w-2 h-2 rounded-full bg-tertiary-fixed inline-block animate-pulse';
          link.appendChild(badge);
        }
      }
    });
  });
