"use client";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { api, auth } from "@/lib/api";
import { PageHeader } from "@/components/ui";

type W = { id: number; weights: Record<string, number>; status: string; note: string; approved_by: string | null };
type A = { id: number; ts: string; actor: string; action: string; entity: string; entity_id: string; detail: Record<string, unknown> };

const labels: Record<string, string> = { name: "Name", email: "Email", phone: "Phone", amount: "Gift amount" };
const actions = ["", "import_donors", "import_transactions", "run_matching", "approve_match", "reject_match", "leave_unresolved",
  "propose_weights", "approve_weights", "reject_weights", "login", "login_failed", "webhook_rejected", "change_ai_setting", "ai_thank_you_draft", "ai_campaign_report"];

function Bars({ w }: { w: Record<string, number> }) {
  const colors = ["#c3195d", "#08716c", "#ffb21a", "#6a4fd8"];
  return (
    <ul className="grid grid-cols-2 gap-4 sm:grid-cols-4">
      {Object.entries(w).map(([k, v], i) => (
        <li key={k} className="text-center text-sm">
          <svg viewBox="0 0 80 80" className="mx-auto w-full max-w-[6rem]" aria-hidden="true">
            <circle cx="40" cy="40" r="30" fill="none" stroke="#e7defd" strokeWidth="11" />
            <circle cx="40" cy="40" r="30" fill="none" stroke={colors[i % colors.length]} strokeWidth="11" pathLength="100" strokeDasharray={`${v * 100} 100`} transform="rotate(-90 40 40)" />
            <text x="40" y="45" textAnchor="middle" fontSize="16" fontWeight="800" fill="#241a52">{Math.round(v * 100)}%</text>
          </svg>
          <span className="font-bold">{labels[k] ?? k}</span>
        </li>
      ))}
    </ul>
  );
}

export default function Admin() {
  const router = useRouter();
  const [ws, setWs] = useState<W[]>([]);
  const [log, setLog] = useState<{ total: number; items: A[] } | null>(null);
  const [filter, setFilter] = useState("");
  const [msg, setMsg] = useState("");

  useEffect(() => { if (auth.user()?.role !== "admin") router.replace("/"); }, [router]);
  const loadW = useCallback(() => api<W[]>("/weights").then(setWs).catch((e) => setMsg(e.message)), []);
  const loadLog = useCallback(() => api<{ total: number; items: A[] }>(`/audit?limit=60${filter ? `&action=${filter}` : ""}`).then(setLog).catch((e) => setMsg(e.message)), [filter]);
  useEffect(() => { loadW(); }, [loadW]);
  useEffect(() => { loadLog(); }, [loadLog]);

  async function run(path: string, ok: string) {
    setMsg("");
    try { await api(path, { method: "POST" }); setMsg(ok); } catch (e) { setMsg(e instanceof Error ? e.message : "Failed."); }
    loadW(); loadLog();
  }

  const active = ws.find((w) => w.status === "active");
  const proposed = ws.filter((w) => w.status === "proposed");

  return (
    <div className="space-y-10">
      <PageHeader title="Administration" tone="lilac" seeds={[44, 11]} holding="lens">Matching weights decide how much each kind of evidence counts. Changes learned from staff decisions only take effect after you approve them.</PageHeader>
      {msg && <p role="status" className="rounded bg-bridge-wash px-3 py-2 text-sm">{msg}</p>}

      <section className="grid items-start gap-6 lg:grid-cols-2">
        <div className="panel rise p-6">
          <h2 className="text-xl font-bold">Weights in use</h2>
          {active ? <div className="mt-3"><Bars w={active.weights} /><p className="mt-3 text-sm text-mute">{active.note || "Approved set"}{active.approved_by ? ` (approved by ${active.approved_by})` : ""}</p></div> : <p className="mt-2 text-mute">Default weights are in use.</p>}
          <button className="btn-primary mt-4" onClick={() => run("/weights/propose", "A new proposal is ready below.")}>Learn from staff decisions</button>
        </div>
        <div className="panel rise p-6">
          <h2 className="text-xl font-bold">Waiting for your approval</h2>
          {proposed.length === 0 ? <p className="mt-2 text-mute">No proposals. Once staff have approved and rejected at least 30 matches, you can ask for one.</p> : proposed.map((p) => (
            <div key={p.id} className="mt-3 border-t border-rule pt-3 first:border-0 first:pt-0">
              <Bars w={p.weights} />
              <p className="mt-2 text-sm">{p.note}</p>
              <div className="mt-3 flex gap-2">
                <button className="btn-primary" onClick={() => run(`/weights/${p.id}/approve`, "New weights are now in use.")}>Approve and use</button>
                <button className="btn-quiet" onClick={() => run(`/weights/${p.id}/reject`, "Proposal discarded.")}>Discard</button>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 className="text-xl font-bold">Activity log</h2>
          <label className="text-sm">Show <select className="field ml-1 inline-block w-auto" value={filter} onChange={(e) => setFilter(e.target.value)}>
            {actions.map((a) => <option key={a} value={a}>{a ? a.replace(/_/g, " ") : "everything"}</option>)}</select></label>
        </div>
        <div className="panel mt-3 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="table-head"><tr><th className="px-4 py-2 font-semibold">When</th><th className="px-4 py-2 font-semibold">Who</th><th className="px-4 py-2 font-semibold">What</th><th className="px-4 py-2 font-semibold">Details</th></tr></thead>
            <tbody className="divide-y divide-rule">
              {log?.items.map((a) => (
                <tr key={a.id}>
                  <td className="whitespace-nowrap px-4 py-2">{new Date(a.ts).toLocaleString("en-IN")}</td>
                  <td className="px-4 py-2">{a.actor}</td>
                  <td className="px-4 py-2 font-semibold">{a.action.replace(/_/g, " ")}</td>
                  <td className="px-4 py-2 text-mute">{[a.entity_id, ...Object.entries(a.detail).filter(([, v]) => typeof v !== "object").slice(0, 4).map(([k, v]) => `${k.replace(/_/g, " ")} ${String(v)}`)].filter(Boolean).join(", ")}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {log && log.items.length === 0 && <p className="px-5 py-6 text-mute">Nothing logged for this filter.</p>}
        </div>
        {log && <p className="mt-2 text-sm text-mute">Showing the latest {log.items.length} of {log.total}.</p>}
      </section>
    </div>
  );
}
