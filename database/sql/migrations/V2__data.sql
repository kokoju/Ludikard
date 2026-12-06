/* =====================================================================
   Ludikard · V2 · Datos de prueba (sección 8 de la especificación)
   ---------------------------------------------------------------------
   Volumen mínimo exigido por la especificación:
     · 10 marcas
     · 10 categorías
     · 50 productos completos y con existencia inicial
     · 20 clientes
     · 30 o más pedidos (2 para cada uno de al menos 15 clientes),
       con 1 a 8 líneas por pedido y repartidos en varios meses
     · 5 promociones con al menos una vigente y otra vencida
     · 20 reseñas
     · 30 movimientos de inventario que permitan conciliar las existencias

   Diseño del script
   -----------------
   · Reproducible y re-ejecutable: borra los datos de las tablas
     administradas y los vuelve a insertar en el mismo orden, de modo que
     los IDENTIFIER siempre quedan con los mismos valores.
   · Determinista: no usa RAND ni GETDATE para decidir datos; las
     fechas se calculan con offsets fijos sobre una fecha base.
   · CONCILIADO POR CONSTRUCCIÓN: cada cambio de existencia va acompañado
     de su movimiento en audit_inventory, y el bloque final comprueba que
     la suma de los movimientos coincide exactamente con el stock
     registrado de cada producto.

   Contraseñas: se almacena solo el hash bcrypt. El hash semilla
   corresponde a la contraseña de demostración "Ludikard2026!" y se
   puede regenerar con:  bcrypt.hashpw(b'Ludikard2026!', bcrypt.gensalt())
   ===================================================================== */

SET NOCOUNT ON;
GO

/* ---------------------------------------------------------------------
   0. Limpieza (orden inverso de dependencias)
   --------------------------------------------------------------------- */

DELETE FROM dbo.preventa_suscripcion;
DELETE FROM dbo.audit_inventory;
DELETE FROM dbo.audit_log;
DELETE FROM dbo.order_status_history;
DELETE FROM dbo.payment;
DELETE FROM dbo.shipping;
DELETE FROM dbo.order_details;
DELETE FROM dbo.[order];
DELETE FROM dbo.shopping_cart_details;
DELETE FROM dbo.shopping_cart;
DELETE FROM dbo.reviews;
DELETE FROM dbo.stock;
DELETE FROM dbo.warehouses;
DELETE FROM dbo.product_images;
DELETE FROM dbo.product_categories;
DELETE FROM dbo.files;
DELETE FROM dbo.filetypes;
DELETE FROM dbo.products;
DELETE FROM dbo.brands;
DELETE FROM dbo.promotions;
DELETE FROM dbo.categories;
DELETE FROM dbo.coupons;
DELETE FROM dbo.address;
DELETE FROM dbo.avatars;
DELETE FROM dbo.users;
DELETE FROM dbo.shipping_zones;
GO

/* Reinicia los IDENTITY para que los ids sean siempre los mismos.
   Se usa RESEED 1 (y no 0) porque la semilla referencia los registros por
   su ordinal (producto 1..50, pedido 1..32, usuario 1..21, marca 1..10,
   categoría 1..10): con RESEED 0 los id empezarían en 0 y quedarían
   desalineados con esos ordinales. */
DBCC CHECKIDENT('dbo.preventa_suscripcion', RESEED, 1) WITH NO_INFOMSGS;
DBCC CHECKIDENT('dbo.audit_inventory', RESEED, 1) WITH NO_INFOMSGS;
DBCC CHECKIDENT('dbo.audit_log', RESEED, 1) WITH NO_INFOMSGS;
DBCC CHECKIDENT('dbo.order_status_history', RESEED, 1) WITH NO_INFOMSGS;
DBCC CHECKIDENT('dbo.payment', RESEED, 1) WITH NO_INFOMSGS;
DBCC CHECKIDENT('dbo.shipping', RESEED, 1) WITH NO_INFOMSGS;
DBCC CHECKIDENT('dbo.order_details', RESEED, 1) WITH NO_INFOMSGS;
DBCC CHECKIDENT('dbo.[order]', RESEED, 1) WITH NO_INFOMSGS;
DBCC CHECKIDENT('dbo.shopping_cart_details', RESEED, 1) WITH NO_INFOMSGS;
DBCC CHECKIDENT('dbo.shopping_cart', RESEED, 1) WITH NO_INFOMSGS;
DBCC CHECKIDENT('dbo.reviews', RESEED, 1) WITH NO_INFOMSGS;
DBCC CHECKIDENT('dbo.stock', RESEED, 1) WITH NO_INFOMSGS;
DBCC CHECKIDENT('dbo.warehouses', RESEED, 1) WITH NO_INFOMSGS;
DBCC CHECKIDENT('dbo.product_images', RESEED, 1) WITH NO_INFOMSGS;
DBCC CHECKIDENT('dbo.product_categories', RESEED, 1) WITH NO_INFOMSGS;
DBCC CHECKIDENT('dbo.files', RESEED, 1) WITH NO_INFOMSGS;
DBCC CHECKIDENT('dbo.filetypes', RESEED, 1) WITH NO_INFOMSGS;
DBCC CHECKIDENT('dbo.products', RESEED, 1) WITH NO_INFOMSGS;
DBCC CHECKIDENT('dbo.brands', RESEED, 1) WITH NO_INFOMSGS;
DBCC CHECKIDENT('dbo.categories', RESEED, 1) WITH NO_INFOMSGS;
DBCC CHECKIDENT('dbo.coupons', RESEED, 1) WITH NO_INFOMSGS;
DBCC CHECKIDENT('dbo.promotions', RESEED, 1) WITH NO_INFOMSGS;
DBCC CHECKIDENT('dbo.address', RESEED, 1) WITH NO_INFOMSGS;
DBCC CHECKIDENT('dbo.avatars', RESEED, 1) WITH NO_INFOMSGS;
DBCC CHECKIDENT('dbo.users', RESEED, 1) WITH NO_INFOMSGS;
DBCC CHECKIDENT('dbo.shipping_zones', RESEED, 1) WITH NO_INFOMSGS;
GO

/* ---------------------------------------------------------------------
   1. Tipos de archivo
   --------------------------------------------------------------------- */

INSERT INTO dbo.filetypes (extension, description)
VALUES ('.jpg', 'Imagen JPEG de producto'),
       ('.png', 'Imagen PNG de producto'),
       ('.webp', 'Imagen WebP de producto');
GO

/* ---------------------------------------------------------------------
   2. Marcas (10) y categorías (10)
   --------------------------------------------------------------------- */

INSERT INTO dbo.brands (name, slug, web_url, logo_url, description, is_active)
VALUES ('Devir',             'devir',              'https://www.devir.com',                'https://cdn.ludikard.cr/logos/devir.png',       'Editorial de juegos de mesa y cartas.', 1),
       ('Hasbro',            'hasbro',             'https://www.hasbro.com',               'https://cdn.ludikard.cr/logos/hasbro.png',      'Juegos de mesa y figuras coleccionables.', 1),
       ('Mattel',            'mattel',             'https://www.mattel.com',               'https://cdn.ludikard.cr/logos/mattel.png',      'Juegos de mesa para toda la familia.', 1),
       ('Z-Man Games',       'z-man-games',        'https://www.zmangames.com',            'https://cdn.ludikard.cr/logos/zman.png',        'Juegos cooperativos y de estrategia.', 1),
       ('Asmodee',           'asmodee',            'https://www.asmodee.com',              'https://cdn.ludikard.cr/logos/asmodee.png',     'Distribuidor de juegos de mesa y cartas.', 1),
       ('Catan',             'catan',              'https://www.catan.com',                'https://cdn.ludikard.cr/logos/catan.png',       'Juegos de intercambios y construccion.', 1),
       ('Repos Production',  'repos-production',   'https://www.reposproduction.com',      'https://cdn.ludikard.cr/logos/repos.png',       'Editorial de juegos eurogame.', 1),
       ('Ravensburger',      'ravensburger',       'https://www.ravensburger-gruppe.com',  'https://cdn.ludikard.cr/logos/ravensburger.png', 'Puzzles y juegos para la familia.', 1),
       ('Blue Orange Games', 'blue-orange-games',  'https://www.blueorangegames.com',      'https://cdn.ludikard.cr/logos/blueorange.png',  'Juegos de cartas y party.', 1),
       ('Czech Games Edition','czech-games-edition','https://www.czechgamesedition.com',   'https://cdn.ludikard.cr/logos/czechgames.png',  'Juegos de estrategia y eurogame.', 0);
GO

INSERT INTO dbo.categories (name, is_active)
VALUES ('Estrategia', 1), ('Cooperativo', 1), ('Party', 1), ('Cartas', 1),
       ('Familiar', 1), ('Puzzles', 1), ('Rol', 1), ('Accesorios', 1),
       ('Preventa', 1), ('Coleccionables', 1);
GO

/* ---------------------------------------------------------------------
   3. Bodegas y zonas de envío
   --------------------------------------------------------------------- */

INSERT INTO dbo.warehouses (name, location, is_active)
VALUES ('Bodega Central', 'San José, Costa Rica', 1),
       ('Bodega Norte',   'Heredia, Costa Rica', 1);

INSERT INTO dbo.shipping_zones (name, province, city, cost, is_active)
VALUES ('Zona Metropolitana', 'San José', 'San José',     1500, 1),
       ('Zona Metropolitana', 'San José', 'Escazú',       1800, 1),
       ('Zona Metropolitana', 'San José', 'Desamparados', 1800, 1),
       ('Alajuela',           'Alajuela', NULL,           2200, 1),
       ('Heredia',            'Heredia',  NULL,           2000, 1),
       ('Cartago',            'Cartago',  NULL,           2500, 1),
       ('Puntarenas',         'Puntarenas', NULL,         3500, 1),
       ('Nacional',           NULL,       NULL,           4500, 1);
GO

/* ---------------------------------------------------------------------
   4. Usuarios: 1 administrador + 20 clientes
   Hash bcrypt de "Ludikard2026!" (60 caracteres, dentro de VARCHAR(100)).
   El cliente id = 7 queda inactivo para poder probar la baja lógica.
   --------------------------------------------------------------------- */

DECLARE @hash_admin VARCHAR(100) = '$2b$10$q7DdbooKmxJ9MLYILsmS/uGMCxEXFRequ/tfaI4rwrQIbtL8n413e';
DECLARE @hash_demo  VARCHAR(100) = '$2b$10$q7DdbooKmxJ9MLYILsmS/uGMCxEXFRequ/tfaI4rwrQIbtL8n413e';

INSERT INTO dbo.users (username, first_name, last_name, email, phone_number, password_hash, role, joined_at, is_active)
VALUES ('admin', 'Administrador', 'Ludikard', 'admin@ludikard.cr', '+50622000000', @hash_admin, 'admin', '2024-01-15 08:00:00', 1);

INSERT INTO dbo.users (username, first_name, last_name, email, phone_number, password_hash, role, joined_at, is_active)
SELECT
    'cliente' + RIGHT('00' + CAST(n AS VARCHAR(10)), 2),
    CASE n % 5 WHEN 0 THEN 'Ana' WHEN 1 THEN 'Luis' WHEN 2 THEN 'María' WHEN 3 THEN 'Carlos' ELSE 'Sofía' END,
    CASE n % 4 WHEN 0 THEN 'Ramírez' WHEN 1 THEN 'Sánchez' WHEN 2 THEN 'Vargas' ELSE 'Rojas' END,
    'cliente' + RIGHT('00' + CAST(n AS VARCHAR(10)), 2) + '@correo.cr',
    '+506' + RIGHT('0000000' + CAST(50000000 + n * 137 AS VARCHAR(10)), 8),
    @hash_demo,
    'client',
    DATEADD(MONTH, -12 + (n % 6), CAST('2024-02-10 09:30:00' AS DATETIME2)),
    CASE WHEN n = 7 THEN 0 ELSE 1 END
FROM (VALUES (1),(2),(3),(4),(5),(6),(7),(8),(9),(10),
             (11),(12),(13),(14),(15),(16),(17),(18),(19),(20)) AS v(n);
GO

/* ---------------------------------------------------------------------
   5. Direcciones de los clientes (para el checkout)
   --------------------------------------------------------------------- */

INSERT INTO dbo.address (user_id, province, city, zip_code, line_1, line_2, latitude, longitude, is_active)
SELECT
    u.id,
    CASE (u.id % 4) WHEN 0 THEN 'San José' WHEN 1 THEN 'Alajuela' WHEN 2 THEN 'Heredia' ELSE 'Cartago' END,
    CASE (u.id % 4) WHEN 0 THEN 'San José' WHEN 1 THEN 'Alajuela' WHEN 2 THEN 'Heredia' ELSE 'Cartago' END,
    '10' + RIGHT('000' + CAST(100 + u.id AS VARCHAR(10)), 3),
    'Calle ' + CAST(10 + (u.id % 40) AS VARCHAR(10)) + ' con Avenida Central',
    CASE WHEN u.id % 3 = 0 THEN 'Casa ' + CAST(100 + u.id AS VARCHAR(10)) ELSE NULL END,
    CASE (u.id % 4) WHEN 0 THEN 9.933300 WHEN 1 THEN 10.000600 WHEN 2 THEN 9.998500 ELSE 9.864400 END,
    CASE (u.id % 4) WHEN 0 THEN -84.080000 WHEN 1 THEN -84.216600 WHEN 2 THEN -84.116800 ELSE -83.911500 END,
    1
FROM dbo.users u
WHERE u.role = 'client';
GO

/* ---------------------------------------------------------------------
   6. Productos (50)
   48 productos ya lanzados + 2 en preventa (estado_lanzamiento).
   El catálogo se define en una tabla temporal (#tmp_productos) que
   sobrevive a los separadores GO dentro de la misma sesión.
   --------------------------------------------------------------------- */

CREATE TABLE #tmp_productos
(
    nombre     VARCHAR(100) NOT NULL PRIMARY KEY,
    precio     INT          NOT NULL,
    costo      INT          NOT NULL,
    descuento  NUMERIC(3,2) NOT NULL,
    marca      INT          NOT NULL,
    categoria  INT          NOT NULL,
    categoria2 INT          NULL,
    destacada  BIT          NOT NULL,
    preorder   BIT          NOT NULL,
    estado     VARCHAR(20)  NOT NULL,
);

INSERT INTO #tmp_productos (nombre, precio, costo, descuento, marca, categoria, categoria2, destacada, preorder, estado)
VALUES
 ('Catan: El juego',                35000, 21000, 0.00,  6, 1, 8,  1, 0, 'lanzado'),
 ('Cascadia',                      28000, 17000, 0.00,  7, 1, NULL,1, 0, 'lanzado'),
 ('Terraforming Mars',             42000, 25500, 0.00,  7, 1, NULL,1, 0, 'lanzado'),
 ('Azul',                          25000, 15000, 0.00,  6, 1, 8,  0, 0, 'lanzado'),
 ('Pandemic',                      30000, 18000, 0.10,  7, 2, NULL,1, 0, 'lanzado'),
 ('Pandemic Legacy',               31000, 18600, 0.00,  7, 2, NULL,0, 0, 'lanzado'),
 ('The Crew',                      27000, 16000, 0.00,  7, 2, NULL,1, 0, 'lanzado'),
 ('Wingspan',                      38000, 22800, 0.00,  4, 1, NULL,1, 0, 'lanzado'),
 ('Dorfromantik',                  26000, 15600, 0.00,  4, 5, NULL,1, 0, 'lanzado'),
 ('Carcassonne',                   29000, 17400, 0.00,  5, 2, NULL,0, 0, 'lanzado'),
 ('Dobble',                         9500,  5700, 0.00,  5, 3, NULL,1, 0, 'lanzado'),
 ('Exploding Kittens',             15000,  9000, 0.00,  1, 3, 4,  1, 0, 'lanzado'),
 ('Monopoly',                      22000, 13200, 0.00,  3, 5, NULL,1, 0, 'lanzado'),
 ('Scrabble',                      13000,  7800, 0.00,  3, 4, NULL,0, 0, 'lanzado'),
 ('UNO',                           11000,  6600, 0.00,  3, 4, NULL,1, 0, 'lanzado'),
 ('Codigo Secreto',                32000, 19200, 0.00,  2, 4, 3,  0, 0, 'lanzado'),
 ('Jenga',                         14000,  8400, 0.00,  2, 5, 8,  1, 0, 'lanzado'),
 ('Twister',                        9000,  5400, 0.00,  2, 3, NULL,0, 0, 'lanzado'),
 ('Risk',                          26000, 15600, 0.00,  2, 1, NULL,0, 0, 'lanzado'),
 ('Sushi Go Party!',               17000, 10200, 0.00,  9, 3, 4,  0, 0, 'lanzado'),
 ('Sushi Go!',                     12000,  7200, 0.00,  9, 4, NULL,1, 0, 'lanzado'),
 ('Virus',                          16000,  9600, 0.00,  9, 3, 4,  1, 0, 'lanzado'),
 ('Virus 2',                        14000,  8400, 0.10,  9, 3, 4,  0, 0, 'lanzado'),
 ('Ticket to Ride',                24000, 14400, 0.00,  9, 4, NULL,0, 0, 'lanzado'),
 ('Gloomhaven',                    52000, 31200, 0.00,  4, 7, NULL,1, 0, 'lanzado'),
 ('Skull',                          10000, 6000, 0.00,  4, 7, NULL,0, 0, 'lanzado'),
 ('Munchkin',                      13000,  7800, 0.00,  1, 4, NULL,0, 0, 'lanzado'),
 ('Munchkin: Zombies del Hambre',  15000,  9000, 0.00,  1, 4, NULL,0, 0, 'lanzado'),
 ('Dixit',                         20000, 12000, 0.00,  9, 4, NULL,0, 0, 'lanzado'),
 ('7 Wonders Duel',                23000, 13800, 0.00,  4, 2, 4,  0, 0, 'lanzado'),
 ('7 Wonders',                     28000, 16800, 0.00,  4, 1, NULL,1, 0, 'lanzado'),
 ('Everdell',                      31000, 18600, 0.00,  4, 5, NULL,1, 0, 'lanzado'),
 ('Gingerbread House',             30000, 18000, 0.00,  4, 5, NULL,0, 0, 'lanzado'),
 ('Calico',                        18000, 10800, 0.00,  4, 5, NULL,0, 0, 'lanzado'),
 ('Forbidden Island',              26000, 15600, 0.00,  7, 2, NULL,0, 0, 'lanzado'),
 ('Sleeping Gods',                 25000, 15000, 0.00,  7, 2, NULL,0, 0, 'lanzado'),
 ('Great Western Trail',           30000, 18000, 0.00,  4, 1, NULL,0, 0, 'lanzado'),
 ('Harmonies',                     34000, 20400, 0.00,  4, 2, NULL,1, 0, 'lanzado'),
 ('Sky Team',                      19000, 11400, 0.00,  4, 2, NULL,0, 0, 'lanzado'),
 ('Dune Fight for Arrakis',        29000, 17400, 0.00,  4, 2, NULL,0, 0, 'lanzado'),
 ('Puzzle 1000 Piezas: Montañas',  12000,  6600, 0.00,  8, 6, NULL,1, 0, 'lanzado'),
 ('Puzzle 500 Piezas: Selva',       7000,  3500, 0.30,  8, 6, NULL,0, 0, 'lanzado'),
 ('Simon',                          10000,  5000, 0.00,  1, 8, NULL,0, 0, 'lanzado'),
 ('Polilla tramposa',              8000,  3800, 0.00,  1, 8, NULL,0, 0, 'lanzado'),
 ('Jumanji',                        15000, 8000, 0.00, 10, 10,NULL,1, 0, 'lanzado'),
 ('Root',                           24000, 14000, 0.00,  5, 1, 9,  1, 1, 'preventas'),
 ('Mazo de cartas',  3000, 800, 0.00,  6, 1, 9,  1, 1, 'preventas');
GO

--- Crearemos una tabla de productos temporales como expansiones para no violar la constraint de las expansiones (que deben tener un juego base válido)
CREATE TABLE #tmp_expansiones
(
    nombre     VARCHAR(100) NOT NULL PRIMARY KEY,
    precio     INT          NOT NULL,
    costo      INT          NOT NULL,
    descuento  NUMERIC(3,2) NOT NULL,
    marca      INT          NOT NULL,
    categoria  INT          NOT NULL,
    categoria2 INT          NULL,
    destacada  BIT          NOT NULL,
    preorder   BIT          NOT NULL,
    estado     VARCHAR(20)  NOT NULL,
    nombre_juego_base VARCHAR(100) NOT NULL
);

INSERT INTO #tmp_expansiones (nombre, precio, costo, descuento, marca, categoria, categoria2, destacada, preorder, estado, nombre_juego_base)
VALUES
 ('Catan: Piratas y exploradores',     34000, 20400, 0.00,  6, 1, 8,  1, 0, 'lanzado', 'Catan: El juego'),
 ('Catan: Ciudades y Colonias',   32000, 19200, 0.05,  6, 1, 8,  1, 0, 'lanzado', 'Catan: El juego'),
 ('Dixit Odyssey',                 27000, 16200, 0.00,  9, 4, NULL,1, 0, 'lanzado', 'Dixit');

--- Inserción de juegos base 
INSERT INTO dbo.products (gtin, name, price, cost, discount, description, brand, is_active, is_expansion, is_preorder, release_date, created_at, updated_at, is_featured, estado_lanzamiento)
SELECT
    'LUD' + RIGHT('0000000' + CAST(ROW_NUMBER() OVER (ORDER BY t.marca, t.nombre) AS VARCHAR(10)), 7),
    t.nombre,
    t.precio,
    t.costo,
    t.descuento,
    'Producto de la tienda Ludikard: ' + t.nombre + '.',
    b.id,
    1,
    0,
    t.preorder,
    CASE WHEN t.preorder = 1 THEN CAST('2026-11-15' AS DATETIME2) ELSE CAST('2025-06-01' AS DATETIME2) END,
    CAST('2025-01-10 10:00:00' AS DATETIME2),
    CAST('2025-01-10 10:00:00' AS DATETIME2),
    t.destacada,
    t.estado
FROM #tmp_productos t
JOIN dbo.brands b ON b.id = t.marca;
GO

--- Inserción de expansiones (ya con el juego base válido)
DECLARE @max_gtin BIGINT = (
    SELECT COALESCE(MAX(TRY_CAST(SUBSTRING(gtin, 4, 10) AS BIGINT)), 0)
    FROM dbo.products
    WHERE gtin LIKE 'LUD%'
);

INSERT INTO dbo.products (
    gtin, name, price, cost, discount, description,
    brand, base_game_id, is_active, is_expansion, is_preorder,
    release_date, created_at, updated_at, is_featured, estado_lanzamiento
)
SELECT
    'LUD' + RIGHT('0000000' + CAST(@max_gtin + ROW_NUMBER() OVER (ORDER BY e.nombre) AS VARCHAR(10)), 7),
    e.nombre,
    e.precio,
    e.costo,
    e.descuento,
    'Expansión de la tienda Ludikard: ' + e.nombre + '.',
    b.id,
    base.id,
    1,
    1,
    e.preorder,
    CASE WHEN e.preorder = 1 THEN CAST('2026-11-15' AS DATETIME2) ELSE CAST('2025-06-01' AS DATETIME2) END,
    CAST('2025-01-10 10:00:00' AS DATETIME2),
    CAST('2025-01-10 10:00:00' AS DATETIME2),
    e.destacada,
    e.estado
FROM #tmp_expansiones e
JOIN dbo.brands b ON b.id = e.marca
JOIN dbo.products base ON base.name = e.nombre_juego_base;
GO

INSERT INTO dbo.product_categories (product_id, category_id)
SELECT p.id, t.categoria
FROM dbo.products p
JOIN #tmp_productos t ON t.nombre = p.name;

INSERT INTO dbo.product_categories (product_id, category_id)
SELECT p.id, t.categoria2
FROM dbo.products p
JOIN #tmp_productos t ON t.nombre = p.name
WHERE t.categoria2 IS NOT NULL;
GO

INSERT INTO dbo.product_categories (product_id, category_id)
SELECT p.id, e.categoria
FROM dbo.products p
JOIN #tmp_expansiones e ON e.nombre = p.name;
GO

INSERT INTO dbo.product_categories (product_id, category_id)
SELECT p.id, e.categoria2
FROM dbo.products p
JOIN #tmp_expansiones e ON e.nombre = p.name
WHERE e.categoria2 IS NOT NULL;
GO

/* ---------------------------------------------------------------------
   7. Imágenes de producto (una por producto, sobre files/filetypes)
   --------------------------------------------------------------------- */

INSERT INTO dbo.files (file_name, file_url, file_size, file_type_id, uploaded_at)
VALUES
    ('catanJuego.jpg', 'https://devirinvestments.s3.eu-west-1.amazonaws.com/img/catalog/product/8436017220100-1200-face3d.jpg', 0, 1, CAST('2025-01-10 10:05:00' AS DATETIME2)),
    ('catanPiratas.jpg', 'https://devirinvestments.s3.eu-west-1.amazonaws.com/img/catalog/product/8436017220209-1200-face3d.jpg', 0, 1, CAST('2025-01-10 10:05:00' AS DATETIME2)),
    ('catanCiudades.jpg', 'https://devirinvestments.s3.eu-west-1.amazonaws.com/img/catalog/product/8436017220124-1200-face3d.jpg', 0, 1, CAST('2025-01-10 10:05:00' AS DATETIME2)),
    ('cascadia.jpg', 'https://cdn.pacifiko.com/image/cache/catalog/p/YzE5NjYyYj-1000x1000.jpg', 0, 1, CAST('2025-01-10 10:05:00' AS DATETIME2)),
    ('terraformingMars.jpg', 'https://m.media-amazon.com/images/I/91x5bb0PyaL.jpg', 0, 1, CAST('2025-01-10 10:05:00' AS DATETIME2)),
    ('azul.jpg', 'https://store.asmodee.com/cdn/shop/products/NM6010-1.jpg?v=1690217148', 0, 1, CAST('2025-01-10 10:05:00' AS DATETIME2)),
    ('pandemic.jpg', 'https://m.media-amazon.com/images/I/61UK0jvyq0L._AC_UF894,1000_QL80_.jpg', 0, 1, CAST('2025-01-10 10:05:00' AS DATETIME2)),
    ('pandemicLegacy.jpg', 'https://m.media-amazon.com/images/I/91pULhz5QyL._AC_SL1500_.jpg', 0, 1, CAST('2025-01-10 10:05:00' AS DATETIME2)),
    ('theCrew.jpg', 'https://thamesandkosmos.com/cdn/shop/products/TheCrew_3DBox.jpg?v=1667421243&width=1200', 0, 1, CAST('2025-01-10 10:05:00' AS DATETIME2)),
    ('wingspan.jpg', 'https://northwestnatureshop.com/wp-content/uploads/2021/02/Wingspan-1.jpg', 0, 1, CAST('2025-01-10 10:05:00' AS DATETIME2)),
    ('dorfromantik.jpg', 'https://www.redballoontoystore.com/cdn/shop/files/Dorfromantik-The-Board-Game-Games-Funko.jpg?v=1747307628', 0, 1, CAST('2025-01-10 10:05:00' AS DATETIME2)),
    ('carcassonne.jpg', 'https://m.media-amazon.com/images/X/dawp/M/idawpxtR6Lecj2v._FMjpg_.jpg', 0, 1, CAST('2025-01-10 10:05:00' AS DATETIME2)),
    ('dobble.jpg', 'https://m.media-amazon.com/images/I/81SIAkM6E8L._AC_SL1500_.jpg', 0, 1, CAST('2025-01-10 10:05:00' AS DATETIME2)),
    ('explodingKittensPartyPack.jpg', 'https://m.media-amazon.com/images/X/dawp/M/edawph3DOJDTRCL._FMjpg_.jpg', 0, 1, CAST('2025-01-10 10:05:00' AS DATETIME2)),
    ('monopoly.jpg', 'https://m.media-amazon.com/images/I/81cSIk5U1TL._AC_SL1500_.jpg', 0, 1, CAST('2025-01-10 10:05:00' AS DATETIME2)),
    ('scrabble.jpg', 'https://m.media-amazon.com/images/I/518NWGoY3eL._AC_.jpg', 0, 1, CAST('2025-01-10 10:05:00' AS DATETIME2)),
    ('uno.jpg', 'https://m.media-amazon.com/images/X/dawp/M/YdawpxqriQfvlSn._FMjpg_.jpg', 0, 1, CAST('2025-01-10 10:05:00' AS DATETIME2)),
    ('codigoSecreto.jpg', 'https://media.nidux.net/pull/1200/1200/10251/16036-product-6675e1621c6cf-dv3354-1.jpg', 0, 1, CAST('2025-01-10 10:05:00' AS DATETIME2)),
    ('jenga.jpg', 'https://m.media-amazon.com/images/I/81yiXHwgQWL._AC_SL1500_.jpg', 0, 1, CAST('2025-01-10 10:05:00' AS DATETIME2)),
    ('twister.jpg', 'https://m.media-amazon.com/images/I/71bGdaSM6yL._AC_SL1500_.jpg', 0, 1, CAST('2025-01-10 10:05:00' AS DATETIME2)),
    ('risk.jpg', 'https://m.media-amazon.com/images/I/61LKyGafwhL._SY800_.jpg', 0, 1, CAST('2025-01-10 10:05:00' AS DATETIME2)),
    ('sushiGoParty.jpg', 'https://m.media-amazon.com/images/I/71wEPRYdpdL._AC_SL1500_.jpg', 0, 1, CAST('2025-01-10 10:05:00' AS DATETIME2)),
    ('sushiGo.jpg', 'https://m.media-amazon.com/images/I/71D+ImvcqSL._AC_SL1500_.jpg', 0, 1, CAST('2025-01-10 10:05:00' AS DATETIME2)),
    ('virus.jpg', 'https://cf.geekdo-images.com/7Xx4ipXV4lf0Q9mWwitf2w__original/img/reScLMXXNowNt1koQwV5IhYRUc0=/0x0/filters:format(jpeg)/pic6008974.jpg', 0, 1, CAST('2025-01-10 10:05:00' AS DATETIME2)),
    ('virus2.jpg', 'https://cf.geekdo-images.com/4EiAemAumbUpbnfZpd_YWw__imagepage/img/atjy35kVqiZ-9PvujCNjy2ld6K0=/fit-in/900x600/filters:no_upscale():strip_icc()/pic7281385.jpg', 0, 1, CAST('2025-01-10 10:05:00' AS DATETIME2)),
    ('ticketToRide.jpg', 'https://gamerstable.ca/cdn/shop/files/DW7201N_1-Z_370x.jpg?v=1767985695', 0, 1, CAST('2025-01-10 10:05:00' AS DATETIME2)),
    ('gloomhaven.jpg', 'https://cephalofair.com/cdn/shop/files/Gloomhaven_GRY_2048.jpg?v=1780958549&width=2048', 0, 1, CAST('2025-01-10 10:05:00' AS DATETIME2)),
    ('skull.jpg', 'https://m.media-amazon.com/images/X/dawp/M/QdawpRKaBsRQvAJ._FMjpg_UC500,500_.jpg', 0, 1, CAST('2025-01-10 10:05:00' AS DATETIME2)),
    ('munchkin.jpg', 'https://m.media-amazon.com/images/X/dawp/M/tdawpBh2JgWHPfr._FMjpg_.jpg', 0, 1, CAST('2025-01-10 10:05:00' AS DATETIME2)),
    ('munchkinZombies.jpg', 'https://munchkin.game/site-munchkin/assets/files/1143/munchkin-zombies-2ptbox.jpg', 0, 1, CAST('2025-01-10 10:05:00' AS DATETIME2)),
    ('dixit.jpg', 'https://m.media-amazon.com/images/I/81PnoP5z2PL._AC_SL1500_.jpg', 0, 1, CAST('2025-01-10 10:05:00' AS DATETIME2)),
    ('dixitOdyssey.jpg', 'https://m.media-amazon.com/images/I/61uyYiBm0TL._AC_SL1007_.jpg', 0, 1, CAST('2025-01-10 10:05:00' AS DATETIME2)),
    ('7wondersDuel.jpg', 'https://m.media-amazon.com/images/I/81YwMWy3ttS._AC_SL1500_.jpg', 0, 1, CAST('2025-01-10 10:05:00' AS DATETIME2)),
    ('7wonders.jpg', 'https://m.media-amazon.com/images/I/81DF9OaRQiL._AC_SL1500_.jpg', 0, 1, CAST('2025-01-10 10:05:00' AS DATETIME2)),
    ('everdell.jpg', 'https://m.media-amazon.com/images/I/71trYqXnSGL._AC_SL1098_.jpg', 0, 1, CAST('2025-01-10 10:05:00' AS DATETIME2)),
    ('gingerbreadHouse.jpg', 'https://m.media-amazon.com/images/X/dawp/M/JdawphG3jP9eJDX._FMjpg_.jpg', 0, 1, CAST('2025-01-10 10:05:00' AS DATETIME2)),
    ('calico.jpg', 'https://m.media-amazon.com/images/I/81Zzr5HzwHL._AC_SL1500_.jpg', 0, 1, CAST('2025-01-10 10:05:00' AS DATETIME2)),
    ('forbiddenIsland.jpg', 'https://m.media-amazon.com/images/I/71pGcv2wdkL._AC_SL1498_.jpg', 0, 1, CAST('2025-01-10 10:05:00' AS DATETIME2)),
    ('sleepingGods.jpg', 'https://m.media-amazon.com/images/I/71SSMpiGxJL._AC_SL1500_.jpg', 0, 1, CAST('2025-01-10 10:05:00' AS DATETIME2)),
    ('greatWesternTrail.jpg', 'https://m.media-amazon.com/images/I/81Ht5oSaVJL._AC_SL1500_.jpg', 0, 1, CAST('2025-01-10 10:05:00' AS DATETIME2)),
    ('harmonies.jpg', 'https://m.media-amazon.com/images/I/81HaLmsD5kL._AC_SL1500_.jpg', 0, 1, CAST('2025-01-10 10:05:00' AS DATETIME2)),
    ('skyTeam.jpg', 'https://m.media-amazon.com/images/I/71Kp7sgYcjL._AC_SL1500_.jpg', 0, 1, CAST('2025-01-10 10:05:00' AS DATETIME2)),
    ('duneFightForArrakis.jpg', 'https://www.thegamesteward.com/cdn/shop/files/dune-war-for-arrakis-core-game-retail-edition-retail-board-game-cmon-1260211681_400x.jpg?v=1790632989', 0, 1, CAST('2025-01-10 10:05:00' AS DATETIME2)),
    ('puzzleMontanas.jpg', 'https://m.media-amazon.com/images/I/8127CO0kn0L._AC_SL1500_.jpg', 0, 1, CAST('2025-01-10 10:05:00' AS DATETIME2)),
    ('puzzleSelva.jpg', 'https://m.media-amazon.com/images/I/81LXtk4rtvL._AC_SL1500_.jpg', 0, 1, CAST('2025-01-10 10:05:00' AS DATETIME2)),
    ('simon.jpg', 'https://m.media-amazon.com/images/I/61OnA6pSo6L._AC_SL1001_.jpg', 0, 1, CAST('2025-01-10 10:05:00' AS DATETIME2)),
    ('polillaTramposa.jpg', 'https://m.media-amazon.com/images/I/71meMWbA3HL._AC_SL1500_.jpg', 0, 1, CAST('2025-01-10 10:05:00' AS DATETIME2)),
    ('jumanji.jpg', 'https://m.media-amazon.com/images/I/91u9dVHGM+L._AC_SL1500_.jpg', 0, 1, CAST('2025-01-10 10:05:00' AS DATETIME2)),
    ('root.jpg', 'https://m.media-amazon.com/images/X/dawp/M/OdawpRBPcpebUo2._FMjpg_.jpg', 0, 1, CAST('2025-01-10 10:05:00' AS DATETIME2)),
    ('mazoCartas.jpg', 'https://media.nidux.net/pull/1200/1200/10251/15082-12433.jpg', 0, 1, CAST('2025-01-10 10:05:00' AS DATETIME2));
GO

/* La tabla `files` contiene las 50 imágenes reales, pero sus nombres internos
   no siguen exactamente el nombre del producto. Este mapa es la relación
   explícita entre cada archivo y su producto; evita depender de URLs former
   CDN que ya no existen y garantiza que cada producto tenga una imagen. */
CREATE TABLE #tmp_imagenes (
    producto_nombre VARCHAR(100) NOT NULL PRIMARY KEY,
    file_name       VARCHAR(255) NOT NULL
);
GO

INSERT INTO #tmp_imagenes (producto_nombre, file_name)
VALUES
    ('Catan: El juego',                    'catanJuego.jpg'),
    ('Catan: Piratas y exploradores',      'catanPiratas.jpg'),
    ('Catan: Ciudades y Colonias',        'catanCiudades.jpg'),
    ('Cascadia',                          'cascadia.jpg'),
    ('Terraforming Mars',                 'terraformingMars.jpg'),
    ('Azul',                              'azul.jpg'),
    ('Pandemic',                          'pandemic.jpg'),
    ('Pandemic Legacy',                   'pandemicLegacy.jpg'),
    ('The Crew',                          'theCrew.jpg'),
    ('Wingspan',                          'wingspan.jpg'),
    ('Dorfromantik',                      'dorfromantik.jpg'),
    ('Carcassonne',                       'carcassonne.jpg'),
    ('Dobble',                            'dobble.jpg'),
    ('Exploding Kittens',                 'explodingKittensPartyPack.jpg'),
    ('Monopoly',                          'monopoly.jpg'),
    ('Scrabble',                          'scrabble.jpg'),
    ('UNO',                               'uno.jpg'),
    ('Codigo Secreto',                    'codigoSecreto.jpg'),
    ('Jenga',                             'jenga.jpg'),
    ('Twister',                           'twister.jpg'),
    ('Risk',                              'risk.jpg'),
    ('Sushi Go Party!',                   'sushiGoParty.jpg'),
    ('Sushi Go!',                         'sushiGo.jpg'),
    ('Virus',                             'virus.jpg'),
    ('Virus 2',                           'virus2.jpg'),
    ('Ticket to Ride',                    'ticketToRide.jpg'),
    ('Gloomhaven',                        'gloomhaven.jpg'),
    ('Skull',                             'skull.jpg'),
    ('Munchkin',                          'munchkin.jpg'),
    ('Munchkin: Zombies del Hambre',      'munchkinZombies.jpg'),
    ('Dixit',                             'dixit.jpg'),
    ('7 Wonders Duel',                    '7wondersDuel.jpg'),
    ('7 Wonders',                         '7wonders.jpg'),
    ('Everdell',                          'everdell.jpg'),
    ('Gingerbread House',                 'gingerbreadHouse.jpg'),
    ('Calico',                            'calico.jpg'),
    ('Forbidden Island',                  'forbiddenIsland.jpg'),
    ('Sleeping Gods',                     'sleepingGods.jpg'),
    ('Great Western Trail',               'greatWesternTrail.jpg'),
    ('Harmonies',                         'harmonies.jpg'),
    ('Sky Team',                          'skyTeam.jpg'),
    ('Dune Fight for Arrakis',            'duneFightForArrakis.jpg'),
    ('Puzzle 1000 Piezas: Montañas',      'puzzleMontanas.jpg'),
    ('Puzzle 500 Piezas: Selva',          'puzzleSelva.jpg'),
    ('Simon',                             'simon.jpg'),
    ('Polilla tramposa',                  'polillaTramposa.jpg'),
    ('Jumanji',                           'jumanji.jpg'),
    ('Root',                              'root.jpg'),
    ('Mazo de cartas',                    'mazoCartas.jpg'),
    ('Dixit Odyssey',                     'dixitOdyssey.jpg');
GO

INSERT INTO dbo.product_images (product_id, image_id, number_image)
SELECT p.id, f.id, 1
FROM #tmp_imagenes i
JOIN dbo.products p ON p.name = i.producto_nombre
JOIN dbo.files f ON f.file_name = i.file_name;
GO

/* ---------------------------------------------------------------------
   7.1 Verificación de imágenes de producto (debe devolver 0 filas).
   --------------------------------------------------------------------- */
SELECT p.id, p.name
FROM dbo.products p
WHERE NOT EXISTS (
    SELECT 1
    FROM dbo.product_images pi
    JOIN dbo.files f ON f.id = pi.image_id
    WHERE pi.product_id = p.id AND pi.number_image = 1
);
GO

/* ---------------------------------------------------------------------
   8. Existencias iniciales (50 productos en la bodega central)
   · Existencia inicial: 30 + (id * 7) % 41  (entre 30 y 70 unidades).
   · min_stock = 10 por defecto; para los productos cuyo id % 6 = 0 el
     mínimo se fija por encima de la existencia inicial, de modo que
     quedan por debajo del mínimo y R6 "inventario crítico" tiene
     resultados desde el primer día.
   --------------------------------------------------------------------- */

-- Todo el stock vive en la bodega de venta: la bodega activa de menor id
-- (la misma regla que aplica `sp_pedidos_confirmar`).
INSERT INTO dbo.stock (warehouse_id, product_id, quantity, min_stock)
SELECT
    (SELECT MIN(w.id) FROM dbo.warehouses w WHERE w.is_active = 1),
    p.id,
    30 + (p.id * 7) % 41,
    CASE WHEN p.id % 6 = 0 THEN 30 + (p.id * 7) % 41 + 5 ELSE 10 END
FROM dbo.products p;
GO

/* ---------------------------------------------------------------------
   9. Cupones y promociones (5 promociones: vigente, vencidas y futura)
   --------------------------------------------------------------------- */

INSERT INTO dbo.coupons (code, discount, valid_until, created_at, updated_at, is_active)
VALUES ('BIENVENIDA10', 0.10, CAST('2027-12-31' AS DATETIME2), CAST('2025-01-01' AS DATETIME2), CAST('2025-01-01' AS DATETIME2), 1),
       ('VERANO15',     0.15, CAST('2026-06-30' AS DATETIME2), CAST('2026-01-01' AS DATETIME2), CAST('2026-01-01' AS DATETIME2), 1),
       ('EXPIRADO25',   0.25, CAST('2025-12-31' AS DATETIME2), CAST('2025-01-01' AS DATETIME2), CAST('2025-01-01' AS DATETIME2), 0);

INSERT INTO dbo.promotions (category_id, name, description, discount, start_date, end_date, created_at, updated_at, is_active)
SELECT c.id, p.nombre, p.descripcion, p.descuento,
       CAST(p.inicio AS DATETIME2), CAST(p.fin AS DATETIME2),
       CAST('2025-01-01' AS DATETIME2), CAST('2025-01-01' AS DATETIME2), p.activa
FROM (VALUES
    (1, 'Temporada de Estrategia',  '15% de descuento en juegos de estrategia.',   0.15, '2026-01-01', '2026-06-30', 1),
    (3, 'Party Night',              '20% de descuento en juegos para fiestas.',      0.20, '2025-01-01', '2025-06-30', 1),
    (4, 'Mundo de Cartas',          '10% de descuento en la categoría de cartas.',   0.10, '2025-01-01', '2027-12-31', 1),
    (6, 'Puzzles de Fin de Semana', '25% de descuento en puzzles.',                  0.25, '2026-07-01', '2026-09-30', 1),
    (7, 'Aventura de Rol',          '12% de descuento en juegos de rol.',            0.12, '2025-09-01', '2026-02-28', 1)
) AS p(categoria, nombre, descripcion, descuento, inicio, fin, activa)
JOIN dbo.categories c ON c.name = (
    CASE p.categoria WHEN 1 THEN 'Estrategia' WHEN 3 THEN 'Party' WHEN 4 THEN 'Cartas'
                     WHEN 6 THEN 'Puzzles' ELSE 'Rol' END);
GO

/* ---------------------------------------------------------------------
   10. Pedidos (32), líneas, pagos, envíos e historial de estados
   · 16 clientes (ids 2..17) con 2 pedidos cada uno = 32 pedidos.
     Mínimo exigido: 30 pedidos para al menos 15 clientes.
   · Los clientes 18, 19, 20 y 21 se quedan SIN compras para que R8
     "clientes sin compras" tenga resultados.
   · Cada pedido tiene entre 1 y 8 líneas.
   · Las fechas se reparten entre abril y diciembre de 2026.
   --------------------------------------------------------------------- */

-- 32 pedidos semanales: 2026-04-28 .. 2026-12-01 (cubre los últimos meses
-- y deja datos recientes para los reportes de periodo).
DECLARE @fecha_base DATE = CAST('2026-04-28' AS DATE);

-- 10.1 Cabeceras de pedido (los id quedan 1..32 por el RESEED previo).
INSERT INTO dbo.[order] (user_id, status, total_price, discount, created_at, updated_at, subtotal, discount_amount, shipping_cost)
SELECT
    2 + ((n - 1) % 16),
    CASE (n % 10)
        WHEN 0 THEN 'cancelled'
        WHEN 1 THEN 'completed'
        WHEN 2 THEN 'delivered'
        WHEN 3 THEN 'shipped'
        WHEN 4 THEN 'processing'
        WHEN 5 THEN 'confirmed'
        ELSE 'pending'
    END,
    0,                                  -- total_price se recalcula al final
    0.00,
    DATEADD(DAY, (n - 1) * 7, @fecha_base),
    DATEADD(DAY, (n - 1) * 7, @fecha_base),
    0, 0, 0
FROM (VALUES (1),(2),(3),(4),(5),(6),(7),(8),(9),(10),
             (11),(12),(13),(14),(15),(16),(17),(18),(19),(20),
             (21),(22),(23),(24),(25),(26),(27),(28),(29),(30),(31),(32)) AS v(n);
GO

-- 10.2 Detalle del pedido: 1 a 8 líneas por pedido.
CREATE TABLE #tmp_lineas (orden INT NOT NULL, linea INT NOT NULL, producto_id BIGINT NOT NULL, cantidad INT NOT NULL, PRIMARY KEY (orden, linea));

INSERT INTO #tmp_lineas (orden, linea, producto_id, cantidad)
SELECT
    o.orden,
    l.linea,
    1 + ((o.orden * 3 + l.linea * 7) % 50),
    1 + ((o.orden + l.linea) % 3)
FROM (VALUES (1),(2),(3),(4),(5),(6),(7),(8),(9),(10),
             (11),(12),(13),(14),(15),(16),(17),(18),(19),(20),
             (21),(22),(23),(24),(25),(26),(27),(28),(29),(30),(31),(32)) AS o(orden)
CROSS JOIN (VALUES (1),(2),(3),(4),(5),(6),(7),(8)) AS l(linea)
WHERE l.linea <= 1 + ((o.orden - 1) % 8);   -- entre 1 y 8 líneas por pedido
GO

-- 10.3 Detalle con precio, descuento y costo HISTÓRICOS congelados.
--      Regla de combinación: por línea se aplica el MAYOR entre el
--      descuento propio del producto y el de la promoción vigente de su
--      categoría en la fecha del pedido (no se acumulan entre sí).
INSERT INTO dbo.order_details (order_id, product_id, name, quantity, price, discount, unit_cost, discount_amount, amount_total)
SELECT
    o.id,
    l.producto_id,
    p.name,
    l.cantidad,
    p.price,
    dto.descuento,
    p.cost,
    0,
    0
FROM #tmp_lineas l
JOIN dbo.[order] o ON o.id = l.orden
JOIN dbo.products p ON p.id = l.producto_id
CROSS APPLY (
    SELECT CAST(
               CASE WHEN ISNULL(MAX(CASE WHEN prom.discount IS NULL THEN 0 ELSE prom.discount END), 0) > p.discount
                    THEN ISNULL(MAX(CASE WHEN prom.discount IS NULL THEN 0 ELSE prom.discount END), 0)
                    ELSE p.discount
               END AS NUMERIC(3,2)) AS descuento
    FROM dbo.product_categories pc
    LEFT JOIN dbo.promotions prom
           ON prom.category_id = pc.category_id
          AND prom.is_active = 1
          AND prom.start_date <= o.created_at
          AND prom.end_date   >= o.created_at
    WHERE pc.product_id = p.id
) dto;
GO

-- 10.4 Descuentos e importes netos por línea, en colones enteros.
--      amount_total = bruto de la línea - descuento aplicado.
UPDATE od
SET discount_amount = CAST(ROUND(od.price * od.quantity * od.discount, 0) AS BIGINT),
    amount_total    = CAST(od.price * od.quantity AS BIGINT)
                     - CAST(ROUND(od.price * od.quantity * od.discount, 0) AS BIGINT)
FROM dbo.order_details od;
GO

-- 10.5 Costo de envío por zona y totales del pedido.
--      subtotal = bruto; total = subtotal - descuento + envío.
--      (los precios ya incluyen IVA).
UPDATE o
SET subtotal      = ISNULL(agg.bruto, 0),
    discount_amount = ISNULL(agg.descuento, 0),
    shipping_cost = ISNULL(z.cost, 4500),
    total_price   = ISNULL(agg.bruto, 0) - ISNULL(agg.descuento, 0) + ISNULL(z.cost, 4500),
    discount      = CASE WHEN ISNULL(agg.bruto, 0) = 0 THEN 0.00
                         ELSE CAST(ROUND(ISNULL(agg.descuento, 0) * 1.0 / agg.bruto, 2) AS NUMERIC(3,2)) END
FROM dbo.[order] o
CROSS APPLY (
    SELECT SUM(od.price * od.quantity) AS bruto, SUM(od.discount_amount) AS descuento
    FROM dbo.order_details od
    WHERE od.order_id = o.id
) agg
OUTER APPLY (
    SELECT TOP 1 sz.cost
    FROM dbo.address a
    JOIN dbo.shipping_zones sz
         ON sz.is_active = 1
        AND (sz.province = a.province OR sz.province IS NULL)
        AND (sz.city     = a.city     OR sz.city     IS NULL)
    WHERE a.user_id = o.user_id AND a.is_active = 1
    ORDER BY CASE WHEN sz.province = a.province AND sz.city = a.city THEN 0
                  WHEN sz.province = a.province THEN 1 ELSE 2 END,
             sz.cost
) z;
GO

-- 10.6 Pagos simulados: uno por pedido, importe = total del pedido.
INSERT INTO dbo.payment (order_id, user_id, method, amount, reference, status, created_at, updated_at)
SELECT
    o.id,
    o.user_id,
    CASE (o.id % 4) WHEN 0 THEN 'credit_card' WHEN 1 THEN 'paypal'
                     WHEN 2 THEN 'bank_transfer' ELSE 'cash_on_delivery' END,
    o.total_price,
    'PAGO-LUD-' + RIGHT('000000' + CAST(o.id AS VARCHAR(10)), 6),
    CASE WHEN o.status = 'cancelled' THEN 'refunded' ELSE 'approved' END,
    o.created_at,
    o.created_at
FROM dbo.[order] o
WHERE o.total_price > 0;
GO

-- 10.7 Envíos: copia congelada de la dirección y costo de envío.
INSERT INTO dbo.shipping (order_id, address_id, province, city, zip_code, line_1, line_2, latitude, longitude, status, created_at, updated_at, shipping_cost)
SELECT
    o.id,
    a.id,
    a.province, a.city, a.zip_code, a.line_1, a.line_2, a.latitude, a.longitude,
    CASE o.status WHEN 'pending' THEN 'pending' WHEN 'confirmed' THEN 'preparing'
                  WHEN 'processing' THEN 'preparing' WHEN 'shipped' THEN 'shipped'
                  WHEN 'delivered' THEN 'delivered' WHEN 'completed' THEN 'delivered'
                  WHEN 'cancelled' THEN 'returned' ELSE 'pending' END,
    o.created_at,
    o.updated_at,
    o.shipping_cost
FROM dbo.[order] o
CROSS APPLY (
    SELECT TOP 1 ad.*
    FROM dbo.address ad
    WHERE ad.user_id = o.user_id AND ad.is_active = 1
    ORDER BY ad.id
) a;
GO

-- 10.8 Historial de estados: se registra cada cambio con fecha y usuario.
INSERT INTO dbo.order_status_history (order_id, status, date, changed_by)
SELECT o.id, 'pending', o.created_at, NULL
FROM dbo.[order] o;

INSERT INTO dbo.order_status_history (order_id, status, date, changed_by)
SELECT o.id, 'confirmed', DATEADD(HOUR, 2, o.created_at), 1
FROM dbo.[order] o
WHERE o.status IN ('confirmed', 'processing', 'shipped', 'delivered', 'completed', 'refunded');

INSERT INTO dbo.order_status_history (order_id, status, date, changed_by)
SELECT o.id, 'processing', DATEADD(HOUR, 6, o.created_at), 1
FROM dbo.[order] o
WHERE o.status IN ('processing', 'shipped', 'delivered', 'completed', 'refunded');

INSERT INTO dbo.order_status_history (order_id, status, date, changed_by)
SELECT o.id, 'shipped', DATEADD(DAY, 1, o.created_at), 1
FROM dbo.[order] o
WHERE o.status IN ('shipped', 'delivered', 'completed', 'refunded');

INSERT INTO dbo.order_status_history (order_id, status, date, changed_by)
SELECT o.id, 'delivered', DATEADD(DAY, 3, o.created_at), 1
FROM dbo.[order] o
WHERE o.status IN ('delivered', 'completed', 'refunded');

INSERT INTO dbo.order_status_history (order_id, status, date, changed_by)
SELECT o.id, 'cancelled', DATEADD(HOUR, 4, o.created_at), 1
FROM dbo.[order] o
WHERE o.status = 'cancelled';
GO

/* ---------------------------------------------------------------------
   11. Movimientos de inventario y conciliación de existencias
   ---------------------------------------------------------------------
   Se construye un libro de eventos por producto y luego se calcula el
   saldo acumulado con funciones de ventana. Cada evento genera un
   movimiento en audit_inventory con old_quantity / new_quantity
   coherentes, de modo que:

       saldo final = existencia inicial
                   - unidades vendidas
                   + unidades devueltas (pedidos cancelados)

   que es exactamente lo que queda registrado en dbo.stock.
   --------------------------------------------------------------------- */

CREATE TABLE #tmp_eventos
(
    evento_id    INT IDENTITY(1,1) PRIMARY KEY,
    product_id   BIGINT NOT NULL,
    warehouse_id BIGINT NOT NULL,
    accion       VARCHAR(255) NOT NULL,
    motivo       VARCHAR(255) NOT NULL,
    delta        INT NOT NULL,
    order_id     BIGINT NULL,
    created_at   DATETIME2 NOT NULL,
    nota         VARCHAR(255) NULL
);
GO

-- 11.1 Carga inicial.
INSERT INTO #tmp_eventos (product_id, warehouse_id, accion, motivo, delta, order_id, created_at, nota)
SELECT
    s.product_id,
    s.warehouse_id,
    'add',
    'restock',
    s.quantity,
    NULL,
    CAST('2025-01-15 08:00:00' AS DATETIME2),
    'Carga inicial de inventario'
FROM dbo.stock s;
GO

-- 11.2 Ventas: un movimiento por línea de pedido.
INSERT INTO #tmp_eventos (product_id, warehouse_id, accion, motivo, delta, order_id, created_at, nota)
SELECT
    od.product_id,
    1,
    'remove',
    'sale',
    -od.quantity,
    o.id,
    o.created_at,
    'Venta de la linea ' + CAST(od.id AS VARCHAR(10)) + ' del pedido ' + CAST(o.id AS VARCHAR(10))
FROM dbo.order_details od
JOIN dbo.[order] o ON o.id = od.order_id;
GO

-- 11.3 Devoluciones por pedidos cancelados: el stock vuelve a existir.
INSERT INTO #tmp_eventos (product_id, warehouse_id, accion, motivo, delta, order_id, created_at, nota)
SELECT
    od.product_id,
    1,
    'add',
    'return',
    od.quantity,
    o.id,
    DATEADD(HOUR, 4, o.created_at),
    'Devolucion por cancelacion del pedido ' + CAST(o.id AS VARCHAR(10))
FROM dbo.order_details od
JOIN dbo.[order] o ON o.id = od.order_id
WHERE o.status = 'cancelled';
GO

-- 11.4 Saldo acumulado por producto (old_quantity / new_quantity).
SELECT
    e.evento_id,
    e.product_id,
    e.warehouse_id,
    e.accion,
    e.motivo,
    e.delta,
    e.order_id,
    e.created_at,
    e.nota,
    ISNULL(SUM(e.delta) OVER (
        PARTITION BY e.product_id
        ORDER BY e.created_at, e.evento_id
        ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING), 0) AS saldo_anterior,
    SUM(e.delta) OVER (
        PARTITION BY e.product_id
        ORDER BY e.created_at, e.evento_id
        ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) AS saldo_actual
INTO #tmp_saldos
FROM #tmp_eventos e;
GO

INSERT INTO dbo.audit_inventory (warehouse_id, product_id, action, reason, old_quantity, new_quantity, changed_by, created_at, order_id, quantity, nota)
SELECT
    s.warehouse_id,
    s.product_id,
    s.accion,
    s.motivo,
    s.saldo_anterior,
    s.saldo_actual,
    1,
    s.created_at,
    s.order_id,
    ABS(s.delta),
    s.nota
FROM #tmp_saldos s;
GO

-- 11.5 Existencias finales: stock inicial menos lo vendido más lo devuelto.
UPDATE st
SET st.quantity = ISNULL(mov.saldo, 0)
FROM dbo.stock st
OUTER APPLY (
    SELECT SUM(s.delta) AS saldo
    FROM #tmp_saldos s
    WHERE s.product_id = st.product_id
) mov;
GO

/* ---------------------------------------------------------------------
   12. Reseñas (20)
   Solo reseñan clientes que realmente compraron el producto y nunca se
   repite la combinación (cliente, producto), como exige la sección 5.4.
   El CTE se declara ANTES del INSERT (sintaxis de T-SQL).
   --------------------------------------------------------------------- */

WITH comprados AS (
    SELECT o.user_id, od.product_id, MIN(o.created_at) AS primera_compra
    FROM dbo.order_details od
    JOIN dbo.[order] o ON o.id = od.order_id
    WHERE o.status <> 'cancelled'
    GROUP BY o.user_id, od.product_id
),
ordenados AS (
    SELECT user_id, product_id, primera_compra,
           ROW_NUMBER() OVER (ORDER BY ((user_id * 7 + product_id * 13) % 997), user_id, product_id) AS rn
    FROM comprados
)
INSERT INTO dbo.reviews (product_id, user_id, score, content, created_at, updated_at, is_active)
SELECT
    o2.product_id,
    o2.user_id,
    1 + (o2.rn % 5),
    'Reseña de verificación ' + CAST(o2.rn AS VARCHAR(10)) + ': experiencia muy buena con el producto.',
    DATEADD(DAY, 2 + (o2.rn % 15), o2.primera_compra),
    DATEADD(DAY, 2 + (o2.rn % 15), o2.primera_compra),
    1
FROM ordenados o2
WHERE o2.rn <= 20;
GO

/* ---------------------------------------------------------------------
   13. Lista de preventas (datos semilla)
   Los dos productos con estado_lanzamiento = 'preventas' aceptan
   suscripciones. Se registran los tres estados posibles.
   --------------------------------------------------------------------- */

INSERT INTO dbo.preventa_suscripcion (user_id, product_id, canal_preferido, correo, telefono, estado, fecha_registro, fecha_notificacion)
SELECT
    u.id,
    p.id,
    CASE (u.id % 3) WHEN 0 THEN 'correo' WHEN 1 THEN 'telefono' ELSE 'ambos' END,
    u.email,
    u.phone_number,
    CASE (u.id % 5) WHEN 0 THEN 'notificado' WHEN 1 THEN 'cancelado' ELSE 'pendiente' END,
    DATEADD(DAY, (u.id % 30), CAST('2026-10-01' AS DATE)),
    CASE WHEN (u.id % 5) = 0 THEN DATEADD(DAY, (u.id % 30) + 2, CAST('2026-10-01' AS DATE)) ELSE NULL END
FROM dbo.users u
CROSS JOIN (SELECT id FROM dbo.products WHERE estado_lanzamiento = 'preventas') p
WHERE u.role = 'client' AND u.is_active = 1 AND (u.id % 2 = 0 OR u.id % 7 = 0);
GO

/* ---------------------------------------------------------------------
   14. Verificación de volumen (sección 8)
   --------------------------------------------------------------------- */

PRINT '--- Verificación de datos de prueba (sección 8) ---';

SELECT 'Marcas' AS entidad, COUNT(*) AS cantidad, 10 AS minimo FROM dbo.brands
UNION ALL SELECT 'Categorias', COUNT(*), 10 FROM dbo.categories
UNION ALL SELECT 'Productos', COUNT(*), 50 FROM dbo.products
UNION ALL SELECT 'Clientes', COUNT(*), 20 FROM dbo.users WHERE role = 'client'
UNION ALL SELECT 'Pedidos', COUNT(*), 30 FROM dbo.[order]
UNION ALL SELECT 'Pedidos de clientes con 2 compras', COUNT(DISTINCT user_id), 15 FROM (
    SELECT user_id FROM dbo.[order] GROUP BY user_id HAVING COUNT(*) >= 2) q
UNION ALL SELECT 'Promociones', COUNT(*), 5 FROM dbo.promotions
UNION ALL SELECT 'Promociones vigentes', COUNT(*), 1 FROM dbo.promotions
           WHERE is_active = 1 AND start_date <= GETDATE() AND end_date >= GETDATE()
UNION ALL SELECT 'Promociones vencidas', COUNT(*), 1 FROM dbo.promotions
           WHERE is_active = 1 AND end_date < GETDATE()
UNION ALL SELECT 'Reseñas', COUNT(*), 20 FROM dbo.reviews
UNION ALL SELECT 'Movimientos de inventario', COUNT(*), 30 FROM dbo.audit_inventory
UNION ALL SELECT 'Suscripciones de preventa', COUNT(*), 1 FROM dbo.preventa_suscripcion
UNION ALL SELECT 'Clientes sin compras', COUNT(*), 1 FROM dbo.users u
           WHERE u.role = 'client'
             AND NOT EXISTS (SELECT 1 FROM dbo.[order] o WHERE o.user_id = u.id);
GO

PRINT '--- Conciliación de inventario (debe devolver 0 filas) ---';

SELECT s.product_id, s.quantity AS existencia_registrada,
       ISNULL(mov.delta, 0) AS existencia_por_movimientos
FROM dbo.stock s
OUTER APPLY (
    SELECT SUM(CASE WHEN ai.action = 'add' THEN ai.quantity ELSE -ai.quantity END) AS delta
    FROM dbo.audit_inventory ai
    WHERE ai.product_id = s.product_id AND ai.warehouse_id = s.warehouse_id
) mov
WHERE s.quantity <> ISNULL(mov.delta, 0);
GO

PRINT '--- Conciliación de totales de pedido (debe devolver 0 filas) ---';

SELECT o.id, o.subtotal, o.discount_amount, o.shipping_cost, o.total_price,
       ISNULL(agg.bruto, 0) AS bruto_detalle,
       ISNULL(agg.neto, 0) AS neto_detalle
FROM dbo.[order] o
CROSS APPLY (
    SELECT SUM(od.price * od.quantity) AS bruto,
           SUM(od.discount_amount) AS descuento,
           SUM(od.amount_total) AS neto
    FROM dbo.order_details od
    WHERE od.order_id = o.id
) agg
WHERE o.subtotal <> ISNULL(agg.bruto, 0)
   OR o.total_price <> ISNULL(agg.bruto, 0) - ISNULL(agg.descuento, 0) + o.shipping_cost
   OR ISNULL(agg.bruto, 0) - ISNULL(agg.descuento, 0) <> ISNULL(agg.neto, 0);
GO

PRINT '--- Rango de fechas de los pedidos (debe abarcar varios meses) ---';

SELECT MIN(created_at) AS primer_pedido, MAX(created_at) AS ultimo_pedido,
       COUNT(DISTINCT FORMAT(created_at, 'yyyy-MM')) AS meses_distintos,
       MIN(lineas) AS min_lineas, MAX(lineas) AS max_lineas
FROM dbo.[order] o
CROSS APPLY (SELECT COUNT(*) AS lineas FROM dbo.order_details od WHERE od.order_id = o.id) c;
GO

PRINT 'Ludikard V2: datos de prueba cargados.';
GO
