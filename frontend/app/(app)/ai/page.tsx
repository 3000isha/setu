

"use client";

import { useEffect, useState } from "react";
import { api, auth, rupees } from "@/lib/api";

type Donor = {
  id: string;
  name: string;
  email?: string;
  phone?: string;
  city?: string;
};

type Transaction = {
  id: string;
  date: string;
  amount: number;
  campaign: string;
  ack_status: string;
};

type Profile = {
  donor: Donor;
  transactions: Transaction[];
};

type AIStatus = {
  enabled: boolean;
  model: string;
  provider: string;
};

export default function AIStudio() {
  const [donorSearch, setDonorSearch] = useState("");
  const [donors, setDonors] = useState<Donor[]>([]);
  const [donorId, setDonorId] = useState("");
  const [profile, setProfile] = useState<Profile | null>(null);

  const [txnId, setTxnId] = useState("");
  const [draft, setDraft] = useState("");
  const [report, setReport] = useState("");
  const [provider, setProvider] = useState("");

  const [status, setStatus] = useState<AIStatus | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  const isAdmin = auth.user()?.role === "admin";

  // Search donors by name, email, phone or donor ID.
  useEffect(() => {
    let cancelled = false;

    if (!donorSearch.trim()) {
      setDonors([]);
      return;
    }

    const timer = window.setTimeout(async () => {
      try {
        const result = await api<{ items: Donor[] }>(
          `/donors?q=${encodeURIComponent(donorSearch.trim())}&limit=20`
        );

        if (!cancelled) {
          setDonors(result.items);
        }
      } catch (e) {
        if (!cancelled) {
          setMessage(
            e instanceof Error ? e.message : "Donor search failed."
          );
        }
      }
    }, 300);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [donorSearch]);

  // Load admin AI settings.
  useEffect(() => {
    if (isAdmin) {
      api<AIStatus>("/ai/status")
        .then(setStatus)
        .catch((e) =>
          setMessage(e instanceof Error ? e.message : "Could not load AI status.")
        );
    }
  }, [isAdmin]);

  // Load the selected donor's donation history.
  async function chooseDonor(id: string) {
    setDonorId(id);
    setProfile(null);
    setTxnId("");
    setDraft("");
    setMessage("");
    setDonorSearch("");
    setDonors([]);

    if (!id) return;

    try {
      const result = await api<Profile>(`/donors/${id}`);
      setProfile(result);
    } catch (e) {
      setMessage(
        e instanceof Error ? e.message : "Could not load donor profile."
      );
    }
  }

  // Generate a thank-you draft for the selected donation.
  async function makeDraft() {
    if (!txnId) return;

    setBusy(true);
    setMessage("");

    try {
      const result = await api<{
        draft: string;
        provider: string;
      }>("/ai/thank-you", {
        method: "POST",
        json: { transaction_id: txnId },
      });

      setDraft(result.draft);
      setProvider(result.provider);
    } catch (e) {
      setMessage(
        e instanceof Error ? e.message : "Draft generation failed."
      );
    } finally {
      setBusy(false);
    }
  }

  // Generate an aggregate campaign report.
  async function makeReport() {
    setBusy(true);
    setMessage("");

    try {
      const result = await api<{
        report: string;
        provider: string;
      }>("/ai/report", {
        method: "POST",
      });

      setReport(result.report);
      setProvider(result.provider);
    } catch (e) {
      setMessage(
        e instanceof Error ? e.message : "Report generation failed."
      );
    } finally {
      setBusy(false);
    }
  }

  // Enable or disable local AI.
  async function toggleAI(enabled: boolean) {
    try {
      const result = await api<{ enabled: boolean }>("/ai/settings", {
        method: "POST",
        json: { enabled },
      });

      setStatus(
        status ? { ...status, enabled: result.enabled } : null
      );

      setMessage(`Local AI ${enabled ? "enabled" : "disabled"}.`);
    } catch (e) {
      setMessage(
        e instanceof Error ? e.message : "Could not update AI setting."
      );
    }
  }

  return (
    <div className="space-y-8">
      <header>
        <h1 className="text-3xl font-bold">AI drafts & reports</h1>
        <p className="mt-1 max-w-2xl text-mute">
          Create thank-you drafts and campaign summaries using your local
          Ollama model. Drafts must be reviewed before sending.
        </p>
      </header>

      {message && (
        <p
          role="status"
          className="rounded bg-bridge-wash px-3 py-2 text-sm"
        >
          {message}
        </p>
      )}

      {isAdmin && status && (
        <section className="panel flex flex-wrap items-center justify-between gap-3 p-4">
          <div>
            <h2 className="font-bold">Local AI controls</h2>
            <p className="text-sm text-mute">
              {status.provider} · {status.model}. Template fallback remains
              available.
            </p>
          </div>

          <label className="flex items-center gap-2 text-sm font-semibold">
            <input
              type="checkbox"
              checked={status.enabled}
              onChange={(e) => toggleAI(e.target.checked)}
            />
            Enable local AI
          </label>
        </section>
      )}

      {/* Thank-you message */}
      <section className="panel space-y-4 p-5">
        <div>
          <h2 className="text-xl font-bold">Thank-you message</h2>
          <p className="text-sm text-mute">
            Choose an approved donation. No donor identity or contact
            information is sent to Ollama.
          </p>
        </div>

        <label className="block text-sm font-semibold">
          Search donor

          <input
            className="field mt-1"
            type="text"
            value={donorSearch}
            onChange={(e) => setDonorSearch(e.target.value)}
            placeholder="Search name, email, phone or donor ID"
          />
        </label>

        {donors.length > 0 && (
          <div className="rounded border border-rule bg-paper">
            {donors.map((donor) => (
              <button
                key={donor.id}
                type="button"
                className="block w-full border-b border-rule p-3 text-left last:border-b-0 hover:bg-bridge-wash"
                onClick={() => chooseDonor(donor.id)}
              >
                <span className="block font-semibold">
                  {donor.name}
                </span>
                <span className="text-xs text-mute">
                  {donor.id} · {donor.email || donor.phone || ""}
                </span>
              </button>
            ))}
          </div>
        )}

        {donorSearch.trim() && donors.length === 0 && (
          <p className="text-sm text-mute">
            No matching donors found yet.
          </p>
        )}

        {profile && (
          <div className="rounded border border-rule bg-paper p-3">
            <p className="text-sm font-semibold">
              Selected donor: {profile.donor.name}
            </p>
            <p className="text-xs text-mute">
              {profile.donor.id} · {profile.donor.email || ""}
            </p>

            <button
              type="button"
              className="btn-quiet mt-2"
              onClick={() => {
                setProfile(null);
                setDonorId("");
                setTxnId("");
                setDraft("");
              }}
            >
              Change donor
            </button>
          </div>
        )}

        <label className="block text-sm font-semibold">
          Approved donation

          <select
            className="field mt-1"
            value={txnId}
            onChange={(e) => {
              setTxnId(e.target.value);
              setDraft("");
            }}
            disabled={!profile || profile.transactions.length === 0}
          >
            <option value="">Select a donation</option>

            {profile?.transactions.map((transaction) => (
              <option
                key={transaction.id}
                value={transaction.id}
              >
                {transaction.date} · {rupees(transaction.amount)} ·{" "}
                {transaction.campaign || "Unassigned"}
              </option>
            ))}
          </select>
        </label>

        {profile && profile.transactions.length === 0 && (
          <p className="text-sm text-mute">
            No linked donations found for this donor.
          </p>
        )}

        <button
          type="button"
          className="btn-primary"
          disabled={!txnId || busy}
          onClick={makeDraft}
        >
          {busy ? "Working…" : "Generate thank-you draft"}
        </button>

        {draft && (
          <div className="rounded border border-rule bg-paper p-4">
            <p className="mb-2 text-xs font-bold uppercase tracking-wide text-mute">
              {provider === "ollama"
                ? "Generated locally"
                : "Template draft"}
            </p>

            <p className="whitespace-pre-wrap">{draft}</p>

            <button
              type="button"
              className="btn-quiet mt-3"
              onClick={() => navigator.clipboard.writeText(draft)}
            >
              Copy draft
            </button>
          </div>
        )}
      </section>

      {/* Campaign report */}
      <section className="panel space-y-4 p-5">
        <div>
          <h2 className="text-xl font-bold">Campaign report</h2>
          <p className="text-sm text-mute">
            Uses aggregate approved payment totals only; no donor-level
            records are included.
          </p>
        </div>

        <button
          type="button"
          className="btn-primary"
          disabled={busy}
          onClick={makeReport}
        >
          {busy ? "Working…" : "Generate campaign report"}
        </button>

        {report && (
          <div className="rounded border border-rule bg-paper p-4">
            <p className="mb-2 text-xs font-bold uppercase tracking-wide text-mute">
              {provider === "ollama"
                ? "Generated locally"
                : "Template report"}
            </p>

            <p className="whitespace-pre-wrap">{report}</p>

            <button
              type="button"
              className="btn-quiet mt-3"
              onClick={() => navigator.clipboard.writeText(report)}
            >
              Copy report
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
