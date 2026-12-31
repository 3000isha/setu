"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { Avatar } from "@/components/art";
import { PageHeader } from "@/components/ui";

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
      <PageHeader title="Donor directory" tone="rani" seeds={[13, 30]} holding="heart">Search by name, email, phone or donor ID, then open a donor to see their gift history.</PageHeader>
      <input className="field !rounded-full !border-ink !px-6 !py-4 !text-base shadow-pop" placeholder="Search by name, email, phone or donor ID" aria-label="Search donors" value={q} onChange={(e) => setQ(e.target.value)} />
      {err && <p role="alert" className="text-signal">{err}</p>}
      {data && (
        <>
          <p className="text-sm text-mute">{data.total.toLocaleString("en-IN")} found{data.total > data.items.length ? `, showing the first ${data.items.length}` : ""}.</p>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {data.items.map((d, n) => (
              <Link key={d.id} href={`/donors/${d.id}`} style={{ animationDelay: `${Math.min(n, 12) * 40}ms` }}
                className="panel rise flex flex-col items-center px-4 py-6 text-center transition-transform hover:-translate-y-2 hover:rotate-1 hover:shadow-lift">
                <Avatar name={d.name} className="h-24 w-24" />
                <span className="mt-3 font-display text-lg font-extrabold leading-tight">{d.name}</span>
                <span className="mt-1 w-full truncate text-xs text-mute">{d.email || d.phone || "No contact details"}</span>
                {d.city && <span className="badge mt-3 bg-amber-wash">{d.city}</span>}
              </Link>
            ))}
          </div>
          {data.items.length === 0 && <p className="panel px-5 py-10 text-center text-mute">No donors match that search.</p>}
        </>
      )}
    </div>
  );
}
