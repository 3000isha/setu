
"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import { EvidenceList } from "@/components/Evidence";
import { api, pct, rupees } from "@/lib/api";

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
      <header>
        <p className="text-sm font-semibold uppercase tracking-widest text-mute">
          Donor management
        </p>
        <h1 className="mt-1 text-3xl font-bold">Review matches</h1>
        <p className="mt-2 max-w-2xl text-mute">
          Review payment-to-donor suggestions. A payment is linked to a
          donor only after an authorised staff member approves it.
        </p>
      </header>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="panel p-4">
          <p className="text-sm text-mute">Queue</p>
          <p className="mt-1 text-2xl font-bold">
            {page ? page.total.toLocaleString("en-IN") : "—"}
          </p>
          <p className="text-xs text-mute">
            {tab === "ready"
              ? "High-confidence suggestions"
              : "Suggestions requiring a decision"}
          </p>
        </div>

        <div className="panel p-4">
          <p className="text-sm text-mute">Current view</p>
          <p className="mt-1 text-2xl font-bold">
            {tab === "ready" ? "Ready to approve" : "Needs review"}
          </p>
          <p className="text-xs text-mute">
            Showing up to 50 suggestions per page.
          </p>
        </div>
      </div>

      <div role="tablist" className="flex gap-1 border-b border-rule">
        {(
          [
            ["ready", "Ready to approve"],
            ["decide", "Needs your decision"],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            role="tab"
            aria-selected={tab === k}
            onClick={() => {
              setMsg("");
              setTab(k);
            }}
            className={`-mb-px border-b-2 px-4 py-3 text-sm font-semibold ${
              tab === k
                ? "border-bridge text-ink"
                : "border-transparent text-mute hover:text-ink"
            }`}
          >
            {label}
            {tab === k && page ? ` (${page.total})` : ""}
          </button>
        ))}
      </div>

      {msg && (
        <p
          role="status"
          className="rounded-lg border border-rule bg-bridge-wash px-4 py-3 text-sm"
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
        <ul className="space-y-5">
          {page.items.map((i) => (
            <li key={i.id} className="panel overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-rule px-5 py-3">
                <div>
                  <p className="text-xs uppercase tracking-wider text-mute">
                    Payment reference
                  </p>
                  <p className="font-semibold">{i.txn.id}</p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-bridge-wash px-3 py-1 text-sm font-semibold">
                    {pct(i.score)} confidence
                  </span>

                  <span className="rounded-full border border-rule px-3 py-1 text-xs font-semibold">
                    {i.ambiguous ? "Ambiguous" : i.band.toUpperCase()}
                  </span>
                </div>
              </div>

              <div className="grid gap-px bg-rule md:grid-cols-[1fr_16rem_1fr]">
                <div className="bg-white p-5">
                  <p className="text-xs font-semibold uppercase tracking-wider text-mute">
                    Payment details
                  </p>

                  <p className="mt-2 text-xl font-bold">
                    {i.txn.payer_name || "Unknown payer"}
                  </p>

                  <p className="mt-2 text-2xl font-bold">
                    {rupees(i.txn.amount)}
                  </p>

                  <p className="mt-1 text-sm text-mute">
                    {i.txn.date || "Date unavailable"}
                  </p>

                  <div className="mt-4 space-y-2 text-sm break-all">
                    <p>
                      <span className="text-mute">Email: </span>
                      {i.txn.payer_email || "Not provided"}
                    </p>
                    <p>
                      <span className="text-mute">Phone: </span>
                      {i.txn.payer_phone || "Not provided"}
                    </p>
                    <p>
                      <span className="text-mute">Channel: </span>
                      {i.txn.channel || "Unknown"}
                    </p>
                    {i.txn.campaign && (
                      <p>
                        <span className="text-mute">Campaign: </span>
                        {i.txn.campaign}
                      </p>
                    )}
                    {i.txn.reference && (
                      <p>
                        <span className="text-mute">Reference: </span>
                        {i.txn.reference}
                      </p>
                    )}
                  </div>

                  {tab === "ready" && (
                    <label className="mt-5 flex cursor-pointer items-center gap-2 text-sm font-medium">
                      <input
                        type="checkbox"
                        className="h-4 w-4"
                        checked={picked.has(i.id)}
                        onChange={() => toggle(i.id)}
                      />
                      Select for bulk approval
                    </label>
                  )}
                </div>

                <div className="bg-paper p-5">
                  <p className="text-xs font-semibold uppercase tracking-wider text-mute">
                    Matching evidence
                  </p>

                  <p className="mt-3 text-3xl font-bold">
                    {pct(i.score)}
                  </p>

                  <p className="mt-1 text-xs text-mute">
                    {i.tier === "exact"
                      ? "Exact identifier match"
                      : "Name similarity match"}
                  </p>

                  <div className="mt-4">
                    <EvidenceList
                      f={i.features}
                      paid={{
                        email: i.txn.payer_email,
                        phone: i.txn.payer_phone,
                      }}
                    />
                  </div>

                  {i.ambiguous && (
                    <p className="mt-3 rounded-lg border border-rule p-3 text-xs">
                      Another donor has a similar score. Please compare
                      the alternatives before approving.
                    </p>
                  )}
                </div>

                <div className="bg-white p-5">
                  <p className="text-xs font-semibold uppercase tracking-wider text-mute">
                    Suggested donor
                  </p>

                  <p className="mt-2 text-xl font-bold">
                    {i.donor.name}
                  </p>

                  <p className="mt-1 text-sm text-mute">
                    Donor ID: {i.donor.id}
                  </p>

                  <div className="mt-4 space-y-2 text-sm break-all">
                    <p>
                      <span className="text-mute">Email: </span>
                      {i.donor.email || "Not recorded"}
                    </p>
                    <p>
                      <span className="text-mute">Phone: </span>
                      {i.donor.phone || "Not recorded"}
                    </p>
                    <p>
                      <span className="text-mute">City: </span>
                      {i.donor.city || "Not recorded"}
                    </p>
                  </div>
                </div>
              </div>

              <div className="border-t border-rule px-5 py-4">
                <p className="text-xs font-semibold uppercase tracking-wider text-mute">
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
