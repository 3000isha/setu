
import { rupees } from "@/lib/api";

export const short = (v: number) =>
  v >= 1e7
    ? `₹${(v / 1e7).toFixed(1)}Cr`
    : v >= 1e5
      ? `₹${(v / 1e5).toFixed(1)}L`
      : v >= 1e4
        ? `₹${Math.round(v / 1e3)}k`
        : v >= 1e3
          ? `₹${(v / 1e3).toFixed(1)}k`
          : v
            ? `₹${Math.round(v)}`
            : "₹0";

type Pt = { label: string; value: number };

/** Vertical bars drawn as SVG, so it scales to any screen and needs no chart library. */
export function BarChart({
  data,
  money = true,
  color = "#c3195d",
  title,
  width = 640,
}: {
  data: Pt[];
  money?: boolean;
  color?: string;
  title: string;
  width?: number;
}) {
  const W = width, H = 230, L = 46, B = data.length > 8 ? 52 : 30, T = 18, R = 8;
  const max = Math.max(...data.map((d) => d.value), 1);
  const step = Math.pow(10, Math.floor(Math.log10(max)));
  const top = Math.ceil(max / step) * step;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => top * f);
  const bw = (W - L - R) / Math.max(data.length, 1);
  const fmt = (v: number) => (money ? short(v) : String(Math.round(v)));
  const y = (v: number) => T + (H - T - B) * (1 - v / top);

  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={title} className="w-full">
      <title>{title}</title>
      {ticks.map((t) => (
        <g key={t}>
          <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke="#ddd4f4" />
          <text x={L - 6} y={y(t) + 3} textAnchor="end" fontSize="10" fill="#625a86">
            {fmt(t)}
          </text>
        </g>
      ))}
      {data.map((d, i) => {
        const x = L + i * bw + bw * 0.15, w = bw * 0.7;
        return (
          <g key={i}>
            <rect
              x={x}
              y={y(d.value)}
              width={w}
              height={Math.max(0, H - B - y(d.value))}
              fill={color}
              rx="6"
              stroke="#241a52"
              strokeWidth="1.5"
              className="grow-y"
            >
              <title>{`${d.label}: ${fmt(d.value)}`}</title>
            </rect>
            {data.length <= 14 && d.value > 0 && (
              <text x={x + w / 2} y={y(d.value) - 4} textAnchor="middle" fontSize="10" fill="#241a52">
                {fmt(d.value)}
              </text>
            )}
            <text
              x={x + w / 2}
              y={H - B + 14}
              textAnchor={data.length > 8 ? "end" : "middle"}
              fontSize="10"
              fill="#625a86"
              transform={data.length > 8 ? `rotate(-40 ${x + w / 2} ${H - B + 14})` : undefined}
            >
              {d.label}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

export function HBars({
  data,
  color = "bg-bridge",
  money = true,
}: {
  data: Pt[];
  color?: string;
  money?: boolean;
}) {
  const max = Math.max(...data.map((d) => d.value), 1);

  return (
    <ul className="space-y-2">
      {data.map((d) => (
        <li key={d.label} className="grid grid-cols-[8.5rem_1fr_5rem] items-center gap-3 text-sm">
          <span className="truncate font-semibold" title={d.label}>{d.label}</span>
          <span className="h-3 rounded-sm bg-paper">
            <span
              className={`block h-3 rounded-sm ${color}`}
              style={{ width: `${(d.value / max) * 100}%` }}
            />
          </span>
          <span className="text-right tabular-nums">
            {money ? rupees(d.value) : d.value}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function Progress({ pct, label }: { pct: number; label: string }) {
  return (
    <div>
      <div
        className="h-2 rounded-sm bg-rule"
        role="progressbar"
        aria-valuenow={Math.min(pct, 100)}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={label}
      >
        <div
          className={`h-2 rounded-sm ${pct >= 100 ? "bg-teal" : "bg-bridge"}`}
          style={{ width: `${Math.min(pct, 100)}%` }}
        />
      </div>
      <p className="mt-1 text-xs text-mute">{label}</p>
    </div>
  );
}
