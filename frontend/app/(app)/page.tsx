"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { api, rupees } from "@/lib/api";

type Stats = {
  donors: number; transactions: number; matched: number; matched_amount: number;
  awaiting_review: { high?: number; review?: number };
  decisions: { approved?: number; rejected?: number; unresolved?: number };
  acknowledgements_pending: number;
  campaigns: { campaign: string; gifts: number; amount: number }[];
};

export default function Overview() {
  const [s, setS] = useState<Stats | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => { api<Stats>("/stats").then(setS).catch((e) => setErr(e.message)); }, []);

  if (err) return <p role="alert" className="text-signal">{err}</p>;
  if (!s) return <p className="text-mute">Loading</p>;

  const ready = s.awaiting_review.high ?? 0;
  const decide = s.awaiting_review.review ?? 0;
  const unmatched = s.transactions - s.matched;
  const top = Math.max(1, ...s.campaigns.map((c) => c.amount));

  return (
    <div className="space-y-10">
      <header>
        <h1 className="text-3xl font-bold">Overview</h1>
        <p className="mt-1 text-mute">
          {s.matched.toLocaleString("en-IN")} of {s.transactions.toLocaleString("en-IN")} payments are linked to a donor.
          {unmatched > 0 && ` ${unmatched.toLocaleString("en-IN")} are still waiting.`}
        </p>
      </header>

      <section aria-labelledby="todo">
        <h2 id="todo" className="text-xl font-bold">What needs you today</h2>
        <div className="panel mt-3 divide-y divide-rule">
          <Row to="/review" count={ready} title="Matches ready to approve" hint="Strong evidence on several fields. Check and approve in bulk." />
          <Row to="/review?tab=decide" count={decide} title="Matches that need your decision" hint="Weak or conflicting evidence, or more than one possible donor." />
          <Row to="/donors" count={s.acknowledgements_pending} title="Thank-you notes waiting" hint="Approved donations with no acknowledgement yet." />
        </div>
      </section>

      <section aria-labelledby="camp">
        <h2 id="camp" className="text-xl font-bold">Linked donations by campaign</h2>
        <p className="text-mute">Total linked so far: <strong className="text-ink">{rupees(s.matched_amount)}</strong> from {s.donors.toLocaleString("en-IN")} donors on file.</p>
        {s.campaigns.length === 0 ? (
          <p className="mt-3 text-mute">Nothing is linked yet. Approve some matches to see campaign totals.</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {s.campaigns.map((c) => (
              <li key={c.campaign} className="grid grid-cols-[10rem_1fr_6rem] items-center gap-3 text-sm">
                <span className="truncate font-semibold">{c.campaign}</span>
                <span className="h-3 rounded-sm bg-bridge-wash"><span className="block h-3 rounded-sm bg-bridge" style={{ width: `${(c.amount / top) * 100}%` }} /></span>
                <span className="text-right tabular-nums">{rupees(c.amount)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="dec">
        <h2 id="dec" className="text-xl font-bold">Decisions so far</h2>
        <p className="text-mute">
          {(s.decisions.approved ?? 0)} approved, {(s.decisions.rejected ?? 0)} rejected, {(s.decisions.unresolved ?? 0)} set aside for later.
        </p>
      </section>
    </div>
  );
}

function Row({ to, count, title, hint }: { to: string; count: number; title: string; hint: string }) {
  return (
    <Link href={to} className="flex items-center gap-5 px-5 py-4 hover:bg-bridge-wash">
      <span className="w-16 text-right font-display text-3xl font-bold tabular-nums">{count.toLocaleString("en-IN")}</span>
      <span><span className="block font-semibold">{title}</span><span className="text-sm text-mute">{hint}</span></span>
    </Link>
  );
}
