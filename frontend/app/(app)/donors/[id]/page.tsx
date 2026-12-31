"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { api, pct, rupees } from "@/lib/api";
import { Avatar } from "@/components/art";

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
      <Link href="/donors" className="text-sm text-mute underline underline-offset-4">Back to donor directory</Link>
      <div className="grid items-start gap-8 lg:grid-cols-[20rem_1fr]">
      <aside className="panel rise overflow-hidden text-center lg:sticky lg:top-40">
        <div className="h-24 border-b-2 border-ink bg-sky" />
        <div className="-mt-16 px-5 pb-6">
          <Avatar name={d.name} className="mx-auto h-32 w-32" />
          <h1 className="mt-3 text-3xl font-extrabold">{d.name}</h1>
          <p className="mt-1 break-words text-sm text-mute">{[d.city, d.email, d.phone].filter(Boolean).join("  |  ") || "No contact details on file"}</p>
          <p className="mt-5 font-display text-4xl font-extrabold">{rupees(s.total)}</p>
          <p className="text-sm text-mute">total given</p>
          <dl className="mt-4 space-y-2 text-left text-sm">
            {[["Gifts", String(s.gifts)], ["First gift", s.first_gift ?? "None yet"], ["Latest gift", s.last_gift ?? "None yet"]].map(([k, v]) => (
              <div key={k} className="flex justify-between rounded bg-lilac px-3 py-2"><dt>{k}</dt><dd className="font-bold">{v}</dd></div>
            ))}
          </dl>
        </div>
      </aside>

      <div className="space-y-8">
      {s.acknowledgements_pending > 0 && (
        <p className="rounded bg-amber-wash px-4 py-3 text-amber">
          {s.acknowledgements_pending} {s.acknowledgements_pending === 1 ? "gift has" : "gifts have"} no thank-you note yet.
        </p>
      )}

      <section>
        <h2 className="text-2xl font-extrabold">Gift history</h2>
        {p.transactions.length === 0 ? <p className="mt-2 text-mute">No approved gifts yet.</p> : (
          <ol className="ml-4 mt-4 space-y-4 border-l-4 border-dashed border-ink pl-7">
            {p.transactions.map((t) => (
              <li key={t.id} className="panel rise relative flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                <span className="absolute -left-[2.6rem] h-5 w-5 rounded-full border-2 border-ink bg-marigold" aria-hidden="true" />
                <div>
                  <p className="font-bold">{t.campaign || "Unassigned"}</p>
                  <p className="text-sm text-mute">{t.date}, {t.channel}</p>
                </div>
                <div className="text-right">
                  <p className="font-display text-2xl font-extrabold">{rupees(t.amount)}</p>
                  <span className={`badge ${t.ack_status === "pending" ? "bg-amber-wash" : "bg-teal-wash"}`}>
                    Thank-you: {t.ack_status === "pending" ? "Waiting" : t.ack_status === "sent" ? "Sent" : "Not needed"}
                  </span>
                </div>
              </li>
            ))}
          </ol>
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
      </div>
    </div>
  );
}
