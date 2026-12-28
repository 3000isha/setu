"use client";
import { useRouter } from "next/navigation";
import { FormEvent, useState } from "react";
import { auth, User } from "@/lib/api";

export default function Login() {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const fd = new FormData(e.currentTarget);
    const body = new URLSearchParams({ username: String(fd.get("username")), password: String(fd.get("password")) });
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000"}/auth/login`, {
        method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(typeof data.detail === "string" ? data.detail : "Could not sign in.");
      auth.save(data.access_token, data.user as User);
      router.replace("/");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Cannot reach the DaanSetu server.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="grid min-h-screen md:grid-cols-2">
      <section className="flex flex-col justify-end bg-ink p-10 text-white">
        <h1 className="font-display text-5xl font-bold leading-tight">From donation data to lasting impact.</h1>
        <p className="mt-4 max-w-md text-white/70">
          Import payments, check suggested matches, and keep every donor relationship in one place.
        </p>
      </section>
      <section className="flex items-center justify-center p-8">
        <form onSubmit={submit} className="w-full max-w-sm space-y-4">
          <h2 className="font-display text-2xl font-bold">Sign in</h2>
          <label className="block text-sm font-semibold">Username
            <input name="username" required autoComplete="username" className="field mt-1 font-normal" />
          </label>
          <label className="block text-sm font-semibold">Password
            <input name="password" type="password" required autoComplete="current-password" className="field mt-1 font-normal" />
          </label>
          {error && <p role="alert" className="rounded bg-signal-wash px-3 py-2 text-sm text-signal">{error}</p>}
          <button className="btn-primary w-full" disabled={busy}>{busy ? "Signing in" : "Sign in"}</button>
        </form>
      </section>
    </main>
  );
}
