
"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { api, auth } from "@/lib/api";
import { BridgeScene, Holding, Person } from "@/components/art";
import { CountUp, Donut, Trend } from "@/components/viz";

type Campaign = {
  campaign: string;
  gifts: number;
  amount: number;
};

type DonationTrend = {
  date: string;
  gifts: number;
  amount: number;
};

type PaymentChannel = {
  channel: string;
  gifts: number;
  amount: number;
};

type DonorGrowth = {
  month: string;
  donors: number;
};

type Activity = {
  id: number | string;
  timestamp: string;
  actor: string;
  action: string;
  entity: string;
  entity_id: string;
};

type Stats = {
  donors: number;
  transactions: number;
  matched: number;
  matched_amount: number;
  total_amount: number;
  average_amount: number;
  unmatched: number;
  awaiting_review: { high?: number; review?: number };
  decisions: {
    approved?: number;
    rejected?: number;
    unresolved?: number;
  };
  acknowledgements_pending: number;
  campaigns: Campaign[];
  donation_trends: DonationTrend[];
  payment_channels: PaymentChannel[];
  donor_growth: DonorGrowth[];
  recent_activity: Activity[];
};

const COLORS = ["#c3195d", "#ffb21a", "#08716c", "#6a4fd8", "#ef6a3a", "#2b7fd4"];

const money = (value: number) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(value || 0);

const compactMoney = (value: number) => {
  if (value >= 10000000) return `₹${(value / 10000000).toFixed(1)}Cr`;
  if (value >= 100000) return `₹${(value / 100000).toFixed(1)}L`;
  if (value >= 1000) return `₹${(value / 1000).toFixed(1)}k`;
  return `₹${Math.round(value)}`;
};

const number = (value: number) =>
  (value || 0).toLocaleString("en-IN");

const dateLabel = (value: string) =>
  new Date(`${value}T00:00:00`).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
  });

function Stat({ label, value, format, detail, href, color }: { label: string; value: number; format: (n: number) => string; detail: string; href: string; color: string }) {
  return (
    <Link href={href} className={`rise group flex flex-col px-5 py-5 transition-colors hover:bg-amber-wash ${color}`}>
      <span className="text-sm font-bold">{label}</span>
      <span className="mt-1 font-display text-4xl font-extrabold tabular-nums"><CountUp value={value} format={format} /></span>
      <span className="mt-1 text-xs text-mute">{detail}</span>
    </Link>
  );
}

function Task({ href, count, title, text, seed, holding, color }: { href: string; count: number; title: string; text: string; seed: number; holding: Holding; color: string }) {
  return (
    <Link href={href} className={`panel rise flex items-end justify-between gap-2 overflow-hidden px-5 pt-5 transition-transform hover:-translate-y-1.5 hover:shadow-lift ${color}`}>
      <div className="pb-5">
        <p className="font-display text-6xl font-extrabold leading-none"><CountUp value={count} format={number} /></p>
        <p className="mt-2 text-lg font-bold">{title}</p>
        <p className="text-sm text-ink/70">{text}</p>
      </div>
      <div className="bob"><Person seed={seed} holding={holding} className="h-32" /></div>
    </Link>
  );
}

function Section({ title, subtitle, children, className = "" }: { title: string; subtitle?: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={`panel rise p-6 ${className}`}>
      <div className="mb-5">
        <h2 className="text-2xl font-extrabold">{title}</h2>
        {subtitle && <p className="mt-1 text-sm text-mute">{subtitle}</p>}
      </div>
      {children}
    </section>
  );
}

export default function Overview() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [error, setError] = useState("");
  const [range, setRange] = useState("30");
  const [trendMode, setTrendMode] = useState<"amount" | "gifts">("amount");

  useEffect(() => {
    api<Stats>("/stats")
      .then(setStats)
      .catch((e) => setError(e.message || "Unable to load dashboard."));
  }, []);

  const filteredTrends = useMemo(() => {
    if (!stats) return [];

    const sorted = [...stats.donation_trends].sort((a, b) =>
      a.date.localeCompare(b.date)
    );

    if (range === "all") return sorted;

    const days = Number(range);
    const latest = sorted.length
      ? new Date(`${sorted[sorted.length - 1].date}T00:00:00`).getTime()
      : Date.now();

    const cutoff = latest - (days - 1) * 24 * 60 * 60 * 1000;

    return sorted.filter(
      (item) =>
        new Date(`${item.date}T00:00:00`).getTime() >= cutoff
    );
  }, [stats, range]);

  if (error) {
    return (
      <div className="rounded-xl bg-signal-wash p-5 text-sm text-signal">
        {error}
      </div>
    );
  }

  if (!stats) {
    return (
      <div className="flex min-h-64 items-center justify-center text-sm text-mute">
        Loading your dashboard...
      </div>
    );
  }

  const ready = stats.awaiting_review.high ?? 0;
  const needsDecision = stats.awaiting_review.review ?? 0;
  const approved = stats.decisions.approved ?? 0;
  const rejected = stats.decisions.rejected ?? 0;
  const unresolved = stats.decisions.unresolved ?? 0;

  const totalGifts = filteredTrends.reduce(
    (sum, item) => sum + item.gifts,
    0
  );

  const totalTrendAmount = filteredTrends.reduce(
    (sum, item) => sum + item.amount,
    0
  );

  const firstName = auth.user()?.full_name.split(" ")[0] ?? "there";

  return (
    <div className="space-y-8 pb-10">
      <section className="rise overflow-hidden rounded-[2rem] border-2 border-ink bg-sky shadow-pop">
        <div className="flex flex-wrap items-end justify-between gap-4 px-6 pb-4 pt-8 md:px-10">
          <div>
            <h1 className="text-4xl font-extrabold leading-none md:text-6xl">Namaste, {firstName}</h1>
            <p className="mt-3 text-base">Here is how giving is crossing the bridge today.</p>
          </div>
          <Link href="/reports" className="btn-primary">Generate report</Link>
        </div>
        <BridgeScene className="h-52 w-full md:h-64" />
      </section>

      <div className="grid gap-5 lg:grid-cols-3">
        <Task href="/review" count={ready} title="Ready to approve" text="High-confidence donor matches" seed={8} holding="heart" color="!bg-teal-wash" />
        <Task href="/review?tab=decide" count={needsDecision} title="Need your decision" text="Uncertain or conflicting matches" seed={27} holding="lens" color="!bg-amber-wash" />
        <Task href="/donors" count={stats.acknowledgements_pending} title="Thank-yous pending" text="Approved gifts awaiting a note" seed={13} holding="mail" color="!bg-bridge-wash" />
      </div>

      <div className="panel grid overflow-hidden sm:grid-cols-2 lg:grid-cols-4 lg:divide-x-2 lg:divide-ink">
        <Stat label="Total donors" value={stats.donors} format={number} detail="Donor records in your database" href="/donors" color="" />
        <Stat label="Total transactions" value={stats.transactions} format={number} detail="All recorded payment entries" href="/reports" color="" />
        <Stat label="Recorded value" value={stats.total_amount} format={compactMoney} detail="All recorded transactions" href="/reports" color="" />
        <Stat label="Matched donation value" value={stats.matched_amount} format={compactMoney} detail={`${number(stats.matched)} transactions linked to donors`} href="/review" color="bg-lilac" />
      </div>

      <div className="grid gap-6 xl:grid-cols-[2fr_1fr]">
      {/* Donation trends */}
      <Section
        title="Donation activity"
        subtitle="Recorded transaction value and gift count over time."
      >
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex gap-2">
            <button
              onClick={() => setTrendMode("amount")}
              className={`rounded-lg px-3 py-2 text-xs font-semibold transition ${
                trendMode === "amount"
                  ? "bg-bridge text-white"
                  : "bg-paper text-mute hover:bg-bridge-wash"
              }`}
            >
              Amount
            </button>
            <button
              onClick={() => setTrendMode("gifts")}
              className={`rounded-lg px-3 py-2 text-xs font-semibold transition ${
                trendMode === "gifts"
                  ? "bg-bridge text-white"
                  : "bg-paper text-mute hover:bg-bridge-wash"
              }`}
            >
              Gift count
            </button>
          </div>

          <select
            value={range}
            onChange={(e) => setRange(e.target.value)}
            className="rounded-lg border border-rule bg-white px-3 py-2 text-xs text-mute outline-none focus:border-bridge"
            aria-label="Donation trend date range"
          >
            <option value="7">Last 7 days</option>
            <option value="30">Last 30 days</option>
            <option value="90">Last 90 days</option>
            <option value="all">All available dates</option>
          </select>
        </div>

        <div className="mb-4 grid grid-cols-2 gap-3">
          <div className="rounded-xl bg-paper p-3">
            <p className="text-xs text-mute">Gifts in selected period</p>
            <p className="mt-1 text-xl font-bold text-ink">
              {number(totalGifts)}
            </p>
          </div>
          <div className="rounded-xl bg-paper p-3">
            <p className="text-xs text-mute">Recorded value in period</p>
            <p className="mt-1 text-xl font-bold text-ink">
              {compactMoney(totalTrendAmount)}
            </p>
          </div>
        </div>

        {filteredTrends.length ? (
          <Trend
            title="Donation activity over time"
            data={filteredTrends.map((t) => ({ label: dateLabel(t.date), value: t[trendMode] }))}
            format={trendMode === "amount" ? (v) => compactMoney(v) : (v) => number(Math.round(v))}
          />
        ) : (
          <p className="py-16 text-center text-sm text-mute">No donation activity is available for this period.</p>
        )}
      </Section>

      <Section title="Donor matching" subtitle="Payments linked to donor profiles.">
        <Donut
          title="Linked and unlinked payments"
          centre={`${Math.round((stats.matched / Math.max(1, stats.matched + stats.unmatched)) * 100)}%`}
          caption="linked"
          data={[{ label: "Linked", value: stats.matched, color: "#08716c" }, { label: "Not yet linked", value: Math.max(0, stats.unmatched), color: "#e7defd" }]}
        />
        <dl className="mt-5 space-y-2 text-sm">
          <div className="flex justify-between rounded bg-teal-wash px-3 py-2"><dt>Linked</dt><dd className="font-bold">{number(stats.matched)}</dd></div>
          <div className="flex justify-between rounded bg-lilac px-3 py-2"><dt>Not yet linked</dt><dd className="font-bold">{number(stats.unmatched)}</dd></div>
        </dl>
      </Section>
      </div>

      <div className="grid gap-6 xl:grid-cols-[1fr_1.4fr]">
        <Section title="Payment channels" subtitle="How recorded payments arrived.">
          {stats.payment_channels.length ? (
            <div className="grid items-center gap-5 sm:grid-cols-2">
              <Donut
                title="Payment channels"
                centre={number(stats.transactions)}
                caption="payments"
                data={stats.payment_channels.map((c, i) => ({ label: c.channel, value: c.amount, color: COLORS[i % COLORS.length] }))}
              />
              <ul className="space-y-3">
                {stats.payment_channels.map((item, index) => (
                  <li key={item.channel} className="flex items-start gap-2 text-sm">
                    <span className="mt-1 h-3.5 w-3.5 shrink-0 rounded-full border-2 border-ink" style={{ backgroundColor: COLORS[index % COLORS.length] }} />
                    <span className="min-w-0 flex-1">
                      <span className="flex justify-between gap-2 font-bold"><span className="truncate capitalize">{item.channel}</span><span>{money(item.amount)}</span></span>
                      <span className="text-xs text-mute">{number(item.gifts)} transactions</span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="py-10 text-center text-sm text-mute">No payment channel data.</p>
          )}
        </Section>

        <Section title="Campaigns" subtitle="Donations already linked to donors.">
          {stats.campaigns.length ? (
            <ul className="space-y-4">
              {stats.campaigns.map((campaign, i) => (
                <li key={campaign.campaign}>
                  <div className="flex justify-between gap-3 text-sm">
                    <span className="truncate font-bold">{campaign.campaign}</span>
                    <span className="shrink-0 text-mute">{number(campaign.gifts)} gifts, {money(campaign.amount)}</span>
                  </div>
                  <div className="mt-1.5 h-4 overflow-hidden rounded-full border-2 border-ink bg-paper">
                    <div className="grow-x h-full" style={{ width: `${(campaign.amount / Math.max(1, ...stats.campaigns.map((c) => c.amount))) * 100}%`, background: COLORS[i % COLORS.length] }} />
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="py-10 text-center text-sm text-mute">No linked campaign donations yet.</p>
          )}
        </Section>
      </div>

      {/* Decisions and donor growth */}
      <div className="grid gap-5 xl:grid-cols-2">
        <Section
          title="Review decisions"
          subtitle="Recorded outcomes of donor-match decisions."
        >
          <div className="grid grid-cols-3 gap-3">
            <div className="rounded-xl bg-bridge-wash p-3">
              <p className="text-2xl font-bold text-bridge">
                {number(approved)}
              </p>
              <p className="mt-1 text-xs text-mute">Approved</p>
            </div>
            <div className="rounded-xl bg-signal-wash p-3">
              <p className="text-2xl font-bold text-signal">
                {number(rejected)}
              </p>
              <p className="mt-1 text-xs text-mute">Rejected</p>
            </div>
            <div className="rounded-xl bg-amber-wash p-3">
              <p className="text-2xl font-bold text-amber">
                {number(unresolved)}
              </p>
              <p className="mt-1 text-xs text-mute">Set aside</p>
            </div>
          </div>
          <Link
            href="/review"
            className="mt-5 inline-flex text-xs font-semibold text-bridge hover:underline"
          >
            Open payment matching
          </Link>
        </Section>

        <Section
          title="Donor growth"
          subtitle="Donor records grouped by the month they were created."
        >
          {stats.donor_growth.length > 1 ? (
            <Trend title="Donor growth" data={stats.donor_growth.map((d) => ({ label: d.month, value: d.donors }))} format={(v) => number(Math.round(v))} />
          ) : (
            <div className="flex min-h-40 flex-col items-center justify-center rounded-xl bg-paper p-5 text-center">
              <p className="text-3xl font-bold text-bridge">
                {number(stats.donor_growth[0]?.donors ?? stats.donors)}
              </p>
              <p className="mt-2 text-sm font-semibold text-ink">
                Donor records in{" "}
                {stats.donor_growth[0]?.month ?? "the available period"}
              </p>
              <p className="mt-1 max-w-xs text-xs text-mute">
                More monthly history is needed to display a meaningful growth chart.
              </p>
            </div>
          )}
        </Section>
      </div>

      {/* Recent activity */}
      <Section
        title="Recent activity"
        subtitle="Latest recorded actions in DaanSetu."
      >
        {stats.recent_activity.length ? (
          <div className="divide-y divide-rule">
            {stats.recent_activity.map((item) => (
              <div
                key={item.id}
                className="flex flex-col justify-between gap-2 py-3 sm:flex-row sm:items-center"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold capitalize text-ink">
                    {item.action.replaceAll("_", " ")}
                  </p>
                  <p className="mt-1 text-xs text-mute">
                    {item.actor} · {item.entity} {item.entity_id}
                  </p>
                </div>
                <time className="shrink-0 text-xs text-mute">
                  {new Date(item.timestamp).toLocaleString("en-IN", {
                    day: "numeric",
                    month: "short",
                    year: "numeric",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </time>
              </div>
            ))}
          </div>
        ) : (
          <p className="py-6 text-center text-sm text-mute">
            No recent activity is available.
          </p>
        )}
      </Section>

      <p className="text-center text-[11px] text-mute">
        Financial figures show recorded transaction values. Only matched
        donation values are linked to donor profiles.
      </p>
    </div>
  );
}
