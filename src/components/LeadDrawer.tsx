"use client";

import { useEffect, useState } from "react";
import { ScoreBadge, Dash, Footnote, SkeletonRows, type LeadRow } from "./ui";

const STATUSES = ["new", "contacted", "replied", "won", "lost"];

type Activity = {
  id: string;
  type: string;
  body: string | null;
  meta: string | null;
  createdAt: string;
};

function activityLine(a: Activity): string {
  if (a.type === "status_change") {
    try {
      const { from, to } = JSON.parse(a.meta ?? "{}");
      return `status changed: ${from} → ${to}`;
    } catch {
      return "status changed";
    }
  }
  return a.body ?? "";
}

function Field({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-4 border-b border-ink-800 py-2 text-sm">
      <span className="text-ink-400">{label}</span>
      <span className="text-right break-all">{value ?? <Dash />}</span>
    </div>
  );
}

export default function LeadDrawer({
  lead,
  onClose,
  onUpdate,
}: {
  lead: LeadRow;
  onClose: () => void;
  onUpdate: (l: LeadRow) => void;
}) {
  const [saving, setSaving] = useState(false);
  const [drafting, setDrafting] = useState(false);
  const [draftSource, setDraftSource] = useState<"ai" | "template" | null>(null);
  const [activities, setActivities] = useState<Activity[] | null>(null);
  const [newNote, setNewNote] = useState("");
  const [addingNote, setAddingNote] = useState(false);

  useEffect(() => {
    setActivities(null);
    fetch(`/api/leads/${lead.id}/activity`)
      .then((r) => r.json())
      .then(setActivities)
      .catch(() => setActivities([]));
  }, [lead.id]);

  async function addNote() {
    if (!newNote.trim()) return;
    setAddingNote(true);
    const res = await fetch(`/api/leads/${lead.id}/activity`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ body: newNote.trim() }),
    });
    if (res.ok) {
      const created = await res.json();
      setActivities((prev) => [created, ...(prev ?? [])]);
      setNewNote("");
    }
    setAddingNote(false);
  }

  const breakdown: { label: string; points: number }[] = (() => {
    try {
      return JSON.parse(lead.scoreBreakdown ?? "[]");
    } catch {
      return [];
    }
  })();

  async function draftOutreach() {
    setDrafting(true);
    setDraftSource(null);
    try {
      const res = await fetch(`/api/leads/${lead.id}/outreach`, { method: "POST" });
      const json = await res.json();
      if (res.ok) {
        onUpdate(json.lead);
        setDraftSource(json.source);
      }
    } finally {
      setDrafting(false);
    }
  }

  async function patch(body: Record<string, unknown>) {
    setSaving(true);
    const res = await fetch(`/api/leads/${lead.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (res.ok) {
      onUpdate(await res.json());
      // Status changes get logged server-side — refresh so the timeline reflects it immediately.
      if ("status" in body) {
        fetch(`/api/leads/${lead.id}/activity`)
          .then((r) => r.json())
          .then(setActivities)
          .catch(() => {});
      }
    }
    setSaving(false);
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="flex-1 bg-black/60" onClick={onClose} />
      <aside className="w-full max-w-md overflow-y-auto border-l border-ink-700 bg-ink-900 p-5">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold">{lead.name}</h2>
            <p className="text-xs text-ink-400">{lead.category ?? "Uncategorized"}</p>
          </div>
          <button onClick={onClose} className="text-ink-400 hover:text-ink-100">
            ✕
          </button>
        </div>

        <div className="mb-5 flex items-center gap-3">
          <ScoreBadge score={lead.opportunityScore} big />
          <span className="text-xs text-ink-400">Opportunity Score</span>
        </div>

        {breakdown.length > 0 && (
          <div className="mb-5 rounded border border-ink-700 bg-ink-850 p-3">
            <p className="mb-2 text-xs uppercase tracking-wide text-ink-400">Why this score</p>
            {breakdown.map((b, i) => (
              <div key={i} className="flex justify-between py-1 text-sm">
                <span>{b.label}</span>
                <span className="font-bold text-amber-accent">+{b.points}</span>
              </div>
            ))}
          </div>
        )}

        <Field label="Rating" value={lead.rating ? `${lead.rating}★ (${lead.reviewCount ?? 0})` : null} />
        <Field
          label="Website"
          value={
            lead.website ? (
              <a className="text-amber-accent underline" href={lead.website} target="_blank" rel="noreferrer">
                {lead.website}
              </a>
            ) : (
              <span className="text-[#ff6b6b]">none</span>
            )
          }
        />
        <Field label="Domain Rating" value={lead.domainRating ?? null} />
        <Field label="Domain Age" value={lead.domainAgeYears != null ? `${lead.domainAgeYears}y` : null} />
        <Field label="SSL" value={lead.hasSSL == null ? null : lead.hasSSL ? "yes" : "no"} />
        <Field label="PageSpeed" value={lead.pageSpeed ?? null} />
        <Field label="Builder" value={lead.builder ?? null} />
        <Field label="Social found" value={lead.hasSocial == null ? null : lead.hasSocial ? "yes" : "no"} />
        <Field label="Email" value={lead.email ?? null} />
        <Field label="Phone" value={lead.phone ?? null} />
        <Field label="Address" value={lead.address ?? null} />
        <Field
          label="Maps"
          value={
            lead.mapsUrl ? (
              <a className="text-amber-accent underline" href={lead.mapsUrl} target="_blank" rel="noreferrer">
                open
              </a>
            ) : null
          }
        />

        <p className="mt-5 mb-2 text-xs uppercase tracking-wide text-ink-400">Pipeline</p>
        <div className="flex flex-wrap gap-1.5">
          {STATUSES.map((s) => (
            <button
              key={s}
              onClick={() => patch({ status: s })}
              className={`rounded border px-2.5 py-1 text-xs ${
                lead.status === s
                  ? "border-amber-accent bg-amber-accent/15 text-amber-accent"
                  : "border-ink-700 text-ink-400 hover:text-ink-100"
              }`}
            >
              {s}
            </button>
          ))}
        </div>

        <p className="mt-5 mb-2 text-xs uppercase tracking-wide text-ink-400">Follow-up date</p>
        <input
          type="date"
          value={lead.followUpDate ? lead.followUpDate.slice(0, 10) : ""}
          onChange={(e) => patch({ followUpDate: e.target.value || null })}
          className="w-full rounded border border-ink-700 bg-ink-850 px-2 py-1.5 text-sm outline-none focus:border-amber-accent"
        />

        <div className="mt-5 mb-2 flex items-center justify-between">
          <p className="text-xs uppercase tracking-wide text-ink-400">Outreach draft</p>
          <button
            onClick={draftOutreach}
            disabled={drafting}
            className="rounded border border-amber-accent/50 px-2.5 py-1 text-xs text-amber-accent hover:bg-amber-accent/10 disabled:opacity-40"
          >
            {drafting ? "drafting…" : lead.outreachDraft ? "regenerate" : "generate"}
          </button>
        </div>
        {lead.outreachDraft ? (
          <div className="rounded border border-ink-700 bg-ink-850 p-3">
            <p className="whitespace-pre-wrap text-sm text-ink-100">{lead.outreachDraft}</p>
            <div className="mt-2 flex items-center justify-between text-[10px] text-ink-500">
              <span>{draftSource === "ai" ? "AI-drafted" : draftSource === "template" ? "template (no ANTHROPIC_API_KEY)" : ""}</span>
              <button
                onClick={() => navigator.clipboard.writeText(lead.outreachDraft ?? "")}
                className="text-ink-400 hover:text-amber-accent"
              >
                copy
              </button>
            </div>
          </div>
        ) : (
          <p className="text-xs text-ink-600">No draft yet — uses this lead&apos;s specific weak points.</p>
        )}

        <p className="mt-5 mb-2 text-xs uppercase tracking-wide text-ink-400">Activity</p>
        <div className="flex gap-2">
          <input
            value={newNote}
            onChange={(e) => setNewNote(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && addNote()}
            placeholder="add a note…"
            className="flex-1 rounded border border-ink-700 bg-ink-850 px-2 py-1.5 text-sm outline-none focus:border-amber-accent"
          />
          <button
            onClick={addNote}
            disabled={addingNote || !newNote.trim()}
            className="rounded border border-ink-700 px-3 py-1.5 text-xs text-ink-300 hover:border-amber-accent hover:text-amber-accent disabled:opacity-40"
          >
            add
          </button>
        </div>

        <div className="mt-3 space-y-2">
          {activities === null ? (
            <SkeletonRows count={2} className="h-10" />
          ) : activities.length === 0 ? (
            <p className="text-xs text-ink-600">No activity yet.</p>
          ) : (
            activities.map((a) => (
              <div key={a.id} className="rounded border border-ink-800 bg-ink-850 px-3 py-2 text-sm">
                <p className="whitespace-pre-wrap">{activityLine(a)}</p>
                <p className="mt-1 text-[10px] text-ink-600">
                  {new Date(a.createdAt).toLocaleString()}
                </p>
              </div>
            ))
          )}
        </div>
        {saving && <p className="mt-1 text-xs text-ink-400">saving…</p>}

        <div className="mt-6">
          <Footnote>Domain Rating by Ahrefs</Footnote>
        </div>
      </aside>
    </div>
  );
}
