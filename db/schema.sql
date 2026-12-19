CREATE SCHEMA IF NOT EXISTS shop;
SET search_path TO shop;

CREATE TABLE IF NOT EXISTS accounts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    email varchar(320) NOT NULL UNIQUE CHECK (email = lower(email)),
    password_hash text NOT NULL,
    full_name varchar(200) NOT NULL CHECK (btrim(full_name) <> ''),
    role varchar(16) NOT NULL CHECK (role IN ('USER','OPERATOR','ADMIN')),
    email_confirmed boolean NOT NULL DEFAULT false,
    is_logged_in boolean NOT NULL DEFAULT false,
    is_blocked boolean NOT NULL DEFAULT false,
    phone varchar(32),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS categories (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name varchar(200) NOT NULL UNIQUE CHECK (btrim(name) <> '')
);

CREATE TABLE IF NOT EXISTS products (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name varchar(200) NOT NULL CHECK (btrim(name) <> ''),
    category_id integer NOT NULL REFERENCES categories,
    price_minor integer NOT NULL CHECK (price_minor >= 0),
    is_archived boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS product_sizes (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    product_id integer NOT NULL REFERENCES products,
    size varchar(20) NOT NULL CHECK (btrim(size) <> ''),
    stock integer NOT NULL CHECK (stock >= 0),
    UNIQUE (product_id, size)
);

CREATE TABLE IF NOT EXISTS carts (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    account_id uuid NOT NULL UNIQUE REFERENCES accounts
);

CREATE TABLE IF NOT EXISTS cart_items (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    cart_id integer NOT NULL REFERENCES carts,
    product_size_id integer NOT NULL REFERENCES product_sizes,
    quantity integer NOT NULL CHECK (quantity > 0),
    UNIQUE (cart_id, product_size_id)
);

CREATE TABLE IF NOT EXISTS orders (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    account_id uuid NOT NULL REFERENCES accounts,
    status varchar(16) NOT NULL DEFAULT 'NEW' CHECK (status IN ('NEW','PROCESSING','COMPLETED')),
    total_minor integer NOT NULL CHECK (total_minor >= 0),
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS orders_account_id_idx ON orders(account_id, id);

CREATE TABLE IF NOT EXISTS order_items (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    order_id integer NOT NULL REFERENCES orders,
    product_size_id integer NOT NULL REFERENCES product_sizes,
    product_name varchar(200) NOT NULL,
    size varchar(20) NOT NULL,
    unit_price_minor integer NOT NULL CHECK (unit_price_minor >= 0),
    quantity integer NOT NULL CHECK (quantity > 0),
    UNIQUE (order_id, product_size_id)
);

CREATE OR REPLACE FUNCTION touch_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    NEW.updated_at := now();
    RETURN NEW;
END $$;

CREATE OR REPLACE TRIGGER accounts_update BEFORE UPDATE ON accounts
    FOR EACH ROW EXECUTE FUNCTION touch_updated_at();
CREATE OR REPLACE TRIGGER products_update BEFORE UPDATE ON products
    FOR EACH ROW EXECUTE FUNCTION touch_updated_at();
