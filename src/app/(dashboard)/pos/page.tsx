"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Poppins } from "next/font/google";
import { createClient } from "@/lib/supabase/client";
import type { DiningTable, MenuItem, PaymentMethod } from "@/types/database";
import { Menu, Minus, PanelLeftClose, Plus, Trash2, X } from "lucide-react";

const poppins = Poppins({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-poppins",
});

const OUTLET_ID = "11111111-1111-1111-1111-111111111111";
const PAYMENT_METHODS: PaymentMethod[] = ["QRIS", "CASH"];
const LOGO_IMAGE = "/images/logo-restodesk-kompres.webp";

type MainGroup = "ALL" | "DRINKS" | "FOOD";
type PosTab = "CREATE" | "INCOMING";

interface MenuItemWithMeta extends Omit<MenuItem, "image_url"> {
  description?: string | null;
  image_url?: string | null;
}

interface CartItem {
  menu: MenuItemWithMeta;
  quantity: number;
  notes: string;
}

interface IncomingOrder {
  id: string;
  order_number?: number | string | null;
  customer_name?: string | null;
  payment_method?: string | null;
  payment_status?: string | null;
  payment_proof_url?: string | null;
  status?: string | null;
  total_amount?: number | null;
  subtotal?: number | null;
  created_at: string;
  dining_tables?: { table_code: string } | null;
  order_items?: {
    id: string;
    quantity: number;
    notes: string | null;
    menu_items?: { name: string; station: string } | null;
  }[];
}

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

function classifyGroup(menu: MenuItemWithMeta): Exclude<MainGroup, "ALL"> {
  const cat = normalizeCategory(menu.category).toLowerCase();
  const hay = `${cat} ${menu.name ?? ""} ${menu.station ?? ""}`.toLowerCase();
  if (
    menu.station === "BAR" ||
    menu.station === "COLD_BAR" ||
    /\b(kopi|coffee|latte|espresso|matcha|tea|teh|juice|jus|soda|milk)\b/.test(
      hay,
    )
  ) {
    return "DRINKS";
  }
  return "FOOD";
}

export default function PosPage() {
  const supabase = useMemo(() => createClient(), []);

  const [tables, setTables] = useState<DiningTable[]>([]);
  const [menus, setMenus] = useState<MenuItemWithMeta[]>([]);
  const [incomingOrders, setIncomingOrders] = useState<IncomingOrder[]>([]);
  const [loading, setLoading] = useState(true);

  const [activeTab, setActiveTab] = useState<PosTab>("CREATE");
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [mainGroup, setMainGroup] = useState<MainGroup>("ALL");
  const [selectedCategory, setSelectedCategory] = useState<string>("ALL");
  const [searchQuery, setSearchQuery] = useState("");

  const [selectedTableId, setSelectedTableId] = useState<string>("");
  const [customerName, setCustomerName] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("QRIS");
  const [cart, setCart] = useState<CartItem[]>([]);

  const [submitting, setSubmitting] = useState(false);
  const [actionOrderId, setActionOrderId] = useState<string | null>(null);
  const [proofModalUrl, setProofModalUrl] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const fetchIncomingOrders = useCallback(async () => {
    const { data, error } = await supabase
      .from("orders")
      .select(
        `
        *,
        dining_tables (table_code),
        order_items (
          id,
          quantity,
          notes,
          menu_items (name, station)
        )
      `,
      )
      .eq("outlet_id", OUTLET_ID)
      .eq("status", "PENDING_CASHIER")
      .order("created_at", { ascending: true });

    if (!error && data) {
      setIncomingOrders(data as IncomingOrder[]);
    }
  }, [supabase]);

  useEffect(() => {
    async function load() {
      setLoading(true);
      const [{ data: tableData }, { data: menuData }] = await Promise.all([
        supabase
          .from("dining_tables")
          .select("*")
          .eq("outlet_id", OUTLET_ID)
          .eq("is_active", true)
          .order("table_code"),
        supabase
          .from("menu_items")
          .select("*")
          .eq("outlet_id", OUTLET_ID)
          .eq("is_available", true)
          .order("category")
          .order("name"),
      ]);

      if (tableData && tableData.length > 0) {
        const list = tableData as DiningTable[];
        setTables(list);
        setSelectedTableId(list[0].id);
      }

      if (menuData) {
        setMenus(menuData as MenuItemWithMeta[]);
      }

      await fetchIncomingOrders();
      setLoading(false);
    }

    load();
  }, [supabase, fetchIncomingOrders]);

  useEffect(() => {
    const channel = supabase
      .channel("pos-incoming-orders")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "orders" },
        () => {
          fetchIncomingOrders();
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [supabase, fetchIncomingOrders]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const m of menus) {
      const group = classifyGroup(m);
      if (mainGroup !== "ALL" && group !== mainGroup) continue;
      set.add(normalizeCategory(m.category));
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, "id"));
  }, [menus, mainGroup]);

  const filteredMenus = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return menus.filter((m) => {
      const group = classifyGroup(m);
      if (mainGroup !== "ALL" && group !== mainGroup) return false;
      const cat = normalizeCategory(m.category);
      if (selectedCategory !== "ALL" && cat !== selectedCategory) return false;
      if (q) {
        const hay = `${m.name} ${cat} ${m.station ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [menus, mainGroup, selectedCategory, searchQuery]);

  const groupedMenus = useMemo(() => {
    const map = new Map<string, MenuItemWithMeta[]>();
    for (const m of filteredMenus) {
      const cat = normalizeCategory(m.category);
      const arr = map.get(cat) ?? [];
      arr.push(m);
      map.set(cat, arr);
    }
    return Array.from(map.entries()).sort((a, b) =>
      a[0].localeCompare(b[0], "id"),
    );
  }, [filteredMenus]);

  function addToCart(menu: MenuItemWithMeta) {
    setFeedback(null);
    setCart((prev) => {
      const found = prev.find((item) => item.menu.id === menu.id);
      if (found) {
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

  function getQty(menuId: string) {
    return cart.find((c) => c.menu.id === menuId)?.quantity ?? 0;
  }

  const totalItems = cart.reduce((acc, item) => acc + item.quantity, 0);
  const subtotal = cart.reduce(
    (acc, item) => acc + Number(item.menu.price) * item.quantity,
    0,
  );

  async function handleProcessOrder() {
    if (!selectedTableId || cart.length === 0) return;

    setSubmitting(true);
    setFeedback(null);

    const payload = cart.map((item) => ({
      menu_item_id: item.menu.id,
      quantity: item.quantity,
      notes: item.notes.trim() || null,
    }));

    const { data, error } = await supabase.rpc("create_order_atomic", {
      p_outlet_id: OUTLET_ID,
      p_table_id: selectedTableId,
      p_customer_name: customerName.trim() || "Walk-in",
      p_payment_method: paymentMethod,
      p_items: payload,
    });

    setSubmitting(false);

    if (error) {
      setFeedback({ type: "error", text: error.message });
      return;
    }

    setFeedback({
      type: "success",
      text: `Order #${String(data).slice(0, 8)} masuk ke antrean kasir. Verifikasi pembayaran untuk meneruskan ke KDS.`,
    });
    setCart([]);
    setCustomerName("");
    await fetchIncomingOrders();
    setActiveTab("INCOMING");
  }

  async function handleVerifyAndSendToKds(order: IncomingOrder) {
    setActionOrderId(order.id);
    setFeedback(null);

    const { error } = await supabase
      .from("orders")
      .update({
        payment_status: "PAID",
        status: "PREPARING",
        verified_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", order.id);

    setActionOrderId(null);

    if (error) {
      setFeedback({ type: "error", text: error.message });
      return;
    }

    setFeedback({
      type: "success",
      text: `Pembayaran order #${order.order_number ?? order.id.slice(0, 8)} terverifikasi dan diteruskan ke KDS.`,
    });
    await fetchIncomingOrders();
  }

  async function handleRejectOrder(order: IncomingOrder) {
    setActionOrderId(order.id);
    setFeedback(null);

    const { error } = await supabase
      .from("orders")
      .update({
        payment_status: "REJECTED",
        status: "CANCELLED",
        updated_at: new Date().toISOString(),
      })
      .eq("id", order.id);

    setActionOrderId(null);

    if (error) {
      setFeedback({ type: "error", text: error.message });
      return;
    }

    setFeedback({
      type: "error",
      text: `Order #${order.order_number ?? order.id.slice(0, 8)} ditolak dan tidak dikirim ke KDS.`,
    });
    await fetchIncomingOrders();
  }

  if (loading) {
    return (
      <main
        className={`${poppins.className} min-h-screen bg-[#F7F5F0] text-[#2E3630] flex items-center justify-center p-6 text-sm`}
      >
        Memuat RestoDesk POS...
      </main>
    );
  }

  return (
    <div
      className={`${poppins.className} min-h-screen bg-[#F7F5F0] text-[#2E3630] flex flex-col md:flex-row`}
    >
      {/* Left Sidebar — Desktop */}
      {sidebarOpen && (
        <aside className="hidden md:flex w-60 shrink-0 bg-[#4E6254] text-[#F4F3EE] sticky top-0 h-screen flex-col justify-between">
          <div className="p-5 space-y-7 overflow-y-auto">
            <div className="flex items-center justify-between gap-2 pb-4 border-b border-white/10">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-[#F7F5F0] p-1.5 flex items-center justify-center shrink-0">
                  <img
                    src={LOGO_IMAGE}
                    alt="Logo RestoDesk"
                    className="w-full h-full object-contain"
                  />
                </div>
                <div>
                  <p className="text-sm font-semibold leading-tight text-white">
                    RestoDesk
                  </p>
                  <p className="text-[10px] tracking-[0.14em] uppercase text-[#D2DDD4] mt-0.5">
                    Kasir POS
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSidebarOpen(false)}
                className="p-1.5 rounded-lg text-white/70 hover:text-white hover:bg-white/10 transition-colors"
                title="Tutup Sidebar"
                aria-label="Tutup sidebar kategori"
              >
                <PanelLeftClose className="w-4 h-4" />
              </button>
            </div>

            <nav aria-label="Filter Kategori POS" className="space-y-1">
              <p className="text-[10px] font-medium uppercase tracking-[0.16em] text-[#C5D2C7] px-3 mb-2">
                Kategori
              </p>
              <button
                type="button"
                onClick={() => {
                  setActiveTab("CREATE");
                  setSelectedCategory("ALL");
                }}
                className={`w-full text-left rounded-xl px-3 py-2 text-xs transition-colors ${
                  activeTab === "CREATE" && selectedCategory === "ALL"
                    ? "bg-[#F7F5F0]/15 text-white font-semibold"
                    : "text-[#DCE5DE] hover:text-white hover:bg-white/5"
                }`}
              >
                Semua Kategori
              </button>
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => {
                    setActiveTab("CREATE");
                    setSelectedCategory(cat);
                  }}
                  className={`w-full text-left rounded-xl px-3 py-2 text-xs transition-colors ${
                    activeTab === "CREATE" && selectedCategory === cat
                      ? "bg-[#F7F5F0]/15 text-white font-semibold"
                      : "text-[#DCE5DE] hover:text-white hover:bg-white/5"
                  }`}
                >
                  {cat}
                </button>
              ))}
            </nav>
          </div>

          <div className="p-5 border-t border-white/10">
            <Link
              href="/kds"
              className="block w-full text-center rounded-xl bg-white/10 hover:bg-white/20 text-[#F4F3EE] text-xs font-medium py-2.5 transition-colors"
            >
              Buka KDS
            </Link>
          </div>
        </aside>
      )}

      {/* Mobile Drawer Sidebar */}
      {mobileMenuOpen && (
        <div className="md:hidden fixed inset-0 z-40 flex">
          <div
            className="fixed inset-0 bg-[#2E3630]/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 w-68 max-w-[82vw] h-full bg-[#4E6254] text-[#F4F3EE] flex flex-col justify-between p-5">
            <div className="space-y-5 overflow-y-auto">
              <div className="flex items-center justify-between border-b border-white/10 pb-3">
                <span className="font-semibold text-sm">Kategori Menu</span>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  className="p-1.5 rounded-lg hover:bg-white/10"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="space-y-1">
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab("CREATE");
                    setSelectedCategory("ALL");
                    setMobileMenuOpen(false);
                  }}
                  className="w-full text-left rounded-xl px-3 py-2 text-sm text-[#DCE5DE] hover:bg-white/5"
                >
                  Semua Kategori
                </button>
                {categories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => {
                      setActiveTab("CREATE");
                      setSelectedCategory(cat);
                      setMobileMenuOpen(false);
                    }}
                    className="w-full text-left rounded-xl px-3 py-2 text-sm text-[#DCE5DE] hover:bg-white/5"
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>
            <Link
              href="/kds"
              className="block w-full text-center rounded-xl bg-white/10 hover:bg-white/20 text-white font-medium py-2.5 text-xs"
            >
              Buka KDS
            </Link>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <main className="flex-1 min-w-0 pb-10">
        <header className="sticky top-0 z-10 bg-[#F7F5F0]/90 backdrop-blur-md border-b border-[#E5E0D5] px-5 md:px-8 py-4 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                className="md:hidden p-2 rounded-xl border border-[#E5E0D5] bg-white text-[#2E3630]"
                aria-label="Buka menu kategori"
              >
                <Menu className="w-5 h-5" />
              </button>
              {!sidebarOpen && (
                <button
                  type="button"
                  onClick={() => setSidebarOpen(true)}
                  className="hidden md:inline-flex items-center gap-1.5 rounded-xl border border-[#E5E0D5] bg-white px-3 py-2 text-xs font-medium text-[#2E3630] hover:bg-[#EFECE4]"
                >
                  <Menu className="w-4 h-4" />
                  Kategori
                </button>
              )}
              <div>
                <h1 className="text-xl md:text-2xl font-semibold tracking-tight text-[#2E3630]">
                  RestoDesk POS
                </h1>
                <p className="text-xs text-[#6B736C] mt-0.5">
                  {activeTab === "CREATE"
                    ? "Buat order baru & masukkan ke antrean verifikasi kasir."
                    : "Verifikasi pembayaran QR/Cash sebelum diteruskan ke KDS."}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1 rounded-xl bg-[#ECE8DF] p-1">
                <button
                  type="button"
                  onClick={() => setActiveTab("CREATE")}
                  className={`rounded-lg px-3.5 py-1.5 text-xs transition-colors ${
                    activeTab === "CREATE"
                      ? "bg-[#4E6254] text-white font-medium"
                      : "text-[#586159] hover:text-[#2E3630]"
                  }`}
                >
                  Buat Order
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab("INCOMING")}
                  className={`rounded-lg px-3.5 py-1.5 text-xs transition-colors flex items-center gap-1.5 ${
                    activeTab === "INCOMING"
                      ? "bg-[#4E6254] text-white font-medium"
                      : "text-[#586159] hover:text-[#2E3630]"
                  }`}
                >
                  <span>Order Masuk</span>
                  <span className="rounded-full bg-white/20 px-1.5 py-0.2 text-[10px] tabular-nums">
                    {incomingOrders.length}
                  </span>
                </button>
              </div>

              {activeTab === "CREATE" && (
                <div className="flex items-center gap-1 rounded-xl bg-[#ECE8DF] p-1">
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
                        setSelectedCategory("ALL");
                      }}
                      className={`rounded-lg px-3 py-1.5 text-xs transition-colors ${
                        mainGroup === key
                          ? "bg-[#3F5445] text-white font-medium"
                          : "text-[#586159] hover:text-[#2E3630]"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {activeTab === "CREATE" && (
            <div className="max-w-sm">
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari menu atau station..."
                className="w-full rounded-xl border border-[#E5E0D5] bg-white px-3.5 py-2 text-xs text-[#2E3630] placeholder:text-[#989F97] focus:outline-none focus:border-[#7B8F80]"
              />
            </div>
          )}
        </header>

        <div className="px-5 md:px-8 py-6 space-y-8">
          {feedback && (
            <div
              className={`rounded-xl border px-4 py-3 text-xs font-medium ${
                feedback.type === "success"
                  ? "border-[#C7D6C9] bg-[#EEF3EE] text-[#354B39]"
                  : "border-[#E3C1BD] bg-[#FAF0EE] text-[#8E3F37]"
              }`}
            >
              {feedback.text}
            </div>
          )}

          {activeTab === "INCOMING" ? (
            incomingOrders.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[#DFD9CC] bg-[#FDFCFA] p-12 text-center text-xs text-[#7D857E]">
                Belum ada pesanan masuk yang menunggu verifikasi kasir.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {incomingOrders.map((order) => {
                  const total = Number(
                    order.total_amount ?? order.subtotal ?? 0,
                  );
                  const isQris = order.payment_method === "QRIS";
                  const busy = actionOrderId === order.id;

                  return (
                    <article
                      key={order.id}
                      className="rounded-2xl border border-[#E5E0D5] bg-[#FDFCFA] p-4 flex flex-col justify-between gap-4"
                    >
                      <div className="space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="text-base font-semibold text-[#2E3630] tabular-nums">
                              #{order.order_number ?? order.id.slice(0, 8)}
                            </p>
                            <p className="text-xs text-[#586159]">
                              Meja{" "}
                              <strong className="text-[#2E3630]">
                                {order.dining_tables?.table_code ?? "Takeaway"}
                              </strong>{" "}
                              · {order.customer_name?.trim() || "Walk-in"}
                            </p>
                          </div>
                          <span className="rounded-full bg-[#ECE8DF] px-2.5 py-0.5 text-[10px] font-medium uppercase tracking-[0.08em] text-[#4E5750]">
                            {order.payment_method ?? "CASH"}
                          </span>
                        </div>

                        <ul className="divide-y divide-[#ECE8DF] border-t border-[#ECE8DF] text-xs">
                          {order.order_items?.map((item) => (
                            <li key={item.id} className="py-2">
                              <div className="flex justify-between gap-2">
                                <span className="font-medium text-[#2E3630]">
                                  {item.quantity}x{" "}
                                  {item.menu_items?.name ?? "Item"}
                                </span>
                                <span className="text-[10px] uppercase text-[#8A928B]">
                                  {item.menu_items?.station}
                                </span>
                              </div>
                              {item.notes && (
                                <p className="text-[11px] text-[#7A5B1E] mt-0.5">
                                  Catatan: {item.notes}
                                </p>
                              )}
                            </li>
                          ))}
                        </ul>

                        <div className="flex items-center justify-between border-t border-[#ECE8DF] pt-2.5 text-xs">
                          <span className="text-[#6B736C]">Total</span>
                          <span className="text-sm font-semibold text-[#2E3630] tabular-nums">
                            Rp {total.toLocaleString("id-ID")}
                          </span>
                        </div>

                        {isQris && (
                          <div className="rounded-xl bg-[#F7F5F0] border border-[#E5E0D5] p-3 space-y-2">
                            <div className="flex items-center justify-between text-[11px]">
                              <span className="text-[#6B736C]">
                                Bukti Pembayaran QRIS
                              </span>
                              {order.payment_proof_url && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setProofModalUrl(order.payment_proof_url!)
                                  }
                                  className="font-medium text-[#3F5445] underline"
                                >
                                  Lihat penuh
                                </button>
                              )}
                            </div>
                            {order.payment_proof_url ? (
                              <img
                                src={order.payment_proof_url}
                                alt="Bukti pembayaran QRIS"
                                onClick={() =>
                                  setProofModalUrl(order.payment_proof_url!)
                                }
                                className="w-full h-32 object-cover rounded-lg border border-[#E5E0D5] cursor-pointer"
                              />
                            ) : (
                              <p className="text-[11px] text-[#8E3F37]">
                                Belum ada bukti bayar terlampir.
                              </p>
                            )}
                          </div>
                        )}
                      </div>

                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleRejectOrder(order)}
                          className="rounded-xl border border-[#E3C1BD] bg-[#FAF0EE] px-3 py-2 text-xs font-medium text-[#8E3F37] hover:bg-[#F3E2DF] disabled:opacity-40"
                        >
                          Tolak
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleVerifyAndSendToKds(order)}
                          className="flex-1 rounded-xl bg-[#3F5445] text-white py-2 text-xs font-medium hover:bg-[#334638] disabled:opacity-40"
                        >
                          {busy ? "Memproses..." : "Verifikasi & Kirim ke KDS"}
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )
          ) : groupedMenus.length === 0 ? (
            <div className="rounded-2xl border border-[#E5E0D5] bg-white p-10 text-center text-xs text-[#6B736C]">
              Tidak ada menu yang cocok dengan filter saat ini.
            </div>
          ) : (
            groupedMenus.map(([categoryName, items]) => (
              <section key={categoryName} className="space-y-3.5">
                <div className="flex items-baseline justify-between border-b border-[#E5E0D5] pb-2">
                  <h2 className="text-base font-semibold text-[#2E3630]">
                    {categoryName}
                  </h2>
                  <span className="text-[11px] text-[#7D857E]">
                    {items.length} item
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
                  {items.map((menu) => {
                    const qty = getQty(menu.id);
                    return (
                      <div
                        key={menu.id}
                        className="rounded-2xl border border-[#E5E0D5] bg-white p-4 flex flex-col justify-between gap-4 hover:border-[#CFC8B9] transition-colors"
                      >
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2 text-[10px] tracking-[0.1em] uppercase text-[#8A928B]">
                            <span>{menu.station ?? "BAR"}</span>
                            <span>{categoryName}</span>
                          </div>
                          <h3 className="text-sm font-medium text-[#2E3630] leading-snug">
                            {menu.name}
                          </h3>
                          <p className="text-sm font-semibold text-[#3F5445] tabular-nums">
                            Rp {Number(menu.price).toLocaleString("id-ID")}
                          </p>
                        </div>

                        {qty === 0 ? (
                          <button
                            type="button"
                            onClick={() => addToCart(menu)}
                            className="w-full rounded-xl bg-[#F2EFE8] py-2 text-xs font-medium text-[#2E3630] hover:bg-[#4E6254] hover:text-white transition-colors"
                          >
                            + Tambah
                          </button>
                        ) : (
                          <div className="flex items-center justify-between rounded-xl bg-[#EEF2EE] border border-[#CFD9D0]">
                            <button
                              type="button"
                              onClick={() => updateQty(menu.id, -1)}
                              className="px-3 py-1.5 text-[#2E3630] hover:bg-[#E1E8E2] rounded-l-xl"
                              aria-label="Kurangi jumlah"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <span className="text-xs font-semibold tabular-nums text-[#2E3630]">
                              {qty}
                            </span>
                            <button
                              type="button"
                              onClick={() => addToCart(menu)}
                              className="px-3 py-1.5 text-[#2E3630] hover:bg-[#E1E8E2] rounded-r-xl"
                              aria-label="Tambah jumlah"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            ))
          )}
        </div>
      </main>

      {/* Right Order Panel (hanya saat tab Buat Order) */}
      {activeTab === "CREATE" && (
        <aside className="w-full lg:w-96 shrink-0 border-t lg:border-t-0 lg:border-l border-[#E5E0D5] bg-[#FDFCFA] lg:sticky lg:top-0 lg:h-screen flex flex-col">
          <div className="px-5 py-4 border-b border-[#E5E0D5] flex items-center justify-between">
            <h2 className="text-base font-semibold text-[#2E3630]">
              Keranjang Pesanan
            </h2>
            <span className="rounded-full bg-[#ECE8DF] text-[#4E5750] px-2.5 py-0.5 text-[11px] font-medium tabular-nums">
              {totalItems} item
            </span>
          </div>

          <div className="flex-1 overflow-y-auto p-5 space-y-5">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="block text-[10px] font-medium uppercase tracking-[0.12em] text-[#6B736C]">
                  Meja
                </label>
                <select
                  value={selectedTableId}
                  onChange={(e) => setSelectedTableId(e.target.value)}
                  className="w-full rounded-xl border border-[#E5E0D5] bg-white px-3 py-2 text-xs text-[#2E3630] focus:outline-none focus:border-[#7B8F80]"
                >
                  {tables.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.table_code}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="block text-[10px] font-medium uppercase tracking-[0.12em] text-[#6B736C]">
                  Pelanggan
                </label>
                <input
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Opsional"
                  className="w-full rounded-xl border border-[#E5E0D5] bg-white px-3 py-2 text-xs text-[#2E3630] placeholder:text-[#989F97] focus:outline-none focus:border-[#7B8F80]"
                />
              </div>
            </div>

            {cart.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[#DFD9CC] bg-[#F7F5F0] p-6 text-center text-xs text-[#7D857E]">
                Belum ada item dipilih.
              </div>
            ) : (
              <ul className="space-y-3">
                {cart.map((item) => (
                  <li
                    key={item.menu.id}
                    className="rounded-2xl border border-[#E5E0D5] bg-white p-3.5 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-xs font-medium text-[#2E3630]">
                          {item.menu.name}
                        </p>
                        <p className="text-[11px] font-semibold text-[#3F5445] tabular-nums mt-0.5">
                          Rp{" "}
                          {(
                            Number(item.menu.price) * item.quantity
                          ).toLocaleString("id-ID")}
                        </p>
                      </div>
                      <div className="flex items-center rounded-lg border border-[#E5E0D5] bg-[#F7F5F0] overflow-hidden">
                        <button
                          type="button"
                          onClick={() => updateQty(item.menu.id, -1)}
                          className="px-2 py-1 hover:bg-[#ECE8DF]"
                          aria-label="Kurangi item"
                        >
                          {item.quantity === 1 ? (
                            <Trash2 className="w-3 h-3 text-[#B05A52]" />
                          ) : (
                            <Minus className="w-3 h-3 text-[#2E3630]" />
                          )}
                        </button>
                        <span className="w-6 text-center text-[11px] font-semibold tabular-nums">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => updateQty(item.menu.id, 1)}
                          className="px-2 py-1 hover:bg-[#ECE8DF]"
                          aria-label="Tambah item"
                        >
                          <Plus className="w-3 h-3 text-[#2E3630]" />
                        </button>
                      </div>
                    </div>
                    <input
                      value={item.notes}
                      onChange={(e) =>
                        updateNotes(item.menu.id, e.target.value)
                      }
                      placeholder="Catatan item (opsional)..."
                      className="w-full rounded-lg border border-[#ECE8DF] bg-[#F7F5F0] px-2.5 py-1.5 text-[11px] text-[#2E3630] placeholder:text-[#989F97] focus:outline-none focus:border-[#7B8F80] focus:bg-white"
                    />
                  </li>
                ))}
              </ul>
            )}

            <div className="space-y-2 pt-1">
              <p className="text-[10px] font-medium uppercase tracking-[0.12em] text-[#6B736C]">
                Metode Pembayaran
              </p>
              <div className="grid grid-cols-2 gap-2">
                {PAYMENT_METHODS.map((method) => (
                  <button
                    key={method}
                    type="button"
                    onClick={() => setPaymentMethod(method)}
                    className={`rounded-xl py-2.5 text-xs transition-colors ${
                      paymentMethod === method
                        ? "bg-[#4E6254] text-white font-medium"
                        : "bg-[#F2EFE8] text-[#4E5750] hover:bg-[#E7E3D8]"
                    }`}
                  >
                    {method}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="p-5 border-t border-[#E5E0D5] bg-[#FDFCFA] space-y-3">
            <div className="flex items-baseline justify-between">
              <span className="text-xs text-[#6B736C]">Subtotal</span>
              <span className="text-lg font-semibold text-[#2E3630] tabular-nums">
                Rp {subtotal.toLocaleString("id-ID")}
              </span>
            </div>
            <button
              type="button"
              disabled={submitting || cart.length === 0 || !selectedTableId}
              onClick={handleProcessOrder}
              className="w-full rounded-xl bg-[#3F5445] text-white py-3 text-xs font-medium tracking-[0.06em] hover:bg-[#334638] disabled:opacity-40 transition-colors"
            >
              {submitting ? "Memproses..." : "Kirim ke Antrean Kasir"}
            </button>
          </div>
        </aside>
      )}

      {/* Modal Preview Bukti Bayar */}
      {proofModalUrl && (
        <div
          className="fixed inset-0 z-50 bg-[#2E3630]/60 flex items-center justify-center p-4"
          onClick={() => setProofModalUrl(null)}
        >
          <div
            className="max-w-lg w-full rounded-2xl bg-white p-4 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#E5E0D5] pb-2">
              <h3 className="text-sm font-semibold text-[#2E3630]">
                Bukti Pembayaran QRIS
              </h3>
              <button
                type="button"
                onClick={() => setProofModalUrl(null)}
                className="p-1 rounded-lg hover:bg-[#F2EFE8]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <img
              src={proofModalUrl}
              alt="Bukti pembayaran penuh"
              className="w-full max-h-[70vh] object-contain rounded-xl bg-[#F7F5F0]"
            />
          </div>
        </div>
      )}
    </div>
  );
}
