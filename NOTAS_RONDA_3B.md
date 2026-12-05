# Notas de la ronda 3b (admin A5, A6, A8, A9)

Ronda 3b del área de administrador: se conectan a la API real las pantallas de **pedidos (A5)**,
**promociones y cupones (A6)**, **reseñas (A8)** y **clientes (A9)**, más la **PARTE A** del backend.

Fuente de verdad: `frontend/MAPEO.md` (§7) y el `openapi.json` del backend en ejecución
(`http://127.0.0.1:8000/openapi.json`). No se inventaron rutas.

Rama: `ronda-3b`. Commits: uno por pantalla (A5, A6, A8, A9) y uno de backend (PARTE A).

---

## PARTE A · Backend

### D1. `POST /usuarios/registro` **rechaza** `role` (y siempre crea cliente)

**Decisión.** `UsuarioCrear` ya **no** declara el campo `role` y usa
`model_config = ConfigDict(extra="forbid")`. Mandar `role` en el cuerpo devuelve **422**
(`code: "validacion"`, campo `body.role`) y **la cuenta no se crea**. El servicio llama a
`sp_usuarios_registrar` con `role = "client"` siempre.

**Motivo.** Antes el endpoint público aceptaba `role: "admin"` y lo mandaba tal cual al
procedimiento: cualquiera podía autoascenderse a administrador por la API pública. La tarea pedía
«ignora o rechaza»; se eligió **rechazar** porque *ignorar* en silencio haría que el panel de
clientes (A9) creyera que había creado un administrador cuando en realidad creó un cliente, sin
aviso. Con *rechazar* el error es explícito y el frontend puede marcar el campo.

**Alternativa descartada.** *Ignorar* `role` y seguir aceptando el cuerpo (cambio mínimo, nadie se
rompe). Se descartó porque el `openapi.json` seguiría anunciando un campo `role` que no hace nada y
por el silencio anterior. El único consumidor interno (`Ludikard.auth.registro` del frontend) ya
borraba `role` del cuerpo, así que ningún cliente legítimo se rompe con *rechazar*.

**Consecuencia para la UI.** Crear un administrador es un **flujo de dos pasos**: A9 registra al
usuario (nace cliente) y luego llama a `PUT /usuarios/{id}/rol` con el cuerpo JSON plano `"admin"`.

### D2. `GET /promociones/cupones/listar` queda **exclusivo de admin**

**Decisión.** La ruta exige la dependencia `Administrador`: sin token → **401**, con token de
cliente → **403** `permisos_insuficientes`.

**Motivo.** El catálogo de cupones expone el código y el descuento de todas las campañas; el
contrato de la ronda 3b lo reserva a la administración.

**Alternativa descartada.** Dejarlo público y filtrar en el frontend (el frontend no es una
barrera de seguridad). Se descartó: el checkout del cliente valida el cupón con
`POST /carrito/cupon`, que **no** usa esta ruta, así que nadie legítimo pierde acceso.

### D3. `PUT /usuarios/{id}/rol` recibe un **JSON plano**, no un objeto

**Decisión.** Se documenta el uso correcto (el `openapi.json` ya lo declaraba así, pero el mapeo
decía «sin body»): el cuerpo es `"admin"` o `"client"`; mandar `{"role": "admin"}` es un **422**.

**Motivo.** No se cambió el contrato (la ruta ya funcionaba): lo que estaba mal era la
documentación. Se añadió la descripción al `openapi.json` para que `/docs` lo muestre.

**Alternativa descartada.** Aceptar las dos formas (objeto o plano) para «no romper» a quien
mande el objeto. Se descartó: ampliar el contrato sin necesidad contradice la instrucción de no
inventar formas y deja la ambigüedad abierta. A9 manda el JSON plano.

### D4. Transiciones válidas de pedido: el catálogo de la base es la fuente

**Decisión.** El frontend de A5 lleva la tabla de transiciones **derivada de
`dbo.order_status_transitions`** (la misma que consulta `sp_pedidos_cambiar_estado`): el selector
de estado ofrece **solo** los destinos válidos para el estado actual. No se añadió ningún endpoint
para leerla.

**Motivo.** No existe endpoint de transiciones y la base es la fuente de verdad del dominio. El
backend sigue siendo quien valida: si la transición no es válida responde **409**
`transicion_invalida` y el frontend muestra **ese** mensaje.

**Alternativa descartada.** Mandar cualquier estado y dejar que el 409 rechace. Se descartó porque
la tarea pide ofrecer *solo* transiciones válidas.

---

## PARTE B · Pantallas

### D5. Lo que no tiene respaldo en el contrato **se oculta** (no se simula)

Aplicado en A5, A6, A8 y A9. Lo más relevante:

- **A5**: alta manual/B2B de pedidos, courier y número de guía, KPIs de despacho (tiempo promedio,
  SLA, bultos, incidencias), rutas y ETAs, peso en kg, cédula del cliente, «KARDEX DEDUCIDO»,
  pasillo de bodega, pin Waze y manifiesto de pedidos.
- **A6**: editar/desactivar cupón, redenciones, contadores de uso y cupos, compra mínima, tipos de
  descuento distintos de fracción (monto fijo, envío gratis) y reglas de acumulación/VIP.
- **A8**: compra verificada, motivo de rechazo, spoiler, bloqueo de IP, estadísticas de moderación y
  el estado «pendiente» (la BD solo tiene `is_active`: **aprobada** o **descartada**).
- **A9**: cédula, puntos/loyalty y tiers, reputación, direcciones de otro cliente, exportaciones y
  auditoría por cliente.

**Alternativa descartada.** Dejar los controles visibles y «degradados». Se descartó: el requisito
es explícito — *contenido sin soporte: ocultar o marcar "no disponible"; no simular*.

### D6. Identificadores: los reales, con formato derivado

El backend no guarda `data-sku`, `#CLI-…` ni `LDK-…`. En las cuatro pantallas:

- el pedido se muestra con `Ludikard.format.codigo(pedido.id)` (p. ej. `LDK-0017`);
- la reseña con `format.codigo(resena.id, {prefijo: 'REV'})`;
- el cliente con `format.codigo(cliente.id, {prefijo: 'CLI'})`;
- el cupón con su **`code`** real (es el único identificador de texto que sí existe).

### D7. A6 · Descuentos: la API guarda **fracción**, la UI muestra **porcentaje**

`discount` es una fracción `0..1` en texto (`"0.15"` = 15 %). La conversión va con
`Ludikard.format.porcentajeAFraccion()` (UI → API) y `Ludikard.format.fraccionAPorcentaje()`
(API → UI). Los tipos de descuento que no sean fracción (monto fijo, envío gratis) **no se ofrecen**.

### D8. A8 · Solo dos estados de moderación

El modelo deriva el estado de `reviews.is_active`: `aprobada` / `descartada`. Se quitó la pestaña
«Pendientes» y todo contador que la daba por existente. Aprobar una reseña ya aprobada o descartar
una ya descartada devuelve **409** (`50032` / `50033`) y se muestra el mensaje del backend.

### D9. A9 · Crear administradores es un flujo de dos pasos

Por D1, la pantalla registra al usuario y, si se pidió rol **admin**, llama después a
`PUT /usuarios/{id}/rol` con `"admin"`. Si el cambio de rol falla, la cuenta **queda como cliente**
y se avisa con un toast (no se revierte el registro, que ya está confirmado).

### D10. A1, A10 y A11 (maquetas) también llevan guard y cabecera

Se añadió `Ludikard.auth.requerirAdmin()` y `header-admin.js` a A1 (dashboard), A10 (auditoría) y
A11 (reportes). El guard vive en un JS propio mínimo de cada pantalla, **no** en la cabecera, para
no cambiar el comportamiento de las pantallas de la ronda 3c antes de conectarlas.

### D11. A6 · Las fechas de vigencia se muestran como calendario, no como instante

`start_date`, `end_date` y `valid_until` son las fronteras de una campaña: la base las guarda a
medianoche (`2026-01-01T00:00:00`). Se muestran con `Ludikard.format.fechaCalendario()`, que
toma solo la parte `YYYY-MM-DD`.

**Motivo.** Convertirlas a hora de Costa Rica las movía un día hacia atrás (el 1 de enero se
mostraba como 31/12/2025) y el rango de vigencia se leía mal.

**Alternativa descartada.** Usar `Ludikard.format.fecha()` (instante en Costa Rica), que es lo
correcto para `created_at` o `updated_at` pero no para una ventana de días.

### D12. A6 · El simulador de canje se quitó (no se puede hacer real)

El diseño traía un simulador con un carrito de ₡45 000 **hardcodeado** y un descuento estimado.
No se puede calcular de verdad: el checkout del cliente valida su cupón con
`POST /carrito/cupon` y el carrito del admin no existe. Se quitó el bloque y se sustituyó por
una nota que dice dónde se valida el cupón.

**Alternativa descartada.** Dejar el simulador con los números del diseño. Se descartó porque
serían datos simulados dentro de una pantalla conectada a la API real (la tarea pide *no
simular*).

