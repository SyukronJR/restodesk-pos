"use client";

import { useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { DiningTable, MenuItem, PaymentMethod } from "@/types/database";
import { Minus, Plus, Receipt, ShoppingBag, Trash2 } from "lucide-react";

const OUTLET_ID = "11111111-1111-1111-1111-111111111111";
const PAYMENT_METHODS: PaymentMethod[] = ["QRIS", "CASH", "CARD", "EWALLET"];

interface CartItem {
  menu: MenuItem;
  quantity: number;
  notes: string;
}

export default function PosPage() {
  const supabase = useMemo(() => createClient(), []);

  const [menus, setMenus] = useState<MenuItem[]>([]);
  const [tables, setTables] = useState<DiningTable[]>([]);
  const [selectedTableId, setSelectedTableId] = useState<string>("");
  const [customerName, setCustomerName] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("QRIS");
  const [cart, setCart] = useState<CartItem[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  useEffect(() => {
    async function loadCatalog() {
      const [{ data: menuData }, { data: tableData }] = await Promise.all([
        supabase
          .from("menu_items")
          .select("*")
          .eq("outlet_id", OUTLET_ID)
          .eq("is_available", true)
          .order("name"),
        supabase
          .from("dining_tables")
          .select("*")
          .eq("outlet_id", OUTLET_ID)
          .eq("is_active", true)
          .order("table_code"),
      ]);

      if (menuData) setMenus(menuData as MenuItem[]);
      if (tableData && tableData.length > 0) {
        setTables(tableData as DiningTable[]);
        setSelectedTableId(tableData[0].id);
      }
    }

    loadCatalog();
  }, [supabase]);

  function addToCart(menu: MenuItem) {
    setFeedback(null);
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

  async function handleCheckout() {
    if (cart.length === 0) return;
    setSubmitting(true);
    setFeedback(null);

    const payload = cart.map((item) => ({
      menu_item_id: item.menu.id,
      quantity: item.quantity,
      notes: item.notes.trim() || null,
    }));

    const { data, error } = await supabase.rpc("create_order_atomic", {
      p_outlet_id: OUTLET_ID,
      p_table_id: selectedTableId || null,
      p_customer_name: customerName.trim() || "Walk-in",
      p_payment_method: paymentMethod,
      p_items: payload,
    });

    setSubmitting(false);

    if (error) {
      setFeedback({ type: "err", text: error.message });
      return;
    }

    setCart([]);
    setCustomerName("");
    setFeedback({
      type: "ok",
      text: `Order berhasil dibuat (ID: ${String(data).slice(0, 8)}...) — tiket sudah terkirim ke /kds.`,
    });
  }

  return (
    <div className="min-h-screen bg-neutral-950 text-neutral-100 grid grid-cols-1 lg:grid-cols-3">
      <section className="lg:col-span-2 p-6 space-y-5 border-b lg:border-b-0 lg:border-r border-neutral-800">
        <header className="flex items-center justify-between">
          <div>
            <h1 className="text-xl font-semibold">RestoDesk POS</h1>
            <p className="text-xs text-neutral-400">
              Pilih menu untuk memotong stok atomik & kirim ke KDS
            </p>
          </div>
          <a
            href="/kds"
            className="rounded-lg border border-neutral-700 px-3 py-1.5 text-xs hover:border-neutral-500"
          >
            Buka KDS
          </a>
        </header>

        {feedback && (
          <div
            className={`rounded-lg border px-3 py-2 text-xs ${
              feedback.type === "ok"
                ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                : "border-red-500/40 bg-red-500/10 text-red-300"
            }`}
          >
            {feedback.text}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
          {menus.map((menu) => (
            <button
              key={menu.id}
              onClick={() => addToCart(menu)}
              className="text-left rounded-xl border border-neutral-800 bg-neutral-900 p-4 hover:border-neutral-600 transition space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] uppercase tracking-wider text-neutral-400">
                  {menu.station}
                </span>
                <span className="text-xs text-amber-300">{menu.category}</span>
              </div>
              <p className="font-medium">{menu.name}</p>
              <p className="text-sm text-neutral-300">
                Rp {Number(menu.price).toLocaleString("id-ID")}
              </p>
            </button>
          ))}
        </div>
      </section>

      <aside className="p-6 flex flex-col justify-between gap-6 bg-neutral-900/50">
        <div className="space-y-4">
          <div className="flex items-center gap-2 border-b border-neutral-800 pb-3">
            <ShoppingBag className="w-5 h-5 text-amber-400" />
            <h2 className="font-semibold">Keranjang Pesanan</h2>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[11px] text-neutral-400">Meja</label>
              <select
                value={selectedTableId}
                onChange={(e) => setSelectedTableId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-neutral-700 bg-neutral-950 px-2.5 py-2 text-xs"
              >
                <option value="">Takeaway</option>
                {tables.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.table_code}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-[11px] text-neutral-400">
                Nama Pelanggan
              </label>
              <input
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="Opsional"
                className="mt-1 w-full rounded-lg border border-neutral-700 bg-neutral-950 px-2.5 py-2 text-xs"
              />
            </div>
          </div>

          {cart.length === 0 ? (
            <p className="text-xs text-neutral-500 py-8 text-center">
              Belum ada item dipilih.
            </p>
          ) : (
            <ul className="space-y-3 max-h-[45vh] overflow-y-auto pr-1">
              {cart.map((item) => (
                <li
                  key={item.menu.id}
                  className="rounded-lg border border-neutral-800 bg-neutral-950 p-3 space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-medium">{item.menu.name}</p>
                      <p className="text-xs text-neutral-400">
                        Rp{" "}
                        {(item.menu.price * item.quantity).toLocaleString(
                          "id-ID",
                        )}
                      </p>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => updateQty(item.menu.id, -1)}
                        className="p-1 rounded border border-neutral-700 hover:border-neutral-500"
                      >
                        {item.quantity === 1 ? (
                          <Trash2 className="w-3.5 h-3.5 text-red-400" />
                        ) : (
                          <Minus className="w-3.5 h-3.5" />
                        )}
                      </button>
                      <span className="w-6 text-center text-xs">
                        {item.quantity}
                      </span>
                      <button
                        onClick={() => updateQty(item.menu.id, 1)}
                        className="p-1 rounded border border-neutral-700 hover:border-neutral-500"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <input
                    value={item.notes}
                    onChange={(e) => updateNotes(item.menu.id, e.target.value)}
                    placeholder="Catatan (mis. less ice, no sugar)"
                    className="w-full rounded border border-neutral-800 bg-neutral-900 px-2 py-1 text-xs"
                  />
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="space-y-3 border-t border-neutral-800 pt-4">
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

          <div className="flex items-center justify-between text-sm font-semibold">
            <span>Subtotal</span>
            <span>Rp {subtotal.toLocaleString("id-ID")}</span>
          </div>

          <button
            disabled={cart.length === 0 || submitting}
            onClick={handleCheckout}
            className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-500 text-neutral-950 py-2.5 text-sm font-semibold hover:bg-emerald-400 disabled:opacity-40"
          >
            <Receipt className="w-4 h-4" />
            {submitting ? "Memproses..." : "Proses Order & Potong Stok"}
          </button>
        </div>
      </aside>
    </div>
  );
}
