"use client";
import { useRouter } from "next/navigation";
import { FormEvent, useState } from "react";
import { auth, User } from "@/lib/api";
import { Logo } from "@/components/ui";
import { BridgeScene } from "@/components/art";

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
    <main className="flex min-h-screen flex-col bg-sky">
      <div className="mx-auto grid w-full max-w-6xl flex-1 items-center gap-10 px-6 py-10 lg:grid-cols-[1.2fr_1fr]">
        <section className="rise">
          <div className="flex items-center gap-3">
            <Logo className="h-12 w-12" />
            <p className="font-display text-3xl font-extrabold">DaanSetu</p>
          </div>
          <h1 className="mt-6 text-5xl font-extrabold leading-[1.02] md:text-6xl">Every gift deserves to reach a name.</h1>
          <p className="mt-4 max-w-md text-base">
            Import payments, check suggested matches, and keep every donor relationship in one place.
          </p>
        </section>
        <div className="flex justify-center lg:justify-end">
        <form onSubmit={submit} className="panel rise relative w-full max-w-sm space-y-4 bg-white p-7">
          <div>
            <h2 className="text-2xl font-bold">Sign in to your account</h2>
            <p className="mt-1 text-sm text-mute">For authorised NGO staff and administrators.</p>
          </div>
          <label className="block text-sm font-semibold">Username
            <input name="username" required autoComplete="username" className="field mt-1 font-normal" />
          </label>
          <label className="block text-sm font-semibold">Password
            <input name="password" type="password" required autoComplete="current-password" className="field mt-1 font-normal" />
          </label>
          {error && <p role="alert" className="rounded bg-signal-wash px-3 py-2 text-sm text-signal">{error}</p>}
          <button className="btn-primary w-full" disabled={busy}>{busy ? "Signing in..." : "Sign in"}</button>
        </form>
        </div>
      </div>
      <BridgeScene className="h-56 w-full border-t-2 border-ink md:h-72" />
    </main>
  );
}
