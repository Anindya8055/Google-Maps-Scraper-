import { prisma } from "./prisma";
import { scrapePlaces, hasApify } from "./apify";
import { enrichWebsite, rootDomain } from "./enrich";
import { getWeights, trackUsage } from "./settings";
import { scoreLead, APIFY_COST_PER_PLACE, type EnrichConfig } from "./types";

const CACHE_DAYS = 7;
const CONCURRENCY = 5;

async function mapLimit<T, R>(items: T[], limit: number, fn: (t: T, i: number) => Promise<R>) {
  const out: R[] = new Array(items.length);
  let cursor = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (cursor < items.length) {
        const i = cursor++;
        out[i] = await fn(items[i], i);
      }
    }),
  );
  return out;
}

/** Fire-and-forget pipeline: scrape -> enrich -> score -> persist. */
export async function runSearch(searchId: string, cfg: EnrichConfig) {
  const search = await prisma.search.findUnique({ where: { id: searchId } });
  if (!search) return;

  try {
    await prisma.search.update({
      where: { id: searchId },
      data: { status: "scraping", step: "Fetching listings from Google Maps…", progress: 5 },
    });

    const places = await scrapePlaces({
      query: search.query,
      location: search.location,
      count: search.resultCount,
    });

    if (hasApify()) {
      await trackUsage("apify", places.length, places.length * APIFY_COST_PER_PLACE);
    }

    await prisma.search.update({
      where: { id: searchId },
      data: {
        status: "enriching",
        step: `${places.length} listings found → enriching 0/${places.length}…`,
        progress: 25,
      },
    });

    const blacklist = new Set(
      (await prisma.blacklist.findMany()).map((b) => b.domain.toLowerCase()),
    );
    const clients = new Set(
      (await prisma.client.findMany()).map((c) => c.domain.toLowerCase()),
    );
    const cacheCutoff = new Date(Date.now() - CACHE_DAYS * 86_400_000);
    const weights = await getWeights();

    let done = 0;
    let drCalls = 0;
    let excludedClients = 0;
    let errorCount = 0;

    async function enrichAndScoreOne(place: (typeof places)[number]) {
      const domain = rootDomain(place.website);

      // Already a client — not a prospect, don't even list them as a lead. Also purge any
      // stale row left over from before this domain was marked a client (e.g. on rescrape).
      if (domain && clients.has(domain)) {
        await prisma.lead.deleteMany({ where: { placeId: place.placeId } });
        excludedClients++;
        return;
      }

      const blacklisted = domain ? blacklist.has(domain) : false;

      // Reuse recent enrichment instead of paying for it twice. lastEnrichedAt (not createdAt)
      // is the cache clock — createdAt must stay immutable or every rescrape would reset it.
      const cached = await prisma.lead.findUnique({ where: { placeId: place.placeId } });
      const fresh = cached && cached.lastEnrichedAt != null && cached.lastEnrichedAt > cacheCutoff;

      const e =
        fresh || blacklisted
          ? {
              domainRating: cached?.domainRating ?? null,
              hasSSL: cached?.hasSSL ?? null,
              pageSpeed: cached?.pageSpeed ?? null,
              mobileFriendly: cached?.mobileFriendly ?? null,
              builder: cached?.builder ?? null,
              isDIYBuilder: cached?.isDIYBuilder ?? null,
              hasSocial: cached?.hasSocial ?? null,
              email: cached?.email ?? null,
              domainAgeYears: cached?.domainAgeYears ?? null,
            }
          : await enrichWebsite(place.website, cfg);

      if (!fresh && !blacklisted && cfg.domainRating && domain) drCalls++;

      const { score, breakdown } = scoreLead(
        {
          website: place.website,
          domainRating: e.domainRating,
          hasSSL: e.hasSSL,
          pageSpeed: e.pageSpeed,
          isDIYBuilder: e.isDIYBuilder,
          hasSocial: e.hasSocial,
          rating: place.rating,
          reviewCount: place.reviewCount,
        },
        weights,
      );

      const data = {
        ...place,
        ...e,
        searchId,
        opportunityScore: score,
        scoreBreakdown: JSON.stringify(breakdown),
      };
      // Only stamp lastEnrichedAt when we actually ran enrichment this pass — reusing cached
      // signals (fresh/blacklisted) shouldn't extend the cache window artificially.
      const enrichedNow = !fresh && !blacklisted;

      await prisma.lead.upsert({
        where: { placeId: place.placeId },
        create: { ...data, lastEnrichedAt: enrichedNow ? new Date() : null },
        // keep CRM fields (status/notes/tags) on re-scrape; createdAt stays untouched
        update: enrichedNow ? { ...data, lastEnrichedAt: new Date() } : data,
      });
    }

    await mapLimit(places, CONCURRENCY, async (place) => {
      try {
        await enrichAndScoreOne(place);
      } catch (err) {
        // A single lead's enrichment/persist failing shouldn't sink the whole search — record
        // it and move on, but surface the count so it's not silently invisible to the operator.
        errorCount++;
        console.error(`enrichment failed for placeId ${place.placeId}:`, err);
      }
      done++;
      if (done % 3 === 0 || done === places.length) {
        await prisma.search.update({
          where: { id: searchId },
          data: {
            step: `Enriching ${done}/${places.length} — checking domain authority…`,
            progress: 25 + Math.round((done / Math.max(1, places.length)) * 70),
          },
        });
      }
    });

    await trackUsage("ahrefs", drCalls, 0);

    const excludedNote =
      excludedClients > 0
        ? ` (${excludedClients} existing client${excludedClients === 1 ? "" : "s"} excluded)`
        : "";
    const errorNote = errorCount > 0 ? ` (${errorCount} enrichment error${errorCount === 1 ? "" : "s"})` : "";

    await prisma.search.update({
      where: { id: searchId },
      data: {
        status: "done",
        step: `${places.length - excludedClients} leads scored${excludedNote}${errorNote}`,
        progress: 100,
        finishedAt: new Date(),
        costEstimate: hasApify() ? places.length * APIFY_COST_PER_PLACE : 0,
      },
    });
  } catch (err) {
    await prisma.search.update({
      where: { id: searchId },
      data: {
        status: "failed",
        error: err instanceof Error ? err.message : String(err),
        step: "Failed",
      },
    });
  }
}
