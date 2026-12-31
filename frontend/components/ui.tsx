
import { Figure, Holding } from "@/components/art";

const tones = {
  rani: "bg-bridge-wash",
  sun: "bg-amber-wash",
  mint: "bg-teal-wash",
  sky: "bg-sky",
  lilac: "bg-lilac",
};

export function PageHeader({
  title,
  children,
  action,
  tone = "lilac",
  seeds = [1, 8],
  holding = "heart",
}: {
  title: React.ReactNode;
  children?: React.ReactNode;
  action?: React.ReactNode;
  tone?: keyof typeof tones;
  seeds?: [number, number];
  holding?: Holding;
}) {
  return (
    <header className={`rise relative overflow-hidden rounded-[2rem] border-2 border-ink shadow-pop ${tones[tone]}`}>
      <div className="relative z-10 px-6 py-8 md:w-2/3 md:px-10 md:py-10">
        <h1 className="text-4xl font-extrabold leading-none md:text-5xl">
          {title}
        </h1>

        {children && (
          <p className="mt-3 max-w-xl text-base text-ink/80">
            {children}
          </p>
        )}

        {action && <div className="mt-5">{action}</div>}
      </div>

      <svg
        viewBox="0 0 260 170"
        className="pointer-events-none absolute bottom-0 right-4 hidden h-[92%] max-h-44 md:block"
        aria-hidden="true"
      >
        <circle cx="140" cy="100" r="68" fill="#fff" opacity=".7" />

        <g className="bob">
          <path
            transform="translate(222 34)"
            d="M0 8C-14-2-6-14 0-5C6-14 14-2 0 8Z"
            fill="#c3195d"
            stroke="#241a52"
            strokeWidth="2"
          />
        </g>

        <g className="bob" style={{ animationDelay: "-1.4s" }}>
          <circle
            cx="56"
            cy="40"
            r="9"
            fill="#ffb21a"
            stroke="#241a52"
            strokeWidth="2"
          />
        </g>

        <g transform="translate(62 56)">
          <Figure seed={seeds[0]} holding={holding} />
        </g>

        <g transform="translate(150 56)">
          <Figure seed={seeds[1]} waving />
        </g>

        <path
          d="M20 164H250"
          stroke="#241a52"
          strokeWidth="3"
          strokeLinecap="round"
        />
      </svg>
    </header>
  );
}

export function Logo({
  className = "h-10 w-10",
}: {
  className?: string;
}) {
  return (
    <svg viewBox="0 0 36 36" className={className} aria-hidden="true">
      <rect
        x="1"
        y="1"
        width="34"
        height="34"
        rx="11"
        fill="#ffb21a"
        stroke="#241a52"
        strokeWidth="2"
      />

      <path
        d="M7 27c0-7 5-12 11-12s11 5 11 12M5 27h26M13 27v-9M23 27v-9"
        fill="none"
        stroke="#241a52"
        strokeWidth="2.4"
        strokeLinecap="round"
      />

      <circle
        cx="18"
        cy="9"
        r="3.5"
        fill="#c3195d"
        stroke="#241a52"
        strokeWidth="1.5"
      />
    </svg>
  );
}

const paths = {
  overview: "M3 11l9-7 9 7M5 10v10h14V10M10 20v-6h4v6",
  review: "M3 17c0-6 4-9 9-9s9 3 9 9M2 17h20M8 17V9.5M16 17V9.5",
  newDonor: "M15 19a6 6 0 0 0-12 0M9 10a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM19 8v6M16 11h6",
  donors: "M16 19a6 6 0 0 0-12 0M10 10a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM21 19a5 5 0 0 0-4-4.9M15.5 3.3a3.5 3.5 0 0 1 0 6.4",
  import: "M12 15V4M8 8l4-4 4 4M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4",
  draft: "M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4",
  report: "M5 20V10M12 20V4M19 20v-7",
  mail: "M3 6h18v12H3zM3 7l9 7 9-7",
  admin: "M12 3l8 3v5c0 5-3.5 8.5-8 10-4.5-1.5-8-5-8-10V6z",
};

export type IconName = keyof typeof paths;

export function Icon({
  name,
  className = "h-[18px] w-[18px]",
}: {
  name: IconName;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={`shrink-0 ${className}`}
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[name]} />
    </svg>
  );
}
