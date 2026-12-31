
"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { auth, User } from "@/lib/api";
import { Logo } from "@/components/ui";

const links = [
  { href: "/", label: "Overview" },
  { href: "/review", label: "Review Matches" },
  { href: "/new-donors", label: "New Donors" },
  { href: "/donors", label: "Donors" },
  { href: "/import", label: "Import Files" },
  { href: "/ai", label: "AI Drafts" },
  { href: "/reports", label: "Reports" },
  { href: "/communications", label: "Communications" },
];

export default function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();
  const path = usePathname();
  const [user, setUser] = useState<User | null>(null);

  useEffect(() => {
    const currentUser = auth.user();

    if (!auth.token() || !currentUser) {
      router.replace("/login");
    } else {
      setUser(currentUser);
    }
  }, [router]);

  if (!user) return null;

  const nav =
    user.role === "admin"
      ? [...links, { href: "/admin", label: "Admin" }]
      : links;

  const active = (href: string) =>
    href === "/" ? path === "/" : path.startsWith(href);

  return (
    <div className="min-h-screen bg-[#f8f7fc]">
      <header className="sticky top-0 z-50 border-b border-[#e9e5f3] bg-white/95 backdrop-blur">
        
        {/* Top row: Logo and profile */}
        <div className="mx-auto flex max-w-[1600px] items-center justify-between gap-4 px-6 py-4">
          <Link href="/" className="flex shrink-0 items-center gap-2">
            <Logo className="h-10 w-10" />
            <span className="font-display text-2xl font-extrabold text-[#241a52]">
              DaanSetu
            </span>
          </Link>

          <div className="flex shrink-0 items-center gap-3">
            <div className="hidden text-right sm:block">
              <p className="text-sm font-bold text-[#241a52]">
                {user.full_name}
              </p>
              <p className="text-xs text-[#89849b]">
                {user.role === "admin" ? "Administrator" : "Staff"}
              </p>
            </div>

            <button
              onClick={() => {
                auth.clear();
                router.replace("/login");
              }}
              className="rounded-full border border-[#e8e2f1] px-4 py-2 text-sm font-semibold text-[#241a52] transition hover:border-[#c3195d] hover:text-[#c3195d]"
            >
              Sign out
            </button>
          </div>
        </div>

        {/* Second row: Navigation */}
        <nav
          aria-label="Main navigation"
          className="mx-auto flex max-w-[1600px] items-center justify-center gap-2 overflow-x-auto border-t border-[#f0edf6] px-6 py-3"
        >
          {nav.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              aria-current={active(link.href) ? "page" : undefined}
              className={`shrink-0 whitespace-nowrap rounded-full px-4 py-2 text-sm font-semibold transition ${
                active(link.href)
                  ? "bg-[#f9e3ed] text-[#c3195d]"
                  : "text-[#625d79] hover:bg-[#f3f0fa] hover:text-[#241a52]"
              }`}
            >
              {link.label}
            </Link>
          ))}
        </nav>
      </header>

      {/* Page content */}
      <main className="mx-auto w-full max-w-[1500px] px-6 py-8 md:px-10">
        {children}
      </main>
    </div>
  );
}
