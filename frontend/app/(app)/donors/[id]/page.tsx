"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { api, pct, rupees } from "@/lib/api";

type Profile = {
  donor: { id: string; name: string; email: string; phone: string; city: string; upi_vpa: string; donor_type: string; typical_amount: number | null };
  summary: { gifts: number; total: number; first_gift: string | null; last_gift: string | null; acknowledgements_pending: number };
  transactions: { id: string; date: string; amount: number; channel: string; campaign: string; ack_status: string }[];
  pending_matches: { suggestion_id: number; txn_id: string; amount: number; date: string; payer_name: string; score: number }[];
};

export default function DonorPage() {
  const { id } = useParams<{ id: string }>();
  const [p, setP] = useState<Profile | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => { api<Profile>(`/donors/${id}`).then(setP).catch((e) => setErr(e.message)); }, [id]);

  if (err) return <p role="alert" className="text-signal">{err}</p>;
  if (!p) return <p className="text-mute">Loading</p>;
  const { donor: d, summary: s } = p;

  return (
    <div className="space-y-8">
      <Link href="/donors" className="text-sm text-mute underline underline-offset-4">All donors</Link>
      <header>
        <h1 className="text-3xl font-bold">{d.name}</h1>
        <p className="mt-1 text-mute">{[d.city, d.email, d.phone].filter(Boolean).join("  |  ") || "No contact details on file"}</p>
      </header>

      <dl className="grid gap-px overflow-hidden rounded border border-rule bg-rule sm:grid-cols-4">
        {[["Total given", rupees(s.total)], ["Gifts", String(s.gifts)], ["First gift", s.first_gift ?? "None yet"], ["Latest gift", s.last_gift ?? "None yet"]].map(([k, v]) => (
          <div key={k} className="bg-white px-5 py-4"><dt className="text-sm text-mute">{k}</dt><dd className="font-display text-2xl font-bold">{v}</dd></div>
        ))}
      </dl>

      {s.acknowledgements_pending > 0 && (
        <p className="rounded bg-amber-wash px-4 py-3 text-amber">
          {s.acknowledgements_pending} {s.acknowledgements_pending === 1 ? "gift has" : "gifts have"} no thank-you note yet.
        </p>
      )}

      <section>
        <h2 className="text-xl font-bold">Gift history</h2>
        {p.transactions.length === 0 ? <p className="mt-2 text-mute">No approved gifts yet.</p> : (
          <div className="panel mt-3 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-rule text-mute"><tr><th className="px-4 py-2 font-semibold">Date</th><th className="px-4 py-2 font-semibold">Amount</th><th className="px-4 py-2 font-semibold">Channel</th><th className="px-4 py-2 font-semibold">Campaign</th><th className="px-4 py-2 font-semibold">Thank-you</th></tr></thead>
              <tbody className="divide-y divide-rule">
                {p.transactions.map((t) => (
                  <tr key={t.id}><td className="px-4 py-2">{t.date}</td><td className="px-4 py-2 tabular-nums">{rupees(t.amount)}</td><td className="px-4 py-2">{t.channel}</td><td className="px-4 py-2">{t.campaign || "Unassigned"}</td>
                    <td className="px-4 py-2">{t.ack_status === "pending" ? "Waiting" : t.ack_status === "sent" ? "Sent" : "Not needed"}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {p.pending_matches.length > 0 && (
        <section>
          <h2 className="text-xl font-bold">Payments that might be theirs</h2>
          <ul className="panel mt-3 divide-y divide-rule">
            {p.pending_matches.map((m) => (
              <li key={m.suggestion_id} className="flex flex-wrap justify-between gap-2 px-5 py-3 text-sm">
                <span>{rupees(m.amount)} on {m.date} from &quot;{m.payer_name || "no name"}&quot; ({pct(m.score)} sure)</span>
                <Link href="/review" className="underline underline-offset-4">Review</Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
