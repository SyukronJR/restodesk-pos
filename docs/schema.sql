-- ============================================================================
-- RestoDesk POS - Initial Schema, Atomic Order RPC, RLS & Seed Data
-- ============================================================================

-- 1. Enums
DO $$ BEGIN
  CREATE TYPE user_role AS ENUM ('OWNER', 'CASHIER', 'KITCHEN_STAFF');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE order_status AS ENUM ('PENDING', 'PREPARING', 'READY', 'COMPLETED', 'CANCELLED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE kitchen_station AS ENUM ('BAR', 'HOT_KITCHEN', 'COLD_BAR', 'PASTRY');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- 2. Tables
CREATE TABLE IF NOT EXISTS outlets (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  name TEXT NOT NULL,
  currency TEXT NOT NULL DEFAULT 'IDR',
  tax_percent NUMERIC(5,2) NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS profiles (
  id UUID REFERENCES auth.users(id) ON DELETE CASCADE PRIMARY KEY,
  outlet_id UUID REFERENCES outlets(id) ON DELETE SET NULL,
  full_name TEXT NOT NULL,
  role user_role NOT NULL DEFAULT 'CASHIER',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS dining_tables (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  outlet_id UUID NOT NULL REFERENCES outlets(id) ON DELETE CASCADE,
  table_code TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  UNIQUE (outlet_id, table_code)
);

CREATE TABLE IF NOT EXISTS ingredients (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  outlet_id UUID NOT NULL REFERENCES outlets(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  unit TEXT NOT NULL,
  current_stock NUMERIC(10,2) NOT NULL CHECK (current_stock >= 0),
  min_stock NUMERIC(10,2) NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS menu_items (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  outlet_id UUID NOT NULL REFERENCES outlets(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  station kitchen_station NOT NULL DEFAULT 'BAR',
  price NUMERIC(10,2) NOT NULL CHECK (price >= 0),
  is_available BOOLEAN NOT NULL DEFAULT TRUE,
  image_url TEXT
);

CREATE TABLE IF NOT EXISTS menu_recipes (
  menu_item_id UUID NOT NULL REFERENCES menu_items(id) ON DELETE CASCADE,
  ingredient_id UUID NOT NULL REFERENCES ingredients(id) ON DELETE CASCADE,
  quantity_required NUMERIC(10,2) NOT NULL CHECK (quantity_required > 0),
  PRIMARY KEY (menu_item_id, ingredient_id)
);

CREATE TABLE IF NOT EXISTS orders (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  outlet_id UUID NOT NULL REFERENCES outlets(id) ON DELETE CASCADE,
  order_number SERIAL,
  table_id UUID REFERENCES dining_tables(id) ON DELETE SET NULL,
  customer_name TEXT,
  status order_status NOT NULL DEFAULT 'PENDING',
  total_amount NUMERIC(10,2) NOT NULL DEFAULT 0,
  payment_method TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS order_items (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  menu_item_id UUID NOT NULL REFERENCES menu_items(id),
  quantity INT NOT NULL CHECK (quantity > 0),
  unit_price NUMERIC(10,2) NOT NULL CHECK (unit_price >= 0),
  notes TEXT
);

-- 3. Realtime publication
DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE orders;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- 4. Helper functions for RLS (SECURITY DEFINER to avoid recursion)
CREATE OR REPLACE FUNCTION get_my_role()
RETURNS user_role
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role FROM profiles WHERE id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION get_my_outlet_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT outlet_id FROM profiles WHERE id = auth.uid();
$$;

-- 5. Atomic Order Creation RPC (Anti-Race Condition / Anti-Negative Stock)
CREATE OR REPLACE FUNCTION create_order_atomic(
  p_outlet_id UUID,
  p_table_id UUID,
  p_customer_name TEXT,
  p_payment_method TEXT,
  p_items JSONB
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order_id UUID;
  v_total NUMERIC(10,2) := 0;
  v_item JSONB;
  v_menu_id UUID;
  v_qty INT;
  v_price NUMERIC(10,2);
  v_available BOOLEAN;
  v_recipe RECORD;
  v_needed NUMERIC(10,2);
  v_current_stock NUMERIC(10,2);
BEGIN
  IF p_items IS NULL OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'Keranjang pesanan tidak boleh kosong';
  END IF;

  INSERT INTO orders (outlet_id, table_id, customer_name, payment_method, status, total_amount)
  VALUES (p_outlet_id, p_table_id, p_customer_name, p_payment_method, 'PREPARING', 0)
  RETURNING id INTO v_order_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_menu_id := (v_item->>'menu_item_id')::UUID;
    v_qty := (v_item->>'quantity')::INT;

    IF v_qty IS NULL OR v_qty <= 0 THEN
      RAISE EXCEPTION 'Quantity tidak valid untuk menu %', v_menu_id;
    END IF;

    SELECT price, is_available
    INTO v_price, v_available
    FROM menu_items
    WHERE id = v_menu_id AND outlet_id = p_outlet_id;

    IF NOT FOUND OR NOT v_available THEN
      RAISE EXCEPTION 'Menu % tidak tersedia atau tidak ditemukan di outlet', v_menu_id;
    END IF;

    v_total := v_total + (v_price * v_qty);

    INSERT INTO order_items (order_id, menu_item_id, quantity, unit_price, notes)
    VALUES (v_order_id, v_menu_id, v_qty, v_price, v_item->>'notes');

    FOR v_recipe IN
      SELECT ingredient_id, quantity_required
      FROM menu_recipes
      WHERE menu_item_id = v_menu_id
    LOOP
      v_needed := v_recipe.quantity_required * v_qty;

      SELECT current_stock
      INTO v_current_stock
      FROM ingredients
      WHERE id = v_recipe.ingredient_id
      FOR UPDATE;

      IF NOT FOUND OR v_current_stock < v_needed THEN
        RAISE EXCEPTION 'Stok bahan baku tidak mencukupi (ingredient_id: %)', v_recipe.ingredient_id;
      END IF;

      UPDATE ingredients
      SET current_stock = current_stock - v_needed,
          updated_at = NOW()
      WHERE id = v_recipe.ingredient_id;
    END LOOP;
  END LOOP;

  UPDATE orders
  SET total_amount = v_total,
      updated_at = NOW()
  WHERE id = v_order_id;

  RETURN v_order_id;
END;
$$;

GRANT EXECUTE ON FUNCTION create_order_atomic(UUID, UUID, TEXT, TEXT, JSONB) TO anon, authenticated;

-- 6. Row Level Security (RLS)
ALTER TABLE outlets ENABLE ROW LEVEL SECURITY;
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE dining_tables ENABLE ROW LEVEL SECURITY;
ALTER TABLE ingredients ENABLE ROW LEVEL SECURITY;
ALTER TABLE menu_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE menu_recipes ENABLE ROW LEVEL SECURITY;
ALTER TABLE orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE order_items ENABLE ROW LEVEL SECURITY;

-- Profiles: user bisa baca profil sendiri; OWNER bisa baca semua di outletnya
CREATE POLICY "profiles_select_own_or_owner"
  ON profiles FOR SELECT
  TO authenticated
  USING (id = auth.uid() OR (get_my_role() = 'OWNER' AND outlet_id = get_my_outlet_id()));

-- Outlets & Tables & Menu: publik boleh baca untuk QR ordering; staf/owner kelola
CREATE POLICY "outlets_public_read" ON outlets FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "tables_public_read" ON dining_tables FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "menu_public_read" ON menu_items FOR SELECT TO anon, authenticated USING (true);

CREATE POLICY "owner_manage_outlets" ON outlets FOR ALL TO authenticated
  USING (get_my_role() = 'OWNER') WITH CHECK (get_my_role() = 'OWNER');

CREATE POLICY "owner_manage_tables" ON dining_tables FOR ALL TO authenticated
  USING (get_my_role() = 'OWNER' AND outlet_id = get_my_outlet_id())
  WITH CHECK (get_my_role() = 'OWNER' AND outlet_id = get_my_outlet_id());

CREATE POLICY "owner_manage_menu" ON menu_items FOR ALL TO authenticated
  USING (get_my_role() = 'OWNER' AND outlet_id = get_my_outlet_id())
  WITH CHECK (get_my_role() = 'OWNER' AND outlet_id = get_my_outlet_id());

CREATE POLICY "recipes_staff_read" ON menu_recipes FOR SELECT TO authenticated USING (true);
CREATE POLICY "owner_manage_recipes" ON menu_recipes FOR ALL TO authenticated
  USING (get_my_role() = 'OWNER') WITH CHECK (get_my_role() = 'OWNER');

CREATE POLICY "ingredients_staff_read" ON ingredients FOR SELECT TO authenticated
  USING (outlet_id = get_my_outlet_id());
CREATE POLICY "owner_manage_ingredients" ON ingredients FOR ALL TO authenticated
  USING (get_my_role() = 'OWNER' AND outlet_id = get_my_outlet_id())
  WITH CHECK (get_my_role() = 'OWNER' AND outlet_id = get_my_outlet_id());

-- Orders & Order Items: staf satu outlet bisa baca & update status; insert lewat RPC
CREATE POLICY "orders_staff_select" ON orders FOR SELECT TO authenticated
  USING (outlet_id = get_my_outlet_id());

CREATE POLICY "orders_staff_update" ON orders FOR UPDATE TO authenticated
  USING (outlet_id = get_my_outlet_id() AND get_my_role() IN ('OWNER', 'CASHIER', 'KITCHEN_STAFF'))
  WITH CHECK (outlet_id = get_my_outlet_id());

CREATE POLICY "order_items_staff_select" ON order_items FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM orders o
      WHERE o.id = order_items.order_id AND o.outlet_id = get_my_outlet_id()
    )
  );

-- 7. Seed Data Awal (Idempotent via fixed UUID)
INSERT INTO outlets (id, name, currency, tax_percent)
VALUES ('11111111-1111-1111-1111-111111111111', 'Outlet Utama', 'IDR', 10)
ON CONFLICT (id) DO NOTHING;

INSERT INTO dining_tables (outlet_id, table_code)
VALUES
  ('11111111-1111-1111-1111-111111111111', 'T-01'),
  ('11111111-1111-1111-1111-111111111111', 'T-02'),
  ('11111111-1111-1111-1111-111111111111', 'T-03')
ON CONFLICT (outlet_id, table_code) DO NOTHING;

INSERT INTO ingredients (id, outlet_id, name, unit, current_stock, min_stock)
VALUES
  ('22222222-2222-2222-2222-222222222201', '11111111-1111-1111-1111-111111111111', 'Coffee Beans Blend', 'gram', 2000, 300),
  ('22222222-2222-2222-2222-222222222202', '11111111-1111-1111-1111-111111111111', 'Fresh Milk', 'ml', 5000, 1000)
ON CONFLICT (id) DO NOTHING;

INSERT INTO menu_items (id, outlet_id, name, category, station, price, is_available)
VALUES
  ('33333333-3333-3333-3333-333333333301', '11111111-1111-1111-1111-111111111111', 'Iced Latte', 'Coffee', 'BAR', 28000, true),
  ('33333333-3333-3333-3333-333333333302', '11111111-1111-1111-1111-111111111111', 'Butter Croissant', 'Bakery', 'PASTRY', 24000, true)
ON CONFLICT (id) DO NOTHING;

INSERT INTO menu_recipes (menu_item_id, ingredient_id, quantity_required)
VALUES
  ('33333333-3333-3333-3333-333333333301', '22222222-2222-2222-2222-222222222201', 18),
  ('33333333-3333-3333-3333-333333333301', '22222222-2222-2222-2222-222222222202', 180)
ON CONFLICT (menu_item_id, ingredient_id) DO NOTHING;