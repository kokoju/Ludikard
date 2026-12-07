-- ===== Base de datos =====
IF DB_ID('LudikardDB') IS NULL
BEGIN
    CREATE DATABASE [LudikardDB];
END;
GO
USE [LudikardDB];
GO

-- ===== Tablas, restricciones e índices =====
-- Tablas, restricciones e índices de Ludikard.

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
    "updated_at" DATETIME2 NOT NULL DEFAULT SYSDATETIME(),
    -- Borrado lógico: preferir la desactivación sobre el borrado físico.
    "is_active" BIT NOT NULL CONSTRAINT "df_categories_is_active" DEFAULT 1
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
    "updated_at" DATETIME2 NOT NULL DEFAULT SYSDATETIME(),
    -- Borrado lógico: preferir la desactivación sobre el borrado físico.
    "is_active" BIT NOT NULL CONSTRAINT "df_brands_is_active" DEFAULT 1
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
    "updated_at" DATETIME2 NOT NULL DEFAULT SYSDATETIME(),
    -- Costo de adquisición del producto: permite medir rentabilidad con el
    -- costo histórico y exponer el precio vigente junto al costo.
    "cost" BIGINT NOT NULL CONSTRAINT "df_products_cost" DEFAULT 0,
    -- Marca los productos destacados del catálogo.
    "is_featured" BIT NOT NULL CONSTRAINT "df_products_is_featured" DEFAULT 0,
    -- 'anunciado' | 'preventas' | 'lanzado'. Un producto distinto de 'lanzado'
    -- todavía no está en el mercado y admite suscripciones de preventa.
    "estado_lanzamiento" VARCHAR(20) NOT NULL CONSTRAINT "df_products_estado_lanzamiento" DEFAULT 'lanzado'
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
ALTER TABLE "products" ADD CONSTRAINT "ck_products_estado_lanzamiento" CHECK ("estado_lanzamiento" IN ('anunciado', 'preventas', 'lanzado'));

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
    "updated_at" DATETIME2 NOT NULL DEFAULT SYSDATETIME(),
    -- Borrado lógico: preferir la desactivación sobre el borrado físico.
    "is_active" BIT NOT NULL CONSTRAINT "df_reviews_is_active" DEFAULT 1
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
    "quantity" INT NOT NULL,
    -- Mínimo de inventario por producto y bodega.
    "min_stock" INT NOT NULL CONSTRAINT "df_stock_min_stock" DEFAULT 0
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
    "created_at" DATETIME2 NOT NULL DEFAULT SYSDATETIME(),
    -- Pedido que originó el movimiento: permite probar que la devolución por
    -- cancelación ocurre una sola vez.
    "order_id" BIGINT NULL,
    -- Cantidad movida en el movimiento.
    "quantity" INT NOT NULL CONSTRAINT "df_audit_inventory_quantity" DEFAULT 0,
    -- Detalle libre del motivo.
    "nota" VARCHAR(255) NULL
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
    "updated_at" DATETIME2 NOT NULL DEFAULT SYSDATETIME(),
    -- Borrado lógico: preferir la desactivación sobre el borrado físico.
    "is_active" BIT NOT NULL CONSTRAINT "df_coupons_is_active" DEFAULT 1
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
    "updated_at" DATETIME2 NOT NULL DEFAULT SYSDATETIME(),
    -- Desglose del total: subtotal - descuento + envío = total.
    "subtotal" BIGINT NOT NULL CONSTRAINT "df_order_subtotal" DEFAULT 0,
    "discount_amount" BIGINT NOT NULL CONSTRAINT "df_order_discount_amount" DEFAULT 0,
    "shipping_cost" BIGINT NOT NULL CONSTRAINT "df_order_shipping_cost" DEFAULT 0
);

ALTER TABLE
    "order" ADD CONSTRAINT "fk_order_user_id" FOREIGN KEY("user_id") REFERENCES "users"("id");

ALTER TABLE "order" ADD CONSTRAINT "ck_order_valid_status" CHECK ("status" IN ('pending', 'confirmed', 'processing', 'shipped', 'delivered', 'completed', 'cancelled', 'refunded'));
ALTER TABLE "order" ADD CONSTRAINT "ck_order_positive_total_price" CHECK ("total_price" >= 0);

-- Cierre del ciclo audit_inventory <-> order: ahora que la tabla "order" ya
-- existe, se agrega la FK que permite saber qué pedido originó el movimiento.
ALTER TABLE "audit_inventory"
    ADD CONSTRAINT "fk_audit_inventory_order_id" FOREIGN KEY("order_id") REFERENCES "order"("id");

---

CREATE TABLE "order_details"(
    "id" BIGINT NOT NULL IDENTITY(1, 1) PRIMARY KEY,
    "order_id" BIGINT NOT NULL,
    "product_id" BIGINT NOT NULL,
    "name" VARCHAR(255) NOT NULL,
    "quantity" INT NOT NULL,
    "price" INT NOT NULL,
    -- Descuento histórico de la línea (fracción 0..1, misma semántica que
    -- products.discount).
    "discount" NUMERIC(3, 2) NOT NULL CONSTRAINT "df_order_details_discount" DEFAULT 0,
    -- Costo histórico unitario: se congela el costo del momento de la venta.
    "unit_cost" BIGINT NOT NULL CONSTRAINT "df_order_details_unit_cost" DEFAULT 0,
    -- Descuento de la línea en colones.
    "discount_amount" BIGINT NOT NULL CONSTRAINT "df_order_details_discount_amount" DEFAULT 0,
    -- Importe neto histórico de la línea (precio unitario histórico x
    -- cantidad - descuento); no se recalcula con el precio actual.
    "amount_total" BIGINT NOT NULL CONSTRAINT "df_order_details_amount_total" DEFAULT 0
);

ALTER TABLE
    "order_details" ADD CONSTRAINT "fk_order_details_order_id" FOREIGN KEY("order_id") REFERENCES "order"("id");
ALTER TABLE
    "order_details" ADD CONSTRAINT "fk_order_details_product_id" FOREIGN KEY("product_id") REFERENCES "products"("id");

ALTER TABLE "order_details" ADD CONSTRAINT "ck_order_details_positive_quantity" CHECK ("quantity" >= 0);
ALTER TABLE "order_details" ADD CONSTRAINT "ck_order_details_unique_order_id_product_id" UNIQUE ("order_id", "product_id");
ALTER TABLE "order_details" ADD CONSTRAINT "ck_order_details_positive_price" CHECK ("price" >= 0);
ALTER TABLE "order_details" ADD CONSTRAINT "ck_order_details_discount_range" CHECK ("discount" >= 0 AND "discount" <= 1);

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

ALTER TABLE "order_status_history" ADD CONSTRAINT "ck_order_status_history_valid_status" CHECK ("status" IN ('pending', 'confirmed', 'processing', 'shipped', 'delivered', 'completed', 'cancelled', 'refunded'));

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
    "updated_at" DATETIME2 NOT NULL DEFAULT SYSDATETIME(),
    -- Borrado lógico: preferir la desactivación sobre el borrado físico.
    "is_active" BIT NOT NULL CONSTRAINT "df_address_is_active" DEFAULT 1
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
    "updated_at" DATETIME2 NOT NULL DEFAULT SYSDATETIME(),
    -- Costo de envío congelado del pedido.
    "shipping_cost" BIGINT NOT NULL CONSTRAINT "df_shipping_shipping_cost" DEFAULT 0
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
    "updated_at" DATETIME2 NOT NULL DEFAULT SYSDATETIME(),
    -- Borrado lógico: preferir la desactivación sobre el borrado físico.
    "is_active" BIT NOT NULL CONSTRAINT "df_promotions_is_active" DEFAULT 1
);

ALTER TABLE
    "promotions" ADD CONSTRAINT "fk_promotions_category_id" FOREIGN KEY("category_id") REFERENCES "categories"("id");

ALTER TABLE "promotions" ADD CONSTRAINT "ck_promotions_discount_range" CHECK ("discount" >= 0 AND "discount" <= 1);
ALTER TABLE "promotions" ADD CONSTRAINT "ck_promotions_valid_dates" CHECK ("end_date" > "start_date");

---

-- Transiciones válidas entre estados de pedido.
CREATE TABLE "order_status_transitions"(
    "id" BIGINT NOT NULL IDENTITY(1, 1) PRIMARY KEY,
    "from_status" VARCHAR(25) NOT NULL,
    "to_status" VARCHAR(25) NOT NULL,
    "description" VARCHAR(200) NOT NULL
);

ALTER TABLE "order_status_transitions" ADD CONSTRAINT "ck_order_status_transitions_from" CHECK ("from_status" IN ('pending', 'confirmed', 'processing', 'shipped', 'delivered', 'completed', 'cancelled', 'refunded'));
ALTER TABLE "order_status_transitions" ADD CONSTRAINT "ck_order_status_transitions_to" CHECK ("to_status" IN ('pending', 'confirmed', 'processing', 'shipped', 'delivered', 'completed', 'cancelled', 'refunded'));
ALTER TABLE "order_status_transitions" ADD CONSTRAINT "ck_order_status_transitions_distintos" CHECK ("from_status" <> "to_status");
ALTER TABLE "order_status_transitions" ADD CONSTRAINT "ck_order_status_transitions_unique" UNIQUE ("from_status", "to_status");

---

-- Auditoría genérica de cambios sobre cualquier entidad.
CREATE TABLE "audit_log"(
    "id" BIGINT NOT NULL IDENTITY(1, 1) PRIMARY KEY,
    "entity_name" VARCHAR(50) NOT NULL,
    "entity_id" BIGINT NOT NULL,
    "field_name" VARCHAR(50) NOT NULL,
    "old_value" NVARCHAR(500) NULL,
    "new_value" NVARCHAR(500) NULL,
    "product_id" BIGINT NULL,
    "action" VARCHAR(30) NULL,
    "changed_by" BIGINT NULL,
    "changed_at" DATETIME2 NOT NULL CONSTRAINT "df_audit_log_changed_at" DEFAULT SYSDATETIME(),
    "changed_by_name" VARCHAR(128) NULL
);

ALTER TABLE
    "audit_log" ADD CONSTRAINT "fk_audit_log_changed_by" FOREIGN KEY("changed_by") REFERENCES "users"("id");

---

-- Cobertura geográfica del envío.
CREATE TABLE "shipping_zones"(
    "id" BIGINT NOT NULL IDENTITY(1, 1) PRIMARY KEY,
    "name" VARCHAR(100) NOT NULL,
    "province" VARCHAR(100) NULL,
    "city" VARCHAR(100) NULL,
    "is_active" BIT NOT NULL CONSTRAINT "df_shipping_zones_is_active" DEFAULT 1
);

ALTER TABLE "shipping_zones" ADD CONSTRAINT "ck_shipping_zones_unique" UNIQUE ("name", "province", "city");

---

-- Lista de preventas: un usuario se suscribe a un juego de mesa que todavía no
-- está en el mercado para recibir un aviso cuando esté disponible.
CREATE TABLE "preventa_suscripcion"(
    "id" BIGINT NOT NULL IDENTITY(1, 1) PRIMARY KEY,
    "user_id" BIGINT NOT NULL,
    "product_id" BIGINT NOT NULL,
    "canal_preferido" VARCHAR(20) NOT NULL,
    "correo" VARCHAR(255) NULL,
    "telefono" VARCHAR(20) NULL,
    "estado" VARCHAR(20) NOT NULL CONSTRAINT "df_preventa_suscripcion_estado" DEFAULT 'pendiente',
    "fecha_registro" DATETIME2 NOT NULL CONSTRAINT "df_preventa_suscripcion_fecha_registro" DEFAULT SYSDATETIME(),
    "fecha_notificacion" DATETIME2 NULL
);

ALTER TABLE
    "preventa_suscripcion" ADD CONSTRAINT "fk_preventa_suscripcion_user_id" FOREIGN KEY("user_id") REFERENCES "users"("id");
ALTER TABLE
    "preventa_suscripcion" ADD CONSTRAINT "fk_preventa_suscripcion_product_id" FOREIGN KEY("product_id") REFERENCES "products"("id");

ALTER TABLE "preventa_suscripcion" ADD CONSTRAINT "ck_preventa_suscripcion_canal" CHECK ("canal_preferido" IN ('correo', 'telefono', 'ambos'));
ALTER TABLE "preventa_suscripcion" ADD CONSTRAINT "ck_preventa_suscripcion_estado" CHECK ("estado" IN ('pendiente', 'notificado', 'cancelado'));
ALTER TABLE "preventa_suscripcion" ADD CONSTRAINT "ck_preventa_suscripcion_contacto" CHECK (
       ("canal_preferido" = 'correo'    AND "correo"   IS NOT NULL AND LEN(LTRIM(RTRIM("correo"))) > 3)
    OR ("canal_preferido" = 'telefono'  AND "telefono" IS NOT NULL AND LEN(LTRIM(RTRIM("telefono"))) >= 8)
    OR ("canal_preferido" = 'ambos'     AND "correo"   IS NOT NULL AND LEN(LTRIM(RTRIM("correo"))) > 3
                                     AND "telefono" IS NOT NULL AND LEN(LTRIM(RTRIM("telefono"))) >= 8)
);
ALTER TABLE "preventa_suscripcion" ADD CONSTRAINT "ck_preventa_suscripcion_notificacion" CHECK ("estado" <> 'notificado' OR "fecha_notificacion" IS NOT NULL);
ALTER TABLE "preventa_suscripcion" ADD CONSTRAINT "ck_preventa_suscripcion_unique" UNIQUE ("user_id", "product_id");

---

-- Catálogo de errores de negocio: cada caso distinto tiene su propio código y
-- el mensaje que ve el usuario final es el que lanza el procedimiento con THROW.
CREATE TABLE "error_catalog"(
    "codigo" INT NOT NULL PRIMARY KEY,
    "codigo_negocio" VARCHAR(50) NOT NULL,
    "modulo" VARCHAR(50) NOT NULL,
    "mensaje_base" VARCHAR(255) NOT NULL
);

ALTER TABLE "error_catalog" ADD CONSTRAINT "ck_error_catalog_codigo_negocio" UNIQUE ("codigo_negocio");

---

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

-- 5. Consultar la auditoría de una entidad y sus cambios
CREATE NONCLUSTERED INDEX "ix_audit_log_entity"
ON "audit_log" ("entity_name", "entity_id", "changed_at" DESC)
INCLUDE ("field_name", "old_value", "new_value", "changed_by");

-- 6. Revisar la auditoría en orden cronológico
CREATE NONCLUSTERED INDEX "ix_audit_log_changed_at"
ON "audit_log" ("changed_at" DESC);

-- 7. Buscar la zona de envío aplicable a un destino
CREATE NONCLUSTERED INDEX "ix_shipping_zones_busqueda"
ON "shipping_zones" ("is_active", "province", "city");

-- 8. Listar las suscripciones de preventa de un producto
CREATE NONCLUSTERED INDEX "ix_preventa_suscripcion_producto"
ON "preventa_suscripcion" ("product_id", "estado")
INCLUDE ("canal_preferido", "fecha_registro", "fecha_notificacion");

-- 9. Listar las preventas por estado de la suscripción
CREATE NONCLUSTERED INDEX "ix_preventa_suscripcion_estado"
ON "preventa_suscripcion" ("estado", "product_id")
INCLUDE ("user_id", "canal_preferido", "fecha_registro");

-- 10. Listar las preventas de un usuario
CREATE NONCLUSTERED INDEX "ix_preventa_suscripcion_usuario"
ON "preventa_suscripcion" ("user_id", "estado");

-- 11. Consultar las líneas de un pedido
CREATE NONCLUSTERED INDEX "ix_order_details_order_id"
ON "order_details" ("order_id")
INCLUDE ("product_id", "quantity", "price", "amount_total", "discount", "unit_cost");

-- 12. Consultar las líneas de venta de un producto
CREATE NONCLUSTERED INDEX "ix_order_details_product_id"
ON "order_details" ("product_id")
INCLUDE ("order_id", "quantity", "amount_total", "unit_cost");

-- 13. Filtrar el catálogo por marca
CREATE NONCLUSTERED INDEX "ix_products_brand_id"
ON "products" ("brand")
INCLUDE ("name", "price", "discount", "cost", "is_active", "is_featured");

-- 14. Consultar las existencias de un producto
CREATE NONCLUSTERED INDEX "ix_stock_product_id"
ON "stock" ("product_id")
INCLUDE ("warehouse_id", "quantity", "min_stock");

-- 15. Listar las reseñas de un producto
CREATE NONCLUSTERED INDEX "ix_reviews_product_id"
ON "reviews" ("product_id", "is_active")
INCLUDE ("user_id", "score", "content", "created_at");

-- 16. Listar los pedidos por fecha y estado
CREATE NONCLUSTERED INDEX "ix_order_created_at_status"
ON "order" ("created_at" DESC, "status")
INCLUDE ("user_id", "total_price", "subtotal", "discount_amount", "shipping_cost");

-- 17. Consultar los productos de una categoría
CREATE NONCLUSTERED INDEX "ix_product_categories_category_id"
ON "product_categories" ("category_id")
INCLUDE ("product_id");

-- Devoluciones y sus líneas.
CREATE TABLE dbo.devolucion(
    id              BIGINT NOT NULL IDENTITY(1, 1) PRIMARY KEY,
    pedido_id       BIGINT NOT NULL,
    usuario_id      BIGINT NOT NULL,
    motivo          NVARCHAR(500) NOT NULL,
    -- Estados: solicitada → aprobada | rechazada | completada.
    estado          VARCHAR(20) NOT NULL CONSTRAINT df_devolucion_estado DEFAULT 'solicitada',
    fecha_solicitud DATETIME2 NOT NULL CONSTRAINT df_devolucion_fecha_solicitud DEFAULT SYSDATETIME(),
    fecha_resolucion DATETIME2 NULL,
    -- Administrador que resolvió la devolución.
    resuelto_por    BIGINT NULL,
    -- Monto en colones enteros (IVA incluido en los precios del pedido).
    monto_total     BIGINT NOT NULL CONSTRAINT df_devolucion_monto_total DEFAULT 0
);

ALTER TABLE dbo.devolucion
    ADD CONSTRAINT fk_devolucion_pedido_id FOREIGN KEY (pedido_id) REFERENCES dbo.[order] (id);
ALTER TABLE dbo.devolucion
    ADD CONSTRAINT fk_devolucion_usuario_id FOREIGN KEY (usuario_id) REFERENCES dbo.users (id);
ALTER TABLE dbo.devolucion
    ADD CONSTRAINT fk_devolucion_resuelto_por FOREIGN KEY (resuelto_por) REFERENCES dbo.users (id);

ALTER TABLE dbo.devolucion
    ADD CONSTRAINT ck_devolucion_estado CHECK (estado IN ('solicitada', 'aprobada', 'rechazada', 'completada'));
ALTER TABLE dbo.devolucion
    ADD CONSTRAINT ck_devolucion_monto_total CHECK (monto_total >= 0);
ALTER TABLE dbo.devolucion
    ADD CONSTRAINT ck_devolucion_resolucion CHECK (
        (estado = 'solicitada' AND fecha_resolucion IS NULL AND resuelto_por IS NULL)
     OR (estado <> 'solicitada' AND fecha_resolucion IS NOT NULL)
    );

CREATE NONCLUSTERED INDEX ix_devolucion_pedido_id
    ON dbo.devolucion (pedido_id);
CREATE NONCLUSTERED INDEX ix_devolucion_usuario_estado
    ON dbo.devolucion (usuario_id, estado);
CREATE NONCLUSTERED INDEX ix_devolucion_estado_fecha
    ON dbo.devolucion (estado, fecha_solicitud DESC);

CREATE TABLE dbo.devolucion_detalle(
    id              BIGINT NOT NULL IDENTITY(1, 1) PRIMARY KEY,
    devolucion_id   BIGINT NOT NULL,
    producto_id     BIGINT NOT NULL,
    cantidad        INT NOT NULL,
    -- Precio unitario histórico (el del pedido, con IVA incluido).
    precio_unitario BIGINT NOT NULL CONSTRAINT df_devolucion_detalle_precio_unitario DEFAULT 0,
    -- Monto neto de las unidades devueltas de esta línea, en colones enteros.
    monto           BIGINT NOT NULL CONSTRAINT df_devolucion_detalle_monto DEFAULT 0
);

ALTER TABLE dbo.devolucion_detalle
    ADD CONSTRAINT fk_devolucion_detalle_devolucion_id FOREIGN KEY (devolucion_id) REFERENCES dbo.devolucion (id);
ALTER TABLE dbo.devolucion_detalle
    ADD CONSTRAINT fk_devolucion_detalle_producto_id FOREIGN KEY (producto_id) REFERENCES dbo.products (id);

ALTER TABLE dbo.devolucion_detalle
    ADD CONSTRAINT ck_devolucion_detalle_cantidad CHECK (cantidad > 0);
ALTER TABLE dbo.devolucion_detalle
    ADD CONSTRAINT ck_devolucion_detalle_monto CHECK (monto >= 0);
ALTER TABLE dbo.devolucion_detalle
    ADD CONSTRAINT ck_devolucion_detalle_unico UNIQUE (devolucion_id, producto_id);

CREATE NONCLUSTERED INDEX ix_devolucion_detalle_producto_id
    ON dbo.devolucion_detalle (producto_id);

-- Regla de costo de envío.
CREATE TABLE dbo.shipping_rule (
    rule_code  NVARCHAR(50) NOT NULL CONSTRAINT PK_shipping_rule PRIMARY KEY,
    rate       NUMERIC(6,4) NOT NULL,
    base       NVARCHAR(20) NOT NULL CONSTRAINT DF_shipping_rule_base DEFAULT N'subtotal',
    rounding   NVARCHAR(20) NOT NULL CONSTRAINT DF_shipping_rule_rounding DEFAULT N'entero',
    created_at DATETIME2    NOT NULL CONSTRAINT DF_shipping_rule_created DEFAULT SYSDATETIME(),
    updated_at DATETIME2    NOT NULL CONSTRAINT DF_shipping_rule_updated DEFAULT SYSDATETIME(),
    CONSTRAINT CK_shipping_rule_rate CHECK (rate > 0 AND rate <= 1),
    CONSTRAINT CK_shipping_rule_base CHECK (base = N'subtotal'),
    CONSTRAINT CK_shipping_rule_rounding CHECK (rounding = N'entero')
);

CREATE UNIQUE INDEX ux_avatars_usuario_activo ON dbo.avatars(user_id) WHERE is_active = 1;

-- Cierre del ciclo avatars <-> users: ahora que ambas tablas ya existen,
-- se agrega la FK que faltaba para que la base se pueda crear desde cero.
ALTER TABLE "avatars"
    ADD CONSTRAINT "fk_avatars_user_id" FOREIGN KEY("user_id") REFERENCES "users"("id");
GO

-- ===== Cuenta y permisos de aplicación =====
-- sqlcmd recibe el secreto como bytes UTF-16LE en hexadecimal.
DECLARE @password NVARCHAR(MAX) = CONVERT(NVARCHAR(MAX), 0x$(appPassword));

IF @password IS NULL OR LEN(@password) < 12 OR DATALENGTH(@password) > 256
    THROW 50006, '[PARAMETRO_INVALIDO] MSSQL_APP_PASSWORD debe tener entre 12 y 128 caracteres.', 1;

DECLARE @login_sql NVARCHAR(MAX) =
    N'CREATE LOGIN [ludikard_app] WITH PASSWORD = ' + QUOTENAME(@password, N'''')
    + N', CHECK_POLICY = ON, CHECK_EXPIRATION = OFF;';
EXEC sys.sp_executesql @login_sql;
GO

CREATE USER [ludikard_app] FOR LOGIN [ludikard_app];
CREATE ROLE [LudikardAppRole];
ALTER ROLE [LudikardAppRole] ADD MEMBER [ludikard_app];

-- Los procedimientos acceden a las tablas mediante la cadena de propiedad dbo.
DENY SELECT, INSERT, UPDATE, DELETE, REFERENCES ON SCHEMA::dbo TO [LudikardAppRole];
GO
