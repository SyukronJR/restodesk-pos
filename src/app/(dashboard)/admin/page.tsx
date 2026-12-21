"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Poppins } from "next/font/google";
import { createClient } from "@/lib/supabase/client";
import type { Ingredient, MenuItem, Order } from "@/types/database";
import {
  Download,
  ImagePlus,
  PackagePlus,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from "lucide-react";

const poppins = Poppins({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-poppins",
});

type StationType = "BAR" | "HOT_KITCHEN" | "COLD_BAR" | "PASTRY";

const OUTLET_ID = "11111111-1111-1111-1111-111111111111";
const STATIONS: StationType[] = ["BAR", "HOT_KITCHEN", "COLD_BAR", "PASTRY"];

const MENU_CATEGORIES = [
  "Kopi",
  "Matcha & Teh",
  "Non Kopi",
  "Signature & Juice",
  "Makanan Berat",
  "Makanan Ringan",
  "Bakery & Pastry",
  "Dessert",
] as const;

const IMAGE_PRESETS = [
  { label: "Butter Croissant", value: "/images/butter-croissant-kompres.webp" },
  { label: "Iced Latte", value: "/images/iced-latte-kompres.webp" },
] as const;

const DEFAULT_IMAGE = "/images/butter-croissant-kompres.webp";
const LOGO_IMAGE = "/images/logo-restodesk-kompres.webp";

interface MenuItemWithMeta extends Omit<MenuItem, "image_url"> {
  description?: string | null;
  image_url?: string | null;
}

type TabKey = "inventory" | "menu" | "reports";

function parsePrice(raw: string): number {
  const digits = String(raw).replace(/\D/g, "");
  return Number(digits);
}

export default function AdminPage() {
  const supabase = useMemo(() => createClient(), []);

  const [activeTab, setActiveTab] = useState<TabKey>("inventory");
  const [ingredients, setIngredients] = useState<Ingredient[]>([]);
  const [menus, setMenus] = useState<MenuItemWithMeta[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Restock state
  const [restockQty, setRestockQty] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  // New menu state
  const [menuName, setMenuName] = useState("");
  const [category, setCategory] = useState<string>("Makanan Berat");
  const [description, setDescription] = useState("");
  const [imageUrl, setImageUrl] = useState(DEFAULT_IMAGE);
  const [price, setPrice] = useState("");
  const [station, setStation] = useState<StationType>("HOT_KITCHEN");
  const [uploadingImage, setUploadingImage] = useState(false);
  const [savingMenu, setSavingMenu] = useState(false);

  // Edit menu modal state
  const [editingMenu, setEditingMenu] = useState<MenuItemWithMeta | null>(null);
  const [editName, setEditName] = useState("");
  const [editCategory, setEditCategory] = useState<string>("Makanan Berat");
  const [editStation, setEditStation] = useState<StationType>("HOT_KITCHEN");
  const [editPrice, setEditPrice] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editImageUrl, setEditImageUrl] = useState("");
  const [uploadingEditImage, setUploadingEditImage] = useState(false);
  const [updatingMenu, setUpdatingMenu] = useState(false);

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
      setMenus((menuRes.data ?? []) as MenuItemWithMeta[]);
      setOrders((ordRes.data ?? []) as Order[]);
    }
    setLoading(false);
  }, [supabase]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function uploadMenuImage(file: File): Promise<string | null> {
    const allowedTypes = ["image/webp", "image/jpeg", "image/png"];
    if (!allowedTypes.includes(file.type)) {
      setError("Format gambar harus WEBP, JPG, atau PNG.");
      return null;
    }

    if (file.size > 3 * 1024 * 1024) {
      setError("Ukuran gambar maksimal 3 MB.");
      return null;
    }

    const ext =
      file.type === "image/webp"
        ? "webp"
        : file.type === "image/png"
          ? "png"
          : "jpg";

    const baseName = file.name
      .replace(/\.[^/.]+$/, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");

    const filePath = `${OUTLET_ID}/${Date.now()}-${baseName || "menu"}.${ext}`;

    const { error: uploadError } = await supabase.storage
      .from("menu-images")
      .upload(filePath, file, {
        cacheControl: "3600",
        upsert: false,
        contentType: file.type,
      });

    if (uploadError) {
      setError(
        `Upload gagal (${uploadError.message}). Pastikan bucket "menu-images" & policy Storage sudah aktif.`,
      );
      return null;
    }

    const { data: publicData } = supabase.storage
      .from("menu-images")
      .getPublicUrl(filePath);

    setMessage("Gambar berhasil diupload ke Storage.");
    return publicData.publicUrl;
  }

  async function handleUploadFile(file: File) {
    setUploadingImage(true);
    setError(null);
    setMessage(null);
    const url = await uploadMenuImage(file);
    setUploadingImage(false);
    if (url) setImageUrl(url);
  }

  async function handleUploadEditFile(file: File) {
    setUploadingEditImage(true);
    setError(null);
    setMessage(null);
    const url = await uploadMenuImage(file);
    setUploadingEditImage(false);
    if (url) setEditImageUrl(url);
  }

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
    const numericPrice = parsePrice(price);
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
      category: category.trim() || "Makanan Berat",
      description: description.trim() || null,
      image_url: imageUrl.trim() || null,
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
    setDescription("");
    setPrice("");
    setMessage("Menu baru berhasil ditambahkan.");
    await loadAll();
  }

  function openEditModal(menu: MenuItemWithMeta) {
    setEditingMenu(menu);
    setEditName(menu.name);
    setEditCategory(
      MENU_CATEGORIES.includes(
        menu.category as (typeof MENU_CATEGORIES)[number],
      )
        ? menu.category
        : "Makanan Berat",
    );
    setEditStation((menu.station as StationType) || "HOT_KITCHEN");
    setEditPrice(String(menu.price ?? ""));
    setEditDescription(menu.description ?? "");
    setEditImageUrl(menu.image_url ?? DEFAULT_IMAGE);
    setError(null);
  }

  async function handleUpdateMenu(e: React.FormEvent) {
    e.preventDefault();
    if (!editingMenu) return;

    const numericPrice = parsePrice(editPrice);
    if (
      !editName.trim() ||
      !Number.isFinite(numericPrice) ||
      numericPrice <= 0
    ) {
      setError("Nama menu dan harga wajib valid.");
      return;
    }

    setUpdatingMenu(true);
    setError(null);
    setMessage(null);

    const { error: updateError } = await supabase
      .from("menu_items")
      .update({
        name: editName.trim(),
        category: editCategory.trim() || "Makanan Berat",
        station: editStation,
        price: numericPrice,
        description: editDescription.trim() || null,
        image_url: editImageUrl.trim() || null,
      })
      .eq("id", editingMenu.id);

    setUpdatingMenu(false);

    if (updateError) {
      setError(updateError.message);
      return;
    }

    setEditingMenu(null);
    setMessage(`Menu "${editName.trim()}" berhasil diperbarui.`);
    await loadAll();
  }

  async function toggleMenuAvailability(menu: MenuItemWithMeta) {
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

  async function handleDeleteMenu(menu: MenuItemWithMeta) {
    setBusyId(menu.id);
    setError(null);
    setMessage(null);

    const { error: deleteError } = await supabase
      .from("menu_items")
      .delete()
      .eq("id", menu.id);

    setBusyId(null);

    if (deleteError) {
      setError(deleteError.message);
      return;
    }
    if (editingMenu?.id === menu.id) setEditingMenu(null);
    setMessage(`Menu "${menu.name}" dihapus.`);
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
    <main
      className={`${poppins.className} min-h-screen bg-[#FAF8F4] text-[#232A24] p-5 md:p-8 space-y-6`}
    >
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-[#232A24]/12 pb-5">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-lg bg-white border border-[#232A24]/12 p-1.5 flex items-center justify-center shrink-0">
            <img
              src={LOGO_IMAGE}
              alt="Logo RestoDesk"
              className="w-full h-full object-contain"
            />
          </div>
          <div>
            <h1 className="text-xl md:text-2xl font-bold tracking-tight">
              Admin & Inventory
            </h1>
            <p className="text-xs text-[#6B766C]">
              Restock atomik BOM, kelola katalog menu, dan rekap penjualan
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/order/T-01"
            className="rounded-lg border border-[#232A24]/15 bg-white px-3 py-1.5 text-xs font-semibold hover:border-[#5F7E63] hover:text-[#4D6B51]"
          >
            QR Menu
          </Link>
          <Link
            href="/pos"
            className="rounded-lg border border-[#232A24]/15 bg-white px-3 py-1.5 text-xs font-semibold hover:border-[#5F7E63] hover:text-[#4D6B51]"
          >
            POS
          </Link>
          <Link
            href="/kds"
            className="rounded-lg border border-[#232A24]/15 bg-white px-3 py-1.5 text-xs font-semibold hover:border-[#5F7E63] hover:text-[#4D6B51]"
          >
            KDS
          </Link>
          <button
            type="button"
            onClick={loadAll}
            className="rounded-lg border border-[#232A24]/15 bg-white p-2 hover:bg-[#EFECE5]"
            title="Refresh"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>
      </header>

      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-xl border border-[#232A24]/12 bg-white p-4 shadow-2xs">
          <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-[#6B766C]">
            Total Omzet (100 order terakhir)
          </p>
          <p className="text-xl font-bold mt-1 tabular-nums text-[#232A24]">
            Rp {totalRevenue.toLocaleString("id-ID")}
          </p>
        </div>
        <div className="rounded-xl border border-[#232A24]/12 bg-white p-4 shadow-2xs">
          <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-[#6B766C]">
            Jumlah Order
          </p>
          <p className="text-xl font-bold mt-1 tabular-nums text-[#232A24]">
            {orders.length}
          </p>
        </div>
        <div className="rounded-xl border border-[#232A24]/12 bg-white p-4 shadow-2xs">
          <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-[#6B766C]">
            Stok Menipis / Kritis
          </p>
          <p className="text-xl font-bold mt-1 tabular-nums text-[#9A6716]">
            {lowStockCount} item
          </p>
        </div>
      </section>

      {message && (
        <div className="rounded-lg border border-[#5F7E63]/35 bg-[#EFF5F0] px-4 py-2.5 text-xs font-medium text-[#365239]">
          {message}
        </div>
      )}
      {error && (
        <div className="rounded-lg border border-[#B04B42]/35 bg-[#B04B42]/10 px-4 py-2.5 text-xs font-medium text-[#8A332C]">
          {error}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {(
          [
            ["inventory", "Inventory & Restock"],
            ["menu", "Menu & Katalog"],
            ["reports", "Laporan Order"],
          ] as [TabKey, string][]
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setActiveTab(key)}
            className={`rounded-lg px-4 py-2 text-xs font-semibold border transition-colors ${
              activeTab === key
                ? "bg-[#5F7E63] text-white border-[#5F7E63]"
                : "bg-white text-[#4A554C] border-[#232A24]/12 hover:border-[#5F7E63]/50"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {loading ? (
        <p className="text-sm text-[#6B766C]">Memuat data...</p>
      ) : activeTab === "inventory" ? (
        <div className="rounded-xl border border-[#232A24]/12 bg-white overflow-x-auto shadow-2xs">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#232A24]/10 bg-[#FAF8F4] text-[#5C675E] uppercase tracking-[0.06em] text-[10px]">
              <tr>
                <th className="p-3.5">Bahan Baku</th>
                <th className="p-3.5">Stok Saat Ini</th>
                <th className="p-3.5">Unit</th>
                <th className="p-3.5">Restock</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#232A24]/10">
              {ingredients.map((ing) => (
                <tr key={ing.id}>
                  <td className="p-3.5 font-semibold">{ing.name}</td>
                  <td className="p-3.5 tabular-nums">
                    {Number(ing.current_stock).toLocaleString("id-ID")}
                  </td>
                  <td className="p-3.5 text-[#6B766C]">{ing.unit}</td>
                  <td className="p-3.5">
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
                        className="w-24 rounded-lg border border-[#232A24]/15 bg-[#FAF8F4] px-2.5 py-1.5 text-xs tabular-nums focus:outline-none focus:border-[#5F7E63]"
                      />
                      <button
                        type="button"
                        disabled={busyId === ing.id}
                        onClick={() => handleRestock(ing.id)}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#46634A] text-white px-3 py-1.5 font-semibold hover:bg-[#3A533E] disabled:opacity-40"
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
            className="rounded-xl border border-[#232A24]/12 bg-white p-5 space-y-3.5 h-fit shadow-2xs"
          >
            <h2 className="text-sm font-bold flex items-center gap-1.5">
              <Plus className="w-4 h-4 text-[#5F7E63]" />
              Tambah Menu Baru
            </h2>

            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-[#5C675E]">
                Nama Menu *
              </label>
              <input
                required
                value={menuName}
                onChange={(e) => setMenuName(e.target.value)}
                placeholder="Mis. Nasi Goreng Kampung / Matcha Latte"
                className="w-full rounded-lg border border-[#232A24]/15 bg-[#FAF8F4] px-3 py-2 text-xs focus:outline-none focus:border-[#5F7E63] focus:bg-white"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-[#5C675E]">
                  Kategori
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full rounded-lg border border-[#232A24]/15 bg-[#FAF8F4] px-2.5 py-2 text-xs focus:outline-none focus:border-[#5F7E63]"
                >
                  {MENU_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-[#5C675E]">
                  Stasiun KDS
                </label>
                <select
                  value={station}
                  onChange={(e) => setStation(e.target.value as StationType)}
                  className="w-full rounded-lg border border-[#232A24]/15 bg-[#FAF8F4] px-2.5 py-2 text-xs focus:outline-none focus:border-[#5F7E63]"
                >
                  {STATIONS.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-[#5C675E]">
                Harga (Rp) *
              </label>
              <input
                required
                type="number"
                min="1000"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                placeholder="35000"
                className="w-full rounded-lg border border-[#232A24]/15 bg-[#FAF8F4] px-3 py-2 text-xs tabular-nums focus:outline-none focus:border-[#5F7E63] focus:bg-white"
              />
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-[#5C675E]">
                Deskripsi Singkat
              </label>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Jelaskan bahan utama, rasa, atau penyajian..."
                className="w-full rounded-lg border border-[#232A24]/15 bg-[#FAF8F4] px-3 py-2 text-xs focus:outline-none focus:border-[#5F7E63] focus:bg-white"
              />
            </div>

            <div className="space-y-2">
              <label className="text-[11px] font-semibold text-[#5C675E]">
                Gambar Menu
              </label>

              {imageUrl && (
                <div className="aspect-[4/3] w-full overflow-hidden rounded-lg border border-[#232A24]/12 bg-[#FAF8F4]">
                  <img
                    src={imageUrl}
                    alt="Preview menu"
                    className="w-full h-full object-cover"
                  />
                </div>
              )}

              <div className="flex flex-wrap gap-1.5">
                {IMAGE_PRESETS.map((preset) => (
                  <button
                    key={preset.value}
                    type="button"
                    onClick={() => setImageUrl(preset.value)}
                    className={`rounded-md px-2.5 py-1 text-[10px] font-medium border ${
                      imageUrl === preset.value
                        ? "bg-[#5F7E63] text-white border-[#5F7E63]"
                        : "bg-[#FAF8F4] text-[#4A554C] border-[#232A24]/15"
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
                <label className="inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[10px] font-semibold border border-[#232A24]/20 bg-white cursor-pointer hover:bg-[#FAF8F4]">
                  <ImagePlus className="w-3 h-3" />
                  {uploadingImage ? "Uploading..." : "Upload File"}
                  <input
                    type="file"
                    accept="image/webp,image/jpeg,image/png"
                    className="hidden"
                    disabled={uploadingImage}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) handleUploadFile(file);
                    }}
                  />
                </label>
              </div>

              <input
                value={imageUrl}
                onChange={(e) => setImageUrl(e.target.value)}
                placeholder="/images/nama-menu.webp atau URL gambar"
                className="w-full rounded-lg border border-[#232A24]/15 bg-[#FAF8F4] px-3 py-2 text-[11px] focus:outline-none focus:border-[#5F7E63] focus:bg-white"
              />
            </div>

            <button
              type="submit"
              disabled={savingMenu || uploadingImage}
              className="w-full rounded-lg bg-[#46634A] text-white py-2.5 text-xs font-semibold uppercase tracking-[0.1em] hover:bg-[#3A533E] disabled:opacity-40"
            >
              {savingMenu ? "Menyimpan..." : "Simpan Menu"}
            </button>
          </form>

          <div className="lg:col-span-2 rounded-xl border border-[#232A24]/12 bg-white overflow-x-auto shadow-2xs">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#232A24]/10 bg-[#FAF8F4] text-[#5C675E] uppercase tracking-[0.06em] text-[10px]">
                <tr>
                  <th className="p-3.5">Menu</th>
                  <th className="p-3.5">Kategori</th>
                  <th className="p-3.5">Stasiun</th>
                  <th className="p-3.5">Harga</th>
                  <th className="p-3.5">Status</th>
                  <th className="p-3.5 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#232A24]/10">
                {menus.map((m) => (
                  <tr key={m.id}>
                    <td className="p-3.5">
                      <div className="flex items-center gap-3">
                        <img
                          src={m.image_url || DEFAULT_IMAGE}
                          alt={m.name}
                          className="w-11 h-11 rounded-md object-cover border border-[#232A24]/10 shrink-0"
                        />
                        <div className="min-w-0">
                          <p className="font-semibold text-[#232A24]">
                            {m.name}
                          </p>
                          {m.description && (
                            <p className="text-[11px] text-[#6B766C] line-clamp-1">
                              {m.description}
                            </p>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="p-3.5 text-[#5C675E]">{m.category}</td>
                    <td className="p-3.5 text-[#5C675E]">{m.station}</td>
                    <td className="p-3.5 font-semibold tabular-nums">
                      Rp {Number(m.price).toLocaleString("id-ID")}
                    </td>
                    <td className="p-3.5">
                      <button
                        type="button"
                        disabled={busyId === m.id}
                        onClick={() => toggleMenuAvailability(m)}
                        className={`rounded-md px-2.5 py-1 text-[11px] font-semibold ${
                          m.is_available
                            ? "bg-[#EFF5F0] text-[#3B5B3F] border border-[#5F7E63]/30"
                            : "bg-[#EFECE5] text-[#6B766C]"
                        }`}
                      >
                        {m.is_available ? "Tersedia" : "Habis"}
                      </button>
                    </td>
                    <td className="p-3.5 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          disabled={busyId === m.id}
                          onClick={() => openEditModal(m)}
                          className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold text-[#46634A] hover:bg-[#EFF5F0]"
                          title="Edit menu"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          Edit
                        </button>
                        <button
                          type="button"
                          disabled={busyId === m.id}
                          onClick={() => handleDeleteMenu(m)}
                          className="p-1.5 rounded-md text-[#B04B42] hover:bg-[#B04B42]/10"
                          title="Hapus menu"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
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
              type="button"
              onClick={exportCsv}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#46634A] text-white px-3.5 py-2 text-xs font-semibold hover:bg-[#3A533E]"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>
          </div>
          <div className="rounded-xl border border-[#232A24]/12 bg-white overflow-x-auto shadow-2xs">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#232A24]/10 bg-[#FAF8F4] text-[#5C675E] uppercase tracking-[0.06em] text-[10px]">
                <tr>
                  <th className="p-3.5">No. Order</th>
                  <th className="p-3.5">Pelanggan</th>
                  <th className="p-3.5">Bayar</th>
                  <th className="p-3.5">Status</th>
                  <th className="p-3.5">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#232A24]/10">
                {orders.map((o) => (
                  <tr key={o.id}>
                    <td className="p-3.5 font-mono font-semibold">
                      #{o.order_number ?? "-"}
                    </td>
                    <td className="p-3.5">{o.customer_name ?? "-"}</td>
                    <td className="p-3.5 text-[#5C675E]">{o.payment_method}</td>
                    <td className="p-3.5 font-medium">{o.status}</td>
                    <td className="p-3.5 font-semibold tabular-nums">
                      Rp {Number(o.total_amount ?? 0).toLocaleString("id-ID")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {editingMenu && (
        <div className="fixed inset-0 z-40 bg-[#232A24]/45 flex items-center justify-center p-4">
          <form
            onSubmit={handleUpdateMenu}
            className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-xl border border-[#232A24]/15 bg-white p-5 space-y-3.5 shadow-lg"
          >
            <div className="flex items-center justify-between border-b border-[#232A24]/10 pb-2.5">
              <h3 className="text-sm font-bold text-[#232A24]">Edit Menu</h3>
              <button
                type="button"
                onClick={() => setEditingMenu(null)}
                aria-label="Tutup modal edit"
                className="p-1 rounded-md text-[#6B766C] hover:text-[#232A24] hover:bg-[#EFECE5]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-[#5C675E]">
                Nama Menu *
              </label>
              <input
                required
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                className="w-full rounded-lg border border-[#232A24]/15 bg-[#FAF8F4] px-3 py-2 text-xs focus:outline-none focus:border-[#5F7E63] focus:bg-white"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-[#5C675E]">
                  Kategori
                </label>
                <select
                  value={editCategory}
                  onChange={(e) => setEditCategory(e.target.value)}
                  className="w-full rounded-lg border border-[#232A24]/15 bg-[#FAF8F4] px-2.5 py-2 text-xs focus:outline-none focus:border-[#5F7E63]"
                >
                  {MENU_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-[#5C675E]">
                  Stasiun KDS
                </label>
                <select
                  value={editStation}
                  onChange={(e) =>
                    setEditStation(e.target.value as StationType)
                  }
                  className="w-full rounded-lg border border-[#232A24]/15 bg-[#FAF8F4] px-2.5 py-2 text-xs focus:outline-none focus:border-[#5F7E63]"
                >
                  {STATIONS.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-[#5C675E]">
                Harga (Rp) *
              </label>
              <input
                required
                type="number"
                min="1000"
                value={editPrice}
                onChange={(e) => setEditPrice(e.target.value)}
                className="w-full rounded-lg border border-[#232A24]/15 bg-[#FAF8F4] px-3 py-2 text-xs tabular-nums focus:outline-none focus:border-[#5F7E63] focus:bg-white"
              />
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-[#5C675E]">
                Deskripsi Singkat
              </label>
              <textarea
                rows={2}
                value={editDescription}
                onChange={(e) => setEditDescription(e.target.value)}
                className="w-full rounded-lg border border-[#232A24]/15 bg-[#FAF8F4] px-3 py-2 text-xs focus:outline-none focus:border-[#5F7E63] focus:bg-white"
              />
            </div>

            <div className="space-y-2">
              <label className="text-[11px] font-semibold text-[#5C675E]">
                Gambar Menu
              </label>
              {editImageUrl && (
                <div className="aspect-[4/3] w-full overflow-hidden rounded-lg border border-[#232A24]/12 bg-[#FAF8F4]">
                  <img
                    src={editImageUrl}
                    alt="Preview edit menu"
                    className="w-full h-full object-cover"
                  />
                </div>
              )}
              <div className="flex flex-wrap gap-1.5">
                {IMAGE_PRESETS.map((preset) => (
                  <button
                    key={preset.value}
                    type="button"
                    onClick={() => setEditImageUrl(preset.value)}
                    className={`rounded-md px-2.5 py-1 text-[10px] font-medium border ${
                      editImageUrl === preset.value
                        ? "bg-[#5F7E63] text-white border-[#5F7E63]"
                        : "bg-[#FAF8F4] text-[#4A554C] border-[#232A24]/15"
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
                <label className="inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[10px] font-semibold border border-[#232A24]/20 bg-white cursor-pointer hover:bg-[#FAF8F4]">
                  <ImagePlus className="w-3 h-3" />
                  {uploadingEditImage ? "Uploading..." : "Upload File"}
                  <input
                    type="file"
                    accept="image/webp,image/jpeg,image/png"
                    className="hidden"
                    disabled={uploadingEditImage}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) handleUploadEditFile(file);
                    }}
                  />
                </label>
              </div>
              <input
                value={editImageUrl}
                onChange={(e) => setEditImageUrl(e.target.value)}
                placeholder="/images/nama-menu.webp atau URL gambar"
                className="w-full rounded-lg border border-[#232A24]/15 bg-[#FAF8F4] px-3 py-2 text-[11px] focus:outline-none focus:border-[#5F7E63] focus:bg-white"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-[#232A24]/10">
              <button
                type="button"
                onClick={() => setEditingMenu(null)}
                className="rounded-lg border border-[#232A24]/15 px-3.5 py-2 text-xs font-medium hover:bg-[#FAF8F4]"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={updatingMenu || uploadingEditImage}
                className="rounded-lg bg-[#46634A] text-white px-4 py-2 text-xs font-semibold hover:bg-[#3A533E] disabled:opacity-40"
              >
                {updatingMenu ? "Menyimpan..." : "Simpan Perubahan"}
              </button>
            </div>
          </form>
        </div>
      )}
    </main>
  );
}
