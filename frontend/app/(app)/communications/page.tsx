
"use client";

import { useCallback, useEffect, useState } from "react";
import { api, auth, User } from "@/lib/api";
import { PageHeader } from "@/components/ui";

type CommunicationDraft = {
  id: number;
  recipient: string;
  subject: string;
  purpose: string;
  body: string;
  status: string;
  created_by: string;
  approved_by?: string | null;
  created_at?: string;
  sent_at?: string | null;
  last_error?: string;
  attempts?: number;
  provider?: string;
};

export default function CommunicationsPage() {
  const [user, setUser] = useState<User | null>(null);
  const [drafts, setDrafts] = useState<CommunicationDraft[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);

  const [recipient, setRecipient] = useState("");
  const [subject, setSubject] = useState("");
  const [purpose, setPurpose] = useState("");
  const [body, setBody] = useState("");

  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [provider, setProvider] = useState("");

  const isAdmin = user?.role === "admin";

  const loadDrafts = useCallback(async () => {
    try {
      const data = await api<CommunicationDraft[]>("/emails/communications");
      setDrafts(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load drafts.");
    }
  }, []);

  useEffect(() => {
    setUser(auth.user());
    void loadDrafts();
  }, [loadDrafts]);

  function clearEditor() {
    setSelectedId(null);
    setRecipient("");
    setSubject("");
    setPurpose("");
    setBody("");
    setProvider("");
    setMessage("");
    setError("");
  }

  function selectDraft(draft: CommunicationDraft) {
    setSelectedId(draft.id);
    setRecipient(draft.recipient);
    setSubject(draft.subject);
    setPurpose(draft.purpose);
    setBody(draft.body);
    setProvider(draft.provider || "");
    setMessage("");
    setError("");
  }

  async function generateEmail() {
    setLoading(true);
    setError("");
    setMessage("");

    try {
      const result = await api<CommunicationDraft>(
        "/emails/communications/generate",
        {
          method: "POST",
          json: { recipient, subject, purpose },
        }
      );

      setSelectedId(result.id);
      setRecipient(result.recipient);
      setSubject(result.subject);
      setPurpose(result.purpose);
      setBody(result.body);
      setProvider(result.provider || "");

      setMessage("Email generated and saved as a draft.");
      await loadDrafts();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Generation failed.");
    } finally {
      setLoading(false);
    }
  }

  async function saveDraft() {
    if (!selectedId) return;

    setLoading(true);
    setError("");
    setMessage("");

    try {
      await api<CommunicationDraft>(
        `/emails/communications/${selectedId}`,
        {
          method: "PUT",
          json: { recipient, subject, purpose, body },
        }
      );

      setMessage("Draft saved successfully.");
      await loadDrafts();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save draft.");
    } finally {
      setLoading(false);
    }
  }

  async function approveDraft() {
    if (!selectedId) return;

    if (!window.confirm("Approve this email for sending?")) return;

    setLoading(true);
    setError("");
    setMessage("");

    try {
      await api<CommunicationDraft>(
        `/emails/communications/${selectedId}/approve`,
        { method: "POST" }
      );

      setMessage("Email approved. It has NOT been sent yet.");
      await loadDrafts();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Approval failed.");
    } finally {
      setLoading(false);
    }
  }

  async function sendDraft() {
    if (!selectedId) return;

    const confirmed = window.confirm(
      `Send this email to ${recipient}?\n\nSubject: ${subject}\n\nThis action will send a real email.`
    );

    if (!confirmed) return;

    setLoading(true);
    setError("");
    setMessage("");

    try {
      await api<CommunicationDraft>(
        `/emails/communications/${selectedId}/send`,
        { method: "POST" }
      );

      setMessage("Email sent successfully.");
      await loadDrafts();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Email sending failed.");
    } finally {
      setLoading(false);
    }
  }

  async function recoverDraft() {
    if (!selectedId || !isAdmin) return;

    if (!window.confirm("Recover this failed email as a draft?")) return;

    setLoading(true);
    setError("");
    setMessage("");

    try {
      await api<CommunicationDraft>(
        `/emails/communications/${selectedId}/recover`,
        { method: "POST" }
      );

      setMessage("Email recovered as a draft. It has not been sent.");
      await loadDrafts();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Recovery failed.");
    } finally {
      setLoading(false);
    }
  }

  const selectedDraft = drafts.find((draft) => draft.id === selectedId);
  const status = selectedDraft?.status || "new";
  const canEdit =
    !selectedDraft ||
    (selectedDraft.status === "draft" &&
      (isAdmin || selectedDraft.created_by === user?.username));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Email communications" tone="sky" seeds={[30, 17]} holding="mail"
        action={<button onClick={clearEditor} className="btn-quiet">+ New email</button>}
      >
        Write, review and send your NGO&apos;s emails, with drafts from local AI.
      </PageHeader>

      <div className="grid items-start gap-6 lg:grid-cols-[1fr_19rem]">
        <aside className="panel !bg-amber-wash p-4 lg:order-2">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-semibold">Saved emails</h2>
            <button
              onClick={() => void loadDrafts()}
              className="text-sm font-semibold text-bridge"
            >
              Refresh
            </button>
          </div>

          <div className="max-h-[650px] space-y-2 overflow-y-auto">
            {drafts.length === 0 && (
              <p className="py-6 text-center text-sm text-mute">
                No communication drafts yet.
              </p>
            )}

            {drafts.map((draft) => (
              <button
                key={draft.id}
                onClick={() => selectDraft(draft)}
                className={`w-full rounded-2xl border-2 bg-white p-3 text-left transition-transform hover:-translate-y-0.5 ${
                  selectedId === draft.id
                    ? "border-ink shadow-pop"
                    : "border-rule"
                }`}
              >
                <p className="truncate text-sm font-semibold">
                  {draft.subject}
                </p>
                <p className="mt-1 truncate text-xs text-mute">
                  {draft.recipient}
                </p>
                <div className="mt-2 flex justify-between gap-2">
                  <span className="text-xs text-mute">
                    #{draft.id}
                  </span>
                  <span className="badge bg-paper text-mute">
                    {draft.status}
                  </span>
                </div>
              </button>
            ))}
          </div>
        </aside>

        <section className="panel rise space-y-5 overflow-hidden p-6 pt-0 lg:order-1">
          <div className="-mx-6 h-3" style={{ background: "repeating-linear-gradient(-45deg,#c3195d 0 16px,#fff 16px 28px,#2b7fd4 28px 44px,#fff 44px 56px)" }} aria-hidden="true" />
          <div>
            <h2 className="text-xl font-bold">
              {selectedId ? `Email Draft #${selectedId}` : "Create an email"}
            </h2>
            <p className="mt-1 text-sm text-mute">
              Enter the recipient and instructions. AI creates an editable draft.
            </p>
          </div>

          {message && (
            <div className="rounded-lg bg-teal-wash p-3 text-sm text-teal">
              {message}
            </div>
          )}

          {error && (
            <div className="rounded-lg bg-signal-wash p-3 text-sm text-signal">
              {error}
            </div>
          )}

          <div className="space-y-2">
            <label className="text-sm font-semibold">Recipient email</label>
            <input
              type="email"
              value={recipient}
              onChange={(e) => setRecipient(e.target.value)}
              disabled={!canEdit || loading}
              placeholder="example@gmail.com"
              className="field"
            />
          </div>

          <div className="space-y-2">
            <label className="text-sm font-semibold">Email subject</label>
            <input
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              disabled={!canEdit || loading}
              placeholder="Enter email subject"
              className="field"
            />
          </div>

          <div className="space-y-2">
            <label className="text-sm font-semibold">
              Purpose and instructions
            </label>
            <textarea
              value={purpose}
              onChange={(e) => setPurpose(e.target.value)}
              disabled={!canEdit || loading}
              rows={4}
              placeholder="Explain why this email is being sent and what information it should contain..."
              className="field"
            />
          </div>

          {canEdit && (
            <button
              onClick={() => void generateEmail()}
              disabled={loading || !recipient.trim() || !subject.trim() || !purpose.trim()}
              className="btn-primary"
            >
              {loading ? "Please wait..." : "Generate email with AI"}
            </button>
          )}

          <div className="space-y-2 border-t border-rule pt-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-sm font-semibold">Email body</label>
              {provider && (
                <span className="text-xs text-mute">
                  Generated by: {provider}
                </span>
              )}
            </div>

            <textarea
              value={body}
              onChange={(e) => setBody(e.target.value)}
              disabled={!canEdit || loading || !selectedId}
              rows={14}
              placeholder="Your generated email will appear here..."
              className="field p-4 leading-6"
            />
          </div>

          {selectedId && (
            <div className="flex flex-wrap gap-3 border-t border-rule pt-5">
              {canEdit && status === "draft" && (
                <button
                  onClick={() => void saveDraft()}
                  disabled={loading}
                  className="btn-quiet"
                >
                  Save changes
                </button>
              )}

              {isAdmin && status === "draft" && (
                <button
                  onClick={() => void approveDraft()}
                  disabled={loading}
                  className="btn-primary"
                >
                  Approve email
                </button>
              )}

              {isAdmin && status === "approved" && (
                <button
                  onClick={() => void sendDraft()}
                  disabled={loading}
                  className="btn-primary"
                >
                  Send email
                </button>
              )}

              {isAdmin && status === "failed" && (
                <button
                  onClick={() => void recoverDraft()}
                  disabled={loading}
                  className="btn border border-amber text-amber hover:bg-amber-wash"
                >
                  Recover failed email
                </button>
              )}
            </div>
          )}

          {selectedDraft && (
            <div className="rounded-lg bg-paper p-4 text-xs text-mute">
              <p>Status: <strong>{selectedDraft.status}</strong></p>
              <p>Created by: {selectedDraft.created_by}</p>
              {selectedDraft.approved_by && (
                <p>Approved by: {selectedDraft.approved_by}</p>
              )}
              {selectedDraft.last_error && (
                <p className="mt-2 break-words text-signal">
                  Last error: {selectedDraft.last_error}
                </p>
              )}
              <p>Send attempts: {selectedDraft.attempts ?? 0}</p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

