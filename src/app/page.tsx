"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import ResultsTable from "@/components/ResultsTable";
import { AppHeader, ErrorBanner, type LeadRow } from "@/components/ui";
import {
  DEFAULT_ENRICH,
  DEFAULT_WEIGHTS,
  APIFY_COST_PER_PLACE,
  type EnrichConfig,
  type ScoreWeights,
} from "@/lib/types";

type SearchState = {
  id: string;
  query: string;
  location: string | null;
  status: string;
  step: string | null;
  progress: number;
  error: string | null;
  leads: LeadRow[];
};

const COUNTS = [20, 30, 40, 50, 100];

const ENRICH_LABELS: Record<keyof EnrichConfig, string> = {
  domainRating: "Domain Rating (Ahrefs)",
  ssl: "SSL / HTTPS",
  pageSpeed: "PageSpeed (slow)",
  builder: "Site builder",
  email: "Email",
  social: "Social presence",
  domainAge: "Domain age",
};

export default function Home() {
  const [query, setQuery] = useState("");
  const [location, setLocation] = useState("");
  const [count, setCount] = useState(20);
  const [enrich, setEnrich] = useState<EnrichConfig>(DEFAULT_ENRICH);
  const [search, setSearch] = useState<SearchState | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [weights, setWeights] = useState<ScoreWeights>(DEFAULT_WEIGHTS);
  const [keys, setKeys] = useState<Record<string, boolean>>({});
  const [spend, setSpend] = useState<{ provider: string; cost: number; units: number }[]>([]);
  const [history, setHistory] = useState<
    { id: string; query: string; location: string | null; autoRescan: boolean; rescanDays: number }[]
  >([]);
  const [webhookUrl, setWebhookUrl] = useState("");
  const [blacklist, setBlacklist] = useState<{ id: string; domain: string; reason: string | null }[]>([]);
  const [newBlacklist, setNewBlacklist] = useState("");
  const [clients, setClients] = useState<{ id: string; domain: string; name: string | null }[]>([]);
  const [newClient, setNewClient] = useState("");
  const [loadError, setLoadError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const loadSettings = useCallback(async () => {
    try {
      const [s, w, b, c] = await Promise.all([
        fetch("/api/settings").then((r) => r.json()),
        fetch("/api/webhook").then((r) => r.json()),
        fetch("/api/blacklist").then((r) => r.json()),
        fetch("/api/clients").then((r) => r.json()),
      ]);
      setWeights(s.weights);
      setKeys(s.keys);
      setSpend(s.spend);
      setWebhookUrl(w.url ?? "");
      setBlacklist(b);
      setClients(c);
    } catch {
      setLoadError("failed to load settings");
    }
  }, []);

  const loadHistory = useCallback(() => {
    fetch("/api/search")
      .then((r) => {
        if (!r.ok) throw new Error();
        return r.json();
      })
      .then(setHistory)
      .catch(() => setLoadError("failed to load saved searches"));
  }, []);

  const reloadAll = useCallback(() => {
    setLoadError(null);
    loadSettings();
    loadHistory();
  }, [loadSettings, loadHistory]);

  useEffect(() => {
    loadSettings();
    loadHistory();
    inputRef.current?.focus();
  }, [loadSettings, loadHistory]);

  // Poll the running job for live progress.
  useEffect(() => {
    if (!search || search.status === "done" || search.status === "failed") return;
    const t = setInterval(async () => {
      const res = await fetch(`/api/search/${search.id}`);
      if (res.ok) setSearch(await res.json());
    }, 1200);
    return () => clearInterval(t);
  }, [search]);

  async function run(q = query, loc = location) {
    if (!q.trim()) return;
    const res = await fetch("/api/search", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query: q, location: loc, resultCount: count, enrich }),
    });
    const { id } = await res.json();
    setSearch({
      id,
      query: q,
      location: loc,
      status: "queued",
      step: "Queued…",
      progress: 0,
      error: null,
      leads: [],
    });
    loadHistory();
  }

  const running = search && search.status !== "done" && search.status !== "failed";
  const estimate = (count * APIFY_COST_PER_PLACE).toFixed(2);

  return (
    <main className="mx-auto max-w-[1400px] px-6 py-8">
      <AppHeader
        active="search"
        right={
          <button
            onClick={() => setShowSettings((v) => !v)}
            className="text-xs text-ink-400 hover:text-ink-100"
          >
            settings
          </button>
        }
      />

      {loadError && (
        <div className="mb-4">
          <ErrorBanner message={loadError} onRetry={reloadAll} />
        </div>
      )}

      {/* command bar */}
      <div className="rounded-lg border border-ink-700 bg-ink-900 p-1.5 focus-within:border-amber-accent">
        <div className="flex items-center gap-2">
          <span className="pl-3 text-amber-accent">›</span>
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && run()}
            placeholder="best coffee shop  ·  guitar shop  ·  dentist"
            className="flex-1 bg-transparent py-2.5 text-base outline-none placeholder:text-ink-600"
          />
          <input
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && run()}
            placeholder="location"
            className="w-44 border-l border-ink-700 bg-transparent px-3 py-2.5 text-base outline-none placeholder:text-ink-600"
          />
          <button
            onClick={() => run()}
            disabled={!!running}
            className="rounded bg-amber-accent px-5 py-2.5 text-sm font-bold text-black disabled:opacity-40"
          >
            {running ? "running…" : "scrape"}
          </button>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-3 text-xs">
        <div className="flex overflow-hidden rounded border border-ink-700">
          {COUNTS.map((c) => (
            <button
              key={c}
              onClick={() => setCount(c)}
              className={`px-3 py-1.5 ${
                count === c ? "bg-amber-accent text-black font-bold" : "text-ink-400 hover:text-ink-100"
              }`}
            >
              {c}
            </button>
          ))}
          <input
            type="number"
            value={COUNTS.includes(count) ? "" : count}
            onChange={(e) => setCount(Math.max(1, Number(e.target.value) || 1))}
            placeholder="custom"
            className="w-20 bg-ink-850 px-2 py-1.5 outline-none placeholder:text-ink-600"
          />
        </div>

        {(Object.keys(ENRICH_LABELS) as (keyof EnrichConfig)[]).map((k) => (
          <button
            key={k}
            onClick={() => setEnrich((e) => ({ ...e, [k]: !e[k] }))}
            className={`rounded border px-2.5 py-1.5 ${
              enrich[k]
                ? "border-amber-accent/60 bg-amber-accent/10 text-amber-accent"
                : "border-ink-700 text-ink-600"
            }`}
          >
            {ENRICH_LABELS[k]}
          </button>
        ))}

        <span className="ml-auto text-ink-400">
          ~{count} places ≈ ${estimate} Apify credit
          {!keys.apify && <span className="ml-2 text-amber-accent">demo mode (no APIFY_TOKEN)</span>}
        </span>
      </div>

      {count > 120 && (
        <p className="mt-2 text-xs text-ink-400">
          Above ~120 results Google Maps caps a single query — the backend fans out across
          sub-queries and de-duplicates by place ID.
        </p>
      )}

      {showSettings && (
        <section className="mt-6 rounded border border-ink-700 bg-ink-900 p-4">
          <h2 className="mb-3 text-xs uppercase tracking-wide text-ink-400">Scoring weights</h2>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {(Object.keys(weights) as (keyof ScoreWeights)[]).map((k) => (
              <label key={k} className="text-xs">
                <span className="text-ink-400">{k}</span>
                <input
                  type="number"
                  value={weights[k]}
                  step={k.includes("Rating") ? 0.1 : 1}
                  onChange={(e) => setWeights({ ...weights, [k]: Number(e.target.value) })}
                  className="mt-1 w-full rounded border border-ink-700 bg-ink-850 px-2 py-1.5 outline-none focus:border-amber-accent"
                />
              </label>
            ))}
          </div>
          <div className="mt-3 flex items-center gap-4">
            <button
              onClick={async () => {
                await fetch("/api/settings", {
                  method: "PUT",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify(weights),
                });
                loadSettings();
              }}
              className="rounded bg-amber-accent px-4 py-1.5 text-xs font-bold text-black"
            >
              save weights
            </button>
            <span className="text-xs text-ink-400">
              this month:{" "}
              {spend.length
                ? spend.map((s) => `${s.provider} ${s.units} calls / $${s.cost.toFixed(2)}`).join(" · ")
                : "no usage yet"}
            </span>
          </div>
          <p className="mt-3 text-xs text-ink-400">
            keys — apify: {keys.apify ? "✓" : "✗"} · ahrefs: {keys.ahrefs ? "✓" : "✗"} · pagespeed:{" "}
            {keys.pagespeed ? "✓" : "✗"} · anthropic (outreach): {keys.anthropic ? "✓" : "✗ (template fallback)"}
          </p>

          <h2 className="mt-5 mb-2 text-xs uppercase tracking-wide text-ink-400">Outreach webhook</h2>
          <div className="flex gap-2">
            <input
              value={webhookUrl}
              onChange={(e) => setWebhookUrl(e.target.value)}
              placeholder="https://hooks.example.com/leadmap"
              className="flex-1 rounded border border-ink-700 bg-ink-850 px-2 py-1.5 text-xs outline-none focus:border-amber-accent"
            />
            <button
              onClick={async () => {
                await fetch("/api/webhook", {
                  method: "PUT",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ url: webhookUrl }),
                });
              }}
              className="rounded bg-amber-accent px-4 py-1.5 text-xs font-bold text-black"
            >
              save
            </button>
          </div>
          <p className="mt-1 text-xs text-ink-500">
            Push selected leads here from the results table (e.g. Zapier/Make → Sheets/Airtable).
          </p>

          <h2 className="mt-5 mb-2 text-xs uppercase tracking-wide text-ink-400">Blacklist</h2>
          <div className="flex gap-2">
            <input
              value={newBlacklist}
              onChange={(e) => setNewBlacklist(e.target.value)}
              placeholder="domain.com"
              className="flex-1 rounded border border-ink-700 bg-ink-850 px-2 py-1.5 text-xs outline-none focus:border-amber-accent"
            />
            <button
              onClick={async () => {
                if (!newBlacklist.trim()) return;
                await fetch("/api/blacklist", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ domain: newBlacklist.trim() }),
                });
                setNewBlacklist("");
                loadSettings();
              }}
              className="rounded border border-ink-700 px-4 py-1.5 text-xs text-ink-300 hover:border-amber-accent hover:text-amber-accent"
            >
              add
            </button>
          </div>
          {blacklist.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {blacklist.map((b) => (
                <span
                  key={b.id}
                  className="flex items-center gap-1.5 rounded border border-ink-700 px-2 py-1 text-xs text-ink-400"
                >
                  {b.domain}
                  <button
                    onClick={async () => {
                      await fetch("/api/blacklist", {
                        method: "DELETE",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ id: b.id }),
                      });
                      loadSettings();
                    }}
                    className="text-ink-600 hover:text-hot"
                  >
                    ✕
                  </button>
                </span>
              ))}
            </div>
          )}

          <h2 className="mt-5 mb-2 text-xs uppercase tracking-wide text-ink-400">
            Existing clients
          </h2>
          <p className="mb-2 text-xs text-ink-500">
            Domains here are excluded from scrape results entirely — they&apos;re already yours, not prospects.
          </p>
          <div className="flex gap-2">
            <input
              value={newClient}
              onChange={(e) => setNewClient(e.target.value)}
              placeholder="client-domain.com"
              className="flex-1 rounded border border-ink-700 bg-ink-850 px-2 py-1.5 text-xs outline-none focus:border-amber-accent"
            />
            <button
              onClick={async () => {
                if (!newClient.trim()) return;
                await fetch("/api/clients", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ domain: newClient.trim() }),
                });
                setNewClient("");
                loadSettings();
              }}
              className="rounded border border-ink-700 px-4 py-1.5 text-xs text-ink-300 hover:border-amber-accent hover:text-amber-accent"
            >
              add
            </button>
          </div>
          {clients.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {clients.map((c) => (
                <span
                  key={c.id}
                  className="flex items-center gap-1.5 rounded border border-ink-700 px-2 py-1 text-xs text-ink-400"
                >
                  {c.name ? `${c.name} (${c.domain})` : c.domain}
                  <button
                    onClick={async () => {
                      await fetch("/api/clients", {
                        method: "DELETE",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ id: c.id }),
                      });
                      loadSettings();
                    }}
                    className="text-ink-600 hover:text-hot"
                  >
                    ✕
                  </button>
                </span>
              ))}
            </div>
          )}
        </section>
      )}

      {/* live progress */}
      {search && (
        <section className="mt-8">
          <div className="mb-3 flex items-center justify-between text-xs">
            <span className={search.status === "failed" ? "text-hot" : "text-ink-300"}>
              {search.error ?? search.step ?? "…"}
            </span>
            <span className="tabular-nums text-ink-400">{search.progress}%</span>
          </div>
          <div className="h-0.5 w-full overflow-hidden rounded bg-ink-800">
            <div
              className="h-full bg-amber-accent transition-all duration-500"
              style={{ width: `${search.progress}%` }}
            />
          </div>

          {running && search.leads.length === 0 && (
            <div className="mt-6 space-y-2">
              {Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="skeleton h-9 rounded" />
              ))}
            </div>
          )}

          {search.leads.length > 0 && (
            <div className="mt-6">
              <ResultsTable
                leads={search.leads}
                searchId={search.id}
                onUpdate={(l) =>
                  setSearch((s) =>
                    s ? { ...s, leads: s.leads.map((x) => (x.id === l.id ? l : x)) } : s,
                  )
                }
                onRemove={(ids) =>
                  setSearch((s) =>
                    s ? { ...s, leads: s.leads.filter((x) => !ids.includes(x.id)) } : s,
                  )
                }
              />
            </div>
          )}
        </section>
      )}

      {!search && history.length > 0 && (
        <section className="mt-10">
          <h2 className="mb-2 text-xs uppercase tracking-wide text-ink-400">Saved searches</h2>
          <div className="space-y-1.5">
            {history.map((h) => (
              <div
                key={h.id}
                className="flex flex-wrap items-center gap-2 rounded border border-ink-700 px-3 py-1.5 text-xs"
              >
                <button
                  onClick={async () => {
                    const res = await fetch(`/api/search/${h.id}`);
                    if (res.ok) setSearch(await res.json());
                  }}
                  className="text-ink-300 hover:text-amber-accent"
                >
                  {h.query}
                  {h.location ? ` · ${h.location}` : ""}
                </button>
                <button
                  onClick={async () => {
                    await fetch(`/api/search/${h.id}/rescan`, { method: "POST" });
                    const res = await fetch(`/api/search/${h.id}`);
                    if (res.ok) setSearch(await res.json());
                  }}
                  className="ml-auto text-ink-500 hover:text-amber-accent"
                  title="Re-scrape now, reusing cached enrichment where fresh"
                >
                  rescrape
                </button>
                <label className="flex items-center gap-1.5 text-ink-500">
                  <input
                    type="checkbox"
                    checked={h.autoRescan}
                    onChange={async (e) => {
                      await fetch(`/api/search/${h.id}/rescan`, {
                        method: "PATCH",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ autoRescan: e.target.checked }),
                      });
                      loadHistory();
                    }}
                    className="accent-amber-accent"
                  />
                  auto every
                  <input
                    type="number"
                    value={h.rescanDays}
                    min={1}
                    onChange={async (e) => {
                      const days = Math.max(1, Number(e.target.value) || 1);
                      await fetch(`/api/search/${h.id}/rescan`, {
                        method: "PATCH",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ rescanDays: days }),
                      });
                      loadHistory();
                    }}
                    className="w-12 rounded border border-ink-700 bg-ink-850 px-1 py-0.5 text-center outline-none"
                  />
                  days
                </label>
              </div>
            ))}
          </div>
        </section>
      )}
    </main>
  );
}
