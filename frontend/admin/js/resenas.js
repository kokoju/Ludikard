
    document.addEventListener('DOMContentLoaded', () => {
      // Highlight sidebar active item for reviews
      const navLinks = document.querySelectorAll('aside nav a');
      navLinks.forEach(link => {
        if (link.getAttribute('data-path') === 'resenas') {
          link.classList.remove('text-outline-variant');
          link.classList.add('bg-tertiary-container', 'text-on-tertiary-container', 'font-bold', 'rounded-lg', 'shadow-sm');
        }
      });
    });
  