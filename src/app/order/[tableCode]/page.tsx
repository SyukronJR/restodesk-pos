"use client";

import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { Poppins } from "next/font/google";
import { createClient } from "@/lib/supabase/client";
import type { DiningTable, MenuItem, PaymentMethod } from "@/types/database";
import {
  CheckCircle2,
  Menu,
  Minus,
  PanelLeftClose,
  PanelRightClose,
  Plus,
  ShoppingBag,
  Trash2,
  Upload,
  X,
} from "lucide-react";

const poppins = Poppins({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-poppins",
});

const OUTLET_ID = "11111111-1111-1111-1111-111111111111";
const PAYMENT_METHODS: PaymentMethod[] = ["QRIS", "CASH"];
const QRIS_IMAGE = "/images/qris-outlet.webp";

const LOGO_IMAGE = "/images/logo-restodesk-kompres.webp";
const DEFAULT_MENU_IMAGE = "/images/butter-croissant-kompres.webp";
const DEFAULT_COFFEE_IMAGE = "/images/iced-latte-kompres.webp";

type MainGroup = "ALL" | "DRINKS" | "FOOD";

interface MenuItemWithMeta extends Omit<MenuItem, "image_url"> {
  description?: string | null;
  image_url?: string | null;
}

interface SubNavItem {
  id: string;
  label: string;
  group: Exclude<MainGroup, "ALL">;
}

const SUB_NAV: SubNavItem[] = [
  // Minuman
  { id: "coffee", label: "Kopi", group: "DRINKS" },
  { id: "matcha-tea", label: "Matcha & Teh", group: "DRINKS" },
  { id: "non-coffee", label: "Non Kopi", group: "DRINKS" },
  { id: "signature-juice", label: "Signature & Juice", group: "DRINKS" },
  // Makanan
  { id: "mains", label: "Makanan Berat", group: "FOOD" },
  { id: "snacks", label: "Makanan Ringan", group: "FOOD" },
  { id: "bakery", label: "Bakery & Pastry", group: "FOOD" },
  { id: "dessert", label: "Dessert", group: "FOOD" },
];

function normalizeCategory(raw?: string | null): string {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return "Menu";
  const lower = trimmed.toLowerCase();
  if (lower === "coffee" || lower === "kopi") return "Kopi";
  if (lower === "bakery" || lower === "pastry" || lower === "bakery & pastry") {
    return "Bakery & Pastry";
  }
  return trimmed;
}

const FALLBACK_DESCRIPTIONS: Record<string, string> = {
  "butter croissant":
    "Pastry berlapis renyah dengan aroma butter hangat, pas untuk teman ngopi.",
  "iced latte":
    "Espresso house blend yang seimbang dengan susu dingin dan es batu.",
};

function getMenuImage(menu: MenuItemWithMeta): string {
  if (menu.image_url && menu.image_url.trim()) {
    return menu.image_url
      .replace("/images/butter-croissant.jpeg", DEFAULT_MENU_IMAGE)
      .replace("/images/iced-latte.jpeg", DEFAULT_COFFEE_IMAGE);
  }
  const key = menu.name.toLowerCase();
  if (key.includes("croissant") || menu.station === "PASTRY") {
    return DEFAULT_MENU_IMAGE;
  }
  if (
    key.includes("latte") ||
    key.includes("coffee") ||
    key.includes("kopi") ||
    menu.station === "BAR"
  ) {
    return DEFAULT_COFFEE_IMAGE;
  }
  return DEFAULT_MENU_IMAGE;
}

function getMenuDescription(menu: MenuItemWithMeta): string {
  if (menu.description && menu.description.trim()) return menu.description;
  const key = menu.name.toLowerCase();
  if (FALLBACK_DESCRIPTIONS[key]) return FALLBACK_DESCRIPTIONS[key];
  if (menu.station === "PASTRY") {
    return "Dipanggang segar dengan tekstur lembut di dalam dan renyah di luar.";
  }
  if (menu.station === "BAR" || menu.station === "COLD_BAR") {
    return "Diracik fresh saat dipesan dengan takaran seimbang.";
  }
  return "Disajikan hangat untuk menemani waktu santai di meja.";
}

function classifyMenu(menu: MenuItemWithMeta): {
  group: Exclude<MainGroup, "ALL">;
  subId: string;
} {
  const category = normalizeCategory(menu.category);
  const hay =
    `${category} ${menu.name ?? ""} ${menu.station ?? ""}`.toLowerCase();

  if (
    menu.station === "BAR" ||
    menu.station === "COLD_BAR" ||
    /\b(coffee|kopi|latte|espresso|matcha|tea|teh|juice|jus|soda|drink|milk)\b/.test(
      hay,
    )
  ) {
    if (/matcha|tea|teh|cascara/.test(hay))
      return { group: "DRINKS", subId: "matcha-tea" };
    if (/coffee|kopi|espresso|latte|cold brew/.test(hay))
      return { group: "DRINKS", subId: "coffee" };
    if (/juice|jus|soda|signature|mocktail/.test(hay))
      return { group: "DRINKS", subId: "signature-juice" };
    return { group: "DRINKS", subId: "non-coffee" };
  }

  if (/dessert|cake|gelato|sweet/.test(hay))
    return { group: "FOOD", subId: "dessert" };
  if (/bakery|pastry|croissant|bread|roti/.test(hay))
    return { group: "FOOD", subId: "bakery" };
  if (/snack|ringan|fries|toast/.test(hay))
    return { group: "FOOD", subId: "snacks" };
  return { group: "FOOD", subId: "mains" };
}

interface CartItem {
  menu: MenuItemWithMeta;
  quantity: number;
  notes: string;
}

function QrOrderContent() {
  const params = useParams<{ tableCode: string }>();
  const tableCode = decodeURIComponent(params?.tableCode ?? "").toUpperCase();
  const supabase = useMemo(() => createClient(), []);
  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const mobileNameInputRef = useRef<HTMLInputElement | null>(null);

  const [table, setTable] = useState<DiningTable | null>(null);
  const [menus, setMenus] = useState<MenuItemWithMeta[]>([]);
  const [loading, setLoading] = useState(true);

  const [mainGroup, setMainGroup] = useState<MainGroup>("ALL");
  const [activeSubId, setActiveSubId] = useState<string | null>(null);

  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [orderPanelOpen, setOrderPanelOpen] = useState(true);
  const [cartOpen, setCartOpen] = useState(false);

  const [cart, setCart] = useState<CartItem[]>([]);
  const [customerName, setCustomerName] = useState("");
  const [nameError, setNameError] = useState<string | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("QRIS");
  const [lastPaymentMethod, setLastPaymentMethod] =
    useState<PaymentMethod>("QRIS");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [orderId, setOrderId] = useState<string | null>(null);

  const [qrisModalOpen, setQrisModalOpen] = useState(false);
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [proofPreview, setProofPreview] = useState<string | null>(null);
  const [proofError, setProofError] = useState<string | null>(null);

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

      if (menuData) setMenus(menuData as MenuItemWithMeta[]);
      setLoading(false);
    }

    if (tableCode) load();
  }, [supabase, tableCode]);

  const enrichedMenus = useMemo(
    () =>
      menus.map((menu) => ({
        menu,
        ...classifyMenu(menu),
      })),
    [menus],
  );

  const visibleSubNav = useMemo(() => {
    if (mainGroup === "DRINKS")
      return SUB_NAV.filter((s) => s.group === "DRINKS");
    if (mainGroup === "FOOD") return SUB_NAV.filter((s) => s.group === "FOOD");
    return SUB_NAV;
  }, [mainGroup]);

  const filteredMenus = useMemo(() => {
    return enrichedMenus.filter((item) => {
      if (mainGroup !== "ALL" && item.group !== mainGroup) return false;
      if (activeSubId && item.subId !== activeSubId) return false;
      return true;
    });
  }, [enrichedMenus, mainGroup, activeSubId]);

  const groupedSections = useMemo(() => {
    const map = new Map<string, MenuItemWithMeta[]>();
    for (const item of filteredMenus) {
      const key = normalizeCategory(item.menu.category);
      const list = map.get(key) ?? [];
      list.push(item.menu);
      map.set(key, list);
    }
    return Array.from(map.entries());
  }, [filteredMenus]);

  function addToCart(menu: MenuItemWithMeta) {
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

  function getQtyInCart(menuId: string) {
    return cart.find((c) => c.menu.id === menuId)?.quantity ?? 0;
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

  function handleProofChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      setProofError("File harus berupa gambar (JPG, PNG, atau WebP).");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setProofError("Ukuran gambar maksimal 5 MB.");
      return;
    }

    setProofError(null);
    setProofFile(file);
    setProofPreview(URL.createObjectURL(file));
  }

  const totalItems = cart.reduce((sum, item) => sum + item.quantity, 0);
  const subtotal = cart.reduce(
    (sum, item) => sum + item.menu.price * item.quantity,
    0,
  );
  const isNameValid = customerName.trim().length > 0;

  async function submitOrderToDatabase(proofUrl: string | null) {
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
        p_customer_name: customerName.trim(),
        p_payment_method: paymentMethod,
        p_items: payload,
        p_payment_proof_url: proofUrl,
      },
    );

    setSubmitting(false);

    if (rpcError) {
      setError(rpcError.message);
      return;
    }

    setLastPaymentMethod(paymentMethod);
    setOrderId(String(data));
    setCart([]);
    setCustomerName("");
    setCartOpen(false);
    setQrisModalOpen(false);
    setProofFile(null);
    setProofPreview(null);
  }

  async function handleSubmit() {
    if (!table || cart.length === 0) return;

    if (!customerName.trim()) {
      setNameError("Silakan isi nama kamu terlebih dahulu sebelum memesan.");
      if (window.innerWidth >= 1024) {
        setOrderPanelOpen(true);
        setTimeout(() => nameInputRef.current?.focus(), 50);
      } else {
        setCartOpen(true);
        setTimeout(() => mobileNameInputRef.current?.focus(), 50);
      }
      return;
    }

    setNameError(null);

    if (paymentMethod === "QRIS") {
      setCartOpen(false);
      setProofError(null);
      setQrisModalOpen(true);
      return;
    }

    await submitOrderToDatabase(null);
  }

  async function handleConfirmQrisOrder() {
    if (!proofFile) {
      setProofError("Silakan upload bukti pembayaran terlebih dahulu.");
      return;
    }

    setSubmitting(true);
    setProofError(null);

    const ext = proofFile.name.split(".").pop() || "jpg";
    const filePath = `${tableCode}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;

    const { error: uploadError } = await supabase.storage
      .from("payment-proofs")
      .upload(filePath, proofFile, {
        cacheControl: "3600",
        upsert: false,
      });

    if (uploadError) {
      setSubmitting(false);
      setProofError(`Gagal upload bukti: ${uploadError.message}`);
      return;
    }

    const { data: publicUrlData } = supabase.storage
      .from("payment-proofs")
      .getPublicUrl(filePath);

    await submitOrderToDatabase(publicUrlData.publicUrl);
  }

  if (loading) {
    return (
      <main
        className={`${poppins.className} min-h-screen bg-[#FAF8F4] text-[#2B332C] flex items-center justify-center p-6 text-sm`}
      >
        Memuat daftar menu meja {tableCode}...
      </main>
    );
  }

  if (orderId) {
    return (
      <main
        className={`${poppins.className} min-h-screen bg-[#FAF8F4] text-[#232A24] flex items-center justify-center p-6`}
      >
        <div className="w-full max-w-sm rounded-xl border border-[#232A24]/12 bg-white p-7 text-center space-y-4 shadow-xs">
          <CheckCircle2 className="w-11 h-11 text-[#5F7E63] mx-auto stroke-[1.8]" />
          <div className="space-y-1">
            <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-[#6B766C]">
              Order Confirmed
            </p>
            <h1 className="text-2xl font-bold tracking-tight">
              Pesanan Terkirim
            </h1>
            <p className="text-xs text-[#6B766C]">
              Meja{" "}
              <span className="font-semibold text-[#232A24]">
                {table?.table_code}
              </span>{" "}
              · #{orderId.slice(0, 8)}
            </p>
          </div>
          <p className="text-xs text-[#6B766C] leading-relaxed">
            {lastPaymentMethod === "CASH"
              ? "Orderan Anda sudah masuk. Segera lakukan pembayaran tunai ke kasir supaya pesanan dapat diproses."
              : "Orderan dan bukti QRIS Anda sudah masuk. Pesanan Anda sedang diproses, silakan menunggu."}
          </p>
          <button
            type="button"
            onClick={() => setOrderId(null)}
            className="w-full rounded-lg bg-[#5F7E63] text-white py-2.5 text-xs font-semibold uppercase tracking-[0.12em] hover:bg-[#4F6C53] transition-colors"
          >
            Pesan Lagi
          </button>
        </div>
      </main>
    );
  }

  return (
    <div
      className={`${poppins.className} min-h-screen bg-[#FAF8F4] text-[#232A24] flex flex-col md:flex-row`}
    >
      {/* Left Sidebar — Desktop Only (tidak berubah) */}
      {sidebarOpen && (
        <aside className="hidden md:flex w-64 shrink-0 bg-[#5F7E63] text-[#F9FBF8] sticky top-0 h-screen flex-col justify-between border-r border-[#232A24]/10 transition-all">
          <div className="p-6 space-y-6">
            <div className="flex items-center justify-between gap-2 border-b border-white/20 pb-4">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-lg bg-white p-1.5 flex items-center justify-center shrink-0 shadow-2xs">
                  <img
                    src={LOGO_IMAGE}
                    alt="Logo RestoDesk"
                    className="w-full h-full object-contain"
                  />
                </div>
                <div>
                  <p className="text-lg font-bold leading-tight tracking-tight text-white">
                    RestoDesk
                  </p>
                  <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-[#E6EFE7]">
                    Meja {table?.table_code ?? tableCode}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSidebarOpen(false)}
                className="p-1.5 rounded-md text-white/80 hover:text-white hover:bg-white/15 transition-colors"
                title="Tutup Sidebar Kategori"
                aria-label="Tutup sidebar kategori"
              >
                <PanelLeftClose className="w-4 h-4" />
              </button>
            </div>

            <nav aria-label="Kategori Menu" className="space-y-1">
              <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#DCE8DD] mb-2">
                {mainGroup === "FOOD"
                  ? "Kategori Makanan"
                  : mainGroup === "DRINKS"
                    ? "Kategori Minuman"
                    : "Semua Bagian"}
              </p>
              <button
                type="button"
                onClick={() => setActiveSubId(null)}
                className={`w-full text-left rounded-md px-3 py-2 text-xs transition-colors ${
                  activeSubId === null
                    ? "bg-white/20 text-white font-semibold border-l-2 border-[#F7E8B4]"
                    : "text-[#EDF4EE] font-normal hover:text-white hover:bg-white/10"
                }`}
              >
                Tampilkan Semua
              </button>
              {visibleSubNav.map((sub) => {
                const active = activeSubId === sub.id;
                return (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={() => {
                      setMainGroup(sub.group);
                      setActiveSubId(sub.id);
                    }}
                    className={`w-full text-left rounded-md px-3 py-2 text-xs transition-colors ${
                      active
                        ? "bg-white/20 text-white font-semibold border-l-2 border-[#F7E8B4]"
                        : "text-[#EDF4EE] font-normal hover:text-white hover:bg-white/10"
                    }`}
                  >
                    {sub.label}
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="p-6 border-t border-white/20 text-[11px] text-[#E6EFE7] space-y-1">
            <div className="flex items-center justify-between">
              <span>Status Meja</span>
              <span className="font-semibold text-white">
                {table ? "Aktif" : "Nonaktif"}
              </span>
            </div>
            <p className="text-white/75 font-normal">
              Self-Order Table Service
            </p>
          </div>
        </aside>
      )}

      {/* Mobile Drawer Sidebar (khusus mobile) */}
      {mobileMenuOpen && (
        <div className="md:hidden fixed inset-0 z-40 flex">
          <div
            className="fixed inset-0 bg-[#232A24]/45"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-72 max-w-[82vw] h-full bg-[#5F7E63] text-[#F9FBF8] flex flex-col justify-between shadow-xl">
            <div className="p-5 space-y-6 overflow-y-auto">
              <div className="flex items-center justify-between gap-2 border-b border-white/20 pb-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-lg bg-white p-1.5 flex items-center justify-center shrink-0">
                    <img
                      src={LOGO_IMAGE}
                      alt="Logo RestoDesk"
                      className="w-full h-full object-contain"
                    />
                  </div>
                  <div>
                    <p className="text-base font-bold leading-tight text-white">
                      RestoDesk
                    </p>
                    <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-[#E6EFE7]">
                      Meja {table?.table_code ?? tableCode}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  className="p-1.5 rounded-md text-white/80 hover:text-white hover:bg-white/15 transition-colors"
                  aria-label="Tutup menu kategori"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <nav aria-label="Kategori Menu Mobile" className="space-y-1">
                <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#DCE8DD] mb-2">
                  {mainGroup === "FOOD"
                    ? "Kategori Makanan"
                    : mainGroup === "DRINKS"
                      ? "Kategori Minuman"
                      : "Semua Bagian"}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setActiveSubId(null);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full text-left rounded-md px-3 py-2.5 text-sm transition-colors ${
                    activeSubId === null
                      ? "bg-white/20 text-white font-semibold border-l-2 border-[#F7E8B4]"
                      : "text-[#EDF4EE] font-normal hover:text-white hover:bg-white/10"
                  }`}
                >
                  Tampilkan Semua
                </button>
                {visibleSubNav.map((sub) => {
                  const active = activeSubId === sub.id;
                  return (
                    <button
                      key={sub.id}
                      type="button"
                      onClick={() => {
                        setMainGroup(sub.group);
                        setActiveSubId(sub.id);
                        setMobileMenuOpen(false);
                      }}
                      className={`w-full text-left rounded-md px-3 py-2.5 text-sm transition-colors ${
                        active
                          ? "bg-white/20 text-white font-semibold border-l-2 border-[#F7E8B4]"
                          : "text-[#EDF4EE] font-normal hover:text-white hover:bg-white/10"
                      }`}
                    >
                      {sub.label}
                    </button>
                  );
                })}
              </nav>
            </div>

            <div className="p-5 border-t border-white/20 text-[11px] text-[#E6EFE7] space-y-1">
              <div className="flex items-center justify-between">
                <span>Status Meja</span>
                <span className="font-semibold text-white">
                  {table ? "Aktif" : "Nonaktif"}
                </span>
              </div>
              <p className="text-white/75">Self-Order Table Service</p>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 min-w-0 pb-28 lg:pb-12">
        <header className="sticky top-0 z-10 bg-[#FAF8F4]/95 backdrop-blur-sm border-b border-[#232A24]/10 px-5 md:px-8 py-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            {/* Hamburger button — mobile only */}
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="md:hidden inline-flex items-center justify-center rounded-lg border border-[#232A24]/15 bg-white p-2 text-[#232A24] hover:border-[#5F7E63] hover:text-[#4D6B51] transition-colors"
              title="Buka Menu Kategori"
              aria-label="Buka menu kategori"
            >
              <Menu className="w-5 h-5" />
            </button>

            {/* Toggle sidebar button — desktop only */}
            {!sidebarOpen && (
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                className="hidden md:inline-flex items-center gap-1.5 rounded-lg border border-[#232A24]/15 bg-white px-3 py-2 text-xs font-semibold text-[#232A24] hover:border-[#5F7E63] hover:text-[#4D6B51] transition-colors"
                title="Buka Sidebar Kategori"
                aria-label="Buka sidebar kategori"
              >
                <Menu className="w-4 h-4" />
                <span className="hidden sm:inline">Kategori</span>
              </button>
            )}
            <div>
              <h1 className="text-2xl md:text-[28px] font-bold tracking-tight text-[#232A24] leading-tight">
                {mainGroup === "FOOD"
                  ? "Makanan"
                  : mainGroup === "DRINKS"
                    ? "Minuman"
                    : "Daftar Menu"}
              </h1>
              <p className="text-xs text-[#6B766C] mt-0.5">
                Pilih item langsung untuk mengirim tiket ke dapur.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <div className="flex items-center gap-1 rounded-lg bg-[#EFECE5] p-1 border border-[#232A24]/10">
              {(
                [
                  ["ALL", "Semua"],
                  ["DRINKS", "Minuman"],
                  ["FOOD", "Makanan"],
                ] as [MainGroup, string][]
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    setMainGroup(key);
                    setActiveSubId(null);
                  }}
                  className={`rounded-md px-3.5 py-1.5 text-xs transition-colors ${
                    mainGroup === key
                      ? "bg-[#5F7E63] text-white font-semibold"
                      : "text-[#4A554C] font-medium hover:text-[#232A24]"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {!orderPanelOpen && (
              <button
                type="button"
                onClick={() => setOrderPanelOpen(true)}
                className="hidden lg:inline-flex items-center gap-2 rounded-lg border border-[#5F7E63] bg-white px-3 py-2 text-xs font-semibold text-[#456349] hover:bg-[#5F7E63] hover:text-white transition-colors"
                title="Buka Panel Pesanan"
                aria-label="Buka panel pesanan"
              >
                <ShoppingBag className="w-4 h-4" />
                <span>Pesanan ({totalItems})</span>
              </button>
            )}
          </div>
        </header>

        <div
          className={`px-5 md:px-8 py-6 space-y-8 ${
            !sidebarOpen && !orderPanelOpen ? "w-full" : "max-w-6xl"
          }`}
        >
          {error && (
            <div className="rounded-lg border border-[#B04B42]/35 bg-[#B04B42]/10 px-4 py-3 text-xs font-medium text-[#8A332C]">
              {error}
            </div>
          )}

          {groupedSections.length === 0 ? (
            <div className="rounded-xl border border-[#232A24]/12 bg-white p-8 text-center text-sm text-[#6B766C]">
              Belum ada menu pada filter ini. Coba pilih{" "}
              <button
                type="button"
                onClick={() => {
                  setMainGroup("ALL");
                  setActiveSubId(null);
                }}
                className="underline font-semibold text-[#232A24]"
              >
                Semua
              </button>
              .
            </div>
          ) : (
            groupedSections.map(([categoryName, items]) => (
              <section key={categoryName} className="space-y-3.5">
                <div className="flex items-baseline justify-between border-b border-[#232A24]/12 pb-2">
                  <h2 className="text-lg font-bold text-[#232A24]">
                    {categoryName}
                  </h2>
                  <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-[#758076]">
                    {items.length} item
                  </span>
                </div>

                <div
                  className={`grid grid-cols-1 sm:grid-cols-2 ${
                    !sidebarOpen && !orderPanelOpen
                      ? "lg:grid-cols-4"
                      : "lg:grid-cols-3"
                  } gap-4`}
                >
                  {items.map((menu) => {
                    const qty = getQtyInCart(menu.id);
                    const imgSrc = getMenuImage(menu);
                    const desc = getMenuDescription(menu);
                    const displayCategory = normalizeCategory(menu.category);
                    return (
                      <article
                        key={menu.id}
                        className="rounded-xl border border-[#232A24]/12 bg-white flex flex-col justify-between overflow-hidden shadow-2xs"
                      >
                        <div>
                          <div className="aspect-[4/3] w-full overflow-hidden bg-[#EFECE5] border-b border-[#232A24]/10">
                            <img
                              src={imgSrc}
                              alt={menu.name}
                              className="w-full h-full object-cover"
                            />
                          </div>

                          <div className="p-4 space-y-1.5">
                            <div className="flex items-center justify-between gap-2 text-[10px] font-medium uppercase tracking-[0.12em] text-[#758076]">
                              <span>{displayCategory}</span>
                              <span>{menu.station}</span>
                            </div>
                            <h3 className="font-semibold text-[15px] text-[#232A24] leading-snug">
                              {menu.name}
                            </h3>
                            <p className="text-xs text-[#6B766C] leading-relaxed">
                              {desc}
                            </p>
                            <p className="text-sm font-bold text-[#4D6B51] tabular-nums pt-1">
                              Rp {Number(menu.price).toLocaleString("id-ID")}
                            </p>
                          </div>
                        </div>

                        <div className="px-4 pb-4">
                          {qty === 0 ? (
                            <button
                              type="button"
                              disabled={!table}
                              onClick={() => addToCart(menu)}
                              className="w-full rounded-lg border border-[#232A24]/20 py-2 text-xs font-semibold text-[#232A24] hover:bg-[#5F7E63] hover:text-white hover:border-[#5F7E63] transition-colors disabled:opacity-40"
                            >
                              + Tambah
                            </button>
                          ) : (
                            <div className="flex items-center justify-between rounded-lg border border-[#5F7E63] bg-[#EFF5F0]">
                              <button
                                type="button"
                                onClick={() => updateQty(menu.id, -1)}
                                className="px-3 py-2 text-[#232A24] hover:bg-[#5F7E63]/15 rounded-l-lg"
                                aria-label="Kurangi jumlah"
                              >
                                <Minus className="w-3.5 h-3.5" />
                              </button>
                              <span className="text-xs font-semibold tabular-nums text-[#232A24]">
                                {qty} di keranjang
                              </span>
                              <button
                                type="button"
                                onClick={() => addToCart(menu)}
                                className="px-3 py-2 text-[#232A24] hover:bg-[#5F7E63]/15 rounded-r-lg"
                                aria-label="Tambah jumlah"
                              >
                                <Plus className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              </section>
            ))
          )}
        </div>
      </main>

      {/* Desktop Right Order Rail (Collapsible) */}
      {orderPanelOpen && (
        <aside className="hidden lg:flex w-88 shrink-0 flex-col border-l border-[#232A24]/12 bg-white sticky top-0 h-screen">
          <div className="px-5 py-4 border-b border-[#232A24]/10 flex items-center justify-between bg-[#FAF8F4]">
            <div className="flex items-center gap-2">
              <ShoppingBag className="w-4 h-4 text-[#5F7E63]" />
              <h2 className="text-base font-bold text-[#232A24]">Pesanan</h2>
              <span className="rounded-full bg-[#5F7E63]/12 text-[#456349] px-2.5 py-0.5 text-[11px] font-semibold tabular-nums">
                {totalItems} item
              </span>
            </div>
            <button
              type="button"
              onClick={() => setOrderPanelOpen(false)}
              className="p-1.5 rounded-md text-[#5C675E] hover:text-[#232A24] hover:bg-[#EFECE5] transition-colors"
              title="Tutup Panel Pesanan"
              aria-label="Tutup panel pesanan"
            >
              <PanelRightClose className="w-4 h-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            {cart.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#232A24]/15 bg-[#FAF8F4] p-5 text-center space-y-1">
                <p className="text-xs font-semibold text-[#232A24]">
                  Keranjang masih kosong
                </p>
                <p className="text-[11px] text-[#6B766C] leading-relaxed">
                  Klik{" "}
                  <span className="font-semibold text-[#4D6B51]">+ Tambah</span>{" "}
                  pada menu untuk mulai memesan.
                </p>
              </div>
            ) : (
              <>
                <div className="space-y-1">
                  <label className="block text-[11px] font-semibold uppercase tracking-[0.08em] text-[#5C675E]">
                    Nama Tamu <span className="text-[#B04B42]">*</span>
                  </label>
                  <input
                    ref={nameInputRef}
                    required
                    value={customerName}
                    onChange={(e) => {
                      setCustomerName(e.target.value);
                      if (nameError && e.target.value.trim()) {
                        setNameError(null);
                      }
                    }}
                    placeholder="Wajib diisi (mis. Raka)"
                    className={`w-full rounded-lg border px-3 py-2 text-xs text-[#232A24] placeholder:text-[#8E988F] focus:outline-none focus:bg-white ${
                      nameError
                        ? "border-[#B04B42] bg-[#B04B42]/5 focus:border-[#B04B42]"
                        : "border-[#232A24]/15 bg-[#FAF8F4] focus:border-[#5F7E63]"
                    }`}
                  />
                  {nameError && (
                    <p className="text-[11px] font-medium text-[#B04B42]">
                      {nameError}
                    </p>
                  )}
                </div>

                <ul className="space-y-2.5">
                  {cart.map((item) => (
                    <li
                      key={item.menu.id}
                      className="rounded-xl border border-[#232A24]/10 bg-[#FAF8F4] p-3 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-xs font-semibold text-[#232A24]">
                            {item.menu.name}
                          </p>
                          <p className="text-[11px] font-medium text-[#4D6B51] tabular-nums mt-0.5">
                            Rp{" "}
                            {(item.menu.price * item.quantity).toLocaleString(
                              "id-ID",
                            )}
                          </p>
                        </div>
                        <div className="flex items-center rounded-md border border-[#232A24]/15 bg-white overflow-hidden">
                          <button
                            type="button"
                            onClick={() => updateQty(item.menu.id, -1)}
                            className="px-2 py-1 hover:bg-[#EFECE5]"
                            aria-label="Kurangi item"
                          >
                            {item.quantity === 1 ? (
                              <Trash2 className="w-3 h-3 text-[#B04B42]" />
                            ) : (
                              <Minus className="w-3 h-3 text-[#232A24]" />
                            )}
                          </button>
                          <span className="w-6 text-center text-[11px] font-semibold tabular-nums text-[#232A24]">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => updateQty(item.menu.id, 1)}
                            className="px-2 py-1 hover:bg-[#EFECE5]"
                            aria-label="Tambah item"
                          >
                            <Plus className="w-3 h-3 text-[#232A24]" />
                          </button>
                        </div>
                      </div>
                      <input
                        value={item.notes}
                        onChange={(e) =>
                          updateNotes(item.menu.id, e.target.value)
                        }
                        placeholder="Catatan (less ice, no sugar...)"
                        className="w-full rounded-md border border-[#232A24]/12 bg-white px-2.5 py-1.5 text-[11px] text-[#232A24] placeholder:text-[#8E988F] focus:outline-none focus:border-[#5F7E63]"
                      />
                    </li>
                  ))}
                </ul>

                <div className="space-y-1.5 pt-1">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#5C675E]">
                    Metode Pembayaran
                  </p>
                  <div className="grid grid-cols-2 gap-1.5">
                    {PAYMENT_METHODS.map((method) => (
                      <button
                        key={method}
                        type="button"
                        onClick={() => setPaymentMethod(method)}
                        className={`rounded-lg py-2 text-[11px] border transition-colors ${
                          paymentMethod === method
                            ? "bg-[#5F7E63] text-white border-[#5F7E63] font-semibold"
                            : "bg-[#FAF8F4] text-[#4A554C] font-medium border-[#232A24]/15 hover:border-[#5F7E63]/50"
                        }`}
                      >
                        {method}
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>

          <div className="p-5 border-t border-[#232A24]/12 bg-[#FAF8F4] space-y-3">
            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs text-[#6B766C]">
                <span>Subtotal ({totalItems} item)</span>
                <span className="tabular-nums">
                  Rp {subtotal.toLocaleString("id-ID")}
                </span>
              </div>
              <div className="flex items-baseline justify-between">
                <span className="text-xs font-semibold text-[#232A24]">
                  Total
                </span>
                <span className="text-lg font-bold text-[#232A24] tabular-nums">
                  Rp {subtotal.toLocaleString("id-ID")}
                </span>
              </div>
            </div>
            <button
              type="button"
              disabled={submitting || cart.length === 0 || !table}
              onClick={handleSubmit}
              className={`w-full rounded-lg py-3 text-xs font-semibold uppercase tracking-[0.12em] transition-colors disabled:opacity-40 ${
                isNameValid
                  ? "bg-[#46634A] text-white hover:bg-[#3A533E]"
                  : "bg-[#46634A]/70 text-white hover:bg-[#46634A]"
              }`}
            >
              {submitting ? "Mengirim..." : "Pesan Sekarang"}
            </button>
          </div>
        </aside>
      )}

      {/* Mobile Sticky Bar & Sheet */}
      {cart.length > 0 && (
        <div className="lg:hidden fixed bottom-0 inset-x-0 z-20 border-t border-[#232A24]/12 bg-white px-4 py-3 flex items-center justify-between gap-3 shadow-sm">
          <button
            type="button"
            onClick={() => setCartOpen(true)}
            className="text-left"
          >
            <p className="text-[11px] font-medium text-[#6B766C]">
              {totalItems} item · Lihat detail
            </p>
            <p className="text-sm font-bold text-[#232A24] tabular-nums">
              Rp {subtotal.toLocaleString("id-ID")}
            </p>
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={handleSubmit}
            className="rounded-lg bg-[#46634A] text-white px-5 py-2.5 text-xs font-semibold uppercase tracking-[0.1em]"
          >
            {submitting ? "Mengirim..." : "Pesan Sekarang"}
          </button>
        </div>
      )}

      {cartOpen && (
        <div className="lg:hidden fixed inset-0 z-30 bg-[#232A24]/45 flex items-end">
          <div className="w-full max-h-[85vh] overflow-y-auto rounded-t-2xl bg-white p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-[#232A24]/10 pb-3">
              <h2 className="text-base font-bold text-[#232A24]">
                Ringkasan Pesanan
              </h2>
              <button
                type="button"
                onClick={() => setCartOpen(false)}
                aria-label="Tutup keranjang"
                className="p-1 rounded-md hover:bg-[#EFECE5]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-1">
              <label className="block text-[11px] font-semibold uppercase tracking-[0.08em] text-[#5C675E]">
                Nama Tamu <span className="text-[#B04B42]">*</span>
              </label>
              <input
                ref={mobileNameInputRef}
                required
                value={customerName}
                onChange={(e) => {
                  setCustomerName(e.target.value);
                  if (nameError && e.target.value.trim()) {
                    setNameError(null);
                  }
                }}
                placeholder="Wajib diisi (mis. Raka)"
                className={`w-full rounded-lg border px-3 py-2 text-xs ${
                  nameError
                    ? "border-[#B04B42] bg-[#B04B42]/5 focus:border-[#B04B42]"
                    : "border-[#232A24]/15 bg-[#FAF8F4]"
                }`}
              />
              {nameError && (
                <p className="text-[11px] font-medium text-[#B04B42]">
                  {nameError}
                </p>
              )}
            </div>
            <ul className="space-y-2.5">
              {cart.map((item) => (
                <li
                  key={item.menu.id}
                  className="rounded-xl border border-[#232A24]/10 bg-[#FAF8F4] p-3 space-y-1.5"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#232A24]">
                      {item.quantity}x {item.menu.name}
                    </span>
                    <span className="font-semibold text-[#4D6B51] tabular-nums">
                      Rp{" "}
                      {(item.menu.price * item.quantity).toLocaleString(
                        "id-ID",
                      )}
                    </span>
                  </div>
                  <input
                    value={item.notes}
                    onChange={(e) => updateNotes(item.menu.id, e.target.value)}
                    placeholder="Catatan (less ice, no sugar...)"
                    className="w-full rounded-md border border-[#232A24]/12 bg-white px-2.5 py-1.5 text-[11px]"
                  />
                </li>
              ))}
            </ul>
            <div className="grid grid-cols-2 gap-1.5">
              {PAYMENT_METHODS.map((method) => (
                <button
                  key={method}
                  type="button"
                  onClick={() => setPaymentMethod(method)}
                  className={`rounded-lg py-2 text-xs border ${
                    paymentMethod === method
                      ? "bg-[#5F7E63] text-white border-[#5F7E63] font-semibold"
                      : "bg-[#FAF8F4] text-[#4A554C] border-[#232A24]/15"
                  }`}
                >
                  {method}
                </button>
              ))}
            </div>
            <button
              type="button"
              disabled={submitting}
              onClick={handleSubmit}
              className="w-full rounded-lg bg-[#46634A] text-white py-3 text-xs font-semibold uppercase tracking-[0.12em]"
            >
              {submitting
                ? "Mengirim..."
                : `Pesan · Rp ${subtotal.toLocaleString("id-ID")}`}
            </button>
          </div>
        </div>
      )}

      {/* Modal Pembayaran QRIS */}
      {qrisModalOpen && (
        <div className="fixed inset-0 z-50 bg-[#232A24]/55 flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white p-5 space-y-4 shadow-xl border border-[#232A24]/10">
            <div className="flex items-center justify-between border-b border-[#232A24]/10 pb-3">
              <div>
                <h2 className="text-base font-bold text-[#232A24]">
                  Pembayaran QRIS
                </h2>
                <p className="text-[11px] text-[#6B766C]">
                  Meja {table?.table_code ?? tableCode} · {customerName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setQrisModalOpen(false)}
                disabled={submitting}
                className="p-1.5 rounded-md text-[#5C675E] hover:bg-[#EFECE5]"
                aria-label="Tutup modal QRIS"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-xl bg-[#FAF8F4] border border-[#232A24]/10 p-4 flex flex-col items-center space-y-2">
              <div className="w-48 h-48 rounded-lg overflow-hidden bg-white border border-[#232A24]/10 p-2 flex items-center justify-center">
                <img
                  src={QRIS_IMAGE}
                  alt="QRIS Pembayaran RestoDesk"
                  className="w-full h-full object-contain"
                />
              </div>
              <p className="text-[11px] text-[#6B766C]">
                Total yang harus dibayar
              </p>
              <p className="text-xl font-bold text-[#232A24] tabular-nums">
                Rp {subtotal.toLocaleString("id-ID")}
              </p>
            </div>

            <div className="space-y-2">
              <label className="block text-[11px] font-semibold uppercase tracking-[0.08em] text-[#5C675E]">
                Upload Bukti Pembayaran{" "}
                <span className="text-[#B04B42]">*</span>
              </label>

              <label className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-[#5F7E63]/50 bg-[#EFF5F0]/50 px-4 py-3 cursor-pointer hover:bg-[#EFF5F0] transition-colors">
                {proofPreview ? (
                  <img
                    src={proofPreview}
                    alt="Preview bukti pembayaran"
                    className="max-h-32 rounded-lg object-contain"
                  />
                ) : (
                  <>
                    <Upload className="w-5 h-5 text-[#5F7E63]" />
                    <span className="text-xs font-medium text-[#456349]">
                      Pilih screenshot / foto bukti bayar
                    </span>
                    <span className="text-[10px] text-[#6B766C]">
                      JPG, PNG, WebP (maks. 5 MB)
                    </span>
                  </>
                )}
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handleProofChange}
                />
              </label>

              {proofError && (
                <p className="text-[11px] font-medium text-[#B04B42]">
                  {proofError}
                </p>
              )}
            </div>

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setQrisModalOpen(false)}
                className="flex-1 rounded-lg border border-[#232A24]/15 py-2.5 text-xs font-semibold text-[#4A554C] hover:bg-[#FAF8F4]"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={submitting || !proofFile}
                onClick={handleConfirmQrisOrder}
                className="flex-[1.6] rounded-lg bg-[#46634A] text-white py-2.5 text-xs font-semibold uppercase tracking-[0.08em] hover:bg-[#3A533E] disabled:opacity-40"
              >
                {submitting ? "Mengirim..." : "Kirim Pesanan"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function QrOrderPage() {
  return (
    <Suspense
      fallback={
        <main
          className={`${poppins.className} min-h-screen bg-[#FAF8F4] text-[#2B332C] flex items-center justify-center p-6 text-sm`}
        >
          Memuat halaman meja...
        </main>
      }
    >
      <QrOrderContent />
    </Suspense>
  );
}
