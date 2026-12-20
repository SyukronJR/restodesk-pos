export type UserRole = "OWNER" | "CASHIER" | "KITCHEN_STAFF";
export type OrderStatus =
  | "PENDING"
  | "PREPARING"
  | "READY"
  | "COMPLETED"
  | "CANCELLED";
export type KitchenStation = "BAR" | "HOT_KITCHEN" | "COLD_BAR" | "PASTRY";
export type PaymentMethod = "QRIS" | "CASH" | "CARD" | "EWALLET";

export interface Outlet {
  id: string;
  name: string;
  currency: string;
  tax_percent: number;
  created_at: string;
}

export interface Profile {
  id: string;
  outlet_id: string | null;
  full_name: string;
  role: UserRole;
  created_at: string;
}

export interface DiningTable {
  id: string;
  outlet_id: string;
  table_code: string;
  is_active: boolean;
}

export interface Ingredient {
  id: string;
  outlet_id: string;
  name: string;
  unit: string;
  current_stock: number;
  min_stock: number;
  updated_at: string;
}

export interface MenuItem {
  id: string;
  outlet_id: string;
  name: string;
  category: string;
  station: KitchenStation;
  price: number;
  is_available: boolean;
  image_url: string | null;
}

export interface Order {
  id: string;
  outlet_id: string;
  order_number: number;
  table_id: string | null;
  customer_name: string | null;
  status: OrderStatus;
  total_amount: number;
  payment_method: PaymentMethod | null;
  created_at: string;
  updated_at: string;
}

export interface OrderItem {
  id: string;
  order_id: string;
  menu_item_id: string;
  quantity: number;
  unit_price: number;
  notes: string | null;
}
