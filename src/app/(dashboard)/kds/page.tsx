"use client";

import { useEffect, useState, useCallback, useMemo } from "react";
import Link from "next/link";
import { Poppins } from "next/font/google";
import { createClient } from "@/lib/supabase/client";
import type { Order, OrderStatus } from "@/types/database";
import { ChefHat, CheckCircle2, Clock, RefreshCw } from "lucide-react";

const poppins = Poppins({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-poppins",
});

interface OrderWithItems extends Order {
  payment_status?: string | null;
  notes?: string | null;
  dining_tables?: { table_code: string } | null;
  order_items?: {
    id: string;
    quantity: number;
    notes: string | null;
    menu_items?: { name: string; station: string } | null;
  }[];
}

const STATIONS = ["ALL", "BAR", "HOT_KITCHEN", "COLD_BAR", "PASTRY"] as const;

export default function KdsPage() {
  const supabase = useMemo(() => createClient(), []);
  const [orders, setOrders] = useState<OrderWithItems[]>([]);
  const [stationFilter, setStationFilter] = useState<string>("ALL");
  const [loading, setLoading] = useState(true);

  const fetchOrders = useCallback(async () => {
    setLoading(true);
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
      .in("status", ["PREPARING", "READY"])
      .order("created_at", { ascending: true });

    if (!error && data) {
      setOrders(data as OrderWithItems[]);
    }
    setLoading(false);
  }, [supabase]);

  useEffect(() => {
    fetchOrders();

    const channel = supabase
      .channel("kds-orders-realtime")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "orders" },
        () => {
          fetchOrders();
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [supabase, fetchOrders]);

  async function updateStatus(orderId: string, nextStatus: OrderStatus) {
    const { error } = await supabase
      .from("orders")
      .update({ status: nextStatus, updated_at: new Date().toISOString() })
      .eq("id", orderId);

    if (!error) {
      fetchOrders();
    }
  }

  const filteredOrders = orders.filter((order) => {
    if (stationFilter === "ALL") return true;
    return order.order_items?.some(
      (item) => item.menu_items?.station === stationFilter,
    );
  });

  return (
    <div
      className={`${poppins.className} min-h-screen bg-[#F7F5F0] text-[#2E3630] p-5 md:p-7 space-y-6`}
    >
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E5E0D5] pb-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#4E6254] text-[#F7F5F0] flex items-center justify-center shrink-0">
            <ChefHat className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl md:text-2xl font-semibold tracking-tight text-[#2E3630]">
              Kitchen Display System
            </h1>
            <p className="text-xs text-[#6B736C]">
              Sinkronisasi langsung via Supabase Realtime
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap items-center gap-1 rounded-xl bg-[#ECE8DF] p-1">
            {STATIONS.map((station) => (
              <button
                key={station}
                type="button"
                onClick={() => setStationFilter(station)}
                className={`px-3 py-1.5 rounded-lg text-xs transition-colors ${
                  stationFilter === station
                    ? "bg-[#4E6254] text-white font-medium"
                    : "text-[#586159] hover:text-[#2E3630]"
                }`}
              >
                {station}
              </button>
            ))}
          </div>

          <Link
            href="/pos"
            className="rounded-xl border border-[#E5E0D5] bg-white px-3 py-2 text-xs font-medium text-[#2E3630] hover:bg-[#EFECE4] transition-colors"
          >
            POS
          </Link>

          <button
            type="button"
            onClick={fetchOrders}
            className="p-2 rounded-xl border border-[#E5E0D5] bg-white text-[#2E3630] hover:bg-[#EFECE4] transition-colors"
            title="Refresh"
            aria-label="Refresh tiket KDS"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </header>

      {filteredOrders.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#DFD9CC] bg-[#FDFCFA] p-12 text-center text-xs text-[#7D857E]">
          Belum ada tiket aktif untuk stasiun{" "}
          <span className="font-semibold text-[#2E3630]">{stationFilter}</span>.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredOrders.map((order) => {
            const customerLabel = order.customer_name?.trim() || "Walk-in";
            const paymentLabel = order.payment_method || null;

            return (
              <article
                key={order.id}
                className="rounded-2xl border border-[#E5E0D5] bg-[#FDFCFA] p-4 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="text-lg font-bold text-[#2E3630] tabular-nums">
                        #{order.order_number}
                      </span>
                      <p className="text-xs font-medium text-[#4E6254]">
                        Pelanggan: {customerLabel}
                      </p>
                    </div>

                    <div className="flex flex-col items-end gap-1">
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-medium ${
                          order.status === "PREPARING"
                            ? "bg-[#F4EAD2] text-[#7A5B1E]"
                            : "bg-[#E6EFE7] text-[#35523A]"
                        }`}
                      >
                        {order.status}
                      </span>
                      {paymentLabel && (
                        <span className="text-[10px] uppercase tracking-[0.1em] text-[#7D857E]">
                          {paymentLabel}
                          {order.payment_status === "PENDING_VERIFICATION"
                            ? " · Cek Kasir"
                            : ""}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-xs text-[#6B736C] border-t border-[#ECE8DF] pt-2">
                    <span>
                      Meja:{" "}
                      <strong className="font-semibold text-[#2E3630]">
                        {order.dining_tables?.table_code ?? "Takeaway"}
                      </strong>
                    </span>
                    <span className="inline-flex items-center gap-1 tabular-nums">
                      <Clock className="w-3.5 h-3.5" />
                      {new Date(order.created_at).toLocaleTimeString("id-ID", {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                  </div>

                  {order.notes?.trim() && (
                    <div className="rounded-xl bg-[#F7F5F0] border border-[#ECE8DF] px-3 py-2 text-xs text-[#4E5750]">
                      Catatan: {order.notes.trim()}
                    </div>
                  )}

                  <ul className="divide-y divide-[#ECE8DF] border-t border-[#ECE8DF] pt-1 text-sm">
                    {order.order_items?.map((item) => (
                      <li key={item.id} className="py-2">
                        <div className="flex justify-between gap-2">
                          <span className="font-medium text-[#2E3630]">
                            {item.quantity}x {item.menu_items?.name ?? "Item"}
                          </span>
                          <span className="text-[10px] uppercase tracking-[0.1em] text-[#7D857E] shrink-0">
                            {item.menu_items?.station}
                          </span>
                        </div>
                        {item.notes && (
                          <p className="text-xs text-[#7A5B1E] bg-[#F7F2E4] rounded-md px-2 py-1 mt-1">
                            Catatan: {item.notes}
                          </p>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="flex gap-2 pt-1">
                  {order.status === "PREPARING" && (
                    <button
                      type="button"
                      onClick={() => updateStatus(order.id, "READY")}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#3F5445] text-white py-2.5 text-xs font-medium hover:bg-[#334638] transition-colors"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      Tandai Siap
                    </button>
                  )}
                  {order.status === "READY" && (
                    <button
                      type="button"
                      onClick={() => updateStatus(order.id, "COMPLETED")}
                      className="flex-1 rounded-xl bg-[#4E6254] text-white py-2.5 text-xs font-medium hover:bg-[#3F5445] transition-colors"
                    >
                      Selesaikan Pesanan
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
