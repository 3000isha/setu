
"use client";

import { useEffect, useState } from "react";
import { api, auth, rupees } from "@/lib/api";
import { PageHeader } from "@/components/ui";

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

type EmailDraft = {
  id: number;
  transaction_id: string;
  recipient: string;
  subject: string;
  body: string;
  status: string;
  created_by: string;
  approved_by?: string | null;
  created_at?: string | null;
  approved_at?: string | null;
  sent_at?: string | null;
  last_error?: string | null;
  attempts: number;
  provider?: string;
};

export default function AIStudio() {
  const [donorSearch, setDonorSearch] = useState("");
  const [donors, setDonors] = useState<Donor[]>([]);
  const [profile, setProfile] = useState<Profile | null>(null);

  const [txnId, setTxnId] = useState("");
  const [emailDraft, setEmailDraft] = useState<EmailDraft | null>(null);

  const [recipient, setRecipient] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");

  const [provider, setProvider] = useState("");
  const [status, setStatus] = useState<AIStatus | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  const isAdmin = auth.user()?.role === "admin";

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

        if (!cancelled) setDonors(result.items);
      } catch (e) {
        if (!cancelled) {
          setMessage(e instanceof Error ? e.message : "Donor search failed.");
        }
      }
    }, 300);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [donorSearch]);

  useEffect(() => {
    if (isAdmin) {
      api<AIStatus>("/ai/status")
        .then(setStatus)
        .catch((e) =>
          setMessage(e instanceof Error ? e.message : "Could not load AI status.")
        );
    }
  }, [isAdmin]);

  function clearEmail() {
    setEmailDraft(null);
    setRecipient("");
    setSubject("");
    setBody("");
  }

  async function chooseDonor(id: string) {
    setProfile(null);
    setTxnId("");
    clearEmail();
    setMessage("");
    setDonorSearch("");
    setDonors([]);

    if (!id) return;

    try {
      const result = await api<Profile>(`/donors/${id}`);
      setProfile(result);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Could not load donor profile.");
    }
  }

  async function makeDraft() {
    if (!txnId) return;

    setBusy(true);
    setMessage("");
    clearEmail();

    try {
      const result = await api<EmailDraft>("/emails/generate", {
        method: "POST",
        json: { transaction_id: txnId },
      });

      setEmailDraft(result);
      setRecipient(result.recipient);
      setSubject(result.subject);
      setBody(result.body);
      setProvider(result.provider || "template");

      setMessage(`Email draft #${result.id} created successfully. Review it before sending.`);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Email draft generation failed.");
    } finally {
      setBusy(false);
    }
  }

  async function saveDraft() {
    if (!emailDraft) return;

    setBusy(true);
    setMessage("");

    try {
      const result = await api<EmailDraft>(`/emails/${emailDraft.id}`, {
        method: "PUT",
        json: { recipient, subject, body },
      });

      setEmailDraft(result);
      setMessage("Email draft saved successfully.");
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Could not save email draft.");
    } finally {
      setBusy(false);
    }
  }

  async function approveDraft() {
    if (!emailDraft) return;

    if (!window.confirm("Approve this email draft? It will not be sent yet.")) return;

    setBusy(true);
    setMessage("");

    try {
      const result = await api<EmailDraft>(
        `/emails/${emailDraft.id}/approve`,
        { method: "POST" }
      );

      setEmailDraft(result);
      setMessage("Email approved. You can now send it.");
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Email approval failed.");
    } finally {
      setBusy(false);
    }
  }

  async function sendDraft() {
    if (!emailDraft) return;

    if (!window.confirm(`Send this email to ${emailDraft.recipient}?`)) return;

    setBusy(true);
    setMessage("");

    try {
      const result = await api<EmailDraft>(
        `/emails/${emailDraft.id}/send`,
        { method: "POST" }
      );

      setEmailDraft(result);
      setMessage("Email sent successfully.");
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Email sending failed.");
    } finally {
      setBusy(false);
    }
  }

  async function recoverDraft() {
    if (!emailDraft) return;

    setBusy(true);
    setMessage("");

    try {
      const result = await api<EmailDraft>(
        `/emails/${emailDraft.id}/recover`,
        { method: "POST" }
      );

      setEmailDraft(result);
      setRecipient(result.recipient);
      setSubject(result.subject);
      setBody(result.body);

      setMessage("Failed email recovered. Review it before approval.");
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Could not recover email.");
    } finally {
      setBusy(false);
    }
  }

  async function toggleAI(enabled: boolean) {
    try {
      const result = await api<{ enabled: boolean }>("/ai/settings", {
        method: "POST",
        json: { enabled },
      });

      setStatus(status ? { ...status, enabled: result.enabled } : null);
      setMessage(`Local AI ${enabled ? "enabled" : "disabled"}.`);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Could not update AI setting.");
    }
  }

  return (
    <div className="space-y-8">
      <PageHeader title="Thank-you emails" tone="lilac" seeds={[19, 8]} holding="mail">
        Create personalised donor thank-you emails using your local Ollama model.
        Every email must be reviewed before sending.
      </PageHeader>

      {message && (
        <p role="status" className="rounded bg-bridge-wash px-3 py-2 text-sm">
          {message}
        </p>
      )}

      {isAdmin && status && (
        <section className="panel flex flex-wrap items-center justify-between gap-3 p-4">
          <div>
            <h2 className="font-bold">Local AI controls</h2>
            <p className="text-sm text-mute">
              {status.provider} · {status.model}. Template fallback remains available.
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

      <section className="panel rise mx-auto w-full max-w-3xl space-y-5 p-6">
        <div>
          <h2 className="text-2xl font-extrabold">Thank-you email draft</h2>
          <p className="text-sm text-mute">
            Select a donor and an approved donation to prepare a thank-you email.
            Donor identity and contact information are not sent to Ollama.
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
                <span className="block font-semibold">{donor.name}</span>
                <span className="text-xs text-mute">
                  {donor.id} · {donor.email || donor.phone || ""}
                </span>
              </button>
            ))}
          </div>
        )}

        {donorSearch.trim() && donors.length === 0 && (
          <p className="text-sm text-mute">No matching donors found yet.</p>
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
                setTxnId("");
                clearEmail();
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
              clearEmail();
            }}
            disabled={!profile || profile.transactions.length === 0}
          >
            <option value="">Select a donation</option>
            {profile?.transactions.map((transaction) => (
              <option key={transaction.id} value={transaction.id}>
                {transaction.date} · {rupees(transaction.amount)} · {transaction.campaign || "Unassigned"}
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
          {busy ? "Working..." : "Generate email draft"}
        </button>

        {emailDraft && (
          <div className="space-y-4 rounded border border-rule bg-paper p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-bold">Email draft #{emailDraft.id}</h3>
              <span className="badge bg-bridge-wash text-bridge">
                {emailDraft.status}
              </span>
            </div>

            <p className="text-xs text-mute">
              Generated using: {provider || "Email generator"}
            </p>

            <label className="block text-sm font-semibold">
              Recipient email
              <input
                className="field mt-1"
                type="email"
                value={recipient}
                disabled={emailDraft.status !== "draft"}
                onChange={(e) => setRecipient(e.target.value)}
              />
            </label>

            <label className="block text-sm font-semibold">
              Subject
              <input
                className="field mt-1"
                value={subject}
                disabled={emailDraft.status !== "draft"}
                onChange={(e) => setSubject(e.target.value)}
              />
            </label>

            <label className="block text-sm font-semibold">
              Email message
              <textarea
                className="field mt-1 min-h-48 w-full"
                value={body}
                disabled={emailDraft.status !== "draft"}
                onChange={(e) => setBody(e.target.value)}
              />
            </label>

            {emailDraft.status === "draft" && (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className="btn-primary"
                  disabled={busy || !recipient.trim() || !subject.trim() || !body.trim()}
                  onClick={saveDraft}
                >
                  {busy ? "Saving..." : "Save changes"}
                </button>

                {isAdmin && (
                  <button
                    type="button"
                    className="btn-quiet"
                    disabled={busy}
                    onClick={approveDraft}
                  >
                    Approve email
                  </button>
                )}
              </div>
            )}

            {emailDraft.status === "approved" && isAdmin && (
              <button
                type="button"
                className="btn-primary"
                disabled={busy}
                onClick={sendDraft}
              >
                {busy ? "Sending..." : "Send email"}
              </button>
            )}

            {emailDraft.status === "sent" && (
              <p className="text-sm font-semibold">
                Email sent successfully.
                {emailDraft.sent_at
                  ? ` Sent at: ${new Date(emailDraft.sent_at).toLocaleString()}`
                  : ""}
              </p>
            )}

            {emailDraft.status === "failed" && (
              <div className="space-y-2">
                <p className="text-sm font-semibold text-signal">
                  Email sending failed.
                </p>

                {emailDraft.last_error && (
                  <p className="text-sm text-mute">
                    Error: {emailDraft.last_error}
                  </p>
                )}

                {isAdmin && (
                  <button
                    type="button"
                    className="btn-quiet"
                    disabled={busy}
                    onClick={recoverDraft}
                  >
                    Recover failed draft
                  </button>
                )}
              </div>
            )}

            <p className="text-xs text-mute">
              Created by: {emailDraft.created_by}
              {emailDraft.approved_by
                ? ` · Approved by: ${emailDraft.approved_by}`
                : ""}
              · Send attempts: {emailDraft.attempts}
            </p>
          </div>
        )}
      </section>
    </div>
  );
}
