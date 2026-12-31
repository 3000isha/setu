"use client";

import { useEffect, useState } from "react";

/** Counts up to a number once it arrives. */
export function CountUp({ value, format }: { value: number; format: (n: number) => string }) {
  const [shown, setShown] = useState(value);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return setShown(value);
    let frame = 0;
    const start = performance.now();
    const tick = (t: number) => {
      const p = Math.min(1, Math.max(0, (t - start) / 900));
      setShown(Math.round(value * (1 - Math.pow(1 - p, 3))));
      if (p < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return <>{format(shown)}</>;
}

type Pt = { label: string; value: number };

export function Trend({ data, format, title }: { data: Pt[]; format: (n: number) => string; title: string }) {
  const W = 700, H = 250, L = 60, R = 14, T = 16, B = 28;
  const max = Math.max(...data.map((d) => d.value), 1);
  const x = (i: number) => (data.length > 1 ? L + (i * (W - L - R)) / (data.length - 1) : (L + W - R) / 2);
  const y = (v: number) => T + (H - T - B) * (1 - v / max);
  const line = data.map((d, i) => `${i ? "L" : "M"}${x(i)} ${y(d.value)}`).join("");
  const every = Math.max(1, Math.ceil(data.length / 7));
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={title}>
      {[0, 0.5, 1].map((f) => (
        <g key={f}>
          <path d={`M${L} ${y(max * f)}H${W - R}`} stroke="#ddd4f4" strokeDasharray="4 5" />
          <text x={L - 8} y={y(max * f) + 4} textAnchor="end" fontSize="11" fill="#625a86">{format(max * f)}</text>
        </g>
      ))}
      {data.length > 1 && <path d={`${line}L${x(data.length - 1)} ${H - B}L${x(0)} ${H - B}Z`} fill="#ffb21a" opacity=".3" />}
      <path key={line} className="draw" pathLength="1" d={line} fill="none" stroke="#c3195d" strokeWidth="3.5" strokeLinejoin="round" strokeLinecap="round" />
      {data.map((d, i) => (
        <g key={d.label}>
          <circle cx={x(i)} cy={y(d.value)} r={data.length > 40 ? 2 : 4.5} fill="#fff" stroke="#241a52" strokeWidth="2"><title>{`${d.label}: ${format(d.value)}`}</title></circle>
          {i % every === 0 && <text x={x(i)} y={H - 8} textAnchor="middle" fontSize="11" fill="#625a86">{d.label}</text>}
        </g>
      ))}
    </svg>
  );
}

export function Donut({ data, centre, caption, title }: { data: { label: string; value: number; color: string }[]; centre: string; caption: string; title: string }) {
  const total = data.reduce((n, d) => n + d.value, 0) || 1;
  let used = 0;
  return (
    <svg viewBox="0 0 200 200" className="mx-auto w-full max-w-[13rem]" role="img" aria-label={title}>
      <circle cx="100" cy="100" r="92" fill="none" stroke="#241a52" strokeWidth="2" />
      <circle cx="100" cy="100" r="58" fill="none" stroke="#241a52" strokeWidth="2" />
      {data.map((d) => {
        const part = (d.value / total) * 100;
        const offset = -used;
        used += part;
        return (
          <circle key={d.label} cx="100" cy="100" r="75" fill="none" stroke={d.color} strokeWidth="31" pathLength="100"
            strokeDasharray={`${part} ${100 - part}`} strokeDashoffset={offset} transform="rotate(-90 100 100)">
            <title>{d.label}</title>
          </circle>
        );
      })}
      <text x="100" y="102" textAnchor="middle" fontSize="28" fontWeight="800" fill="#241a52" className="font-display">{centre}</text>
      <text x="100" y="122" textAnchor="middle" fontSize="12" fill="#625a86">{caption}</text>
    </svg>
  );
}
