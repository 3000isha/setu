
"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { auth, User } from "@/lib/api";

const links = [
  { href: "/", label: "Overview" },
  { href: "/review", label: "Review matches" },
  { href: "/new-donors", label: "New Donors" },
  { href: "/donors", label: "Donors" },
  { href: "/import", label: "Import files" },
  { href: "/ai", label: "AI drafts" },
  { href: "/reports", label: "Reports" },
  { href: "/communications", label: "NGO Communication" },
];

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const path = usePathname();
  const [user, setUser] = useState<User | null>(null);

  useEffect(() => {
    const u = auth.user();
    if (!auth.token() || !u) router.replace("/login");
    else setUser(u);
  }, [router]);

  if (!user) return null;

  const nav =
    user.role === "admin"
      ? [...links, { href: "/admin", label: "Admin" }]
      : links;

  const active = (h: string) =>
    h === "/" ? path === "/" : path.startsWith(h);

  return (
    <div className="min-h-screen md:flex">
      <aside className="bg-ink text-white md:sticky md:top-0 md:h-screen md:w-56 md:shrink-0">
        <div className="flex items-center justify-between px-5 py-4 md:block">
          <p className="font-display text-xl font-bold">DaanSetu</p>
          <p className="hidden text-sm text-white/60 md:mt-1 md:block">
            Donor operations
          </p>
        </div>

        <nav
          className="flex gap-1 overflow-x-auto px-3 pb-3 md:block md:space-y-1 md:pb-0"
          aria-label="Main"
        >
          {nav.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              aria-current={active(l.href) ? "page" : undefined}
              className={`block whitespace-nowrap rounded px-3 py-2 text-sm font-medium ${
                active(l.href)
                  ? "bg-white text-ink"
                  : "text-white/80 hover:bg-white/10"
              }`}
            >
              {l.label}
            </Link>
          ))}
        </nav>

        <div className="hidden px-5 py-4 text-sm md:absolute md:bottom-0 md:block md:w-56">
          <p className="font-semibold">{user.full_name}</p>
          <p className="text-white/60">
            {user.role === "admin" ? "Admin" : "Staff"}
          </p>
          <button
            className="mt-2 text-white/80 underline"
            onClick={() => {
              auth.clear();
              router.replace("/login");
            }}
          >
            Sign out
          </button>
        </div>
      </aside>

      <main className="min-w-0 flex-1 px-5 py-8 md:px-10">
        <div className="mx-auto max-w-5xl">{children}</div>
      </main>
    </div>
  );
}

