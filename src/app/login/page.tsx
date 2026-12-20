"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export default function LoginPage() {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);

  const [reason, setReason] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setReason(params.get("reason"));
  }, []);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);

    const { data, error: signInError } = await supabase.auth.signInWithPassword(
      {
        email,
        password,
      },
    );

    if (signInError || !data.user) {
      setError(signInError?.message ?? "Login gagal.");
      setLoading(false);
      return;
    }

    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", data.user.id)
      .maybeSingle();

    if (profileError) {
      setError(`Gagal membaca profil (RLS/DB): ${profileError.message}`);
      setLoading(false);
      return;
    }

    if (!profile?.role) {
      setError(
        `Profil belum ditemukan untuk user ID ${data.user.id}. Pastikan barisnya ada di tabel profiles.`,
      );
      setLoading(false);
      return;
    }

    const role = profile.role;
    if (role === "KITCHEN_STAFF") {
      router.replace("/kds");
    } else {
      router.replace("/pos");
    }
    router.refresh();
  }

  return (
    <main className="min-h-screen flex items-center justify-center bg-neutral-950 text-neutral-100 p-4">
      <form
        onSubmit={handleLogin}
        className="w-full max-w-sm rounded-2xl border border-neutral-800 bg-neutral-900 p-6 space-y-4"
      >
        <div>
          <h1 className="text-xl font-semibold tracking-tight">
            RestoDesk POS
          </h1>
          <p className="text-sm text-neutral-400">
            Masuk sesuai peran operasional
          </p>
        </div>

        {reason === "missing_profile" && !error && (
          <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-300">
            Akun berhasil login, tetapi profil role belum terdaftar di tabel{" "}
            <code>profiles</code>.
          </div>
        )}

        {error && (
          <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-300">
            {error}
          </div>
        )}

        <div className="space-y-1.5">
          <label className="text-xs text-neutral-300">Email</label>
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-2 text-sm outline-none focus:border-neutral-400"
            placeholder="staff@restodesk.local"
          />
        </div>

        <div className="space-y-1.5">
          <label className="text-xs text-neutral-300">Password</label>
          <input
            type="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-2 text-sm outline-none focus:border-neutral-400"
            placeholder="••••••••"
          />
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full rounded-lg bg-white text-neutral-950 py-2 text-sm font-medium hover:bg-neutral-200 disabled:opacity-50"
        >
          {loading ? "Memproses..." : "Masuk"}
        </button>
      </form>
    </main>
  );
}
