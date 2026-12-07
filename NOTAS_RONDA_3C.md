# Notas de la ronda 3c (admin A1, A10, A11 y cierre del proyecto)

Ronda 3c del área de administrador: se conectan a la API real las tres últimas
pantillas del panel —**A1 dashboard**, **A10 auditoría** y **A11 reportes**— y se
cierra el proyecto: limpieza de datos quemados residuales, documentación al día
y verificación integral de las **18 pantallas**.

Fuente de verdad: `frontend/MAPEO.md` (§7) y el `openapi.json` del backend en
ejecución (`http://127.0.0.1:8000/openapi.json`: **84 paths / 105 operaciones**).
No se inventaron rutas.

Rama: `ronda-3c`. Commits: uno por pantalla (A10, A1, A11) y uno de cierre
(datos quemados + documentación).

| Commit | Pantalla / alcance |
|---|---|
| `e94c38b` | `feat(frontend): conecta A10 (auditoría) del admin a la API real` |
| `0ffcbdf` | `feat(frontend): conecta A1 (dashboard) del admin a la API real` |
| `92be007` | `feat(frontend): conecta A11 (reportes) del admin a la API real` |
| (cierre) | `chore(frontend): limpia datos quemados y documenta el cierre de las 18 pantallas` |

---

## PARTE A · Pantallas

### D1. A10 es una bitácora genérica de cambios de campo, no un monitor de motor

**Decisión.** La pantalla muestra lo que `GET /api/v1/auditoria` devuelve:
`entity_name`, `entity_id`, `field_name`, `old_value`, `new_value`, `changed_by`
y `changed_at`, con filtros (`entidad`, `entidad_id`, `desde`, `hasta`),
paginación por `limit + 1` e inspector del registro.

**Motivo.** La API expone `dbo.audit_log`, que los triggers
(`trg_products_auditoria_precio`, `trg_order_auditoria_estado`) y
`sp_auditoria_registrar` llenan con **cambios de campo**. No existe (ni puede
inventarse) el resto del panel de diseño.

**Ocultado por falta de respaldo:** ACID (`COMMIT`/`ROLLBACK`, `XACT_STATE`),
hash SHA-256, `SPID`, pool de conexiones, árbol de triggers, replay/sandbox,
streaming («LIVE STREAM ON»), IP/GUID, descarga del log, verificación de hash,
configuración de eventos, exportación forense JSON y los KPIs de auditoría
(eventos, triggers, rollbacks, sesiones, peso de la bitácora).

**Alternativa descartada.** Degradar los controles de motor como «no
disponible» para no tocar el diseño. Se descartó: el requisito es explícito
—*contenido sin soporte: ocultar o marcar "no disponible"; no simular*— y un
panel lleno de rótulos muertos sugiere que hay un monitor que no existe.

### D2. Las pestañas de A10 usan `entity_name` canónicos y **no** muestran conteos

**Decisión.** Las pestañas son «Todos», `products`, `order` y `reviews` (los
nombres reales de tabla) y las entidades que aparecen en los registros se
agregan solas al selector. **Ninguna pestaña muestra un número.**

**Motivo.** `GET /auditoria` devuelve `list[object]` **sin total**: un contador
por pestaña tendría que inventarse o costaría una consulta por pestaña. El
rendimiento se mide por la fila de la tabla, no por un número quemado.

### D3. A11 expone los informes 1, 2, 3, 6 y 10; cada fuente con su exportación real

**Decisión.** La pantalla tiene cinco pestañas y cada una muestra las fuentes
reales que la respaldan:

| Informe | Fuentes | Exportación |
|---|---|---|
| 1. Ventas | R10, R4, R9 | `r10`, `r4`, `r9` (CSV/Excel) |
| 2. Rentabilidad | R7, R3 | `r7`, `r3` (CSV/Excel) |
| 3. Inventario crítico | R6 | `r6` (CSV/Excel) |
| 6. Clientes | R1, R8, R2 | `r1`, `r8`, `r2` (CSV/Excel) |
| 10. Reembolsos | `GET /devoluciones/admin/listar` | **sin exportación** (no existe endpoint) |

**Motivo.** Los informes 4 (fiscal/IVA), 5 (eficacia de promociones),
7 (carritos abandonados), 8 (logística) y 9 (rating) no tienen backing. La
exportación se hace contra `GET /api/v1/reportes/{codigo}/csv|excel` —que sí
existe— y no contra un «paquete fiscal» con PDF/XML, que no.

**Alternativa descartada.** Mostrar las cinco pestañas con «datos no
disponibles». Se descartó porque sí hay cinco informes reales que cubren las
mismas áreas del diseño (ventas, rentabilidad, inventario, clientes y
reembolsos).

### D4. Los KPI de A11 se calculan con datos reales y el período a la vista

**Decisión.** Solo dos KPI: **ingresos** (suma de `total` de R10 en el rango) y
**margen** (`utilidad_bruta / ingresos` de R7), más el **ticket promedio**
(`ingresos / pedidos` de R10). El período seleccionado se muestra junto a
ellos.

**Motivo.** La API no tiene endpoint de KPIs: los reportes son `list[object]`
sin totales. El período debe ser visible porque «₡18 450 200» sin fecha no
significa nada.

**Alternativa descartada.** KPIs con etiquetas como «+24.8 % vs mes anterior»
calculadas sobre una ventana arbitraria. Se descartó: el diseño las traía como
comparaciones fijas, que es exactamente el dato quemado que se quiere eliminar.

### D5. A1 usa los reportes que existen y **oculta** meta, proyección y rotación

**Decisión.** A1 consume R4 (evolución mensual), R9 (comparación), R10
(resumen de pedidos), R7 (rentabilidad), `GET /pedidos/admin/listar`,
`GET /clientes/{user_id}` (nombre del cliente) y `GET /inventario/bajo-minimo`.
La «distribución por categoría» se **suma en cliente** sobre `categoria_nombre`
de R7.

**Oculto:** acumulado semestral, meta de presupuesto, proyección de cierre,
tasa de crecimiento, retención y «Top Rotación»; y todo el estado interno del
motor SQL. El chip de estado se sustituyó por el resultado real de
`GET /health_router/health` («API en línea»).

**Alternativa descartada.** Calcular en cliente la proyección y el acumulado
semestral. Se descartó: una proyección sin metas ni histórico completo es una
estimación inventada, y el requisito es no simular.

### D6. `Ludikard.api.descargar` acepta `opciones` (retrocompatible)

**Decisión.** `descargar(ruta, nombreArchivo, opciones)` acepta `{query}`; si se
omite, se comporta exactamente como antes (`GET` con `Authorization` y descarga
del binario). A11 lo usa para exportar **con los filtros de la fuente**.

**Motivo.** La firma anterior no podía mandar los filtros del informe: la
exportación salía con el rango de fechas completo aunque la pantalla mostrara
otro. El cambio es **retrocompatible**: las llamadas existentes (PDF del
pedido) siguen funcionando igual.

### D7. `format.porcentaje()` recibe unidades de porcentaje

**Decisión.** Se verificó en runtime que R9 devuelve `variacion_porcentual`
como `"53.64"` (ya en porcentaje, no en fracción) y que `format.porcentaje()`
espera ese mismo formato.

**Motivo.** La regla del proyecto es «porcentaje ↔ fracción con `format.js`»:
`porcentajeAFraccion()` para el UI → API y `fraccionAPorcentaje()` para API →
UI. Los reportes que guardan fracción (`discount`) y los que devuelven
porcentaje (`variacion_porcentual`) no se pueden tratar igual; por eso A1 y A11
usan `format.porcentaje()` directamente con R9 y `fraccionAPorcentaje()` con
los descuentos.

### D8. Se retiraron los datos quemados decorativos de A2–A9

**Decisión.** En las ocho pantallas de admin de la ronda 3b (productos, marcas,
categorías, pedidos, promociones, inventario, reseñas y clientes) se
quitaron:

| Quemado | Ahora |
|---|---|
| «ENGINE READY» + «TRAN ISOLATION: RC» | «API en línea» / «API sin conexión» (estado real) |
| «HOST: 127.0.0.1:1433» | «LUDIKARD API» + el nombre del servicio que responde |
| «MSSQL v16.0 ONLINE \| ACID ENGINE» (cabecera) | chip de estado de la API |
| «Admin Master» / «superuser@ludikard.cr» | «Administrador» / «Sesión de administración» (los reales los pone `header-admin.js`) |
| «CR-UTC-6» | «Ludikard Admin» |

El estado lo calcula **`header-admin.js`** (`comprobarApi()`), que consulta
`GET /health_router/health` y pinta «API en línea» con el nombre del servicio
(`ludikard-backend`) o «API sin conexión» si la llamada falla. El punto de
color cambia de `bg-tertiary-fixed` a `bg-error` cuando la API no responde.

**Motivo.** Eran rótulos que inventaban un estado del motor de base de datos
(host, nivel de aislamiento, «motor ACID listo») que el backend no expone y
que además eran falsos: la base puede estar en otro host, con otra
configuración o caída, y la pantalla seguía diciendo «ENGINE READY».

**Alternativa descartada.** Dejarlos y marcarlos «no disponible». Se descartó
por la misma razón que en D1: ocupaban el lugar de un dato real.

**Dónde vive la lógica.** En la capa común (`header-admin.js`), no en los ocho
JS de pantalla: es una cabecera común a las once pantallas de admin y el chip
es el mismo en todas.

### D9. El cierre documental: qué se actualizó y por qué

| Archivo | Cambio |
|---|---|
| `README.md` (raíz) | Estado real (18/18 pantallas conectadas, 84/105 rutas, 30 tablas, 117 SP), estructura `backend/app`, migraciones `V1…V9`, ejecución, pruebas y usuarios de la semilla |
| `frontend/MAPEO.md` | Estado global 18/18, §1.3 (`/promociones/cupones/listar` **no** es público), §1.4 (el registro **no** acepta `role`), índice con los JS de A1/A10/A11, «Estado actual» de A1/A10/A11, devoluciones de A11 respaldadas por `V8` y §9 con la columna de cobertura real |
| [Capa común en la guía](guide.md#8-frontend) | Firma nueva de `descargar`, estado de las 18 pantallas y chip de estado real de la API |
| `frontend/AGENTS.md` | Cero pantallas de maqueta, firma nueva de `descargar`, guard en el JS de la pantalla |
| `database/AUDITORIA_CONTRATO.md` | `V9`, recuentos vigentes (117 SP, 30 tablas, 105 rutas), §8.6 (ronda 3c) y §4.3 con los procedimientos de sistema de SQL Server |
| `AGENTS.md` (raíz) | Nada de estado de motor inventado; estado 18/18; guard en el JS de la pantalla |
| `NOTAS_RONDA_3B.md` | D10 y D18 marcados como históricos (superados por la ronda 3c) |
| [Backend en la guía](guide.md#7-backend-y-api) | La sección «Procedimientos almacenados pendientes» (que decía «cero procedimientos») se reemplazó por el estado real |

**Motivo.** La documentación era la última parte del proyecto que todavía
describía el estado anterior: `MAPEO.md` decía que no había «una sola llamada
HTTP» en el frontend y el README de la raíz apuntaba a un backend `Backend/App`
que no existe.

---

## PARTE B · Verificación

### B1. Recorrido de las 18 pantallas por rol (navegador real, Edge headless por CDP)

| Comprobación | Resultado |
|---|---|
| Sin sesión → 4 pantallas protegidas de cliente | 4/4 van al login |
| Sin sesión → 11 pantallas de admin | 11/11 van al login |
| Sesión de **cliente** → 11 pantallas de admin | 11/11 bloqueadas (login → catálogo del rol) |
| Sesión de **admin** → 4 pantallas protegidas de cliente | 4/4 bloqueadas (login → dashboard del rol) |
| Sesión de **cliente** → sus 4 pantallas | 4/4 cargan y llaman a la API (2–3 llamadas cada una) |
| Sesión de **admin** → sus 11 pantallas | 11/11 cargan y llaman a la API (2–13 llamadas cada una) |
| Pantallas públicas (login, catálogo, detalle) | cargan sin sesión; el detalle pide `GET /productos/{id}` + reseñas |
| Errores JS en consola | **0** en las 18 pantallas |
| Chip de estado de la API | «API en línea» en las 11 pantallas de admin |

> Los únicos mensajes de consola son **fallos de red de imágenes remotas**: la
> semilla apunta a `cdn.ludikard.cr`, que no resuelve. No son errores de JS y la
> UI los degrada con `Ludikard.ui.imagenRespaldo` (marcador con icono).

### B2. Búsqueda de datos quemados residuales

Se recorrieron los 18 HTML y sus 18 JS buscando identidad, motor, códigos
inventados, nombres de ejemplo, simulaciones, alertas, IVA, moneda literal,
conteos quemados y marcadores pendientes.

| Hallazgo | Resolución |
|---|---|
| 8 pantallas de admin con «ENGINE READY», «HOST», «MSSQL v16», «ACID ENGINE», «CR-UTC-6» | Sustituidos por el estado real de la API (D8) |
| 8 pantallas de admin con «Admin Master» / «superuser@ludikard.cr» | Sustituidos por los datos de la sesión |
| «SIN IVA» / «Impuestos incluidos en el precio (sin IVA por separado)» | **Se mantiene**: declara que el precio ya incluye impuestos; no es un dato inventado |
| Slider de precio del catálogo (₡5 000 – ₡85 000) | **Se mantiene**: son los límites del control de filtro, no datos; el rango real de la semilla es ₡6 500 – ₡58 000 y queda cubierto |

### B3. Pruebas del backend

```
$ cd backend && python -m pytest -q -W error
229 passed in 35.14s
```

**0 warnings** (el filtro `ignore::DeprecationWarning` de `backend/pytest.ini` sigue
eliminado: el «0 warnings» es real, no silenciado). La base queda intacta: cada
prueba revierte su transacción.

### B4. Contrato

| Dato | Valor verificado |
|---|---|
| OpenAPI | 84 paths / 105 operaciones |
| Base | Flyway **V9**, 30 tablas de aplicación, 117 procedimientos, 7 vistas, 4 triggers, 38 códigos de error |
| Salud | `GET /health_router/health` → `{"status":"ok","service":"ludikard-backend"}` |
| Exportaciones de A11 | `r10`, `r4`, `r9`, `r7`, `r3`, `r6`, `r1`, `r8`, `r2` en `/csv` y `/excel`: **18/18 respondieron 200** |

### B5. Estado final de la base

La base se restauró a la semilla al terminar la ronda (`docker compose down -v`
+ `docker compose up -d` + `flyway migrate`), de modo que no quedan los
registros de auditoría de prueba ni los cambios de precio hechos para
comprobar A10.

---

## Pendientes que quedan fuera del frontend

Se anotan aquí para que no se pierdan (ninguno bloquea la ronda):

1. **Imágenes de la semilla**: `cdn.ludikard.cr` no resuelve. Se necesita un CDN
   real o URLs públicas en `V2__data.sql` (cambio de datos, no de frontend).
2. **Cupones**: no hay `PUT`/`DELETE` de cupón, ni redenciones, ni contadores de
   uso (`database/AUDITORIA_CONTRATO.md` §6).
3. **Envíos**: faltan courier y número de guía (no están en el modelo ni en la BD).
4. **Pagos**: no hay pasarela; el checkout rotula «Pago simulado».
5. **Correo**: no hay ningún endpoint que envíe correo.
