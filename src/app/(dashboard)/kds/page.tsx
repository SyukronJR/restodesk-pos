"use client";

import { useEffect, useState, useCallback } from "react";
import { createClient } from "@/lib/supabase/client";
import type { Order, OrderStatus } from "@/types/database";
import { ChefHat, CheckCircle2, Clock, RefreshCw } from "lucide-react";

interface OrderWithItems extends Order {
  dining_tables?: { table_code: string } | null;
  order_items?: {
    id: string;
    quantity: number;
    notes: string | null;
    menu_items?: { name: string; station: string } | null;
  }[];
}

export default function KdsPage() {
  const supabase = createClient();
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
    <div className="min-h-screen bg-neutral-950 text-neutral-100 p-6 space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-neutral-800 pb-4">
        <div className="flex items-center gap-3">
          <ChefHat className="w-6 h-6 text-amber-400" />
          <div>
            <h1 className="text-xl font-semibold">Kitchen Display System</h1>
            <p className="text-xs text-neutral-400">
              Live sync via Supabase Realtime
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {["ALL", "BAR", "HOT_KITCHEN", "COLD_BAR", "PASTRY"].map(
            (station) => (
              <button
                key={station}
                onClick={() => setStationFilter(station)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium border ${
                  stationFilter === station
                    ? "bg-white text-neutral-950 border-white"
                    : "bg-neutral-900 text-neutral-300 border-neutral-800 hover:border-neutral-600"
                }`}
              >
                {station}
              </button>
            ),
          )}
          <button
            onClick={fetchOrders}
            className="p-2 rounded-lg border border-neutral-800 bg-neutral-900 hover:border-neutral-600"
            title="Refresh"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </header>

      {filteredOrders.length === 0 ? (
        <div className="rounded-xl border border-dashed border-neutral-800 p-12 text-center text-sm text-neutral-400">
          Belum ada tiket aktif untuk stasiun{" "}
          <span className="text-neutral-200">{stationFilter}</span>.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredOrders.map((order) => (
            <div
              key={order.id}
              className="rounded-xl border border-neutral-800 bg-neutral-900 p-4 flex flex-col justify-between gap-4"
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-lg font-bold">
                    #{order.order_number}
                  </span>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-xs font-medium ${
                      order.status === "PREPARING"
                        ? "bg-amber-500/15 text-amber-300 border border-amber-500/30"
                        : "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                    }`}
                  >
                    {order.status}
                  </span>
                </div>

                <div className="flex items-center justify-between text-xs text-neutral-400">
                  <span>
                    Meja: {order.dining_tables?.table_code ?? "Takeaway"}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5" />
                    {new Date(order.created_at).toLocaleTimeString("id-ID", {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </span>
                </div>

                <ul className="divide-y divide-neutral-800 border-t border-neutral-800 pt-2 text-sm">
                  {order.order_items?.map((item) => (
                    <li key={item.id} className="py-2">
                      <div className="flex justify-between">
                        <span className="font-medium">
                          {item.quantity}x {item.menu_items?.name ?? "Item"}
                        </span>
                        <span className="text-[11px] text-neutral-400">
                          {item.menu_items?.station}
                        </span>
                      </div>
                      {item.notes && (
                        <p className="text-xs text-amber-300/90 mt-0.5">
                          Note: {item.notes}
                        </p>
                      )}
                    </li>
                  ))}
                </ul>
              </div>

              <div className="flex gap-2 pt-2">
                {order.status === "PREPARING" && (
                  <button
                    onClick={() => updateStatus(order.id, "READY")}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-500 text-neutral-950 py-2 text-xs font-semibold hover:bg-emerald-400"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    Tandai Siap
                  </button>
                )}
                {order.status === "READY" && (
                  <button
                    onClick={() => updateStatus(order.id, "COMPLETED")}
                    className="flex-1 rounded-lg bg-white text-neutral-950 py-2 text-xs font-semibold hover:bg-neutral-200"
                  >
                    Selesaikan Pesanan
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
