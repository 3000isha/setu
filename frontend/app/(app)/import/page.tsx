
"use client";

import Link from "next/link";
import { useState } from "react";
import { api, ApiError, auth, Report } from "@/lib/api";
import { Person } from "@/components/art";
import { PageHeader } from "@/components/ui";

const friendly: Record<string, string> = {
  missing_column: "A required column is missing",
  missing_name: "Name is empty",
  bad_email: "Email looks wrong",
  bad_phone: "Phone number looks wrong",
  duplicate_id: "Same ID appears twice",
  duplicate_txn: "Same payment ID appears twice",
  no_contact: "No email or phone",
  bad_amount: "Amount is not a positive number",
  bad_date: "Date is missing or too short",
};

type Preview = {
  rows: number;
  report: Report;
  new?: number;
  dry_run: boolean;
};

const MAX_FILE_SIZE = 20 * 1024 * 1024;

function Upload({
  kind,
  title,
  hint,
  onDone,
}: {
  kind: "donors" | "transactions";
  title: string;
  hint: string;
  onDone: (m: string) => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [prev, setPrev] = useState<Preview | null>(null);
  const [err, setErr] = useState<{
    message: string;
    report?: Report;
  } | null>(null);
  const [busy, setBusy] = useState(false);

  function selectFile(selected: File | null) {
    setFile(null);
    setPrev(null);
    setErr(null);

    if (!selected) return;

    const extension = selected.name.split(".").pop()?.toLowerCase();

    if (!["csv", "xlsx", "xls"].includes(extension || "")) {
      setErr({
        message: "Unsupported file. Please select a CSV or Excel file (.csv, .xlsx, .xls).",
      });
      return;
    }

    if (selected.size === 0) {
      setErr({ message: "The selected file is empty." });
      return;
    }

    if (selected.size > MAX_FILE_SIZE) {
      setErr({
        message: "File is too large. Please select a file smaller than 20 MB.",
      });
      return;
    }

    setFile(selected);
  }

  async function send(dry: boolean) {
    if (!file || busy) return;

    setBusy(true);
    setErr(null);

    const form = new FormData();
    form.append("file", file);

    try {
      const result = await api<Preview>(
        `/imports/${kind}?dry_run=${dry}`,
        { form }
      );

      if (dry) {
        setPrev(result);
      } else {
        setPrev(null);

        onDone(
          `${result.new ?? 0} new ${
            kind === "donors" ? "donors" : "payments"
          } added from ${file.name}. ${
            result.rows - (result.new ?? 0)
          } already existed and were skipped.`
        );

        setFile(null);
      }
    } catch (e) {
      setPrev(null);

      setErr(
        e instanceof ApiError
          ? { message: e.message, report: e.report }
          : {
              message:
                e instanceof Error ? e.message : "Upload failed.",
            }
      );
    } finally {
      setBusy(false);
    }
  }

  const counts = prev
    ? prev.report.issues.reduce<Record<string, number>>(
        (acc, issue) => ({
          ...acc,
          [issue.type]: (acc[issue.type] ?? 0) + 1,
        }),
        {}
      )
    : {};

  return (
    <section className="panel rise space-y-3 p-6">
      <h2 className="text-xl font-bold">{title}</h2>

      <p className="text-sm text-mute">{hint}</p>

      <label className="group relative flex cursor-pointer flex-col items-center rounded-3xl border-[3px] border-dashed border-ink bg-paper px-4 py-8 text-center hover:bg-amber-wash">
        <svg viewBox="0 0 80 70" className="bob h-20" aria-hidden="true" stroke="#241a52" strokeWidth="2.5" strokeLinejoin="round">
          <path d="M8 14h22l7 8h35v42H8z" fill="#ffb21a" />
          <path d="M40 54V32M31 40l9-9 9 9" fill="none" strokeLinecap="round" />
        </svg>
        <span className="mt-2 font-bold">Drop your file here, or click to choose</span>
        <input
          type="file"
          aria-label={`${title} file`}
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          onChange={(e) =>
            selectFile(e.target.files?.[0] ?? null)
          }
        />
      </label>

      <p className="text-xs text-mute">
        Supported formats: CSV (.csv), Excel (.xlsx, .xls).
        Maximum size: 20 MB.
      </p>

      {file && (
        <div className="rounded border border-rule bg-paper p-3">
          <p className="text-sm font-semibold text-teal">
            File selected successfully
          </p>

          <p className="mt-1 text-sm break-all">{file.name}</p>

          <p className="text-xs text-mute">
            {(file.size / 1024).toFixed(1)} KB
          </p>

          <button
            type="button"
            className="btn-quiet mt-2"
            disabled={busy}
            onClick={() => {
              setFile(null);
              setPrev(null);
              setErr(null);
            }}
          >
            Remove file
          </button>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className="btn-quiet"
          disabled={!file || busy}
          onClick={() => send(true)}
        >
          {busy ? "Processing..." : "Check file"}
        </button>

        {prev && (
          <button
            type="button"
            className="btn-primary"
            disabled={busy}
            onClick={() => send(false)}
          >
            {busy
              ? "Importing..."
              : `Import ${prev.rows.toLocaleString("en-IN")} rows`}
          </button>
        )}
      </div>

      {err && (
        <div
          role="alert"
          className="mt-3 rounded bg-signal-wash px-3 py-2 text-sm text-signal"
        >
          <p className="font-semibold">{err.message}</p>

          {err.report?.issues.slice(0, 5).map((issue, index) => (
            <p key={index}>
              {friendly[issue.type] ?? issue.type}: {issue.detail}
            </p>
          ))}
        </div>
      )}

      {prev && (
        <div className="mt-3 text-sm">
          <p className="font-semibold text-teal">
            File checked: {prev.rows.toLocaleString("en-IN")} rows.
          </p>

          {Object.keys(counts).length > 0 && (
            <ul className="mt-2 list-disc pl-5 text-mute">
              {Object.entries(counts).map(([type, count]) => (
                <li key={type}>
                  {count} rows: {friendly[type] ?? type}
                </li>
              ))}
            </ul>
          )}

          {!!prev.report.duplicates?.length && (
            <p className="mt-2 text-amber">
              {prev.report.duplicates.length} possible duplicate donors
              found.
            </p>
          )}
        </div>
      )}
    </section>
  );
}

export default function ImportPage() {
  const [log, setLog] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const isAdmin = auth.user()?.role === "admin";

  const add = (message: string) =>
    setLog((previous) => [message, ...previous]);

  async function match() {
    if (busy) return;

    setBusy(true);

    try {
      const result = await api<{
        high: number;
        review: number;
        none: number;
      }>("/matching/run", { method: "POST" });

      add(
        `Matching finished: ${result.high} ready to approve, ${result.review} need a decision, ${result.none} look like new donors.`
      );
    } catch (e) {
      add(
        e instanceof Error ? e.message : "Matching failed."
      );
    } finally {
      setBusy(false);
    }
  }

  async function replay() {
    if (busy) return;

    setBusy(true);

    try {
      const result = await api<{ delivered: number }>(
        "/demo/razorpay-replay?n=10",
        { method: "POST" }
      );

      add(
        `${result.delivered} simulated Razorpay payments delivered through the webhook path.`
      );
    } catch (e) {
      add(
        e instanceof Error ? e.message : "Replay failed."
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-8">
      <PageHeader title="Import donor and payment data" tone="sky" seeds={[2, 41]} holding="chart">
        Upload donor lists and payment exports as CSV or Excel.
        Each file is checked first, and nothing is saved until
        you confirm.
      </PageHeader>

      <ol className="grid gap-4 sm:grid-cols-3">
        {[["Choose a file", "Drop it on a box below"], ["Check it", "Nothing is saved yet"], ["Import and match", "Confirm, then find matches"]].map(([t, d], n) => (
          <li key={t} className="rise flex items-center gap-3" style={{ animationDelay: `${n * 120}ms` }}>
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border-2 border-ink bg-marigold font-display text-xl font-extrabold shadow-pop">{n + 1}</span>
            <span><span className="block font-bold">{t}</span><span className="text-sm text-mute">{d}</span></span>
          </li>
        ))}
      </ol>

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Upload
          kind="donors"
          title="Donor list"
          hint="Needs donor_id and name. Email, phone, city and UPI id help matching."
          onDone={add}
        />

        <Upload
          kind="transactions"
          title="Payments"
          hint="Needs txn_id, date and amount. Razorpay export column names are recognised."
          onDone={add}
        />
      </div>

      <section className="panel rise flex flex-wrap items-center gap-6 !bg-teal-wash p-6">
        <Person seed={27} holding="lens" className="bob h-36" />
        <div>
        <h2 className="text-2xl font-extrabold">Find matches</h2>

        <p className="text-sm text-mute">
          Compares new payments with your donor list and prepares
          suggestions for review.
        </p>

        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            className="btn-primary"
            disabled={busy}
            onClick={match}
          >
            {busy ? "Working..." : "Find matches"}
          </button>

          <Link href="/review" className="btn-quiet">
            Go to review
          </Link>

          {isAdmin && (
            <button
              type="button"
              className="btn-quiet"
              disabled={busy}
              onClick={replay}
            >
              Simulate 10 Razorpay payments
            </button>
          )}
        </div>
        </div>
      </section>

      {log.length > 0 && (
        <ul role="status" className="space-y-1 text-sm">
          {log.map((message, index) => (
            <li
              key={index}
              className="rounded bg-bridge-wash px-3 py-2"
            >
              {message}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
