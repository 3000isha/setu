/** Original illustrations for DaanSetu. Everything is inline SVG, so no image files or libraries are needed. */

const INK = "#241a52";
const SKIN = ["#f6c29a", "#d99a6c", "#b5754a", "#8d5636"];
const CLOTH = ["#c3195d", "#08716c", "#ffb21a", "#6a4fd8", "#ef6a3a", "#2b7fd4"];
const BACK = ["#ffedbf", "#d5f4ee", "#ffe4ef", "#cde8ff", "#e7defd"];

const hash = (s: string) => Array.from(s).reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7);

/** A head centred on 0,0 with radius about 14. The seed picks skin, hair and glasses. */
function Head({ seed }: { seed: number }) {
  const skin = SKIN[seed % SKIN.length];
  const style = (seed >>> 3) % 5;
  const hair = style === 4 ? "#b9b4cc" : INK;
  return (
    <g stroke={INK} strokeWidth="2" strokeLinecap="round">
      {style === 1 && <path d="M-15 0C-17-22 17-22 15 0L17 16H-17Z" fill={hair} />}
      {style === 2 && <circle cx="0" cy="-16" r="7" fill={hair} />}
      <circle r="14" fill={skin} />
      {style === 0 && <path d="M-14-3C-13-20 14-20 14-3C5-5-2-12-4-10C-7-6-11-4-14-3Z" fill={hair} />}
      {(style === 1 || style === 2) && <path d="M-14-2C-13-19 13-19 14-2C6-8-6-8-14-2Z" fill={hair} />}
      {style === 3 && <path d="M-15-4C-18-22 18-22 15-4C10-12-10-12-15-4Z" fill={CLOTH[(seed >>> 6) % CLOTH.length]} />}
      {style === 4 && <path d="M-14 0C-16-14-8-16-7-9M14 0C16-14 8-16 7-9" fill="none" stroke={hair} strokeWidth="5" />}
      <g className="blink" fill={INK} stroke="none"><circle cx="-5" cy="0" r="1.9" /><circle cx="5" cy="0" r="1.9" /></g>
      <path d="M-5 6Q0 11 5 6" fill="none" />
      <circle cx="-9" cy="5" r="2.2" fill="#ff7a8a" opacity=".55" stroke="none" />
      <circle cx="9" cy="5" r="2.2" fill="#ff7a8a" opacity=".55" stroke="none" />
      {(seed >>> 5) % 3 === 0 && <path d="M-10 0a5 5 0 1 0 10 0a5 5 0 1 0-10 0M0 0a5 5 0 1 0 10 0a5 5 0 1 0-10 0" fill="none" strokeWidth="1.4" />}
    </g>
  );
}

/** A small caricature portrait, always the same for the same name. */
export function Avatar({ name, className = "h-12 w-12" }: { name: string; className?: string }) {
  const s = hash(name || "?");
  return (
    <svg viewBox="-24 -26 48 48" className={`shrink-0 ${className}`} aria-hidden="true">
      <circle cy="-2" r="23" fill={BACK[(s >>> 2) % BACK.length]} stroke={INK} strokeWidth="2" />
      <path d="M-15 19C-13 8 13 8 15 19Q0 25-15 19Z" fill={CLOTH[(s >>> 4) % CLOTH.length]} stroke={INK} strokeWidth="2" />
      <g transform="translate(0 -2) scale(.95)"><Head seed={s} /></g>
    </svg>
  );
}

export type Holding = "coin" | "gift" | "mail" | "lens" | "chart" | "heart" | "none";

function Item({ kind }: { kind: Holding }) {
  const p = { stroke: INK, strokeWidth: 2, strokeLinejoin: "round" as const, strokeLinecap: "round" as const };
  if (kind === "coin") return <g {...p}><circle r="11" fill="#ffb21a" /><path d="M-4-5h8M-4-1h8M-4-5c8 0 8 8 0 8l5 4" fill="none" /></g>;
  if (kind === "gift") return <g {...p}><rect x="-11" y="-7" width="22" height="17" fill="#c3195d" /><path d="M0-7v17M-11 0h22" stroke="#ffedbf" /><path d="M0-7c-12-9-12 3 0 0c12-9 12 3 0 0" fill="#ffb21a" /></g>;
  if (kind === "mail") return <g {...p}><rect x="-13" y="-9" width="26" height="18" fill="#fff" /><path d="M-13-9L0 2L13-9" fill="none" /></g>;
  if (kind === "lens") return <g {...p}><path d="M6 6l9 10" strokeWidth="5" /><circle r="10" fill="#cde8ff" /></g>;
  if (kind === "chart") return <g {...p}><rect x="-13" y="-13" width="26" height="24" rx="3" fill="#fff" /><path d="M-6 6V0M0 6V-7M6 6V-3" strokeWidth="4" stroke="#08716c" /></g>;
  if (kind === "heart") return <path {...p} d="M0 10C-18-2-8-18 0-7C8-18 18-2 0 10Z" fill="#c3195d" />;
  return null;
}

/** A full figure, 70 wide by 112 tall, feet at the bottom. */
export function Figure({ seed, holding = "none", walking = false, waving = false }: { seed: number; holding?: Holding; walking?: boolean; waving?: boolean }) {
  const cloth = CLOTH[seed % CLOTH.length];
  const skin = SKIN[seed % SKIN.length];
  const limb = (d: string, color: string, w: number) => (<><path d={d} stroke={INK} strokeWidth={w + 3} fill="none" strokeLinecap="round" /><path d={d} stroke={color} strokeWidth={w} fill="none" strokeLinecap="round" /></>);
  return (
    <g className={walking ? "walking" : undefined}>
      <g className="swing-a">{limb("M30 80V106", "#3d3270", 6)}</g>
      <g className="swing-b">{limb("M40 80V106", "#3d3270", 6)}</g>
      <g className={waving ? "wave" : undefined}>{limb(waving ? "M24 52L8 34" : "M24 52L13 72", skin, 5)}</g>
      <path d="M22 50Q35 40 48 50L54 86Q35 93 16 86Z" fill={cloth} stroke={INK} strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M35 47V66" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeDasharray="1 5" />
      <g transform="translate(35 28)"><Head seed={seed} /></g>
      {limb("M46 53L57 66", skin, 5)}
      {holding !== "none" && <g transform="translate(58 66)"><Item kind={holding} /></g>}
    </g>
  );
}

export function Person({ seed, holding, waving, className = "h-28" }: { seed: number; holding?: Holding; waving?: boolean; className?: string }) {
  return (
    <svg viewBox="-4 4 80 110" className={className} aria-hidden="true">
      <Figure seed={seed} holding={holding} waving={waving} />
    </svg>
  );
}

function Cloud({ x, y, s = 1, delay = 0 }: { x: number; y: number; s?: number; delay?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <path className="drift" style={{ animationDelay: `${delay}s` }} d="M0 30C-4 10 22 6 28 16C34-6 70-4 72 18C92 10 108 30 92 36H12Q2 36 0 30Z" fill="#fff" stroke={INK} strokeWidth="2.5" />
    </g>
  );
}

/** The signature picture: givers crossing a bridge (setu) over a river. */
export function BridgeScene({ className = "" }: { className?: string }) {
  const walkers: [number, number, Holding][] = [[90, 1, "coin"], [330, 8, "gift"], [560, 27, "heart"], [800, 44, "mail"], [1040, 13, "coin"]];
  return (
    <svg viewBox="0 0 1200 300" preserveAspectRatio="xMidYMax slice" className={className} aria-hidden="true">
      <rect width="1200" height="300" fill="#cde8ff" />
      <g transform="translate(1040 70)">
        <g className="spin-slow"><circle r="52" fill="none" stroke="#ffb21a" strokeWidth="12" strokeDasharray="4 16.3" /></g>
        <circle r="34" fill="#ffb21a" stroke={INK} strokeWidth="2.5" />
      </g>
      <Cloud x={90} y={30} />
      <Cloud x={520} y={18} s={0.7} delay={-5} />
      <Cloud x={790} y={55} s={0.85} delay={-9} />
      <path d="M0 230Q180 120 380 220T760 210T1200 190V300H0Z" fill="#b7a6f5" stroke={INK} strokeWidth="2.5" />
      <rect y="255" width="1200" height="45" fill="#2b7fd4" />
      <g className="river" stroke="#cde8ff" strokeWidth="3" fill="none" strokeLinecap="round">
        {[270, 288].map((y, i) => <path key={y} d={`M${i * 30} ${y}${"q10 -7 20 0t20 0m40 0".repeat(17)}`} />)}
      </g>
      <path d="M-10 262C150 196 300 196 400 262C550 196 700 196 800 262C950 196 1100 196 1210 262V234H-10Z" fill="#ef6a3a" stroke={INK} strokeWidth="3" />
      {walkers.map(([x, seed, holding]) => (
        <g key={x} className="walker" style={{ "--x": `${x}px`, animationDelay: `${-((x + 80) / 1360) * 34}s` } as React.CSSProperties}>
          <g transform="translate(0 126)"><Figure seed={seed} holding={holding} walking /></g>
        </g>
      ))}
      <path d="M0 232H1200" stroke={INK} strokeWidth="9" />
      <path d="M0 214H1200" stroke={INK} strokeWidth="3" />
      {Array.from({ length: 25 }, (_, i) => <path key={i} d={`M${i * 50 + 10} 214V232`} stroke={INK} strokeWidth="3" />)}
    </svg>
  );
}
