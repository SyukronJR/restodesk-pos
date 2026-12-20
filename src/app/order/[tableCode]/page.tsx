"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import type { DiningTable, MenuItem, PaymentMethod } from "@/types/database";
import { CheckCircle2, Minus, Plus, ShoppingBag, Trash2 } from "lucide-react";

const OUTLET_ID = "11111111-1111-1111-1111-111111111111";
const PAYMENT_METHODS: PaymentMethod[] = ["QRIS", "EWALLET", "CASH"];

interface CartItem {
  menu: MenuItem;
  quantity: number;
  notes: string;
}

export default function QrOrderPage() {
  const params = useParams<{ tableCode: string }>();
  const tableCode = decodeURIComponent(params?.tableCode ?? "").toUpperCase();
  const supabase = useMemo(() => createClient(), []);

  const [table, setTable] = useState<DiningTable | null>(null);
  const [menus, setMenus] = useState<MenuItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [customerName, setCustomerName] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("QRIS");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [orderId, setOrderId] = useState<string | null>(null);

  useEffect(() => {
    async function load() {
      setLoading(true);
      setError(null);

      const [{ data: tableData }, { data: menuData }] = await Promise.all([
        supabase
          .from("dining_tables")
          .select("*")
          .eq("outlet_id", OUTLET_ID)
          .eq("table_code", tableCode)
          .eq("is_active", true)
          .maybeSingle(),
        supabase
          .from("menu_items")
          .select("*")
          .eq("outlet_id", OUTLET_ID)
          .eq("is_available", true)
          .order("category")
          .order("name"),
      ]);

      if (!tableData) {
        setError(`Meja "${tableCode}" tidak ditemukan atau sedang nonaktif.`);
      } else {
        setTable(tableData as DiningTable);
      }

      if (menuData) setMenus(menuData as MenuItem[]);
      setLoading(false);
    }

    if (tableCode) load();
  }, [supabase, tableCode]);

  function addToCart(menu: MenuItem) {
    setCart((prev) => {
      const existing = prev.find((item) => item.menu.id === menu.id);
      if (existing) {
        return prev.map((item) =>
          item.menu.id === menu.id
            ? { ...item, quantity: item.quantity + 1 }
            : item,
        );
      }
      return [...prev, { menu, quantity: 1, notes: "" }];
    });
  }

  function updateQty(menuId: string, delta: number) {
    setCart((prev) =>
      prev
        .map((item) =>
          item.menu.id === menuId
            ? { ...item, quantity: item.quantity + delta }
            : item,
        )
        .filter((item) => item.quantity > 0),
    );
  }

  function updateNotes(menuId: string, notes: string) {
    setCart((prev) =>
      prev.map((item) => (item.menu.id === menuId ? { ...item, notes } : item)),
    );
  }

  const subtotal = cart.reduce(
    (sum, item) => sum + item.menu.price * item.quantity,
    0,
  );

  async function handleSubmit() {
    if (!table || cart.length === 0) return;
    setSubmitting(true);
    setError(null);

    const payload = cart.map((item) => ({
      menu_item_id: item.menu.id,
      quantity: item.quantity,
      notes: item.notes.trim() || null,
    }));

    const { data, error: rpcError } = await supabase.rpc(
      "create_order_atomic",
      {
        p_outlet_id: OUTLET_ID,
        p_table_id: table.id,
        p_customer_name: customerName.trim() || `Tamu ${table.table_code}`,
        p_payment_method: paymentMethod,
        p_items: payload,
      },
    );

    setSubmitting(false);

    if (rpcError) {
      setError(rpcError.message);
      return;
    }

    setOrderId(String(data));
    setCart([]);
  }

  if (loading) {
    return (
      <main className="min-h-screen bg-neutral-950 text-neutral-300 flex items-center justify-center p-6 text-sm">
        Memuat menu meja {tableCode}...
      </main>
    );
  }

  if (orderId) {
    return (
      <main className="min-h-screen bg-neutral-950 text-neutral-100 flex items-center justify-center p-6">
        <div className="w-full max-w-sm rounded-2xl border border-emerald-500/30 bg-neutral-900 p-6 text-center space-y-4">
          <CheckCircle2 className="w-12 h-12 text-emerald-400 mx-auto" />
          <div className="space-y-1">
            <h1 className="text-lg font-semibold">Pesanan Terkirim!</h1>
            <p className="text-xs text-neutral-400">
              Meja <span className="text-neutral-200">{table?.table_code}</span>{" "}
              • ID {orderId.slice(0, 8)}...
            </p>
          </div>
          <p className="text-xs text-neutral-400">
            Dapur sedang memproses pesananmu.
          </p>
          <button
            onClick={() => setOrderId(null)}
            className="w-full rounded-lg bg-white text-neutral-950 py-2 text-sm font-medium hover:bg-neutral-200"
          >
            Pesan Lagi
          </button>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-neutral-950 text-neutral-100 pb-36">
      <header className="sticky top-0 z-10 border-b border-neutral-800 bg-neutral-950/90 backdrop-blur px-4 py-3 flex items-center justify-between">
        <div>
          <h1 className="text-base font-semibold">RestoDesk</h1>
          <p className="text-xs text-neutral-400">
            Self-Order Meja {table?.table_code ?? tableCode}
          </p>
        </div>
        <span className="rounded-full border border-neutral-700 px-2.5 py-1 text-[11px] text-amber-300">
          {table ? "Aktif" : "Tidak Ditemukan"}
        </span>
      </header>

      <div className="max-w-lg mx-auto p-4 space-y-4">
        {error && (
          <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-300">
            {error}
          </div>
        )}

        <div className="space-y-2.5">
          {menus.map((menu) => (
            <div
              key={menu.id}
              className="rounded-xl border border-neutral-800 bg-neutral-900 p-4 flex items-center justify-between gap-3"
            >
              <div>
                <p className="text-[11px] uppercase tracking-wider text-neutral-400">
                  {menu.category}
                </p>
                <p className="font-medium text-sm">{menu.name}</p>
                <p className="text-xs text-neutral-300 mt-0.5">
                  Rp {Number(menu.price).toLocaleString("id-ID")}
                </p>
              </div>
              <button
                disabled={!table}
                onClick={() => addToCart(menu)}
                className="rounded-lg bg-white text-neutral-950 px-3 py-1.5 text-xs font-medium hover:bg-neutral-200 disabled:opacity-40"
              >
                + Tambah
              </button>
            </div>
          ))}
        </div>

        {cart.length > 0 && (
          <section className="rounded-xl border border-neutral-800 bg-neutral-900 p-4 space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <ShoppingBag className="w-4 h-4 text-amber-400" />
              Ringkasan Pesanan
            </div>

            <input
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder="Nama kamu (opsional)"
              className="w-full rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-2 text-xs"
            />

            <ul className="space-y-2.5">
              {cart.map((item) => (
                <li
                  key={item.menu.id}
                  className="rounded-lg border border-neutral-800 bg-neutral-950 p-3 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-medium">{item.menu.name}</p>
                      <p className="text-[11px] text-neutral-400">
                        Rp{" "}
                        {(item.menu.price * item.quantity).toLocaleString(
                          "id-ID",
                        )}
                      </p>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => updateQty(item.menu.id, -1)}
                        className="p-1 rounded border border-neutral-700"
                      >
                        {item.quantity === 1 ? (
                          <Trash2 className="w-3 h-3 text-red-400" />
                        ) : (
                          <Minus className="w-3 h-3" />
                        )}
                      </button>
                      <span className="w-5 text-center text-xs">
                        {item.quantity}
                      </span>
                      <button
                        onClick={() => updateQty(item.menu.id, 1)}
                        className="p-1 rounded border border-neutral-700"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                  <input
                    value={item.notes}
                    onChange={(e) => updateNotes(item.menu.id, e.target.value)}
                    placeholder="Catatan (less ice, no sugar, dll.)"
                    className="w-full rounded border border-neutral-800 bg-neutral-900 px-2 py-1 text-[11px]"
                  />
                </li>
              ))}
            </ul>

            <div className="flex gap-1.5">
              {PAYMENT_METHODS.map((method) => (
                <button
                  key={method}
                  type="button"
                  onClick={() => setPaymentMethod(method)}
                  className={`flex-1 rounded-lg py-1.5 text-[11px] font-medium border ${
                    paymentMethod === method
                      ? "bg-white text-neutral-950 border-white"
                      : "bg-neutral-950 text-neutral-300 border-neutral-800"
                  }`}
                >
                  {method}
                </button>
              ))}
            </div>
          </section>
        )}
      </div>

      {cart.length > 0 && (
        <div className="fixed bottom-0 inset-x-0 border-t border-neutral-800 bg-neutral-950/95 backdrop-blur p-4">
          <div className="max-w-lg mx-auto flex items-center justify-between gap-4">
            <div>
              <p className="text-[11px] text-neutral-400">Total</p>
              <p className="text-sm font-semibold">
                Rp {subtotal.toLocaleString("id-ID")}
              </p>
            </div>
            <button
              disabled={submitting}
              onClick={handleSubmit}
              className="rounded-lg bg-emerald-500 text-neutral-950 px-5 py-2.5 text-sm font-semibold hover:bg-emerald-400 disabled:opacity-40"
            >
              {submitting ? "Mengirim..." : "Pesan Sekarang"}
            </button>
          </div>
        </div>
      )}
    </main>
  );
}
