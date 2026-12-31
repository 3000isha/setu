"use client";
import { useEffect, useMemo, useState } from "react";
import { BarChart, HBars, Progress } from "@/components/Charts";
import { API, api, auth, rupees } from "@/lib/api";
import { PageHeader } from "@/components/ui";
import { Person } from "@/components/art";

type Kind = "monthly" | "quarterly" | "yearly" | "custom";
type Stats = { total: number; gifts: number; donors: number; average: number; largest: number; repeat_donors: number; repeat_percent: number };
type Camp = { name: string; description: string; start_date: string; end_date: string; status: string; goal: number | null; raised_to_date: number; goal_percent: number | null;
  total: number; gifts: number; donors: number; average: number; share_percent: number; change_percent: number | null };
type Report = {
  org: string; summary: string; summary_source: string; generated_on: string; notes: string[]; campaign_filter: string | null;
  period: { label: string; short: string; start: string; end: string }; previous_period: { label: string; short: string };
  kpis: { current: Stats; previous: Stats; new_donors: number; returning_donors: number; change: Record<"total" | "gifts" | "donors" | "average", number | null> };
  timeline: { granularity: string; points: { label: string; amount: number }[] }; campaigns: Camp[];
  channels: { channel: string; amount: number }[]; gift_sizes: { label: string; gifts: number }[]; unlinked: { payments: number; amount: number };
};
type Options = { org: string; first_gift: string | null; last_gift: string | null; campaigns: string[] };
type CampaignRow = { name: string; description: string; start_date: string; end_date: string; goal_amount: number | null; status: string; gifts: number; raised: number };

const nice = (iso: string) => (iso ? new Date(iso + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "");
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const KINDS: [Kind, string][] = [["monthly", "Monthly"], ["quarterly", "Quarterly"], ["yearly", "Yearly"], ["custom", "Choose dates"]];

function Delta({ pct }: { pct: number | null }) {
  if (pct === null) return <span className="text-xs text-mute">No earlier figure to compare</span>;
  return <span className={`text-xs font-semibold ${pct >= 0 ? "text-teal" : "text-signal"}`}>{pct >= 0 ? "▲" : "▼"} {Math.abs(pct)}% vs previous period</span>;
}

function Kpi({ label, value, note, pct }: { label: string; value: string; note?: string; pct?: number | null }) {
  return (
    <div className="bg-white px-4 py-3">
      <dt className="text-sm text-mute">{label}</dt>
      <dd className="font-display text-2xl font-bold">{value}</dd>
      {pct !== undefined ? <Delta pct={pct} /> : note && <span className="text-xs text-mute">{note}</span>}
    </div>
  );
}

export default function Reports() {
  const now = new Date();
  const [opts, setOpts] = useState<Options | null>(null);
  const [kind, setKind] = useState<Kind>("monthly");
  const [basis, setBasis] = useState<"financial" | "calendar">("financial");
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [quarter, setQuarter] = useState(1);
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [campaign, setCampaign] = useState("");
  const [useAi, setUseAi] = useState(false);
  const [rep, setRep] = useState<Report | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    api<Options>("/reports/options").then((o) => {
      setOpts(o);
      if (o.last_gift) {
        const d = new Date(o.last_gift);
        setYear(d.getFullYear()); setMonth(d.getMonth() + 1);
        setEnd(o.last_gift); setStart(new Date(d.getTime() - 29 * 864e5).toISOString().slice(0, 10));
        setQuarter(Math.floor(((d.getMonth() + 9) % 12) / 3) + 1);
      }
    }).catch((e) => setErr(e.message));
  }, []);

  const years = useMemo(() => {
    const a = opts?.first_gift ? Number(opts.first_gift.slice(0, 4)) - 1 : now.getFullYear() - 3;
    const b = opts?.last_gift ? Number(opts.last_gift.slice(0, 4)) + 1 : now.getFullYear();
    return Array.from({ length: Math.max(1, b - a + 1) }, (_, i) => a + i);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opts]);

  const body = () => ({ kind, basis, year, month, quarter, start, end, campaign: campaign || null, use_ai: useAi });
  const yearLabel = (y: number) => (basis === "financial" ? `${y}–${String(y + 1).slice(2)}` : String(y));

  async function generate() {
    setBusy(true); setErr("");
    try { setRep(await api<Report>("/reports/preview", { json: body() })); }
    catch (e) { setErr(e instanceof Error ? e.message : "Could not make the report."); setRep(null); }
    setBusy(false);
  }

  async function download() {
    setBusy(true); setErr("");
    try {
      const res = await fetch(`${API}/reports/pdf`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${auth.token()}` }, body: JSON.stringify(body()) });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).detail ?? "Could not make the PDF.");
      const name = /filename="([^"]+)"/.exec(res.headers.get("Content-Disposition") ?? "")?.[1] ?? "fundraising-report.pdf";
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement("a"); a.href = url; a.download = name; a.click(); URL.revokeObjectURL(url);
    } catch (e) { setErr(e instanceof Error ? e.message : "Could not make the PDF."); }
    setBusy(false);
  }

  const c = rep?.kpis.current;
  return (
    <div className="space-y-8">
      <PageHeader title="Fundraising reports" tone="sun" seeds={[27, 5]} holding="chart">Choose a period, see the figures and charts, and download a PDF you can share. Reports count approved payments only, and no donor is named.</PageHeader>

      <div className="grid items-start gap-8 lg:grid-cols-[19rem_1fr]">
      <section className="panel space-y-5 !bg-lilac p-5 lg:sticky lg:top-36" aria-label="Choose a report">
        <div role="radiogroup" aria-label="Report type" className="flex flex-wrap gap-2">
          {KINDS.map(([k, label]) => (
            <button key={k} role="radio" aria-checked={kind === k} onClick={() => setKind(k)}
              className={`btn !px-3 !py-1.5 ${kind === k ? "bg-ink text-white" : "bg-white"}`}>{label}</button>
          ))}
        </div>

        <div className="flex flex-col gap-4 [&_select]:!w-full">
          {kind === "monthly" && (<>
            <label className="text-sm font-semibold">Month<select className="field mt-1 block w-auto font-normal" value={month} onChange={(e) => setMonth(Number(e.target.value))}>
              {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}</select></label>
            <label className="text-sm font-semibold">Year<select className="field mt-1 block w-auto font-normal" value={year} onChange={(e) => setYear(Number(e.target.value))}>
              {years.map((y) => <option key={y} value={y}>{y}</option>)}</select></label>
          </>)}
          {(kind === "quarterly" || kind === "yearly") && (<>
            <label className="text-sm font-semibold">Year type<select className="field mt-1 block w-auto font-normal" value={basis} onChange={(e) => setBasis(e.target.value as "financial" | "calendar")}>
              <option value="financial">Financial year (April to March)</option><option value="calendar">Calendar year (January to December)</option></select></label>
            <label className="text-sm font-semibold">{basis === "financial" ? "Financial year" : "Year"}<select className="field mt-1 block w-auto font-normal" value={year} onChange={(e) => setYear(Number(e.target.value))}>
              {years.map((y) => <option key={y} value={y}>{yearLabel(y)}</option>)}</select></label>
          </>)}
          {kind === "quarterly" && (
            <label className="text-sm font-semibold">Quarter<select className="field mt-1 block w-auto font-normal" value={quarter} onChange={(e) => setQuarter(Number(e.target.value))}>
              {[1, 2, 3, 4].map((q) => <option key={q} value={q}>{`Q${q} (${basis === "financial" ? ["Apr to Jun", "Jul to Sep", "Oct to Dec", "Jan to Mar"][q - 1] : ["Jan to Mar", "Apr to Jun", "Jul to Sep", "Oct to Dec"][q - 1]})`}</option>)}</select></label>
          )}
          {kind === "custom" && (<>
            <label className="text-sm font-semibold">From<input type="date" className="field mt-1 block font-normal" value={start} onChange={(e) => setStart(e.target.value)} /></label>
            <label className="text-sm font-semibold">To<input type="date" className="field mt-1 block font-normal" value={end} onChange={(e) => setEnd(e.target.value)} /></label>
          </>)}
          <label className="text-sm font-semibold">Campaign<select className="field mt-1 block w-auto font-normal" value={campaign} onChange={(e) => setCampaign(e.target.value)}>
            <option value="">All campaigns</option>{opts?.campaigns.map((n) => <option key={n} value={n}>{n}</option>)}</select></label>
        </div>

        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={useAi} onChange={(e) => setUseAi(e.target.checked)} className="h-4 w-4" />
          Let the AI reword the summary (slower; every number is checked and the standard wording is used if it slips)</label>

        <div className="flex flex-wrap gap-2">
          <button className="btn-primary" disabled={busy} onClick={generate}>{busy ? "Working" : "Show report"}</button>
          <button className="btn-quiet" disabled={busy} onClick={download}>Download PDF</button>
        </div>
        {err && <p role="alert" className="rounded bg-signal-wash px-3 py-2 text-sm text-signal">{err}</p>}
      </section>

      {!rep && (
        <div className="panel rise flex min-h-80 flex-col items-center justify-center p-8 text-center">
          <Person seed={27} holding="chart" waving className="bob h-48" />
          <h2 className="mt-4 text-2xl font-extrabold">Your report will appear here</h2>
          <p className="mt-1 text-mute">Pick a period on the left, then choose Show report.</p>
        </div>
      )}

      {rep && c && (
        <article className="space-y-8" aria-label="Report preview">
          <header className="rounded-[2rem] border-b-8 border-marigold bg-ink p-8 text-white">
            <p className="text-sm text-white/70">{rep.org}</p>
            <h2 className="font-display text-3xl font-bold">Fundraising report</h2>
            <p className="mt-1 text-lg font-semibold">{rep.period.label}</p>
            <p className="text-sm text-white/70">{rep.campaign_filter ?? "All campaigns"} | compared with {rep.previous_period.short}</p>
          </header>

          <dl className="grid gap-0.5 overflow-hidden rounded-3xl border-2 border-ink bg-ink sm:grid-cols-2 xl:grid-cols-4">
            <Kpi label="Total raised" value={rupees(c.total)} pct={rep.kpis.change.total} />
            <Kpi label="Gifts" value={String(c.gifts)} pct={rep.kpis.change.gifts} />
            <Kpi label="Donors" value={String(c.donors)} pct={rep.kpis.change.donors} />
            <Kpi label="Average gift" value={rupees(c.average)} pct={rep.kpis.change.average} />
            <Kpi label="Largest gift" value={rupees(c.largest)} note="One gift" />
            <Kpi label="Repeat donors" value={`${c.repeat_percent}%`} note={`${c.repeat_donors} gave more than once`} />
            <Kpi label="First-time donors" value={String(rep.kpis.new_donors)} note={`${rep.kpis.returning_donors} returning`} />
            <Kpi label="Previous period" value={rupees(rep.kpis.previous.total)} note={rep.previous_period.short} />
          </dl>

          <section aria-labelledby="sum"><h3 id="sum" className="text-xl font-bold">Summary</h3>
            <p className="mt-2 max-w-3xl">{rep.summary}</p>
            {rep.summary_source === "ai" && <p className="mt-1 text-xs text-mute">Reworded by the AI. Every number was checked against the figures above.</p>}</section>

          <section aria-labelledby="trend"><h3 id="trend" className="text-xl font-bold">Giving by {rep.timeline.granularity}</h3>
            <div className="panel mt-3 p-3"><BarChart title={`Amount raised by ${rep.timeline.granularity}`} data={rep.timeline.points.map((p) => ({ label: p.label, value: p.amount }))} /></div></section>

          <section aria-labelledby="camps"><h3 id="camps" className="text-xl font-bold">Campaigns</h3>
            {rep.campaigns.length === 0 && <p className="mt-2 text-mute">No campaigns had gifts or were running in this period.</p>}
            <ul className="mt-3 space-y-4">
              {rep.campaigns.map((cp) => (
                <li key={cp.name} className="panel !border-l-[14px] p-5">
                  <h4 className="font-display text-xl font-bold">{cp.name}</h4>
                  <p className="text-sm text-mute">
                    {cp.start_date && cp.end_date ? `Runs ${nice(cp.start_date)} to ${nice(cp.end_date)}` : cp.start_date ? `Started ${nice(cp.start_date)}, ongoing` : "Dates not recorded"}{cp.status && ` | ${cap(cp.status)}`}
                  </p>
                  <p className={`mt-2 ${cp.description ? "" : "text-sm text-mute"}`}>{cp.description || "No description yet. Add one under Campaign details below."}</p>
                  <dl className="mt-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
                    {[["Raised in period", rupees(cp.total)], ["Gifts", String(cp.gifts)], ["Donors", String(cp.donors)], ["Average gift", cp.gifts ? rupees(cp.average) : "-"], ["Share of total", `${cp.share_percent}%`]].map(([k, v]) => (
                      <div key={k}><dt className="text-mute">{k}</dt><dd className="font-semibold">{v}</dd></div>))}
                    <div><dt className="text-mute">Change</dt><dd><Delta pct={cp.change_percent} /></dd></div>
                  </dl>
                  {cp.goal && cp.goal_percent !== null && <div className="mt-4"><Progress pct={cp.goal_percent} label={`${cp.goal_percent}% of the ${rupees(cp.goal)} goal (${rupees(cp.raised_to_date)} raised up to the end of this period)`} /></div>}
                </li>
              ))}
            </ul></section>

          {c.gifts > 0 && (
            <div className="grid gap-8 lg:grid-cols-2">
              {rep.campaigns.length > 1 && <section><h3 className="text-xl font-bold">Share of money by campaign</h3><div className="panel mt-3 p-4"><HBars data={rep.campaigns.filter((x) => x.total).map((x) => ({ label: x.name, value: x.total }))} /></div></section>}
              <section><h3 className="text-xl font-bold">How gifts arrived</h3><div className="panel mt-3 p-4"><HBars color="bg-teal" data={rep.channels.map((x) => ({ label: cap(x.channel), value: x.amount }))} /></div></section>
              <section><h3 className="text-xl font-bold">Size of gifts</h3><div className="panel mt-3 p-3"><BarChart width={460} money={false} color="#ffb21a" title="Number of gifts in each size band" data={rep.gift_sizes.map((x) => ({ label: x.label, value: x.gifts }))} /></div></section>
            </div>
          )}

          <section aria-labelledby="about"><h3 id="about" className="text-xl font-bold">About this report</h3>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
              <li>Prepared on {nice(rep.generated_on)} from approved payments. No donor is named.</li>
              {rep.notes.map((n) => <li key={n}>{n}</li>)}</ul></section>
        </article>
      )}
      </div>

      <CampaignDetails onSaved={() => opts && api<Options>("/reports/options").then(setOpts)} />
    </div>
  );
}

function CampaignDetails({ onSaved }: { onSaved: () => void }) {
  const [rows, setRows] = useState<CampaignRow[]>([]);
  const [msg, setMsg] = useState("");
  const [newName, setNewName] = useState("");
  const load = () => api<CampaignRow[]>("/campaigns").then(setRows).catch((e) => setMsg(e.message));
  useEffect(() => { load(); }, []);

  async function save(r: CampaignRow) {
    setMsg("");
    try {
      await api("/campaigns", { json: { name: r.name, description: r.description, start_date: r.start_date, end_date: r.end_date, goal_amount: r.goal_amount || null, status: r.status } });
      setMsg(`${r.name} saved. Show the report again to see the change.`); onSaved(); load();
    } catch (e) { setMsg(e instanceof Error ? e.message : "Could not save."); }
  }
  const set = (i: number, patch: Partial<CampaignRow>) => setRows((rs) => rs.map((r, k) => (k === i ? { ...r, ...patch } : r)));

  return (
    <details className="panel p-5">
      <summary className="cursor-pointer font-display text-xl font-bold">Campaign details</summary>
      <p className="mt-2 max-w-2xl text-sm text-mute">What you write here appears in reports: the description, the dates and the fundraising goal. Reports never invent these.</p>
      {msg && <p role="status" className="mt-3 rounded bg-bridge-wash px-3 py-2 text-sm">{msg}</p>}
      <ul className="mt-4 space-y-5">
        {rows.map((r, i) => (
          <li key={r.name} className="border-t border-rule pt-4 first:border-0 first:pt-0">
            <p className="font-semibold">{r.name} <span className="text-sm font-normal text-mute">({r.gifts} approved gifts, {rupees(r.raised)})</span></p>
            <textarea aria-label={`Description of ${r.name}`} className="field mt-2" rows={2} placeholder="What is this campaign for, and who does it help?" value={r.description} onChange={(e) => set(i, { description: e.target.value })} />
            <div className="mt-2 flex flex-wrap items-end gap-3 text-sm">
              <label className="font-semibold">Starts<input type="date" className="field mt-1 block font-normal" value={r.start_date} onChange={(e) => set(i, { start_date: e.target.value })} /></label>
              <label className="font-semibold">Ends (empty if ongoing)<input type="date" className="field mt-1 block font-normal" value={r.end_date} onChange={(e) => set(i, { end_date: e.target.value })} /></label>
              <label className="font-semibold">Goal in rupees<input type="number" min="1" className="field mt-1 block w-36 font-normal" value={r.goal_amount ?? ""} onChange={(e) => set(i, { goal_amount: e.target.value ? Number(e.target.value) : null })} /></label>
              <label className="font-semibold">Status<select className="field mt-1 block w-auto font-normal" value={r.status} onChange={(e) => set(i, { status: e.target.value })}><option value="active">Active</option><option value="ended">Ended</option></select></label>
              <button className="btn-quiet" onClick={() => save(r)}>Save {r.name}</button>
            </div>
          </li>
        ))}
      </ul>
      <div className="mt-5 flex flex-wrap items-end gap-2 border-t border-rule pt-4">
        <label className="text-sm font-semibold">Add a campaign<input className="field mt-1 block w-64 font-normal" value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Campaign name" /></label>
        <button className="btn-quiet" disabled={!newName.trim()} onClick={async () => { await save({ name: newName.trim(), description: "", start_date: "", end_date: "", goal_amount: null, status: "active", gifts: 0, raised: 0 }); setNewName(""); }}>Add</button>
      </div>
    </details>
  );
}
