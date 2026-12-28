"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";

type D = { id: string; name: string; email: string; phone: string; city: string; donor_type: string };

export default function Donors() {
  const [q, setQ] = useState("");
  const [data, setData] = useState<{ total: number; items: D[] } | null>(null);
  const [err, setErr] = useState("");

  useEffect(() => {
    const t = setTimeout(() => api<{ total: number; items: D[] }>(`/donors?q=${encodeURIComponent(q)}&limit=40`).then(setData).catch((e) => setErr(e.message)), 250);
    return () => clearTimeout(t);
  }, [q]);

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-3xl font-bold">Donors</h1>
        <p className="mt-1 text-mute">Search by name, email, phone or donor ID.</p>
      </header>
      <input className="field max-w-md" placeholder="Start typing a name" aria-label="Search donors" value={q} onChange={(e) => setQ(e.target.value)} />
      {err && <p role="alert" className="text-signal">{err}</p>}
      {data && (
        <>
          <p className="text-sm text-mute">{data.total.toLocaleString("en-IN")} found{data.total > data.items.length ? `, showing the first ${data.items.length}` : ""}.</p>
          <div className="panel divide-y divide-rule">
            {data.items.map((d) => (
              <Link key={d.id} href={`/donors/${d.id}`} className="grid gap-1 px-5 py-3 hover:bg-bridge-wash md:grid-cols-[14rem_1fr_8rem]">
                <span className="font-semibold">{d.name}</span>
                <span className="truncate text-sm text-mute">{[d.email, d.phone].filter(Boolean).join("  |  ") || "No contact details"}</span>
                <span className="text-sm">{d.city}</span>
              </Link>
            ))}
            {data.items.length === 0 && <p className="px-5 py-6 text-mute">No donors match that search.</p>}
          </div>
        </>
      )}
    </div>
  );
}
