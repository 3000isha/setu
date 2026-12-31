
"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import { EvidenceList } from "@/components/Evidence";
import { Avatar, Person } from "@/components/art";
import { api, pct, rupees } from "@/lib/api";
import { PageHeader } from "@/components/ui";

type Alternative = {
  donor_id: string;
  score: number;
  name: string;
};

type Item = {
  id: number;
  band: string;
  score: number;
  ambiguous: boolean;
  explanation: string;
  tier: string;
  features: Record<string, number>;
  alternatives: Alternative[];
  txn: {
    id: string;
    date: string;
    amount: number;
    channel: string;
    payer_name: string;
    payer_email: string;
    payer_phone: string;
    reference: string;
    campaign: string;
  };
  donor: {
    id: string;
    name: string;
    email: string;
    phone: string;
    city: string;
  };
};

type Page = {
  total: number;
  items: Item[];
};

function Queue() {
  const params = useSearchParams();

  const [tab, setTab] = useState<"ready" | "decide">(
    params.get("tab") === "decide" ? "decide" : "ready"
  );

  const [page, setPage] = useState<Page | null>(null);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [expanded, setExpanded] = useState<number | null>(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const q =
      tab === "ready"
        ? "band=high&ambiguous=false"
        : "band=review";

    setPage(await api<Page>(`/suggestions?${q}&limit=50`));
    setPicked(new Set());
  }, [tab]);

  useEffect(() => {
    setPage(null);
    load().catch((e) =>
      setMsg(e instanceof Error ? e.message : "Unable to load matches.")
    );
  }, [load]);

  async function act(
    id: number,
    what: "approve" | "reject" | "unresolved",
    donorId?: string
  ) {
    setBusy(true);
    setMsg("");

    try {
      await api(`/suggestions/${id}/${what}`, {
        method: "POST",
        json: donorId ? { donor_id: donorId } : {},
      });

      setPage((p) =>
        p
          ? {
              total: Math.max(0, p.total - 1),
              items: p.items.filter((i) => i.id !== id),
            }
          : p
      );

      setPicked((s) => {
        const n = new Set(s);
        n.delete(id);
        return n;
      });

      setExpanded(null);

      setMsg(
        what === "approve"
          ? "Payment successfully linked to the selected donor."
          : what === "reject"
          ? "Match rejected. The payment was not linked."
          : "Payment moved to unresolved."
      );
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  async function bulk(ids: number[]) {
    setBusy(true);
    setMsg("");

    try {
      const r = await api<{ approved: number; skipped: number[] }>(
        "/suggestions/bulk-approve",
        { method: "POST", json: { ids } }
      );

      setMsg(
        `${r.approved} matches approved${
          r.skipped.length
            ? `; ${r.skipped.length} skipped because they need closer review`
            : ""
        }.`
      );

      await load();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  const toggle = (id: number) => {
    setPicked((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Payment matching" tone="mint" seeds={[8, 27]} holding="lens">
        Review payment-to-donor suggestions. A payment is linked to a
        donor only after an authorised staff member approves it.
      </PageHeader>

      <div role="tablist" className="grid gap-4 sm:grid-cols-2">
        {(
          [
            ["ready", "Ready to approve", "Strong matches you can approve in bulk", "bg-teal-wash"],
            ["decide", "Needs your decision", "Uncertain matches to check one by one", "bg-amber-wash"],
          ] as const
        ).map(([k, label, hint, color]) => (
          <button
            key={k}
            role="tab"
            aria-selected={tab === k}
            onClick={() => {
              setMsg("");
              setTab(k);
            }}
            className={`flex items-center justify-between gap-3 rounded-3xl border-2 border-ink px-6 py-4 text-left transition-transform ${
              tab === k ? `${color} shadow-lift` : "bg-white hover:-translate-y-0.5"
            }`}
          >
            <span>
              <span className="block font-display text-2xl font-extrabold">{label}</span>
              <span className="text-sm text-mute">{hint}</span>
            </span>
            <span className="font-display text-4xl font-extrabold">
              {tab === k && page ? page.total.toLocaleString("en-IN") : ""}
            </span>
          </button>
        ))}
      </div>

      {msg && (
        <p
          role="status"
          className="rise rounded-full border-2 border-ink bg-bridge-wash px-5 py-3 text-sm font-bold"
        >
          {msg}
        </p>
      )}

      {tab === "ready" && page && page.items.length > 0 && (
        <div className="flex flex-wrap items-center gap-3">
          <button
            className="btn-quiet"
            disabled={busy}
            onClick={() =>
              setPicked(new Set(page.items.map((i) => i.id)))
            }
          >
            Select all {page.items.length} shown
          </button>

          <button
            className="btn-primary"
            disabled={busy || picked.size === 0}
            onClick={() => bulk([...picked])}
          >
            Approve {picked.size || ""} selected
          </button>

          <span className="text-xs text-mute">
            Only high-confidence, unambiguous matches are eligible.
          </span>
        </div>
      )}

      {!page ? (
        <p className="py-8 text-mute">Loading matches...</p>
      ) : page.items.length === 0 ? (
        <div className="panel px-5 py-10 text-center">
          <Person seed={8} holding="heart" waving className="bob mx-auto mb-3 h-40" />
          <p className="text-lg font-semibold">
            {tab === "ready"
              ? "No high-confidence matches waiting"
              : "No matches need a decision"}
          </p>
          <p className="mt-2 text-sm text-mute">
            {tab === "ready"
              ? "New suggestions will appear here after matching."
              : "Your review queue is currently clear."}
          </p>
        </div>
      ) : (
        <ul className="space-y-10">
          {page.items.map((i) => (
            <li key={i.id} className="panel rise overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-ink bg-lilac px-6 py-3">
                <p className="font-display text-lg font-extrabold">{i.txn.id}</p>
                <div className="flex flex-wrap items-center gap-3">
                  {tab === "ready" && (
                    <label className="flex cursor-pointer items-center gap-2 text-sm font-bold">
                      <input type="checkbox" className="h-5 w-5" checked={picked.has(i.id)} onChange={() => toggle(i.id)} />
                      Select for bulk approval
                    </label>
                  )}
                  <span className="badge bg-white">{i.ambiguous ? "Ambiguous" : i.band}</span>
                </div>
              </div>

              <div className="grid items-stretch gap-4 p-5 lg:grid-cols-[1fr_20rem_1fr]">
                <div className="rounded-3xl border-2 border-dashed border-ink bg-amber-wash p-5">
                  <p className="text-sm font-bold text-mute">Money received from</p>
                  <p className="mt-1 text-xl font-bold">{i.txn.payer_name || "Unknown payer"}</p>
                  <p className="font-display text-4xl font-extrabold">{rupees(i.txn.amount)}</p>
                  <p className="text-sm text-mute">{i.txn.date || "Date unavailable"}</p>
                  <div className="mt-4 space-y-1.5 break-all text-sm">
                    <p><span className="text-mute">Email: </span>{i.txn.payer_email || "Not provided"}</p>
                    <p><span className="text-mute">Phone: </span>{i.txn.payer_phone || "Not provided"}</p>
                    <p><span className="text-mute">Channel: </span>{i.txn.channel || "Unknown"}</p>
                    {i.txn.campaign && <p><span className="text-mute">Campaign: </span>{i.txn.campaign}</p>}
                    {i.txn.reference && <p><span className="text-mute">Reference: </span>{i.txn.reference}</p>}
                  </div>
                </div>

                <div className="flex flex-col">
                  <svg viewBox="0 0 320 130" className="w-full" role="img" aria-label={`${pct(i.score)} confidence`}>
                    <path d="M14 116C50 8 270 8 306 116" fill="none" stroke="#ddd4f4" strokeWidth="14" strokeLinecap="round" />
                    <path className="draw" d="M14 116C50 8 270 8 306 116" pathLength="1" fill="none" stroke={i.score >= 0.85 ? "#08716c" : "#ffb21a"} strokeWidth="14" strokeLinecap="round"
                      style={{ strokeDasharray: `${i.score} 1` }} />
                    <path d="M4 118H316" stroke="#241a52" strokeWidth="4" strokeLinecap="round" />
                    <text x="160" y="92" textAnchor="middle" fontSize="38" fontWeight="800" fill="#241a52" className="font-display">{pct(i.score)}</text>
                    <text x="160" y="110" textAnchor="middle" fontSize="12" fill="#625a86">{i.tier === "exact" ? "Exact identifier match" : "Name similarity match"}</text>
                  </svg>
                  <div className="mt-4">
                    <EvidenceList f={i.features} paid={{ email: i.txn.payer_email, phone: i.txn.payer_phone }} />
                  </div>
                  {i.ambiguous && (
                    <p className="mt-3 rounded-2xl border-2 border-amber bg-amber-wash p-3 text-xs">
                      Another donor has a similar score. Please compare the alternatives before approving.
                    </p>
                  )}
                </div>

                <div className="rounded-3xl border-2 border-ink bg-teal-wash p-5">
                  <div className="flex items-center gap-3">
                    <Avatar name={i.donor.name} className="h-16 w-16" />
                    <div>
                      <p className="text-sm font-bold text-mute">Suggested donor</p>
                      <p className="text-xl font-bold">{i.donor.name}</p>
                      <p className="text-xs text-mute">Donor ID: {i.donor.id}</p>
                    </div>
                  </div>
                  <div className="mt-4 space-y-1.5 break-all text-sm">
                    <p><span className="text-mute">Email: </span>{i.donor.email || "Not recorded"}</p>
                    <p><span className="text-mute">Phone: </span>{i.donor.phone || "Not recorded"}</p>
                    <p><span className="text-mute">City: </span>{i.donor.city || "Not recorded"}</p>
                  </div>
                </div>
              </div>

              <div className="border-t-2 border-ink px-6 py-5">
                <p className="text-sm font-bold text-mute">
                  Why this donor was suggested
                </p>

                <p className="mt-2 text-sm leading-6">
                  {i.explanation}
                </p>

                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <button
                    className="btn-primary"
                    disabled={busy}
                    onClick={() => act(i.id, "approve")}
                  >
                    Approve match
                  </button>

                  <button
                    className="btn-quiet"
                    disabled={busy}
                    onClick={() => act(i.id, "reject")}
                  >
                    Reject suggestion
                  </button>

                  <button
                    className="btn-text"
                    disabled={busy}
                    onClick={() => act(i.id, "unresolved")}
                  >
                    Decide later
                  </button>

                  {i.alternatives.length > 0 && (
                    <button
                      className="btn-quiet"
                      disabled={busy}
                      onClick={() =>
                        setExpanded(expanded === i.id ? null : i.id)
                      }
                    >
                      {expanded === i.id
                        ? "Hide alternatives"
                        : `Compare ${i.alternatives.length} alternatives`}
                    </button>
                  )}
                </div>

                {expanded === i.id && i.alternatives.length > 0 && (
                  <div className="mt-5 rounded-lg border border-rule p-4">
                    <p className="font-semibold">
                      Choose another donor
                    </p>

                    <p className="mt-1 text-xs text-mute">
                      Selecting a donor will approve this payment
                      against that donor instead.
                    </p>

                    <div className="mt-3 space-y-2">
                      {i.alternatives.map((a) => (
                        <div
                          key={a.donor_id}
                          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-rule p-3"
                        >
                          <div>
                            <p className="font-semibold">{a.name}</p>
                            <p className="text-xs text-mute">
                              Donor ID: {a.donor_id}
                            </p>
                            <p className="text-xs text-mute">
                              Match confidence: {pct(a.score)}
                            </p>
                          </div>

                          <button
                            className="btn-primary"
                            disabled={busy}
                            onClick={() =>
                              act(i.id, "approve", a.donor_id)
                            }
                          >
                            Choose this donor
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function Review() {
  return (
    <Suspense fallback={<p className="text-mute">Loading...</p>}>
      <Queue />
    </Suspense>
  );
}
