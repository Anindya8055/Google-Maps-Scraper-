# LeadMap

Internal Google Maps lead scraper + weak-SEO finder. No login, single user.

## Screenshots

**Search a business type and city**

![Search a business type and city](docs/screenshots/search.jpg)

**Live results, scored by opportunity**

![Live results, scored by opportunity](docs/screenshots/results.jpg)

**Lead pipeline**

![Lead pipeline](docs/screenshots/pipeline.jpg)

**Dashboard**

![Dashboard](docs/screenshots/dashboard.jpg)

## Run

```bash
npm install && npm run db:push && npm run dev
```

Opens on http://localhost:3000 straight into the search bar.

**Demo mode:** with no `APIFY_TOKEN` set, the scraper returns generated listings so the whole
pipeline (scrape → enrich → score → table → export) is testable without spending credits. The UI
labels this state next to the cost estimate.

## Keys (`.env`)

| Var | Needed for | Notes |
|---|---|---|
| `DATABASE_URL` | always | defaults to local SQLite `file:./dev.db` |
| `APIFY_TOKEN` | real scrapes | `compass~crawler-google-places`, pay-per-result |
| `AHREFS_API_KEY` | Domain Rating | free APIv3 key; DR only |
| `PAGESPEED_API_KEY` | PageSpeed | optional, works unkeyed at low quota |
| `ANTHROPIC_API_KEY` | AI outreach drafts | optional — falls back to a deterministic template |

## Database

The brief specified Postgres/Supabase; this ships on **SQLite** so it runs with zero setup, which
matters more for a local single-user tool. To switch: set `provider = "postgresql"` in
[schema.prisma](prisma/schema.prisma), point `DATABASE_URL` at your instance, `npm run db:push`.
No schema changes are needed — nothing uses SQLite-only or Postgres-only types.

## How it works

1. `POST /api/search` creates a `Search` row and fires [runner.ts](src/lib/runner.ts) without
   awaiting it, returning `202` immediately.
2. The runner scrapes ([apify.ts](src/lib/apify.ts)), enriches 5-at-a-time
   ([enrich.ts](src/lib/enrich.ts)), scores, and upserts leads — writing `step`/`progress` to the
   `Search` row as it goes.
3. The client polls `GET /api/search/[id]` every 1.2s for the live status line and results.

Enrichment signals: Ahrefs DR, domain age (RDAP — the IANA-standard successor to WHOIS, queried
over HTTPS via rdap.org so it works on serverless too, no key needed), SSL/HTTPS, PageSpeed
(mobile), site-builder fingerprint (Wix/Squarespace/GoDaddy/Weebly/Shopify/WordPress), contact
email, social presence. Each is a toggle in the search bar since each costs calls and time.

## Scoring

[`scoreLead`](src/lib/types.ts) sums weighted signals to 0–100 → 🔴 Hot 70+ / 🟡 Warm 40–69 /
⚪ Cold <40. Every weight and threshold is editable in the settings panel and persisted to the
`Setting` table — nothing is hardcoded at runtime. The drawer shows the per-signal breakdown so
you can see exactly why a lead scored what it did.

A few accuracy notes: no-website leads are weighted so the strongest buying signal (no site at
all) can actually reach "hot", not cap out in "warm" forever. The hidden-gem bonus (great rating,
few reviews) only applies alongside an actual weak-SEO signal — a strong-SEO site with few reviews
isn't a lead, it's just a young business. `hasSSL`/`hasSocial` are `null` (not a penalized `false`)
when a site was simply unreachable at scrape time, and the `noSocial` penalty is skipped for
DIY-builder sites, since their social links are often injected client-side where our static-HTML
check can't see them.

## Cost guardrails

- `maxCrawledPlacesPerSearch` is capped to exactly what was requested — never over-fetched.
- Cost estimate is shown before you hit scrape.
- A `place_id` enriched within the last 7 days reuses its cached signals instead of re-paying.
- Blacklisted domains are skipped during enrichment.
- Domains marked as **existing clients** (Settings, or "already a client" in the results table's
  bulk toolbar) are excluded from results entirely — not just skipped enrichment like blacklist —
  since they're not prospects. Marking a lead purges it from current results immediately; future
  scrapes never re-list it.
- Per-provider monthly spend is tracked in `UsageEvent` and shown in settings — Ahrefs DR calls
  are tracked as $0 by design, since the endpoint used ([`enrich.ts`](src/lib/enrich.ts)) is
  Ahrefs' free APIv3 tier; only Apify carries a real per-call cost.

Above ~120 results a single Maps query saturates, so the backend fans out across sub-queries and
de-duplicates by `place_id`.

## Attribution

Ahrefs' free DR endpoint requires visible credit — "Domain Rating by Ahrefs" is rendered under the
results table and in the lead drawer. Don't remove it.

## Phase 2

**CRM pipeline** — [/pipeline](src/app/pipeline/page.tsx) is a drag-and-drop Kanban board over
every lead across every search (New → Contacted → Replied → Won/Lost), pulling from
`GET /api/leads`. Follow-up dates set in the drawer surface as an overdue banner at the top of the
board.

**Dashboard** — [/dashboard](src/app/dashboard/page.tsx), Recharts over `GET /api/dashboard`: total
leads, hot-lead count, pipeline status breakdown, avg Domain Rating by category and by city, and
this month's Apify/Ahrefs spend. All real aggregation, no mock data.

**Bulk tagging + blacklist** — select rows in the results table to mark status, apply a tag, or
blacklist their domains in one action ([`/api/leads/bulk`](src/app/api/leads/bulk/route.ts)). A
blacklisted domain is skipped by the enricher on every future scrape
([runner.ts](src/lib/runner.ts)) — manage the list from Settings.

**AI-drafted outreach** — the lead drawer's "generate" button calls
[`/api/leads/[id]/outreach`](src/app/api/leads/[id]/outreach/route.ts), which feeds the lead's
specific weak points (from its score breakdown) to Claude for a short, non-generic first-touch
email. Without `ANTHROPIC_API_KEY` it falls back to a deterministic template built from the same
signals — still specific, never a placeholder. Every draft, AI or template, ends with the required
"reply STOP" opt-out line per CAN-SPAM/GDPR — this isn't optional and isn't user-editable by design.

**Webhook push** — set a URL in Settings, then "push to webhook" from the results table's bulk
toolbar to POST selected leads as JSON (e.g. into Zapier/Make → Sheets/Airtable). Direct
Sheets/Airtable integrations weren't built since a webhook covers both without picking a vendor.

**Scheduled re-scrape** — each saved search has an "auto every N days" toggle
([schema.prisma](prisma/schema.prisma): `autoRescan`, `rescanDays`). [instrumentation.ts](src/instrumentation.ts)
ticks hourly in-process and re-runs anything due; `POST /api/cron/rescan` exists for the same check
via external cron/Task Scheduler if you ever run this on serverless, where long-lived timers don't
work. A manual "rescrape" button re-runs a saved search on demand regardless of the schedule.

**Lead activity log** — the drawer's Activity section is a timestamped timeline
([`Activity` model](prisma/schema.prisma), [`/api/leads/[id]/activity`](src/app/api/leads/[id]/activity/route.ts))
instead of a single overwritable notes field: add a note any time, and every pipeline status
change is logged automatically (`new → contacted`, etc.) so the history of touches on a lead isn't
lost the next time someone edits it.

## Not built

Direct Google Sheets/Airtable push (use the webhook instead).
