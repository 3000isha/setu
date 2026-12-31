type Tone = "agree" | "differ" | "partial" | "none";

const tones: Record<Tone, string> = {
  agree: "bg-teal-wash text-teal",
  differ: "bg-signal-wash text-signal",
  partial: "bg-amber-wash text-amber",
  none: "bg-paper text-mute",
};
const marks: Record<Tone, string> = { agree: "Agrees", differ: "Differs", partial: "Close", none: "Missing" };

export function Chip({ label, tone, detail }: { label: string; tone: Tone; detail?: string }) {
  return (
    <li className={`flex items-baseline justify-between gap-3 rounded-full px-3.5 py-1 text-sm ${tones[tone]}`}>
      <span className="font-semibold">{label}</span>
      <span>{detail ?? marks[tone]}</span>
    </li>
  );
}

type F = Partial<Record<"name" | "email" | "phone" | "amount", number>>;

export function EvidenceList({ f, paid }: { f: F; paid: { email: string; phone: string } }) {
  const name = f.name ?? 0;
  return (
    <ul className="space-y-1.5" aria-label="Evidence">
      <Chip label="Name" tone={name >= 0.85 ? "agree" : name >= 0.6 ? "partial" : "differ"} detail={`${Math.round(name * 100)}% alike`} />
      <Chip label="Email" tone={f.email === undefined ? "none" : f.email >= 0.95 ? "agree" : f.email >= 0.5 ? "partial" : "differ"}
        detail={f.email === undefined ? (paid.email ? "Donor has none" : "Not on payment") : undefined} />
      <Chip label="Phone" tone={f.phone === undefined ? "none" : f.phone >= 0.95 ? "agree" : "differ"}
        detail={f.phone === undefined ? (paid.phone ? "Donor has none" : "Not on payment") : undefined} />
      <Chip label="Amount" tone={f.amount === undefined ? "none" : f.amount >= 1 ? "agree" : f.amount >= 0.7 ? "partial" : "differ"}
        detail={f.amount === undefined ? "No gift history" : f.amount >= 1 ? "Usual gift" : f.amount >= 0.7 ? "Near usual" : "Unusual"} />
    </ul>
  );
}
