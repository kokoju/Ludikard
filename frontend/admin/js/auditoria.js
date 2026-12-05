/* =====================================================================
   Ludikard · Admin · Auditoría (A10)
   ---------------------------------------------------------------------
   A10 todavía es **maqueta**: los eventos de la bitácora son quemados y se
   conectan a la API en la ronda 3c. Lo único que hace este archivo es el
   **guard de administración**: sin sesión de admin (o con una sesión de
   cliente) la pantalla va al login.

   El guard vive aquí y **no** en `header-admin.js` a propósito: la cabecera
   es común a las once pantallas de admin y siete de ellas todavía son
   maqueta; si el guard estuviera en la cabecera, esas siete empezarían a
   redirigir antes de tiempo.
   ===================================================================== */

document.addEventListener('DOMContentLoaded', function () {
  if (!Ludikard.auth.requerirAdmin()) {
    return;
  }
});
