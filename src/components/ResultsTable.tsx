"use client";

import { useMemo, useState } from "react";
import { ScoreBadge, Cell, Dash, Footnote, type LeadRow } from "./ui";
import LeadDrawer from "./LeadDrawer";

type SortKey = "opportunityScore" | "name" | "rating" | "reviewCount" | "domainRating";

const HEADERS: { key: SortKey | null; label: string; className?: string }[] = [
  { key: null, label: "" },
  { key: "opportunityScore", label: "Score" },
  { key: "name", label: "Business" },
  { key: null, label: "Category" },
  { key: "rating", label: "Rating" },
  { key: "reviewCount", label: "Reviews" },
  { key: "domainRating", label: "DR" },
  { key: null, label: "Site" },
  { key: null, label: "City" },
  { key: null, label: "Status" },
];

export default function ResultsTable({
  leads,
  onUpdate,
  onRemove,
  searchId,
}: {
  leads: LeadRow[];
  onUpdate: (l: LeadRow) => void;
  onRemove: (ids: string[]) => void;
  searchId?: string;
}) {
  const [sort, setSort] = useState<SortKey>("opportunityScore");
  const [asc, setAsc] = useState(false);
  const [minScore, setMinScore] = useState(0);
  const [noSiteOnly, setNoSiteOnly] = useState(false);
  const [maxDR, setMaxDR] = useState("");
  const [category, setCategory] = useState("");
  const [text, setText] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState<LeadRow | null>(null);
  const [tagInput, setTagInput] = useState("");

  const categories = useMemo(
    () => Array.from(new Set(leads.map((l) => l.category).filter(Boolean))).sort() as string[],
    [leads],
  );

  const rows = useMemo(() => {
    const drCap = maxDR === "" ? null : Number(maxDR);
    const q = text.trim().toLowerCase();
    const filtered = leads.filter((l) => {
      if (l.opportunityScore < minScore) return false;
      if (noSiteOnly && l.website) return false;
      if (drCap != null && !(l.domainRating != null && l.domainRating <= drCap)) return false;
      if (category && l.category !== category) return false;
      if (q && !`${l.name} ${l.address ?? ""} ${l.website ?? ""}`.toLowerCase().includes(q))
        return false;
      return true;
    });
    return filtered.sort((a, b) => {
      const av = a[sort] ?? (typeof a[sort] === "string" ? "" : -1);
      const bv = b[sort] ?? (typeof b[sort] === "string" ? "" : -1);
      const cmp = typeof av === "string" ? av.localeCompare(bv as string) : Number(av) - Number(bv);
      return asc ? cmp : -cmp;
    });
  }, [leads, sort, asc, minScore, noSiteOnly, maxDR, category, text]);

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  }

  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkMsg, setBulkMsg] = useState<string | null>(null);

  async function bulkAction(action: "status" | "tag" | "blacklist" | "markClient", value?: string) {
    if (!selected.size) return;
    setBulkBusy(true);
    setBulkMsg(null);
    try {
      const res = await fetch("/api/leads/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: [...selected], action, value }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "failed");
      if (action === "blacklist") {
        setBulkMsg(`${json.blacklisted} domain(s) blacklisted — won't be re-suggested`);
      } else if (action === "markClient") {
        setBulkMsg(`${json.marked} domain(s) marked as existing clients — removed from results`);
        onRemove([...selected]);
        setSelected(new Set());
      } else {
        for (const l of leads) {
          if (!selected.has(l.id)) continue;
          if (action === "status") onUpdate({ ...l, status: value! });
          if (action === "tag") {
            const current = (l.tags ?? "").split(",").filter(Boolean);
            const next = Array.from(new Set([...current, value!])).join(",");
            onUpdate({ ...l, tags: next });
          }
        }
        setBulkMsg(`updated ${json.count} lead(s)`);
      }
    } catch (e) {
      setBulkMsg(e instanceof Error ? e.message : "failed");
    } finally {
      setBulkBusy(false);
    }
  }

  async function pushWebhook() {
    if (!selected.size) return;
    setBulkBusy(true);
    setBulkMsg(null);
    const res = await fetch("/api/webhook", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids: [...selected] }),
    });
    const json = await res.json();
    setBulkMsg(res.ok ? `pushed ${json.count} lead(s) to webhook` : json.error);
    setBulkBusy(false);
  }

  async function exportCsv() {
    const res = await fetch("/api/export", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(
        selected.size ? { ids: [...selected] } : { ids: rows.map((r) => r.id), searchId },
      ),
    });
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `leadmap-${Date.now()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const hot = rows.filter((r) => r.opportunityScore >= 70).length;

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2 text-xs">
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="filter…"
          className="w-40 rounded border border-ink-700 bg-ink-850 px-2 py-1.5 outline-none focus:border-amber-accent"
        />
        <label className="flex items-center gap-2 rounded border border-ink-700 bg-ink-850 px-2 py-1.5">
          <span className="text-ink-400">min score</span>
          <input
            type="range"
            min={0}
            max={100}
            value={minScore}
            onChange={(e) => setMinScore(Number(e.target.value))}
            className="w-24 accent-amber-accent"
          />
          <span className="w-6 tabular-nums text-amber-accent">{minScore}</span>
        </label>
        <input
          value={maxDR}
          onChange={(e) => setMaxDR(e.target.value)}
          placeholder="max DR"
          className="w-24 rounded border border-ink-700 bg-ink-850 px-2 py-1.5 outline-none focus:border-amber-accent"
        />
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className="rounded border border-ink-700 bg-ink-850 px-2 py-1.5 outline-none focus:border-amber-accent"
        >
          <option value="">all categories</option>
          {categories.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <button
          onClick={() => setNoSiteOnly((v) => !v)}
          className={`rounded border px-2.5 py-1.5 ${
            noSiteOnly
              ? "border-amber-accent bg-amber-accent/15 text-amber-accent"
              : "border-ink-700 text-ink-400"
          }`}
        >
          no website only
        </button>

        <div className="ml-auto flex items-center gap-3">
          <span className="text-ink-400">
            {rows.length} shown · <span className="text-hot">{hot} hot</span>
            {selected.size > 0 && ` · ${selected.size} selected`}
          </span>
          <button
            onClick={exportCsv}
            className="rounded border border-amber-accent bg-amber-accent/10 px-3 py-1.5 font-bold text-amber-accent hover:bg-amber-accent/20"
          >
            Export CSV
          </button>
        </div>
      </div>

      {selected.size > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-2 rounded border border-amber-accent/40 bg-amber-accent/5 px-3 py-2 text-xs">
          <span className="font-bold text-amber-accent">{selected.size} selected</span>
          {["contacted", "replied", "won", "lost"].map((s) => (
            <button
              key={s}
              disabled={bulkBusy}
              onClick={() => bulkAction("status", s)}
              className="rounded border border-ink-700 px-2.5 py-1 text-ink-300 hover:border-amber-accent hover:text-amber-accent disabled:opacity-40"
            >
              mark {s}
            </button>
          ))}
          <input
            value={tagInput}
            onChange={(e) => setTagInput(e.target.value)}
            placeholder="tag name"
            className="w-24 rounded border border-ink-700 bg-ink-850 px-2 py-1 outline-none focus:border-amber-accent"
          />
          <button
            disabled={bulkBusy || !tagInput.trim()}
            onClick={() => bulkAction("tag", tagInput.trim())}
            className="rounded border border-ink-700 px-2.5 py-1 text-ink-300 hover:border-amber-accent hover:text-amber-accent disabled:opacity-40"
          >
            apply tag
          </button>
          <button
            disabled={bulkBusy}
            onClick={() => bulkAction("blacklist")}
            className="rounded border border-hot/40 px-2.5 py-1 text-hot hover:bg-hot/10 disabled:opacity-40"
          >
            blacklist domains
          </button>
          <button
            disabled={bulkBusy}
            onClick={() => bulkAction("markClient")}
            className="rounded border border-ink-700 px-2.5 py-1 text-ink-300 hover:border-amber-accent hover:text-amber-accent disabled:opacity-40"
          >
            already a client
          </button>
          <button
            disabled={bulkBusy}
            onClick={pushWebhook}
            className="rounded border border-ink-700 px-2.5 py-1 text-ink-300 hover:border-amber-accent hover:text-amber-accent disabled:opacity-40"
          >
            push to webhook
          </button>
          <button onClick={() => setSelected(new Set())} className="text-ink-500 hover:text-ink-300">
            clear
          </button>
          {bulkMsg && <span className="ml-2 text-ink-400">{bulkMsg}</span>}
        </div>
      )}

      <div className="overflow-x-auto rounded border border-ink-700">
        <table className="w-full min-w-[900px] text-sm">
          <thead className="bg-ink-850 text-xs uppercase tracking-wide text-ink-400">
            <tr>
              {HEADERS.map((h, i) => (
                <th
                  key={i}
                  onClick={() => {
                    if (!h.key) return;
                    if (sort === h.key) setAsc((v) => !v);
                    else {
                      setSort(h.key);
                      setAsc(false);
                    }
                  }}
                  className={`px-3 py-2 text-left font-medium ${
                    h.key ? "cursor-pointer hover:text-ink-100" : ""
                  }`}
                >
                  {h.label}
                  {sort === h.key && <span className="ml-1 text-amber-accent">{asc ? "↑" : "↓"}</span>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((l) => (
              <tr
                key={l.id}
                onClick={() => setOpen(l)}
                className="cursor-pointer border-t border-ink-800 hover:bg-ink-850"
              >
                <Cell className="w-8">
                  <input
                    type="checkbox"
                    checked={selected.has(l.id)}
                    onChange={() => toggle(l.id)}
                    onClick={(e) => e.stopPropagation()}
                    className="accent-amber-accent"
                  />
                </Cell>
                <Cell>
                  <ScoreBadge score={l.opportunityScore} />
                </Cell>
                <Cell className="max-w-[220px] truncate font-medium">{l.name}</Cell>
                <Cell className="text-ink-400">{l.category ?? <Dash />}</Cell>
                <Cell className="tabular-nums">{l.rating ?? <Dash />}</Cell>
                <Cell className="tabular-nums text-ink-400">{l.reviewCount ?? <Dash />}</Cell>
                <Cell className="tabular-nums">
                  {l.domainRating != null ? (
                    <span className={l.domainRating < 15 ? "text-hot" : ""}>{l.domainRating}</span>
                  ) : (
                    <Dash />
                  )}
                </Cell>
                <Cell>
                  {l.website ? (
                    <a
                      href={l.website}
                      target="_blank"
                      rel="noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      className="text-amber-accent underline"
                    >
                      link
                    </a>
                  ) : (
                    <span className="text-hot">none</span>
                  )}
                </Cell>
                <Cell className="text-ink-400">{l.city ?? <Dash />}</Cell>
                <Cell className="text-ink-400">{l.status}</Cell>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={HEADERS.length} className="px-3 py-8 text-center text-ink-400">
                  No leads match these filters.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <Footnote>Domain Rating by Ahrefs</Footnote>

      {open && (
        <LeadDrawer
          lead={open}
          onClose={() => setOpen(null)}
          onUpdate={(l) => {
            onUpdate(l);
            setOpen(l);
          }}
        />
      )}
    </div>
  );
}
