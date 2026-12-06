# Cambios de revisión

Rama: `revision/tareas-1-9`

## Tarea 1 · Corrección de V7 y datos reales de V2

### Qué cambió

- Se corrigió la asociación `product_images` de `V2__data.sql`: la URLs reales ya estaban en `files`, pero la semilla aún intentaba unirlas contra `cdn.ludikard.cr`, por lo que ningún producto quedaba con imagen.
- Se agregó un mapa explícito producto → archivo para los 50 productos, incluidas las tres expansiones.
- `V7__tests.sql` dejó de depender de identificadores numéricos que cambiaron al reordenar el catálogo. Las referencias de Catan, Cascadia, Pandemic, Azul y preventa se resuelven por nombre real y estado de preventa.
- Se ajustaron las comprobaciones de stock y auditoría para usar el producto seleccionado.
- Se añadió T11, que verifica que cada producto activo tenga una imagen principal y que los productos/stock usados por las pruebas existan con los precios actuales.

### Decisión

La BD es la fuente de verdad. La aplicación de imágenes se corrigió en V2, que es la semilla reproducible; no se alteraron datos desde la aplicación. Los identificadores de producto no se biodetectaron: se consultaron por nombre para que una reordenación futura del catálogo no vuelva a invalidar V7.

### Verificación

- `docker compose down -v` + `docker compose up --build -d`: V1..V9 aplican correctamente; las 11 pruebas de V7 pasan.
- Inventario comprobado en la BD migrada: 50 productos, 50 imágenes principales asociadas y stock real para todas las referencias usadas.
- `python -m pytest -q -W error`: **229 passed**, 0 warnings.

### Pendiente

Ninguno de la tarea 1.
