"use client";

import { useEffect, useMemo, useState } from "react";
import { AppHeader, ErrorBanner, ScoreBadge } from "@/components/ui";

type PipelineLead = {
  id: string;
  name: string;
  category: string | null;
  website: string | null;
  opportunityScore: number;
  status: string;
  notes: string | null;
  followUpDate: string | null;
  search: { query: string; location: string | null };
};

const COLUMNS = [
  { key: "new", label: "New" },
  { key: "contacted", label: "Contacted" },
  { key: "replied", label: "Replied" },
  { key: "won", label: "Won" },
  { key: "lost", label: "Lost" },
];

function isOverdue(d: string | null) {
  if (!d) return false;
  return new Date(d) < new Date(new Date().toDateString());
}

export default function Pipeline() {
  const [leads, setLeads] = useState<PipelineLead[] | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = () => {
    setError(null);
    fetch("/api/leads")
      .then((r) => {
        if (!r.ok) throw new Error(`failed to load leads (${r.status})`);
        return r.json();
      })
      .then(setLeads)
      .catch((e) => setError(e instanceof Error ? e.message : "failed to load leads"));
  };

  useEffect(load, []);

  const byStatus = useMemo(() => {
    const m = new Map<string, PipelineLead[]>();
    for (const c of COLUMNS) m.set(c.key, []);
    for (const l of leads ?? []) m.get(l.status)?.push(l);
    return m;
  }, [leads]);

  const overdueCount = (leads ?? []).filter((l) => isOverdue(l.followUpDate) && l.status !== "won" && l.status !== "lost").length;

  async function move(id: string, status: string) {
    setLeads((prev) => prev?.map((l) => (l.id === id ? { ...l, status } : l)) ?? null);
    await fetch(`/api/leads/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
  }

  return (
    <main className="mx-auto max-w-[1500px] px-6 py-8">
      <AppHeader
        active="pipeline"
        right={
          overdueCount > 0 ? (
            <span className="rounded border border-hot/40 bg-hot/10 px-2.5 py-1 text-xs text-hot">
              {overdueCount} follow-up{overdueCount === 1 ? "" : "s"} overdue
            </span>
          ) : undefined
        }
      />

      {error && (
        <div className="mb-4">
          <ErrorBanner message={error} onRetry={load} />
        </div>
      )}

      {!leads ? (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-5">
          {COLUMNS.map((c) => (
            <div key={c.key} className="skeleton h-64 rounded" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-5">
          {COLUMNS.map((col) => (
            <div
              key={col.key}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => dragId && move(dragId, col.key)}
              className="min-h-[200px] rounded border border-ink-700 bg-ink-900 p-2"
            >
              <p className="mb-2 px-1 text-xs font-bold uppercase tracking-wide text-ink-400">
                {col.label} <span className="text-ink-600">({byStatus.get(col.key)?.length ?? 0})</span>
              </p>
              <div className="space-y-2">
                {byStatus.get(col.key)?.map((l) => (
                  <div
                    key={l.id}
                    draggable
                    onDragStart={() => setDragId(l.id)}
                    className="cursor-grab rounded border border-ink-700 bg-ink-850 p-2.5 text-xs active:cursor-grabbing"
                  >
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <span className="truncate font-medium">{l.name}</span>
                      <ScoreBadge score={l.opportunityScore} />
                    </div>
                    <p className="truncate text-ink-500">{l.category ?? l.search.query}</p>
                    {l.followUpDate && (
                      <p className={`mt-1 ${isOverdue(l.followUpDate) ? "text-hot" : "text-ink-500"}`}>
                        follow up {new Date(l.followUpDate).toLocaleDateString()}
                      </p>
                    )}
                  </div>
                ))}
                {byStatus.get(col.key)?.length === 0 && (
                  <p className="px-1 text-xs text-ink-700">empty</p>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
      <p className="mt-4 text-xs text-ink-600">Drag a card between columns to update its status.</p>
    </main>
  );
}
