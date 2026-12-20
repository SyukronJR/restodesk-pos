"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import type {
  Ingredient,
  MenuItem,
  Order,
  StationType,
} from "@/types/database";
import { Download, PackagePlus, Plus, RefreshCw } from "lucide-react";

const OUTLET_ID = "11111111-1111-1111-1111-111111111111";
const STATIONS: StationType[] = ["BAR", "HOT_KITCHEN", "COLD_BAR", "PASTRY"];

type TabKey = "inventory" | "menu" | "reports";

export default function AdminPage() {
  const supabase = useMemo(() => createClient(), []);

  const [activeTab, setActiveTab] = useState<TabKey>("inventory");
  const [ingredients, setIngredients] = useState<Ingredient[]>([]);
  const [menus, setMenus] = useState<MenuItem[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Restock state
  const [restockQty, setRestockQty] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  // New menu state
  const [menuName, setMenuName] = useState("");
  const [category, setCategory] = useState("Coffee");
  const [price, setPrice] = useState("");
  const [station, setStation] = useState<StationType>("BAR");
  const [savingMenu, setSavingMenu] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);

    const [ingRes, menuRes, ordRes] = await Promise.all([
      supabase
        .from("ingredients")
        .select("*")
        .eq("outlet_id", OUTLET_ID)
        .order("name"),
      supabase
        .from("menu_items")
        .select("*")
        .eq("outlet_id", OUTLET_ID)
        .order("category")
        .order("name"),
      supabase
        .from("orders")
        .select("*")
        .eq("outlet_id", OUTLET_ID)
        .order("created_at", { ascending: false })
        .limit(100),
    ]);

    if (ingRes.error || menuRes.error || ordRes.error) {
      setError(
        ingRes.error?.message ||
          menuRes.error?.message ||
          ordRes.error?.message ||
          "Gagal memuat data admin.",
      );
    } else {
      setIngredients((ingRes.data ?? []) as Ingredient[]);
      setMenus((menuRes.data ?? []) as MenuItem[]);
      setOrders((ordRes.data ?? []) as Order[]);
    }
    setLoading(false);
  }, [supabase]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function handleRestock(ingredientId: string) {
    const raw = restockQty[ingredientId] ?? "";
    const qty = Number(raw);
    if (!Number.isFinite(qty) || qty <= 0) {
      setError("Masukkan jumlah restock lebih dari 0.");
      return;
    }

    setBusyId(ingredientId);
    setError(null);
    setMessage(null);

    const { error: rpcError } = await supabase.rpc(
      "restock_ingredient_atomic",
      {
        p_ingredient_id: ingredientId,
        p_added_qty: qty,
      },
    );

    setBusyId(null);

    if (rpcError) {
      setError(rpcError.message);
      return;
    }

    setRestockQty((prev) => ({ ...prev, [ingredientId]: "" }));
    setMessage(`Restock +${qty} berhasil.`);
    await loadAll();
  }

  async function handleCreateMenu(e: React.FormEvent) {
    e.preventDefault();
    const numericPrice = Number(price);
    if (
      !menuName.trim() ||
      !Number.isFinite(numericPrice) ||
      numericPrice <= 0
    ) {
      setError("Nama menu dan harga wajib valid.");
      return;
    }

    setSavingMenu(true);
    setError(null);
    setMessage(null);

    const { error: insertError } = await supabase.from("menu_items").insert({
      outlet_id: OUTLET_ID,
      name: menuName.trim(),
      category: category.trim() || "General",
      price: numericPrice,
      station,
      is_available: true,
    });

    setSavingMenu(false);

    if (insertError) {
      setError(insertError.message);
      return;
    }

    setMenuName("");
    setPrice("");
    setMessage("Menu baru berhasil ditambahkan.");
    await loadAll();
  }

  async function toggleMenuAvailability(menu: MenuItem) {
    setBusyId(menu.id);
    setError(null);

    const { error: updateError } = await supabase
      .from("menu_items")
      .update({ is_available: !menu.is_available })
      .eq("id", menu.id);

    setBusyId(null);

    if (updateError) {
      setError(updateError.message);
      return;
    }
    await loadAll();
  }

  const totalRevenue = orders.reduce(
    (sum, o) => sum + Number(o.total_amount ?? 0),
    0,
  );
  const lowStockCount = ingredients.filter(
    (i) => Number(i.current_stock) <= Number(i.min_stock ?? 0),
  ).length;

  function exportCsv() {
    const header =
      "order_number,customer_name,payment_method,status,total_amount,created_at";
    const rows = orders.map((o) =>
      [
        o.order_number ?? "",
        `"${(o.customer_name ?? "").replace(/"/g, '""')}"`,
        o.payment_method ?? "",
        o.status ?? "",
        o.total_amount ?? 0,
        o.created_at ?? "",
      ].join(","),
    );
    const csv = [header, ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `restodesk-orders-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <main className="min-h-screen bg-neutral-950 text-neutral-100 p-6 space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-neutral-800 pb-4">
        <div>
          <h1 className="text-xl font-semibold">Admin & Inventory</h1>
          <p className="text-xs text-neutral-400">
            Restock atomik BOM, kelola katalog menu, dan rekap penjualan
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/pos"
            className="rounded-lg border border-neutral-700 px-3 py-1.5 text-xs hover:bg-neutral-900"
          >
            POS
          </Link>
          <Link
            href="/kds"
            className="rounded-lg border border-neutral-700 px-3 py-1.5 text-xs hover:bg-neutral-900"
          >
            KDS
          </Link>
          <button
            onClick={loadAll}
            className="rounded-lg border border-neutral-700 p-2 hover:bg-neutral-900"
            title="Refresh"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>
      </header>

      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-xl border border-neutral-800 bg-neutral-900 p-4">
          <p className="text-xs text-neutral-400">
            Total Omzet (100 order terakhir)
          </p>
          <p className="text-lg font-semibold mt-1">
            Rp {totalRevenue.toLocaleString("id-ID")}
          </p>
        </div>
        <div className="rounded-xl border border-neutral-800 bg-neutral-900 p-4">
          <p className="text-xs text-neutral-400">Jumlah Order</p>
          <p className="text-lg font-semibold mt-1">{orders.length}</p>
        </div>
        <div className="rounded-xl border border-neutral-800 bg-neutral-900 p-4">
          <p className="text-xs text-neutral-400">Stok Menipis / Kritis</p>
          <p className="text-lg font-semibold mt-1 text-amber-300">
            {lowStockCount} item
          </p>
        </div>
      </section>

      {message && (
        <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">
          {message}
        </div>
      )}
      {error && (
        <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-300">
          {error}
        </div>
      )}

      <div className="flex gap-2">
        {(
          [
            ["inventory", "Inventory & Restock"],
            ["menu", "Menu & Katalog"],
            ["reports", "Laporan Order"],
          ] as [TabKey, string][]
        ).map(([key, label]) => (
          <button
            key={key}
            onClick={() => setActiveTab(key)}
            className={`rounded-lg px-3.5 py-2 text-xs font-medium border ${
              activeTab === key
                ? "bg-white text-neutral-950 border-white"
                : "bg-neutral-900 text-neutral-300 border-neutral-800"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {loading ? (
        <p className="text-sm text-neutral-400">Memuat data...</p>
      ) : activeTab === "inventory" ? (
        <div className="rounded-xl border border-neutral-800 bg-neutral-900 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-neutral-800 text-neutral-400">
              <tr>
                <th className="p-3">Bahan Baku</th>
                <th className="p-3">Stok Saat Ini</th>
                <th className="p-3">Unit</th>
                <th className="p-3">Restock</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-800">
              {ingredients.map((ing) => (
                <tr key={ing.id}>
                  <td className="p-3 font-medium">{ing.name}</td>
                  <td className="p-3">
                    {Number(ing.current_stock).toLocaleString("id-ID")}
                  </td>
                  <td className="p-3 text-neutral-400">{ing.unit}</td>
                  <td className="p-3">
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min="1"
                        step="any"
                        placeholder="+qty"
                        value={restockQty[ing.id] ?? ""}
                        onChange={(e) =>
                          setRestockQty((prev) => ({
                            ...prev,
                            [ing.id]: e.target.value,
                          }))
                        }
                        className="w-24 rounded border border-neutral-700 bg-neutral-950 px-2 py-1 text-xs"
                      />
                      <button
                        disabled={busyId === ing.id}
                        onClick={() => handleRestock(ing.id)}
                        className="inline-flex items-center gap-1 rounded bg-emerald-500 text-neutral-950 px-2.5 py-1 font-medium hover:bg-emerald-400 disabled:opacity-40"
                      >
                        <PackagePlus className="w-3.5 h-3.5" />
                        Tambah
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : activeTab === "menu" ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <form
            onSubmit={handleCreateMenu}
            className="rounded-xl border border-neutral-800 bg-neutral-900 p-4 space-y-3 h-fit"
          >
            <h2 className="text-sm font-semibold flex items-center gap-1.5">
              <Plus className="w-4 h-4 text-amber-400" />
              Tambah Menu Baru
            </h2>
            <input
              required
              value={menuName}
              onChange={(e) => setMenuName(e.target.value)}
              placeholder="Nama menu (mis. Matcha Latte)"
              className="w-full rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-2 text-xs"
            />
            <input
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              placeholder="Kategori (Coffee, Bakery, dll.)"
              className="w-full rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-2 text-xs"
            />
            <input
              required
              type="number"
              min="1000"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              placeholder="Harga (Rp)"
              className="w-full rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-2 text-xs"
            />
            <select
              value={station}
              onChange={(e) => setStation(e.target.value as StationType)}
              className="w-full rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-2 text-xs"
            >
              {STATIONS.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <button
              disabled={savingMenu}
              className="w-full rounded-lg bg-white text-neutral-950 py-2 text-xs font-semibold hover:bg-neutral-200 disabled:opacity-40"
            >
              {savingMenu ? "Menyimpan..." : "Simpan Menu"}
            </button>
          </form>

          <div className="lg:col-span-2 rounded-xl border border-neutral-800 bg-neutral-900 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-neutral-800 text-neutral-400">
                <tr>
                  <th className="p-3">Menu</th>
                  <th className="p-3">Kategori</th>
                  <th className="p-3">Stasiun</th>
                  <th className="p-3">Harga</th>
                  <th className="p-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-800">
                {menus.map((m) => (
                  <tr key={m.id}>
                    <td className="p-3 font-medium">{m.name}</td>
                    <td className="p-3 text-neutral-400">{m.category}</td>
                    <td className="p-3 text-neutral-400">{m.station}</td>
                    <td className="p-3">
                      Rp {Number(m.price).toLocaleString("id-ID")}
                    </td>
                    <td className="p-3">
                      <button
                        disabled={busyId === m.id}
                        onClick={() => toggleMenuAvailability(m)}
                        className={`rounded px-2 py-1 text-[11px] font-medium ${
                          m.is_available
                            ? "bg-emerald-500/20 text-emerald-300"
                            : "bg-neutral-800 text-neutral-400"
                        }`}
                      >
                        {m.is_available ? "Tersedia" : "Habis"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex justify-end">
            <button
              onClick={exportCsv}
              className="inline-flex items-center gap-1.5 rounded-lg bg-white text-neutral-950 px-3 py-1.5 text-xs font-medium hover:bg-neutral-200"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>
          </div>
          <div className="rounded-xl border border-neutral-800 bg-neutral-900 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-neutral-800 text-neutral-400">
                <tr>
                  <th className="p-3">No. Order</th>
                  <th className="p-3">Pelanggan</th>
                  <th className="p-3">Bayar</th>
                  <th className="p-3">Status</th>
                  <th className="p-3">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-800">
                {orders.map((o) => (
                  <tr key={o.id}>
                    <td className="p-3 font-mono">#{o.order_number ?? "-"}</td>
                    <td className="p-3">{o.customer_name ?? "-"}</td>
                    <td className="p-3 text-neutral-400">{o.payment_method}</td>
                    <td className="p-3">{o.status}</td>
                    <td className="p-3">
                      Rp {Number(o.total_amount ?? 0).toLocaleString("id-ID")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </main>
  );
}
