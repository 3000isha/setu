
"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { api } from "@/lib/api";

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

const TEAL = "#147d75";
const COLORS = ["#147d75", "#e2a65a", "#548eaa", "#8b83b8", "#d17b70", "#9aab85"];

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

function Card({
  label,
  value,
  detail,
  href,
  icon,
}: {
  label: string;
  value: string;
  detail: string;
  href: string;
  icon: string;
}) {
  return (
    <Link
      href={href}
      className="group rounded-2xl border border-[#e8e4d9] bg-white p-5 shadow-sm transition-all hover:-translate-y-1 hover:border-[#147d75]/40 hover:shadow-md"
    >
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium text-[#687873]">{label}</span>
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#e9f3ef] text-lg text-[#147d75]">
          {icon}
        </span>
      </div>
      <p className="mt-4 text-2xl font-bold tracking-tight text-[#173d38]">
        {value}
      </p>
      <p className="mt-1 text-xs text-[#87938d]">{detail}</p>
      <p className="mt-4 text-xs font-semibold text-[#147d75] opacity-0 transition-opacity group-hover:opacity-100">
        View details →
      </p>
    </Link>
  );
}

function Section({
  title,
  subtitle,
  children,
  className = "",
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`rounded-2xl border border-[#e8e4d9] bg-white p-5 shadow-sm ${className}`}
    >
      <div className="mb-5">
        <h2 className="text-lg font-bold text-[#173d38]">{title}</h2>
        {subtitle && (
          <p className="mt-1 text-xs text-[#87938d]">{subtitle}</p>
        )}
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
      <div className="rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-700">
        {error}
      </div>
    );
  }

  if (!stats) {
    return (
      <div className="flex min-h-64 items-center justify-center text-sm text-[#687873]">
        Loading your dashboard...
      </div>
    );
  }

  const ready = stats.awaiting_review.high ?? 0;
  const needsDecision = stats.awaiting_review.review ?? 0;
  const approved = stats.decisions.approved ?? 0;
  const rejected = stats.decisions.rejected ?? 0;
  const unresolved = stats.decisions.unresolved ?? 0;

  const matchingData = [
    { name: "Linked to donors", value: stats.matched },
    { name: "Not yet linked", value: Math.max(0, stats.unmatched) },
  ];

  const totalGifts = filteredTrends.reduce(
    (sum, item) => sum + item.gifts,
    0
  );

  const totalTrendAmount = filteredTrends.reduce(
    (sum, item) => sum + item.amount,
    0
  );

  return (
    <div className="space-y-7 pb-10">
      {/* Header */}
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#147d75]">
            DaanSetu · Administration
          </p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-[#173d38]">
            Overview
          </h1>
          <p className="mt-1 text-sm text-[#687873]">
            Your organisation&apos;s donation and donor activity at a glance.
          </p>
        </div>
        <Link
          href="/reports"
          className="inline-flex items-center justify-center rounded-xl bg-[#147d75] px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-[#10665f]"
        >
          Generate report →
        </Link>
      </header>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card
          label="Total donors"
          value={number(stats.donors)}
          detail="Donor records in your database"
          href="/donors"
          icon="♙"
        />
        <Card
          label="Total transactions"
          value={number(stats.transactions)}
          detail="All recorded payment entries"
          href="/transactions"
          icon="↗"
        />
        <Card
          label="Recorded transaction value"
          value={compactMoney(stats.total_amount)}
          detail="Value of all recorded transactions"
          href="/transactions"
          icon="₹"
        />
        <Card
          label="Matched donation value"
          value={compactMoney(stats.matched_amount)}
          detail={`${number(stats.matched)} transactions linked to donors`}
          href="/review"
          icon="✓"
        />
      </div>

      {/* Work to do */}
      <Section
        title="What needs your attention"
        subtitle="Select an item to open the relevant workspace."
      >
        <div className="grid gap-3 md:grid-cols-3">
          <Link
            href="/review"
            className="rounded-xl border border-[#d9e9e2] bg-[#f0f7f3] p-4 transition hover:border-[#147d75]"
          >
            <p className="text-3xl font-bold text-[#147d75]">
              {number(ready)}
            </p>
            <p className="mt-1 text-sm font-semibold text-[#173d38]">
              Ready to approve
            </p>
            <p className="mt-1 text-xs text-[#687873]">
              High-confidence donor matches
            </p>
          </Link>

          <Link
            href="/review?tab=decide"
            className="rounded-xl border border-[#f0e3cb] bg-[#fbf6eb] p-4 transition hover:border-[#d6a451]"
          >
            <p className="text-3xl font-bold text-[#a87529]">
              {number(needsDecision)}
            </p>
            <p className="mt-1 text-sm font-semibold text-[#173d38]">
              Need your decision
            </p>
            <p className="mt-1 text-xs text-[#687873]">
              Review uncertain or conflicting matches
            </p>
          </Link>

          <Link
            href="/donors"
            className="rounded-xl border border-[#e6e1f0] bg-[#f5f2fa] p-4 transition hover:border-[#8b83b8]"
          >
            <p className="text-3xl font-bold text-[#7569a5]">
              {number(stats.acknowledgements_pending)}
            </p>
            <p className="mt-1 text-sm font-semibold text-[#173d38]">
              Thank-you notes pending
            </p>
            <p className="mt-1 text-xs text-[#687873]">
              Approved donations awaiting acknowledgement
            </p>
          </Link>
        </div>
      </Section>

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
                  ? "bg-[#147d75] text-white"
                  : "bg-[#f1f4f0] text-[#52645e] hover:bg-[#e4eee8]"
              }`}
            >
              Amount
            </button>
            <button
              onClick={() => setTrendMode("gifts")}
              className={`rounded-lg px-3 py-2 text-xs font-semibold transition ${
                trendMode === "gifts"
                  ? "bg-[#147d75] text-white"
                  : "bg-[#f1f4f0] text-[#52645e] hover:bg-[#e4eee8]"
              }`}
            >
              Gift count
            </button>
          </div>

          <select
            value={range}
            onChange={(e) => setRange(e.target.value)}
            className="rounded-lg border border-[#e1e6df] bg-white px-3 py-2 text-xs text-[#52645e] outline-none focus:border-[#147d75]"
            aria-label="Donation trend date range"
          >
            <option value="7">Last 7 days</option>
            <option value="30">Last 30 days</option>
            <option value="90">Last 90 days</option>
            <option value="all">All available dates</option>
          </select>
        </div>

        <div className="mb-4 grid grid-cols-2 gap-3">
          <div className="rounded-xl bg-[#f3f7f3] p-3">
            <p className="text-xs text-[#687873]">Gifts in selected period</p>
            <p className="mt-1 text-xl font-bold text-[#173d38]">
              {number(totalGifts)}
            </p>
          </div>
          <div className="rounded-xl bg-[#f3f7f3] p-3">
            <p className="text-xs text-[#687873]">Recorded value in period</p>
            <p className="mt-1 text-xl font-bold text-[#173d38]">
              {compactMoney(totalTrendAmount)}
            </p>
          </div>
        </div>

        <div className="h-72 w-full">
          {filteredTrends.length ? (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={filteredTrends}
                margin={{ top: 10, right: 12, left: 8, bottom: 4 }}
              >
                <defs>
                  <linearGradient id="donationFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={TEAL} stopOpacity={0.28} />
                    <stop offset="95%" stopColor={TEAL} stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="#edf0eb" strokeDasharray="4 4" />
                <XAxis
                  dataKey="date"
                  tickFormatter={dateLabel}
                  tick={{ fontSize: 10, fill: "#87938d" }}
                  axisLine={false}
                  tickLine={false}
                  minTickGap={28}
                />
                <YAxis
                  tickFormatter={
                    trendMode === "amount"
                      ? compactMoney
                      : (v) => number(v)
                  }
                  tick={{ fontSize: 10, fill: "#87938d" }}
                  axisLine={false}
                  tickLine={false}
                  width={62}
                />
                <Tooltip
                  labelFormatter={(label) => dateLabel(String(label))}
                  formatter={(value) =>
                    trendMode === "amount"
                      ? [money(Number(value)), "Recorded amount"]
                      : [number(Number(value)), "Gifts"]
                  }
                  contentStyle={{
                    borderRadius: 12,
                    border: "1px solid #e8e4d9",
                    fontSize: 12,
                  }}
                />
                <Area
                  type="monotone"
                  dataKey={trendMode}
                  stroke={TEAL}
                  strokeWidth={2.5}
                  fill="url(#donationFill)"
                  activeDot={{ r: 5, strokeWidth: 0 }}
                />
              </AreaChart>
            </ResponsiveContainer>
          ) : (
            <div className="flex h-full items-center justify-center text-sm text-[#87938d]">
              No donation activity is available for this period.
            </div>
          )}
        </div>
      </Section>

      {/* Payment channel and matching */}
      <div className="grid gap-5 xl:grid-cols-2">
        <Section
          title="Payment channels"
          subtitle="Distribution of recorded transactions by payment method."
        >
          <div className="grid items-center gap-3 sm:grid-cols-2">
            <div className="h-56 min-w-0">
              {stats.payment_channels.length ? (
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={stats.payment_channels}
                      dataKey="amount"
                      nameKey="channel"
                      cx="50%"
                      cy="50%"
                      innerRadius={53}
                      outerRadius={82}
                      paddingAngle={3}
                    >
                      {stats.payment_channels.map((item, index) => (
                        <Cell
                          key={item.channel}
                          fill={COLORS[index % COLORS.length]}
                        />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(value) => money(Number(value))}
                      contentStyle={{
                        borderRadius: 12,
                        border: "1px solid #e8e4d9",
                        fontSize: 12,
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              ) : (
                <div className="flex h-full items-center justify-center text-xs text-[#87938d]">
                  No payment channel data.
                </div>
              )}
            </div>

            <div className="space-y-3">
              {stats.payment_channels.map((item, index) => (
                <div key={item.channel} className="flex items-start gap-2">
                  <span
                    className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: COLORS[index % COLORS.length] }}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex justify-between gap-2 text-xs">
                      <span className="truncate font-semibold text-[#52645e]">
                        {item.channel}
                      </span>
                      <span className="font-semibold text-[#173d38]">
                        {money(item.amount)}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-[#87938d]">
                      {number(item.gifts)} transactions
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </Section>

        <Section
          title="Donor matching"
          subtitle="Transaction records linked to donor profiles."
        >
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={matchingData}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={58}
                  outerRadius={88}
                  paddingAngle={3}
                >
                  <Cell fill="#147d75" />
                  <Cell fill="#e8e9e3" />
                </Pie>
                <Tooltip
                  formatter={(value) => number(Number(value))}
                  contentStyle={{
                    borderRadius: 12,
                    border: "1px solid #e8e4d9",
                    fontSize: 12,
                  }}
                />
                <Legend
                  verticalAlign="bottom"
                  iconType="circle"
                  wrapperStyle={{ fontSize: 11 }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>

          <div className="mt-2 grid grid-cols-2 gap-3">
            <div className="rounded-xl bg-[#edf6f1] p-3">
              <p className="text-xs text-[#687873]">Linked</p>
              <p className="mt-1 text-xl font-bold text-[#147d75]">
                {number(stats.matched)}
              </p>
            </div>
            <div className="rounded-xl bg-[#f3f3ef] p-3">
              <p className="text-xs text-[#687873]">Not yet linked</p>
              <p className="mt-1 text-xl font-bold text-[#687873]">
                {number(stats.unmatched)}
              </p>
            </div>
          </div>
        </Section>
      </div>

      {/* Campaign performance */}
      <Section
        title="Campaign performance"
        subtitle="Donations already linked to donors, grouped by campaign."
      >
        {stats.campaigns.length ? (
          <div className="h-80 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={stats.campaigns}
                layout="vertical"
                margin={{ top: 4, right: 24, left: 12, bottom: 4 }}
              >
                <CartesianGrid stroke="#edf0eb" strokeDasharray="4 4" horizontal={false} />
                <XAxis
                  type="number"
                  tickFormatter={compactMoney}
                  tick={{ fontSize: 10, fill: "#87938d" }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  type="category"
                  dataKey="campaign"
                  width={115}
                  tick={{ fontSize: 11, fill: "#52645e" }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  formatter={(value) => money(Number(value))}
                  contentStyle={{
                    borderRadius: 12,
                    border: "1px solid #e8e4d9",
                    fontSize: 12,
                  }}
                />
                <Bar
                  dataKey="amount"
                  name="Linked donation value"
                  fill={TEAL}
                  radius={[0, 6, 6, 0]}
                  barSize={22}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <p className="py-8 text-center text-sm text-[#87938d]">
            No linked campaign donations yet.
          </p>
        )}

        <div className="mt-3 space-y-2 border-t border-[#edf0eb] pt-4">
          {stats.campaigns.map((campaign) => (
            <div
              key={campaign.campaign}
              className="flex items-center justify-between gap-3 text-xs"
            >
              <span className="truncate font-medium text-[#52645e]">
                {campaign.campaign}
              </span>
              <span className="shrink-0 text-[#87938d]">
                {number(campaign.gifts)} gifts · {money(campaign.amount)}
              </span>
            </div>
          ))}
        </div>
      </Section>

      {/* Decisions and donor growth */}
      <div className="grid gap-5 xl:grid-cols-2">
        <Section
          title="Review decisions"
          subtitle="Recorded outcomes of donor-match decisions."
        >
          <div className="grid grid-cols-3 gap-3">
            <div className="rounded-xl bg-[#edf6f1] p-3">
              <p className="text-2xl font-bold text-[#147d75]">
                {number(approved)}
              </p>
              <p className="mt-1 text-xs text-[#687873]">Approved</p>
            </div>
            <div className="rounded-xl bg-[#fbefed] p-3">
              <p className="text-2xl font-bold text-[#b45e50]">
                {number(rejected)}
              </p>
              <p className="mt-1 text-xs text-[#687873]">Rejected</p>
            </div>
            <div className="rounded-xl bg-[#fbf6eb] p-3">
              <p className="text-2xl font-bold text-[#a87529]">
                {number(unresolved)}
              </p>
              <p className="mt-1 text-xs text-[#687873]">Set aside</p>
            </div>
          </div>
          <Link
            href="/review"
            className="mt-5 inline-flex text-xs font-semibold text-[#147d75] hover:underline"
          >
            Open matching workspace →
          </Link>
        </Section>

        <Section
          title="Donor growth"
          subtitle="Donor records grouped by the month they were created."
        >
          {stats.donor_growth.length > 1 ? (
            <div className="h-52">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={stats.donor_growth}>
                  <CartesianGrid stroke="#edf0eb" strokeDasharray="4 4" />
                  <XAxis
                    dataKey="month"
                    tick={{ fontSize: 10, fill: "#87938d" }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 10, fill: "#87938d" }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip />
                  <Bar
                    dataKey="donors"
                    name="Donors"
                    fill={TEAL}
                    radius={[5, 5, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="flex min-h-40 flex-col items-center justify-center rounded-xl bg-[#f3f7f3] p-5 text-center">
              <p className="text-3xl font-bold text-[#147d75]">
                {number(stats.donor_growth[0]?.donors ?? stats.donors)}
              </p>
              <p className="mt-2 text-sm font-semibold text-[#173d38]">
                Donor records in{" "}
                {stats.donor_growth[0]?.month ?? "the available period"}
              </p>
              <p className="mt-1 max-w-xs text-xs text-[#87938d]">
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
          <div className="divide-y divide-[#edf0eb]">
            {stats.recent_activity.map((item) => (
              <div
                key={item.id}
                className="flex flex-col justify-between gap-2 py-3 sm:flex-row sm:items-center"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#173d38]">
                    {item.action.replaceAll("_", " ")}
                  </p>
                  <p className="mt-1 text-xs text-[#87938d]">
                    {item.actor} · {item.entity} {item.entity_id}
                  </p>
                </div>
                <time className="shrink-0 text-xs text-[#87938d]">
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
          <p className="py-6 text-center text-sm text-[#87938d]">
            No recent activity is available.
          </p>
        )}
      </Section>

      <p className="text-center text-[11px] text-[#87938d]">
        Financial figures show recorded transaction values. Only matched
        donation values are linked to donor profiles.
      </p>
    </div>
  );
}
