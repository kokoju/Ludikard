CREATE TABLE "filetypes"(
    "id" BIGINT NOT NULL IDENTITY(1, 1) PRIMARY KEY,
    "extension" VARCHAR(10) NOT NULL,
    "description" VARCHAR(255) NULL
);

ALTER TABLE "filetypes" ADD CONSTRAINT "ck_filetypes_unique_extension" UNIQUE ("extension");
ALTER TABLE "filetypes" ADD CONSTRAINT "ck_filetypes_valid_extension" CHECK ("extension" LIKE '.%[a-zA-Z0-9]%' AND LEN("extension") <= 10);

---

CREATE TABLE "files"(
    "id" BIGINT NOT NULL IDENTITY(1, 1) PRIMARY KEY,
    "file_name" VARCHAR(255) NOT NULL,
    "file_url" VARCHAR(800) NOT NULL,
    "file_size" BIGINT NOT NULL,
    "file_type_id" BIGINT NOT NULL,
    "uploaded_at" DATETIME2 NOT NULL DEFAULT SYSDATETIME(),
    "deleted_at" DATETIME2 NULL
);

ALTER TABLE "files" 
    ADD CONSTRAINT "fk_files_file_type_id" FOREIGN KEY("file_type_id") REFERENCES "filetypes"("id");

---

CREATE TABLE "avatars"(
    "id" BIGINT NOT NULL IDENTITY(1, 1) PRIMARY KEY,
    "user_id" BIGINT NOT NULL,
    "file_id" BIGINT NOT NULL,
    "is_active" BIT NOT NULL DEFAULT 1
);

-- Nota: la FK "fk_avatars_user_id" (avatars -> users) se agrega despues de
-- crear la tabla "users", porque ambas tablas se referencian mutuamente y
-- SQL Server exige que la tabla referenciada ya exista al crear la FK.
ALTER TABLE "avatars"
    ADD CONSTRAINT "fk_avatars_file_id" FOREIGN KEY("file_id") REFERENCES "files"("id");

---

CREATE TABLE "users"(
    "id" BIGINT NOT NULL IDENTITY(1, 1) PRIMARY KEY,
    "username" VARCHAR(30) NOT NULL,
    "first_name" VARCHAR(100) NOT NULL,
    "last_name" VARCHAR(100) NOT NULL,
    "email" VARCHAR(255) NOT NULL,
    "phone_number" VARCHAR(20) NULL,
    "password_hash" VARCHAR(100) NOT NULL,
    "avatar_id" BIGINT NULL,
    "role" VARCHAR(10) NOT NULL,
    "joined_at" DATETIME2 NOT NULL DEFAULT SYSDATETIME(),
    "last_login" DATETIME2 NULL,
    "last_password_change" DATETIME2 NULL,
    "is_active" BIT NOT NULL DEFAULT 1,
    "suspended_at" DATETIME2 NULL,
    "suspended_by" BIGINT NULL,
    "suspension_reason" VARCHAR(500) NULL
);
ALTER TABLE
    "users" ADD CONSTRAINT "fk_users_suspended_by" FOREIGN KEY("suspended_by") REFERENCES "users"("id");
ALTER TABLE
    "users" ADD CONSTRAINT "fk_users_avatar_id" FOREIGN KEY("avatar_id") REFERENCES "avatars"("id");
-- Cierre del ciclo avatars <-> users: ahora que ambas tablas ya existen,
-- se agrega la FK que faltaba para que la base se pueda crear desde cero.
ALTER TABLE "avatars"
    ADD CONSTRAINT "fk_avatars_user_id" FOREIGN KEY("user_id") REFERENCES "users"("id");

ALTER TABLE "users" ADD CONSTRAINT "ck_unique_username" UNIQUE ("username");
ALTER TABLE "users" ADD CONSTRAINT "ck_unique_email" UNIQUE ("email");
ALTER TABLE "users" ADD CONSTRAINT "ck_valid_role" CHECK ("role" IN ('client', 'admin'));
ALTER TABLE "users" ADD CONSTRAINT "ck_valid_username" CHECK (LEN("username") > 0 AND "username" NOT LIKE '%[^a-zA-Z0-9_.-]%');
--- '%[^a-zA-Z0-9_.-]%' es una expresión regular que asegura que el nombre de usuario solo contenga letras, números, guiones bajos, puntos y guiones.
--- [^ ...] niega lo que venga dentro de los corchetes
--- [a-zA-Z0-9_.-] permite letras mayúsculas (A-Z) y minúsculas (a-z), números (0-9), guiones bajos (_), puntos (.) y guiones (-)
--- '%[]%' es un comodín que permite cualquier cantidad de caracteres antes y después del patrón especificado. -> Cero o más caracteres antes y después del patrón, así que se revisa toda la cadena del nombre de usuario.
--- Al juntarlo todo, la condición asegura que el nombre de usuario no contenga ningún carácter que no esté permitido.
--- Si el nombre tuviera un caracter no permitido, el LIKE devolvería verdadero, y el NOT LIKE lo negaría, haciendo que la condición falle y se impida la inserción o actualización del registro.
--- Si el nombre de usuario es válido, el LIKE devolvería falso, y el NOT LIKE lo negaría, haciendo que la condición pase y se permita la inserción o actualización del registro.

---

CREATE TABLE "categories"(
    "id" BIGINT NOT NULL IDENTITY(1, 1) PRIMARY KEY,
    "name" VARCHAR(100) NOT NULL,
    "created_at" DATETIME2 NOT NULL DEFAULT SYSDATETIME(),
    "updated_at" DATETIME2 NOT NULL DEFAULT SYSDATETIME()
);

ALTER TABLE "categories" ADD CONSTRAINT "ck_categories_unique_name" UNIQUE ("name");

---

CREATE TABLE "brands"(
    "id" BIGINT NOT NULL IDENTITY(1, 1) PRIMARY KEY,
    "name" VARCHAR(100) NOT NULL,
    "web_url" VARCHAR(500) NULL,
    "slug" VARCHAR(100) NOT NULL,
    "logo_url" VARCHAR(500) NULL,
    "description" VARCHAR(500) NULL,
    "created_at" DATETIME2 NOT NULL DEFAULT SYSDATETIME(),
    "updated_at" DATETIME2 NOT NULL DEFAULT SYSDATETIME()
);

ALTER TABLE "brands" ADD CONSTRAINT "ck_brands_unique_name" UNIQUE ("name");
ALTER TABLE "brands" ADD CONSTRAINT "ck_brands_unique_slug" UNIQUE ("slug");

---

CREATE TABLE "products"(
    "id" BIGINT NOT NULL IDENTITY(1, 1) PRIMARY KEY,
    "gtin" VARCHAR(20) NOT NULL,
    "name" VARCHAR(255) NOT NULL,
    "price" INT NOT NULL,
    "discount" NUMERIC(3, 2) NOT NULL DEFAULT 0,
    "description" VARCHAR(500) NULL,
    "brand" BIGINT NOT NULL,
    "base_game_id" BIGINT NULL,  --- Campo para relacionar productos que son expansiones con su juego base, si aplica
    "is_active" BIT NOT NULL DEFAULT 1,
    "is_expansion" BIT NOT NULL DEFAULT 0,
    "is_preorder" BIT NOT NULL DEFAULT 0,
    "release_date" DATETIME2 NULL,
    "created_at" DATETIME2 NOT NULL DEFAULT SYSDATETIME(),
    "updated_at" DATETIME2 NOT NULL DEFAULT SYSDATETIME()
);

ALTER TABLE
    "products" ADD CONSTRAINT "fk_products_base_game_id" FOREIGN KEY("base_game_id") REFERENCES "products"("id");
ALTER TABLE
    "products" ADD CONSTRAINT "fk_products_brand" FOREIGN KEY("brand") REFERENCES "brands"("id");

ALTER TABLE "products" ADD CONSTRAINT "ck_products_positive_price" CHECK ("price" > 0);
ALTER TABLE "products" ADD CONSTRAINT "ck_products_discount_range" CHECK ("discount" >= 0 AND "discount" <= 1);
ALTER TABLE "products" ADD CONSTRAINT "ck_products_unique_gtin" UNIQUE ("gtin");
ALTER TABLE "products" ADD CONSTRAINT "ck_products_not_self_base" CHECK ("base_game_id" <> "id");
ALTER TABLE "products" ADD CONSTRAINT "ck_products_expansion_logic" CHECK (("is_expansion" = 0 AND "base_game_id" IS NULL) OR ("is_expansion" = 1 AND "base_game_id" IS NOT NULL));

---

CREATE TABLE "product_images"(
    "id" BIGINT NOT NULL IDENTITY(1, 1) PRIMARY KEY,
    "product_id" BIGINT NOT NULL,
    "image_id" BIGINT NOT NULL,
    "number_image" SMALLINT NOT NULL,
    "created_at" DATETIME2 NOT NULL DEFAULT SYSDATETIME(),
    "updated_at" DATETIME2 NOT NULL DEFAULT SYSDATETIME()
);

ALTER TABLE
    "product_images" ADD CONSTRAINT "fk_product_images_product_id" FOREIGN KEY("product_id") REFERENCES "products"("id");
ALTER TABLE
    "product_images" ADD CONSTRAINT "fk_product_images_image_id" FOREIGN KEY("image_id") REFERENCES "files"("id");

ALTER TABLE "product_images" ADD CONSTRAINT "ck_product_images_unique_product_id_number_image" UNIQUE ("product_id", "number_image");
ALTER TABLE "product_images" ADD CONSTRAINT "ck_product_images_positive_number_image" CHECK ("number_image" > 0);

---

CREATE TABLE "product_categories"(
    "id" BIGINT NOT NULL IDENTITY(1, 1) PRIMARY KEY,
    "product_id" BIGINT NOT NULL,
    "category_id" BIGINT NOT NULL
);

ALTER TABLE
    "product_categories" ADD CONSTRAINT "fk_product_categories_product_id" FOREIGN KEY("product_id") REFERENCES "products"("id");
ALTER TABLE
    "product_categories" ADD CONSTRAINT "fk_product_categories_category_id" FOREIGN KEY("category_id") REFERENCES "categories"("id");

ALTER TABLE "product_categories" ADD CONSTRAINT "ck_product_categories_unique_product_id_category_id" UNIQUE ("product_id", "category_id");

---

CREATE TABLE "reviews"(
    "id" BIGINT NOT NULL IDENTITY(1, 1) PRIMARY KEY,
    "product_id" BIGINT NOT NULL,
    "user_id" BIGINT NOT NULL,
    "score" SMALLINT NOT NULL,
    "content" VARCHAR(500) NULL,
    "created_at" DATETIME2 NOT NULL DEFAULT SYSDATETIME(),
    "updated_at" DATETIME2 NOT NULL DEFAULT SYSDATETIME()
);

ALTER TABLE
    "reviews" ADD CONSTRAINT "fk_reviews_product_id" FOREIGN KEY("product_id") REFERENCES "products"("id");
ALTER TABLE
    "reviews" ADD CONSTRAINT "fk_reviews_user_id" FOREIGN KEY("user_id") REFERENCES "users"("id");

ALTER TABLE "reviews" ADD CONSTRAINT "ck_reviews_score_range" CHECK ("score" >= 1 AND "score" <= 5);
ALTER TABLE "reviews" ADD CONSTRAINT "ck_reviews_unique_product_id_user_id" UNIQUE ("product_id", "user_id");

---

CREATE TABLE "warehouses"(
    "id" BIGINT NOT NULL IDENTITY(1, 1) PRIMARY KEY,
    "name" VARCHAR(100) NOT NULL,
    "location" VARCHAR(255) NULL,
    "is_active" BIT NOT NULL DEFAULT 1
);

---

CREATE TABLE "stock"(
    "id" BIGINT NOT NULL IDENTITY(1, 1) PRIMARY KEY,
    "warehouse_id" BIGINT NOT NULL,
    "product_id" BIGINT NOT NULL,
    "quantity" INT NOT NULL
);

ALTER TABLE
    "stock" ADD CONSTRAINT "fk_stock_warehouse_id" FOREIGN KEY("warehouse_id") REFERENCES "warehouses"("id");
ALTER TABLE
    "stock" ADD CONSTRAINT "fk_stock_product_id" FOREIGN KEY("product_id") REFERENCES "products"("id");

ALTER TABLE "stock" ADD CONSTRAINT "ck_stock_positive_quantity" CHECK ("quantity" >= 0);
ALTER TABLE "stock" ADD CONSTRAINT "ck_stock_unique_warehouse_id_product_id" UNIQUE ("warehouse_id", "product_id");

---

CREATE TABLE "audit_inventory"(
    "id" BIGINT NOT NULL IDENTITY(1, 1) PRIMARY KEY,
    "warehouse_id" BIGINT NOT NULL,
    "product_id" BIGINT NOT NULL,
    "action" VARCHAR(255) NOT NULL,
    "reason" VARCHAR(255) NOT NULL,
    "old_quantity" INT NOT NULL,
    "new_quantity" INT NOT NULL,
    "changed_by" BIGINT NULL,
    "created_at" DATETIME2 NOT NULL DEFAULT SYSDATETIME()
);

ALTER TABLE
    "audit_inventory" ADD CONSTRAINT "fk_audit_inventory_warehouse_id" FOREIGN KEY("warehouse_id") REFERENCES "warehouses"("id");
ALTER TABLE
    "audit_inventory" ADD CONSTRAINT "fk_audit_inventory_product_id" FOREIGN KEY("product_id") REFERENCES "products"("id");
ALTER TABLE
    "audit_inventory" ADD CONSTRAINT "fk_audit_inventory_changed_by" FOREIGN KEY("changed_by") REFERENCES "users"("id");

ALTER TABLE "audit_inventory" ADD CONSTRAINT "ck_audit_inventory_positive_quantities" CHECK ("old_quantity" >= 0 AND "new_quantity" >= 0);
ALTER TABLE "audit_inventory" ADD CONSTRAINT "ck_audit_inventory_valid_action" CHECK ("action" IN ('add', 'remove', 'update'));
ALTER TABLE "audit_inventory" ADD CONSTRAINT "ck_audit_inventory_valid_reason" CHECK ("reason" IN ('restock', 'sale', 'return', 'damage', 'theft', 'other'));
ALTER TABLE "audit_inventory" ADD CONSTRAINT "ck_audit_inventory_quantity_change" CHECK (
    ("action" = 'add' AND "new_quantity" > "old_quantity") OR
    ("action" = 'remove' AND "new_quantity" < "old_quantity") OR
    ("action" = 'update' AND "new_quantity" <> "old_quantity")
);

---

CREATE TABLE "coupons"(
    "id" BIGINT NOT NULL IDENTITY(1, 1) PRIMARY KEY,
    "code" VARCHAR(50) NOT NULL,
    "discount" NUMERIC(3, 2) NOT NULL DEFAULT 0,
    "valid_until" DATETIME2 NOT NULL,
    "created_at" DATETIME2 NOT NULL DEFAULT SYSDATETIME(),
    "updated_at" DATETIME2 NOT NULL DEFAULT SYSDATETIME()
);

ALTER TABLE "coupons" ADD CONSTRAINT "ck_coupons_discount_range" CHECK ("discount" >= 0 AND "discount" <= 1);
ALTER TABLE "coupons" ADD CONSTRAINT "ck_coupons_unique_code" UNIQUE ("code");

---

CREATE TABLE "shopping_cart"(
    "id" BIGINT NOT NULL IDENTITY(1, 1) PRIMARY KEY,
    "user_id" BIGINT NOT NULL,
    "coupon_code" VARCHAR(50) NULL,
    "valid_until" DATETIME2 NOT NULL,
    "created_at" DATETIME2 NOT NULL DEFAULT SYSDATETIME(),
    "updated_at" DATETIME2 NOT NULL DEFAULT SYSDATETIME()
);

ALTER TABLE
    "shopping_cart" ADD CONSTRAINT "fk_shopping_cart_user_id" FOREIGN KEY("user_id") REFERENCES "users"("id");
ALTER TABLE 
    "shopping_cart" ADD CONSTRAINT "fk_shopping_cart_coupon_code" FOREIGN KEY("coupon_code") REFERENCES "coupons"("code");

ALTER TABLE "shopping_cart" ADD CONSTRAINT "ck_shopping_cart_unique_user_id" UNIQUE ("user_id");

---

CREATE TABLE "shopping_cart_details"(
    "id" BIGINT NOT NULL IDENTITY(1, 1) PRIMARY KEY,
    "shopping_cart_id" BIGINT NOT NULL,
    "product_id" BIGINT NOT NULL,
    "quantity" INT NOT NULL,
    "unit_price_at_add" INT NOT NULL,
    "created_at" DATETIME2 NOT NULL DEFAULT SYSDATETIME(),
    "updated_at" DATETIME2 NOT NULL DEFAULT SYSDATETIME()
);

ALTER TABLE
    "shopping_cart_details" ADD CONSTRAINT "fk_shopping_cart_details_shopping_cart_id" FOREIGN KEY("shopping_cart_id") REFERENCES "shopping_cart"("id");
ALTER TABLE
    "shopping_cart_details" ADD CONSTRAINT "fk_shopping_cart_details_product_id" FOREIGN KEY("product_id") REFERENCES "products"("id");

ALTER TABLE "shopping_cart_details" ADD CONSTRAINT "ck_shopping_cart_details_positive_quantity" CHECK ("quantity" > 0);
ALTER TABLE "shopping_cart_details" ADD CONSTRAINT "ck_shopping_cart_details_unique_shopping_cart_id_product_id" UNIQUE ("shopping_cart_id", "product_id");

---

CREATE TABLE "order"(
    "id" BIGINT NOT NULL IDENTITY(1, 1) PRIMARY KEY,
    "user_id" BIGINT NOT NULL,
    "status" VARCHAR(25) NOT NULL,
    "total_price" INT NOT NULL,
    "discount" NUMERIC(3, 2) NOT NULL DEFAULT 0,
    "created_at" DATETIME2 NOT NULL DEFAULT SYSDATETIME(),
    "updated_at" DATETIME2 NOT NULL DEFAULT SYSDATETIME()
);

ALTER TABLE
    "order" ADD CONSTRAINT "fk_order_user_id" FOREIGN KEY("user_id") REFERENCES "users"("id");

ALTER TABLE "order" ADD CONSTRAINT "ck_order_valid_status" CHECK ("status" IN ('pending', 'confirmed', 'processing', 'completed', 'cancelled', 'refunded'));
ALTER TABLE "order" ADD CONSTRAINT "ck_order_positive_total_price" CHECK ("total_price" >= 0);

---

CREATE TABLE "order_details"(
    "id" BIGINT NOT NULL IDENTITY(1, 1) PRIMARY KEY,
    "order_id" BIGINT NOT NULL,
    "product_id" BIGINT NOT NULL,
    "name" VARCHAR(255) NOT NULL,
    "quantity" INT NOT NULL,
    "price" INT NOT NULL
);

ALTER TABLE
    "order_details" ADD CONSTRAINT "fk_order_details_order_id" FOREIGN KEY("order_id") REFERENCES "order"("id");
ALTER TABLE
    "order_details" ADD CONSTRAINT "fk_order_details_product_id" FOREIGN KEY("product_id") REFERENCES "products"("id");

ALTER TABLE "order_details" ADD CONSTRAINT "ck_order_details_positive_quantity" CHECK ("quantity" >= 0);
ALTER TABLE "order_details" ADD CONSTRAINT "ck_order_details_unique_order_id_product_id" UNIQUE ("order_id", "product_id");
ALTER TABLE "order_details" ADD CONSTRAINT "ck_order_details_positive_price" CHECK ("price" >= 0);

---

CREATE TABLE "order_status_history"(
    "id" BIGINT NOT NULL IDENTITY(1, 1) PRIMARY KEY,
    "order_id" BIGINT NOT NULL,
    "status" VARCHAR(25) NOT NULL,
    "date" DATETIME2 NOT NULL DEFAULT SYSDATETIME(),
    "changed_by" BIGINT NULL
);

ALTER TABLE
    "order_status_history" ADD CONSTRAINT "fk_order_status_history_order_id" FOREIGN KEY("order_id") REFERENCES "order"("id");
ALTER TABLE
    "order_status_history" ADD CONSTRAINT "fk_order_status_history_changed_by" FOREIGN KEY("changed_by") REFERENCES "users"("id");

ALTER TABLE "order_status_history" ADD CONSTRAINT "ck_order_status_history_valid_status" CHECK ("status" IN ('pending', 'confirmed', 'processing', 'completed', 'cancelled', 'refunded'));

---

CREATE TABLE "address"(
    "id" BIGINT NOT NULL IDENTITY(1, 1) PRIMARY KEY,
    "user_id" BIGINT NOT NULL,
    "province" VARCHAR(100) NOT NULL,
    "city" VARCHAR(100) NOT NULL,
    "zip_code" VARCHAR(20) NOT NULL,
    "line_1" VARCHAR(255) NOT NULL,
    "line_2" VARCHAR(255) NULL,
    "latitude" DECIMAL(9, 6) NOT NULL,
    "longitude" DECIMAL(9, 6) NOT NULL,
    "created_at" DATETIME2 NOT NULL DEFAULT SYSDATETIME(),
    "updated_at" DATETIME2 NOT NULL DEFAULT SYSDATETIME()
);

ALTER TABLE
    "address" ADD CONSTRAINT "fk_address_user_id" FOREIGN KEY("user_id") REFERENCES "users"("id");

ALTER TABLE "address" ADD CONSTRAINT "ck_address_latitude_range" CHECK ("latitude" >= -90 AND "latitude" <= 90);
ALTER TABLE "address" ADD CONSTRAINT "ck_address_longitude_range" CHECK ("longitude" >= -180 AND "longitude" <= 180);

---

CREATE TABLE "shipping"(
    "id" BIGINT NOT NULL IDENTITY(1, 1) PRIMARY KEY,
    "order_id" BIGINT NOT NULL,
    "address_id" BIGINT NOT NULL,
    "province" VARCHAR(100) NOT NULL,
    "city" VARCHAR(100) NOT NULL,
    "zip_code" VARCHAR(20) NOT NULL,
    "line_1" VARCHAR(255) NOT NULL,
    "line_2" VARCHAR(255) NULL,
    "latitude" DECIMAL(9, 6) NOT NULL,
    "longitude" DECIMAL(9, 6) NOT NULL,
    "status" VARCHAR(25) NOT NULL,
    "created_at" DATETIME2 NOT NULL DEFAULT SYSDATETIME(),
    "updated_at" DATETIME2 NOT NULL DEFAULT SYSDATETIME()
);

ALTER TABLE
    "shipping" ADD CONSTRAINT "fk_shipping_order_id" FOREIGN KEY("order_id") REFERENCES "order"("id");
ALTER TABLE
    "shipping" ADD CONSTRAINT "fk_shipping_address_id" FOREIGN KEY("address_id") REFERENCES "address"("id");

ALTER TABLE "shipping" ADD CONSTRAINT "ck_shipping_latitude_range" CHECK ("latitude" >= -90 AND "latitude" <= 90);
ALTER TABLE "shipping" ADD CONSTRAINT "ck_shipping_longitude_range" CHECK ("longitude" >= -180 AND "longitude" <= 180);
ALTER TABLE "shipping" ADD CONSTRAINT "ck_shipping_valid_status" CHECK ("status" IN ('pending', 'preparing', 'shipped', 'delivered', 'failed', 'returned'));

---

CREATE TABLE "payment"(
    "id" BIGINT NOT NULL IDENTITY(1, 1) PRIMARY KEY,
    "order_id" BIGINT NOT NULL,
    "user_id" BIGINT NOT NULL,
    "method" VARCHAR(25) NOT NULL,
    "amount" INT NOT NULL,
    "reference" VARCHAR(100) NOT NULL,
    "status" VARCHAR(25) NOT NULL,
    "created_at" DATETIME2 NOT NULL DEFAULT SYSDATETIME(),
    "updated_at" DATETIME2 NOT NULL DEFAULT SYSDATETIME()
);

ALTER TABLE
    "payment" ADD CONSTRAINT "fk_payment_order_id" FOREIGN KEY("order_id") REFERENCES "order"("id");
ALTER TABLE
    "payment" ADD CONSTRAINT "fk_payment_user_id" FOREIGN KEY("user_id") REFERENCES "users"("id");

ALTER TABLE "payment" ADD CONSTRAINT "ck_payment_positive_amount" CHECK ("amount" > 0);
ALTER TABLE "payment" ADD CONSTRAINT "ck_payment_unique_reference" UNIQUE ("reference");
ALTER TABLE "payment" ADD CONSTRAINT "ck_payment_unique_order_id_reference" UNIQUE ("order_id", "reference");

ALTER TABLE "payment" ADD CONSTRAINT "ck_payment_valid_method" CHECK ("method" IN ('credit_card', 'paypal', 'bank_transfer', 'cash_on_delivery'));
ALTER TABLE "payment" ADD CONSTRAINT "ck_payment_valid_status" CHECK ("status" IN ('pending', 'approved', 'rejected', 'refunded'));

---

CREATE TABLE promotions(
    "id" BIGINT NOT NULL IDENTITY(1, 1) PRIMARY KEY,
    "category_id" BIGINT NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "description" VARCHAR(500) NULL,
    "discount" NUMERIC(3, 2) NOT NULL DEFAULT 0,
    "start_date" DATETIME2 NOT NULL,
    "end_date" DATETIME2 NOT NULL,
    "created_at" DATETIME2 NOT NULL DEFAULT SYSDATETIME(),
    "updated_at" DATETIME2 NOT NULL DEFAULT SYSDATETIME()
);

ALTER TABLE
    "promotions" ADD CONSTRAINT "fk_promotions_category_id" FOREIGN KEY("category_id") REFERENCES "categories"("id");

ALTER TABLE "promotions" ADD CONSTRAINT "ck_promotions_discount_range" CHECK ("discount" >= 0 AND "discount" <= 1);
ALTER TABLE "promotions" ADD CONSTRAINT "ck_promotions_valid_dates" CHECK ("end_date" > "start_date");

-- Índices no agrupados para optimizar consultas frecuentes (especialmente aquellas que involucran filtros y ordenamientos sin acceder a las llaves primarias):
-- 1. Consultar el historial de estados de un pedido ordenado por fecha
CREATE NONCLUSTERED INDEX "ix_order_status_history_order_id_date"
ON "order_status_history" ("order_id", "date" DESC)
INCLUDE ("status", "changed_by");

-- 2. Auditar movimientos de inventario por producto y fecha
CREATE NONCLUSTERED INDEX "ix_audit_inventory_product_id_created_at"
ON "audit_inventory" ("product_id", "created_at" DESC)
INCLUDE ("warehouse_id", "action", "reason", "old_quantity", "new_quantity");

-- 3. Buscar pedidos de un usuario filtrados por estado
CREATE NONCLUSTERED INDEX "ix_order_user_id_status"
ON "order" ("user_id", "status")
INCLUDE ("total_price", "created_at");

-- 4. Consultar pagos asociados a un pedido o usuario por estado
CREATE NONCLUSTERED INDEX "ix_payment_order_id_status"
ON "payment" ("order_id", "status")
INCLUDE ("amount", "method", "created_at");