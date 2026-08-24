const ACTOR = "compass~crawler-google-places";

export type ApifyPlace = {
  placeId?: string;
  title?: string;
  categoryName?: string;
  address?: string;
  city?: string;
  phone?: string;
  website?: string;
  url?: string;
  totalScore?: number;
  reviewsCount?: number;
  location?: { lat: number; lng: number };
};

export type NormalizedPlace = {
  placeId: string;
  name: string;
  category: string | null;
  address: string | null;
  city: string | null;
  phone: string | null;
  website: string | null;
  mapsUrl: string | null;
  lat: number | null;
  lng: number | null;
  rating: number | null;
  reviewCount: number | null;
};

/** Stable id derived from durable fields (not array index, which shifts between runs) for the
 * rare case Apify omits placeId — keeps upsert-by-placeId dedup working across rescrapes. */
function stableFallbackId(p: ApifyPlace): string {
  const key = `${p.title ?? ""}|${p.address ?? ""}`.toLowerCase().trim();
  let hash = 0;
  for (let i = 0; i < key.length; i++) {
    hash = (hash * 31 + key.charCodeAt(i)) | 0;
  }
  return `unknown-${(hash >>> 0).toString(36)}`;
}

function normalize(p: ApifyPlace): NormalizedPlace {
  return {
    placeId: p.placeId || stableFallbackId(p),
    name: p.title ?? "(unnamed)",
    category: p.categoryName ?? null,
    address: p.address ?? null,
    city: p.city ?? null,
    phone: p.phone ?? null,
    website: p.website ?? null,
    mapsUrl: p.url ?? null,
    lat: p.location?.lat ?? null,
    lng: p.location?.lng ?? null,
    rating: p.totalScore ?? null,
    reviewCount: p.reviewsCount ?? null,
  };
}

export function hasApify() {
  return Boolean(process.env.APIFY_TOKEN);
}

/**
 * Google Maps caps a single query near ~120 visible results, so anything larger
 * is fanned out across several search strings and de-duplicated by placeId.
 */
function buildSearchStrings(query: string, location: string | null, count: number) {
  const base = location ? `${query} in ${location}` : query;
  if (count <= 120) return [base];
  const modifiers = ["", "downtown", "north", "south", "east", "west", "near me", "best", "top rated", "cheap"];
  const needed = Math.ceil(count / 100);
  return modifiers.slice(0, Math.max(2, needed)).map((m) =>
    m ? `${query} ${m}${location ? ` in ${location}` : ""}` : base,
  );
}

export async function scrapePlaces(opts: {
  query: string;
  location: string | null;
  count: number;
}): Promise<NormalizedPlace[]> {
  const token = process.env.APIFY_TOKEN;
  if (!token) return mockPlaces(opts.query, opts.location, opts.count);

  const searchStringsArray = buildSearchStrings(opts.query, opts.location, opts.count);
  const perSearch = Math.ceil(opts.count / searchStringsArray.length);

  const res = await fetch(
    `https://api.apify.com/v2/acts/${ACTOR}/run-sync-get-dataset-items?token=${token}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        searchStringsArray,
        locationQuery: opts.location || undefined,
        maxCrawledPlacesPerSearch: perSearch, // never over-fetch — this is pay-per-result
        language: "en",
        skipClosedPlaces: true,
      }),
      // Every other network call in this codebase bounds its wait — a hung Apify run without
      // this would hang the whole search job indefinitely. Sync-run can legitimately take a
      // while for larger counts, so this is generous rather than tight.
      signal: AbortSignal.timeout(120_000),
    },
  );

  if (!res.ok) {
    throw new Error(`Apify ${res.status}: ${(await res.text()).slice(0, 300)}`);
  }

  const items = (await res.json()) as ApifyPlace[];
  const seen = new Set<string>();
  const out: NormalizedPlace[] = [];
  for (const item of items) {
    const n = normalize(item);
    if (seen.has(n.placeId)) continue;
    seen.add(n.placeId);
    out.push(n);
    if (out.length >= opts.count) break;
  }
  return out;
}

/** Demo data so the whole pipeline is testable before any API keys exist. */
function mockPlaces(query: string, location: string | null, count: number): NormalizedPlace[] {
  const kinds = ["Coffee Shop", "Bakery", "Barber", "Auto Repair", "Dentist", "Gym", "Salon", "Florist"];
  const loc = location || "Austin";
  return Array.from({ length: count }, (_, i) => {
    const noSite = i % 4 === 0;
    return {
      placeId: `mock-${query}-${loc}-${i}`.replace(/\s+/g, "-").toLowerCase(),
      name: `${loc} ${kinds[i % kinds.length]} ${i + 1}`,
      category: kinds[i % kinds.length],
      address: `${100 + i} Main St, ${loc}`,
      city: loc,
      phone: `+1 512-555-${String(1000 + i).slice(-4)}`,
      website: noSite ? null : `https://example-${i}.com`,
      mapsUrl: `https://maps.google.com/?q=mock-${i}`,
      lat: 30.26 + i * 0.001,
      lng: -97.74 - i * 0.001,
      rating: Math.round((3.6 + (i % 15) / 10) * 10) / 10,
      reviewCount: (i * 37) % 400,
    };
  });
}
