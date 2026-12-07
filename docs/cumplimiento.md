# Cumplimiento de la especificación de Ludikard

**122 CUMPLE** · **2 PARCIAL** · **0 NO CUMPLE** · **4 NO VERIFICABLE**

Pendientes de decisión: equivalencia de GTIN y SKU, aceptación de la tarifa de envío del 8 % y confirmaciones del equipo y la defensa.

**Fuente.** [Proyecto Programado II — Sistema de comercio electrónico con Microsoft SQL Server](../Proyecto_II_Bases_de_Datos_SQL_Server_Especificacion.pdf), seis páginas. Se extrajo el texto completo con Poppler y se revisaron las páginas rasterizadas, incluidas las tablas de reportes, datos de prueba y rúbrica. Las filas citan las secciones originales. Los criterios de aceptación y la rúbrica remiten a las comprobaciones que los sustentan.

## Evidencias de ejecución

| Clave | Evidencia y reproducción |
|---|---|
| M | Consultas a sys.tables, sys.columns, sys.objects, sys.foreign_keys, sys.key_constraints, sys.check_constraints, sys.indexes y sys.sql_modules. Resultado: 31 tablas, 31 PK, 42 FK, 22 UNIQUE, 48 CHECK, 72 DEFAULT, 123 procedimientos, siete vistas, cuatro triggers y una función escalar. [Esquema](../database/sql/01_esquema.sql) · [Documento de diseño y diccionario](modelo-relacional.pdf) |
| P | ORIGINAL_LOGIN(), IS_ROLEMEMBER(), HAS_PERMS_BY_NAME() y sys.database_permissions. ludikard_app pertenece a LudikardAppRole, db_owner = 0, SELECT de productos = 0 y EXECUTE de catálogo = 1. Cinco DENY de esquema y 122 GRANT EXECUTE sobre procedimientos. [Prueba de privilegios](../database/tests/verificar_privilegios_rol.sql), cuatro PASS. |
| I | STATISTICS XML, Index Seek forzado frente a Clustered Index Scan con el mismo predicado. Filas leídas seek/scan: pedidos por usuario 2/32, detalle por pedido 1/144, productos por marca 5/50 y reseñas por producto 4/20. Los conteos coincidieron. [Reproducción y decisiones](modelo-relacional.pdf) |
| S | Conteos de semilla y EXEC dbo.sp_envios_auditar_regla. 32 pedidos, cero inconsistencias, una regla activa. La carga también valida la conciliación de existencias. [02_datos.sql](../database/sql/02_datos.sql) |
| T01–T14 | [07_pruebas.sql](../database/sql/07_pruebas.sql), 14 PASS. T12 verifica rollback de dos líneas, T13 compara auditoría y precios históricos, T14 prueba directamente la restricción UNIQUE. |
| C | Dos conexiones ejecutaron [sesión 1](../database/tests/sesion_1_concurrencia.sql) y [sesión 2](../database/tests/sesion_2_concurrencia.sql). Consumió el stock un pedido, el otro recibió 50001 y el saldo se mantuvo no negativo. Tres PASS. |
| R | R1–R10 comparados vía HTTP como administrador y EXEC directo como usuario de aplicación. Con filtros, coincidieron 5, 74, 120, 12, 6, 8, 12, 16, 12 y 1 filas. Cada ruta respondió 401 sin sesión y 403 con rol cliente. Se probaron los diez CSV. [Filtros](../guide.md#9-reportes-r1r10) · [Cotejo de interfaz de la tarea 38](../CAMBIOS_REVISION.md#tarea-38--reportes-r1r10) |
| PY | Suite completa con advertencias tratadas como errores, 272 pruebas aprobadas. [Pruebas](../backend/tests) |
| UI | Edge con cuentas semilla, 18 pantallas a 1440 y 390 px, 36 capturas y cero errores JavaScript. La tarea 40 verificó reemplazo de avatar y recarga, y la tarea 38 verificó filtros y datos de cada reporte. |
| DO | Reconstrucción con docker compose down -v y docker compose up --build -d, siete scripts aplicados en orden, API con status ok y volumen final restaurado a la semilla. [Compose](../docker-compose.yml) · [Inicializador](../tools/inicializar_bd.sh) |

## Matriz de requisitos

| N.º · Sección PDF | Requisito verificable | Estado | Evidencia | Corrección o plan |
|---|---|---|---|---|
| 01 · §1 y 3 | Motor Microsoft SQL Server | CUMPLE | DO y M, SQL Server 2022 | — |
| 02 · §1 y 9 | GUI conectada a SQL Server | CUMPLE | UI y PY, FastAPI y ODBC | — |
| 03 · §3 | Lecturas de negocio mediante procedimientos | CUMPLE | P y R, backend/app/repositories | — |
| 04 · §3 | Escrituras de negocio mediante procedimientos | CUMPLE | PY y T01/T04 | — |
| 05 · §3 y 6 | Entradas parametrizadas sin concatenación SQL | CUMPLE | backend/app/database/session.py, marcadores ODBC | — |
| 06 · §3 | Persistencia de pagos simulados | CUMPLE | T04 y S, payment | — |
| 07 · §3 | Persistencia de envíos simulados | CUMPLE | T04 y S, shipping | — |
| 08 · §3 y 11 | Control de versiones Git | CUMPLE | git log y commits por tarea | — |
| 09 · §3 y 13 | Participación demostrable de todos los integrantes | NO VERIFICABLE | Historial Git disponible. Falta nómina y demostración individual | Cotejar con nómina oficial |
| 10 · p. 1 y 3 | Equipo de uno a cuatro integrantes | NO VERIFICABLE | No consta nómina oficial | Confirmar en la entrega |
| 11 · §4.1 | Modelo de cliente, acceso y rol | CUMPLE | M, users y users.role | — |
| 12 · §4.1 | Modelo de direcciones | CUMPLE | M, address y FK | — |
| 13 · §4.1 | Modelo de marcas, categorías, productos e imágenes | CUMPLE | M, catálogo y product_images | — |
| 14 · §4.1 | Entidades de existencias y movimiento | CUMPLE | M, stock y audit_inventory | — |
| 15 · §4.1 | Carrito y detalle persistentes | CUMPLE | M, shopping_cart y shopping_cart_details | — |
| 16 · §4.1 | Pedido, detalle y estados con historial | CUMPLE | M, order, order_details y order_status_history | — |
| 17 · §4.1 | Métodos de pago, pagos y envíos | CUMPLE | M, payment.method con CHECK y tabla shipping | — |
| 18 · §4.1 | Promociones y reseñas | CUMPLE | M, promotions y reviews | — |
| 19 · §4.2 | ER legible con PK, FK, cardinalidad y opcionalidad | CUMPLE | PDF de diseño, secciones 2–4, derivadas de M | Se agregó el ER y la matriz de 42 relaciones |
| 20 · §4.2 | Documentar 1FN, 2FN, 3FN y desnormalizaciones | CUMPLE | PDF de diseño, hechos históricos y dependencias | Se documentaron las copias históricas |
| 21 · §4.2 | Tipos SQL apropiados | CUMPLE | M y diccionario, dinero entero, DATE y DATETIME2 | — |
| 22 · §4.2 | Claves primarias | CUMPLE | M, 31 PK en 31 tablas | — |
| 23 · §4.2 | Restricciones de relaciones | CUMPLE | M, 42 FK | — |
| 24 · §4.2 | Restricciones de unicidad | CUMPLE | M, 22 UNIQUE, avatar activo único y T14 | — |
| 25 · §4.2 | Restricciones de dominio | CUMPLE | M, 48 CHECK, existencias, puntuación, estados e importes | — |
| 26 · §4.2 | Columnas obligatorias | CUMPLE | M, sys.columns, por ejemplo GTIN y referencia del pago | — |
| 27 · §4.2 | Valores predeterminados | CUMPLE | M, 72 DEFAULT | — |
| 28 · §4.2 | Baja lógica en entidades con historial | CUMPLE | DDL y T09, dirección y catálogos con estado | — |
| 29 · §4.2 | Protección frente a eliminación física de referencias | CUMPLE | FK y T09, código 50028 | — |
| 30 · §4.2 | Cuatro índices no agrupados justificados | CUMPLE | I y PDF de diseño, sección 5 | — |
| 31 · §4.2 | Evidencia de utilidad de los índices | CUMPLE | I, cuatro pares de planes y lecturas | Se ejecutaron y documentaron las comparaciones |
| 32 · §5.1 | CRUD con búsqueda, filtros y estado de marcas | CUMPLE | UI, PY, sp_marcas_* | — |
| 33 · §5.1 | CRUD con búsqueda, filtros y estado de categorías | CUMPLE | UI, PY, sp_categorias_* | — |
| 34 · §5.1 | CRUD con búsqueda, filtros y estado de productos | CUMPLE | UI, PY, sp_productos_* | — |
| 35 · §5.1 | CRUD con búsqueda, filtros y estado de clientes | CUMPLE | UI Clientes, alta por registro, actualización y baja con sp_clientes_* | — |
| 36 · §5.1 | SKU único | PARCIAL | products.gtin tiene UNIQUE y cumple la función de identificador en catálogo | Confirmar si GTIN equivale a SKU o si se requiere código independiente |
| 37 · §5.1 | Datos completos de producto, stock, mínimo e imagen | CUMPLE | UI Productos, DDL y S | — |
| 38 · §5.1 | Separación de permisos de cliente y administrador | CUMPLE | PY y R 401/403/200 | — |
| 39 · §5.1 | Perfil y direcciones propios | CUMPLE | UI Mi perfil, PY y prueba de avatares de tarea 40 | — |
| 40 · §5.1 | Guardar contraseñas como hash | CUMPLE | 22 de 22 valores con forma bcrypt, más PY de login y cambio de contraseña | — |
| 41 · §5.2 | Mostrar destacados, ofertas y categorías | CUMPLE | UI Catálogo, PY y rutas productos/destacados y productos/ofertas | — |
| 42 · §5.2 | Búsqueda por palabra y filtros de marca, categoría y precio | CUMPLE | PY test_catalogo_ronda2.py y UI Catálogo | — |
| 43 · §5.2 | Detalle con disponibilidad, especificaciones, calificación y reseñas | CUMPLE | PY test_detalle_revision.py y UI Detalle | — |
| 44 · §5.2 | Persistir altas, cambios de cantidad y bajas del carrito | CUMPLE | T02, PY y UI Carrito | — |
| 45 · §5.2 | Calcular subtotal en SQL Server | CUMPLE | T02 y sp_carrito_obtener | — |
| 46 · §5.2 | Validar período de promociones | CUMPLE | CHECK ck_promotions_valid_dates y PY | — |
| 47 · §5.2 | Validar importe no negativo y regla de combinación | CUMPLE | CHECK de descuentos y T02, máximo de producto y campaña | — |
| 48 · §5.2 | Tarifa fija o por zona | PARCIAL | Regla posterior del 8 % sobre subtotal bruto, con zonas para cobertura. S concilia los 32 pedidos | Conservar la regla posterior y confirmar equivalencia académica |
| 49 · §5.2 | Incluir envío en el total | CUMPLE | T02/T04 y S | — |
| 50 · §5.3 | Checkout con dirección, pago simulado, envío y resumen | CUMPLE | UI Checkout, T04 y PY | — |
| 51 · §5.3 | Confirmación indivisible con encabezado y detalle | CUMPLE | T04 y T12, sp_pedidos_confirmar | — |
| 52 · §5.3 | Precio y descuento congelados al confirmar | CUMPLE | T04/T13 y PY test_confirmar_pedido_camino_feliz | — |
| 53 · §5.3 | Descuento de stock y movimientos en compra | CUMPLE | T04 y PY | — |
| 54 · §5.3 | Rollback sin pedido parcial si falta stock | CUMPLE | T06/T12, código 50001 sin cambios | — |
| 55 · §5.3 | Estados mínimos y transiciones válidas | CUMPLE | M, order_status_transitions, T07 y PY | — |
| 56 · §5.3 | Fecha y hora por transición | CUMPLE | T07 e historial de pedidos | — |
| 57 · §5.3 | Cancelar antes de enviar y reintegrar una sola vez | CUMPLE | T05, segundo intento 50005 | — |
| 58 · §5.3 | Historial del cliente conserva precio original | CUMPLE | UI Mis pedidos, T13 y PY | — |
| 59 · §5.4 | Entradas, salidas y ajustes con tipo, cantidad, fecha, usuario y motivo | CUMPLE | PY Inventario, sp_inventario_registrar_movimiento | — |
| 60 · §5.4 | Impedir existencia negativa | CUMPLE | CHECK y T06/T12/C | — |
| 61 · §5.4 | Consulta y alerta visible de bajo stock | CUMPLE | UI badge de inventario, PY y R6 | — |
| 62 · §5.4 | Reseña con puntuación 1 a 5 y comentario | CUMPLE | M, T10 y PY Reseñas | — |
| 63 · §5.4 | Evitar duplicados y exigir compra para reseñar | CUMPLE | UNIQUE cliente/producto, T10 y PY reseña duplicada | — |
| 64 · §5.4 | Auditar valores anterior/nuevo, fecha y actor por trigger | CUMPLE | T07/T13 y 05_triggers.sql | — |
| 65 · §5.4 y 10 | Procesar actualizaciones multifila en auditoría | CUMPLE | T13, dos precios modificados y dos entradas esperadas | Se agregó T13 |
| 66 · §6 | CRUD con parámetros tipados y validación de entrada | CUMPLE | M, 03_procedimientos.sql y PY 422/409 | — |
| 67 · §6 | Procedimientos para catálogo y mantenimiento de carrito | CUMPLE | T02 y PY | — |
| 68 · §6 | Procedimientos de compra, estado y cancelación | CUMPLE | T04/T05/T07 y PY | — |
| 69 · §6 | Procedimientos de inventario, reseñas y reportes | CUMPLE | PY y R | — |
| 70 · §6 | Dos procedimientos con OUTPUT o retorno explícito de ID | CUMPLE | T01/T04, usuario_id y pedido_id | — |
| 71 · §6 | Dos procedimientos con transacción y error explícitos, incluido checkout | CUMPLE | sys.sql_modules, checkout/cancelación y T04–T06/T12 | — |
| 72 · §6 | Al menos dos triggers justificados | CUMPLE | M, cuatro triggers y T07/T09/T13 | — |
| 73 · §6 | Al menos tres vistas reutilizables | CUMPLE | M, siete vistas y PDF de diseño | — |
| 74 · §6 | Separar identidad de API de la administrativa | CUMPLE | P, login ludikard_app y membresía db_owner igual a 0 | — |
| 75 · §6 | Denegar operaciones directas sobre tablas | CUMPLE | P, DENY de esquema y cuatro pruebas de privilegios | — |
| 76 · §6 | Restringir EXECUTE a los procedimientos autorizados | CUMPLE | P, 122 concesiones únicamente a objetos P | Se retiró la concesión directa a fn_envio_costo |
| 77 · §6 y 14 | Encapsular función reutilizable de envío en SQL | CUMPLE | M, función escalar, consumo interno y PY Envíos | — |
| 78 · §7 R1 | Top 5 por monto con pedidos y productos distintos | CUMPLE | R y UI, top de cinco | — |
| 79 · §7 R2 | Total por cliente y categoría | CUMPLE | R y UI, 74 pares únicos | — |
| 80 · §7 R3 | Meses sin ventas por marca incluidos | CUMPLE | R y UI, doce meses y filas de venta cero | — |
| 81 · §7 R4 | Ventas, pedidos, ticket y gráfico mensual | CUMPLE | R y UI, 12 filas y gráfico verificado en tarea 38 | — |
| 82 · §7 R5 | Dos rankings, con categoría y marca | CUMPLE | R y UI, tres filas por ranking al filtrar y top 10 por defecto | — |
| 83 · §7 R6 | Bajo mínimo, faltantes y reposición | CUMPLE | R y UI, diferencia entre mínimo y existencia | — |
| 84 · §7 R7 | Separar ingresos, costo y utilidad bruta | CUMPLE | R y UI, comprobación de la diferencia en las filas | — |
| 85 · §7 R8 | Clientes sin compras y NOT EXISTS | CUMPLE | R y UI, total_pedidos 0 | — |
| 86 · §7 R9 | Variación mensual absoluta y porcentual con LAG | CUMPLE | R y UI, diferencias entre meses | — |
| 87 · §7 R10 | Resumen por fecha, estado, cliente, líneas y total | CUMPLE | R y UI, filtro de cliente y estado probado | — |
| 88 · §7 y 14 | Excluir pedidos cancelados de ventas | CUMPLE | 06_reportes.sql y R. R10 es listado parametrizado de estados | — |
| 89 · §7 | Usar el monto histórico del detalle en ventas | CUMPLE | 06_reportes.sql, SUM de order_details.amount_total | — |
| 90 · §7 p. 4 | Consulta con HAVING | CUMPLE | R1, HAVING SUM y ejecución R | — |
| 91 · §7 p. 4 | Subconsulta o EXISTS | CUMPLE | R8, NOT EXISTS y ejecución R | — |
| 92 · §7 p. 4 | Función de ventana | CUMPLE | R5 ROW_NUMBER y R9 LAG, ejecución R | — |
| 93 · §7 p. 4 | Varias tablas con agrupación | CUMPLE | R1/R2, ejecución R | — |
| 94 · §7 p. 4 | Estructura de reporte matricial | CUMPLE | R2 entrega el total por par y vw_matriz_cliente_categoria usa PIVOT | — |
| 95 · §7 p. 4 | Dos reportes exportables a CSV o Excel | CUMPLE | R, diez CSV con filtros | — |
| 96 · §7 p. 4 | PDF o impresión de pedido | CUMPLE | PY test_pdf_pedido y botón de comprobante | — |
| 97 · §8 | Diez marcas semilla | CUMPLE | S, 10 | — |
| 98 · §8 | Diez categorías semilla | CUMPLE | S, 10 | — |
| 99 · §8 | 50 productos completos con existencias | CUMPLE | S, 50 imágenes, 50 productos y T11 | — |
| 100 · §8 | 20 clientes como mínimo | CUMPLE | S, 21 clientes | — |
| 101 · §8 | Dos pedidos por al menos 15 clientes | CUMPLE | S, 32 pedidos de 16 clientes con dos cada uno | — |
| 102 · §8 | De uno a ocho productos por pedido | CUMPLE | S, mínimo 1 y máximo 8 | — |
| 103 · §8 | Pedidos en varios meses del año | CUMPLE | S, nueve meses de 2026 | — |
| 104 · §8 | Cinco promociones con una vigente y una vencida | CUMPLE | S, una vigente y cuatro vencidas al verificar | — |
| 105 · §8 | Veinte reseñas distribuidas | CUMPLE | S, 20 | — |
| 106 · §8 | Treinta movimientos conciliables | CUMPLE | S, 206 y conciliación de semilla | — |
| 107 · §8 | Semilla ficticia para demostración | CUMPLE | 02_datos.sql, cuentas semilla y pagos simulados | — |
| 108 · §8 y 14 | Conciliación entre pedidos, pagos, envíos e inventario | CUMPLE | S, cero inconsistencias y comprobación de existencias | — |
| 109 · §9 | Pantallas mínimas de cliente | CUMPLE | UI, 7 pantallas | — |
| 110 · §9 | Pantallas mínimas de administración | CUMPLE | UI, 11 pantallas | — |
| 111 · §9 | Validaciones visibles comprensibles | CUMPLE | PY 422/409 y UI, extensión inválida de avatar | — |
| 112 · §9 | Validación crítica repetida en SQL Server | CUMPLE | M y T, restricciones y errores ejecutados | — |
| 113 · §10 | Pruebas reproducibles con datos, acción, esperado y resultado | CUMPLE | T/C y guía de pruebas | — |
| 114 · §10 | Compra exitosa y descuento de stock | CUMPLE | T04 y PY | — |
| 115 · §10 | Compra fallida por falta de stock | CUMPLE | T06, error 50001 con saldo intacto | — |
| 116 · §10 | Compra de dos líneas con una sin stock | CUMPLE | T12, sin cambios de stock, pagos, pedidos ni movimientos | Se agregó T12 |
| 117 · §10 | Cancelación con reintegro no duplicado | CUMPLE | T05, éxito inicial y rechazo 50005 | — |
| 118 · §10 | Transición de estado inválida | CUMPLE | T07 y PY test_cambiar_estado_transicion_invalida | — |
| 119 · §10 | Cambio de precio sin alterar líneas históricas | CUMPLE | T13 compara valores persistidos | Se agregó T13 |
| 120 · §10 | Inserción duplicada rechazada por SQL Server | CUMPLE | T14 observa directamente 2601/2627 | Se agregó T14 |
| 121 · §10 | Cotejo SQL contra resultados de interfaz | CUMPLE | R y UI, diez reportes en la tarea 38 y cotejo HTTP/SQL repetido | — |
| 122 · §10 y 14 | Compra concurrente sin sobreventa | CUMPLE | C, un pedido, un error 50001 y saldo no negativo | — |
| 123 · §11 | PDF con portada, ER, reglas, diccionario, normalización e índices | CUMPLE | PDF de diseño, secciones 1–5 | Se agregó el PDF y se comprobó su render |
| 124 · §11 y 14 | Siete SQL con nombres exactos, ejecutables en orden | CUMPLE | DO, database/sql y tools/inicializar_bd.sh | — |
| 125 · §11 | Código fuente y configuración de ejemplo sin secretos reales | CUMPLE | .env.example, Docker y credenciales parametrizadas | — |
| 126 · §11 | Instrucciones de instalación, ejecución, demo y pruebas | CUMPLE | README y guide.md | Se agregaron enlaces directos |
| 127 · §13 | Explicación técnica individual en la defensa | NO VERIFICABLE | Evaluación académica presencial | Preparar demostración con los comandos de la guía |
| 128 · p. 1 y 13 | Fecha y cita oficial de defensa | NO VERIFICABLE | El propio PDF pide confirmar año y convocatoria | Confirmar con el docente |

## Para decidir por el usuario

- **36 · SKU.** El GTIN obligatorio y único identifica el producto. Recomiendo confirmar con el evaluador si satisface el SKU. Si exige un código interno distinto, conviene definir su generación y presentación antes de cambiar el contrato.
- **48 · Tarifa de envío.** El PDF menciona una tarifa fija o por zonas. La instrucción posterior establece el 8 % sobre el subtotal bruto. Recomiendo mantenerla y presentar la conciliación de los 32 pedidos.
- **09, 10, 127 y 128 · Equipo y defensa.** La nómina, la contribución individual y la convocatoria se confirman con el docente. El historial Git y la guía acompañan la demostración técnica.
