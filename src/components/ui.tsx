"use client";

import Link from "next/link";
import { temperature } from "@/lib/types";

export type LeadRow = {
  id: string;
  placeId: string;
  name: string;
  category: string | null;
  address: string | null;
  city: string | null;
  phone: string | null;
  website: string | null;
  email: string | null;
  mapsUrl: string | null;
  lat: number | null;
  lng: number | null;
  rating: number | null;
  reviewCount: number | null;
  domainRating: number | null;
  domainAgeYears: number | null;
  hasSSL: boolean | null;
  pageSpeed: number | null;
  mobileFriendly: boolean | null;
  builder: string | null;
  isDIYBuilder: boolean | null;
  hasSocial: boolean | null;
  opportunityScore: number;
  scoreBreakdown: string | null;
  status: string;
  notes: string | null;
  tags: string | null;
  followUpDate: string | null;
  outreachDraft: string | null;
};

export function ScoreBadge({ score, big = false }: { score: number; big?: boolean }) {
  const t = temperature(score);
  const styles = {
    hot: "bg-hot/15 text-hot border-hot/40",
    warm: "bg-warm/15 text-warm border-warm/40",
    cold: "bg-white/5 text-ink-400 border-white/10",
  }[t];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded border font-bold tabular-nums ${styles} ${
        big ? "px-3 py-1.5 text-base" : "px-2 py-0.5 text-xs"
      }`}
    >
      <span className="opacity-70">{t === "hot" ? "🔴" : t === "warm" ? "🟡" : "⚪"}</span>
      {score}
    </span>
  );
}

export function Cell({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <td className={`px-3 py-2 align-middle ${className}`}>{children}</td>;
}

export function Dash() {
  return <span className="text-ink-600">—</span>;
}

const NAV_TABS: { key: "search" | "pipeline" | "dashboard"; label: string; href: string }[] = [
  { key: "search", label: "search", href: "/" },
  { key: "pipeline", label: "pipeline", href: "/pipeline" },
  { key: "dashboard", label: "dashboard", href: "/dashboard" },
];

/** Shared top nav — used by every page. `right` renders page-specific controls (settings button,
 * overdue badge, ...) in the header's right slot. */
export function AppHeader({
  active,
  right,
}: {
  active: "search" | "pipeline" | "dashboard";
  right?: React.ReactNode;
}) {
  return (
    <header className="mb-6 flex items-baseline justify-between">
      <div className="flex items-baseline gap-5">
        <Link href="/" className="text-sm font-bold tracking-[0.3em] text-amber-accent">
          LEADMAP
        </Link>
        <nav className="flex gap-4 text-xs text-ink-400">
          {NAV_TABS.map((t) =>
            t.key === active ? (
              <span key={t.key} className="text-amber-accent">
                {t.label}
              </span>
            ) : (
              <Link key={t.key} href={t.href} className="hover:text-ink-100">
                {t.label}
              </Link>
            ),
          )}
        </nav>
      </div>
      {right}
    </header>
  );
}

export function SectionLabel({ children }: { children: React.ReactNode }) {
  return <h2 className="mb-2 text-xs uppercase tracking-wide text-ink-400">{children}</h2>;
}

export function Footnote({ children }: { children: React.ReactNode }) {
  return <p className="mt-1 text-[10px] text-ink-600">{children}</p>;
}

export function SkeletonRows({ count, className = "h-16" }: { count: number; className?: string }) {
  return (
    <div className="space-y-3">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className={`skeleton rounded ${className}`} />
      ))}
    </div>
  );
}

export function Stat({ label, value, accent }: { label: string; value: string | number; accent?: boolean }) {
  return (
    <div className="rounded border border-ink-700 bg-ink-900 p-4">
      <p className="text-xs uppercase tracking-wide text-ink-400">{label}</p>
      <p className={`mt-1 text-3xl font-bold tabular-nums ${accent ? "text-amber-accent" : ""}`}>{value}</p>
    </div>
  );
}

export function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded border border-ink-700 bg-ink-900 p-4">
      <p className="mb-3 text-xs uppercase tracking-wide text-ink-400">{title}</p>
      {children}
    </div>
  );
}

/** Shown in place of a page section when its fetch fails, instead of leaving it silently blank. */
export function ErrorBanner({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="flex items-center justify-between rounded border border-hot/40 bg-hot/10 px-3 py-2 text-xs text-hot">
      <span>{message}</span>
      {onRetry && (
        <button onClick={onRetry} className="ml-3 underline hover:no-underline">
          retry
        </button>
      )}
    </div>
  );
}
