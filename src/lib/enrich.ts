import type { EnrichConfig } from "./types";

export function rootDomain(url?: string | null): string | null {
  if (!url) return null;
  try {
    const u = new URL(url.startsWith("http") ? url : `https://${url}`);
    return u.hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return null;
  }
}

/** Ahrefs free APIv3 endpoint — returns Domain Rating only. */
export async function fetchDomainRating(domain: string): Promise<number | null> {
  const key = process.env.AHREFS_API_KEY;
  if (!key) return null;
  try {
    const res = await fetch(
      `https://api.ahrefs.com/v3/public/domain-rating-free?target=${encodeURIComponent(domain)}&output=json`,
      { headers: { Authorization: `Bearer ${key}` } },
    );
    if (!res.ok) return null;
    const json = (await res.json()) as { domain_rating?: { domain_rating?: number } };
    return json.domain_rating?.domain_rating ?? null;
  } catch {
    return null;
  }
}

async function fetchHtml(domain: string): Promise<{ html: string; https: boolean } | null> {
  for (const scheme of ["https", "http"] as const) {
    try {
      const res = await fetch(`${scheme}://${domain}`, {
        redirect: "follow",
        signal: AbortSignal.timeout(12_000),
        headers: { "User-Agent": "Mozilla/5.0 (compatible; LeadMap/1.0)" },
      });
      if (!res.ok) continue;
      return { html: (await res.text()).slice(0, 400_000), https: scheme === "https" };
    } catch {
      /* try next scheme */
    }
  }
  return null;
}

const BUILDER_MARKERS: [string, RegExp][] = [
  ["Wix", /wix\.com|_wixCssImports|wixstatic/i],
  ["Squarespace", /squarespace\.com|static1\.squarespace/i],
  ["GoDaddy", /godaddy|websitebuilder\.godaddy|starfield/i],
  ["Weebly", /weebly\.com|weeblycloud/i],
  ["Shopify", /cdn\.shopify\.com|Shopify\.theme/i],
  ["WordPress", /wp-content|wp-includes/i],
];
// WordPress is intentionally excluded — plenty of professionally-built sites run on it, unlike
// the other four which are near-always a business owner's own no-code build.
const DIY = new Set(["Wix", "Squarespace", "GoDaddy", "Weebly"]);

export async function fetchPageSpeed(domain: string): Promise<{ score: number | null; mobileFriendly: boolean | null }> {
  const key = process.env.PAGESPEED_API_KEY;
  try {
    const url =
      `https://www.googleapis.com/pagespeedonline/v5/runPagespeed?url=${encodeURIComponent(`https://${domain}`)}` +
      `&strategy=mobile&category=performance${key ? `&key=${key}` : ""}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(45_000) });
    if (!res.ok) return { score: null, mobileFriendly: null };
    const json = (await res.json()) as {
      lighthouseResult?: { categories?: { performance?: { score?: number } } };
    };
    const raw = json.lighthouseResult?.categories?.performance?.score;
    const score = raw == null ? null : Math.round(raw * 100);
    return { score, mobileFriendly: score == null ? null : score >= 50 };
  } catch {
    return { score: null, mobileFriendly: null };
  }
}

// Bundled JS is full of things shaped like addresses — npm specs ("splide@3.2.2"),
// placeholder copy, and vendor noise. Only accept a real-looking TLD, then filter.
const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,24}\b/g;

const PLACEHOLDER_DOMAINS =
  /^(example|domain|yourdomain|email|test|sentry|wixpress|squarespace|godaddy|schema|w3|sentry-cdn)\./i;
const NOISE_DOMAINS =
  /(sentry\.io|wixpress\.com|squarespace\.com|googlemail\.com\.|\.png|\.jpg|\.svg|\.webp|\.gif)$/i;
const ROLE_PENALTY = /^(no-?reply|donotreply|postmaster|abuse|privacy)@/i;

function isPlausibleEmail(raw: string): boolean {
  const email = raw.toLowerCase().replace(/\.$/, "");
  const [local, host] = email.split("@");
  if (!local || !host) return false;
  // "splide@3.2.2" / "react@18.0.0" — a semver-ish host is a package spec, not a domain.
  if (/^\d+(\.\d+)*$/.test(host)) return false;
  if (/^\d/.test(host.split(".")[0]) && /^\d+\.\d+/.test(host)) return false;
  if (PLACEHOLDER_DOMAINS.test(host)) return false;
  if (NOISE_DOMAINS.test(email)) return false;
  if (/\.(png|jpe?g|gif|svg|webp|js|css)$/i.test(host)) return false;
  if (local.length > 64 || email.length > 254) return false;
  return true;
}

export function extractEmail(html: string, siteDomain: string): string | null {
  const candidates: string[] = [];

  // mailto: links are intentional contact info — trust them first.
  for (const m of html.matchAll(/mailto:([^"'?>\s]+)/gi)) {
    candidates.push(decodeURIComponent(m[1]));
  }
  const mailtoCount = candidates.length;
  for (const m of html.matchAll(EMAIL_RE)) candidates.push(m[0]);

  const valid = candidates
    .map((c) => c.trim().replace(/\.$/, ""))
    .filter(isPlausibleEmail);
  if (!valid.length) return null;

  const root = siteDomain.replace(/^www\./, "");
  const score = (email: string, i: number) => {
    const host = email.split("@")[1].toLowerCase();
    let s = 0;
    if (i < mailtoCount) s += 100; // came from a mailto:
    if (host === root || host.endsWith(`.${root}`)) s += 50; // on their own domain
    if (ROLE_PENALTY.test(email)) s -= 40;
    return s;
  };

  return valid
    .map((e, i) => ({ e, s: score(e, i) }))
    .sort((a, b) => b.s - a.s)[0].e.toLowerCase();
}

/**
 * Domain age via RDAP (the IANA-standard successor to WHOIS) rather than raw WHOIS TCP:43 —
 * works over plain HTTPS, so it isn't blocked on serverless/edge runtimes. rdap.org bootstraps
 * to the right registry and redirects; `fetch` follows it automatically.
 */
export async function fetchDomainAge(domain: string): Promise<number | null> {
  try {
    const res = await fetch(`https://rdap.org/domain/${encodeURIComponent(domain)}`, {
      signal: AbortSignal.timeout(10_000),
      headers: { Accept: "application/rdap+json" },
    });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      events?: { eventAction?: string; eventDate?: string }[];
    };
    const registered = json.events?.find((e) => e.eventAction === "registration")?.eventDate;
    if (!registered) return null;
    const ageMs = Date.now() - new Date(registered).getTime();
    if (!Number.isFinite(ageMs) || ageMs < 0) return null;
    return Math.round((ageMs / (365.25 * 86_400_000)) * 10) / 10;
  } catch {
    return null;
  }
}

export type Enrichment = {
  domainRating: number | null;
  hasSSL: boolean | null;
  pageSpeed: number | null;
  mobileFriendly: boolean | null;
  builder: string | null;
  isDIYBuilder: boolean | null;
  hasSocial: boolean | null;
  email: string | null;
  domainAgeYears: number | null;
};

const EMPTY: Enrichment = {
  domainRating: null,
  hasSSL: null,
  pageSpeed: null,
  mobileFriendly: null,
  builder: null,
  isDIYBuilder: null,
  hasSocial: null,
  email: null,
  domainAgeYears: null,
};

export async function enrichWebsite(
  website: string | null,
  cfg: EnrichConfig,
): Promise<Enrichment> {
  const domain = rootDomain(website);
  if (!domain) return { ...EMPTY };

  const out: Enrichment = { ...EMPTY };
  const needsHtml = cfg.ssl || cfg.builder || cfg.email || cfg.social;

  const [dr, page, age] = await Promise.all([
    cfg.domainRating ? fetchDomainRating(domain) : Promise.resolve(null),
    needsHtml ? fetchHtml(domain) : Promise.resolve(null),
    cfg.domainAge ? fetchDomainAge(domain) : Promise.resolve(null),
  ]);
  out.domainRating = dr;
  out.domainAgeYears = age;

  if (needsHtml) {
    // null (not false) when the site was simply unreachable — "couldn't check" isn't the same
    // as "confirmed no HTTPS," and scoreLead only penalizes a confirmed false.
    out.hasSSL = page ? page.https : null;
    if (page) {
      const { html } = page;
      if (cfg.builder) {
        const hit = BUILDER_MARKERS.find(([, re]) => re.test(html));
        out.builder = hit?.[0] ?? null;
        out.isDIYBuilder = hit ? DIY.has(hit[0]) : false;
      }
      if (cfg.email) {
        out.email = extractEmail(html, domain);
      }
      if (cfg.social) {
        out.hasSocial = /instagram\.com|facebook\.com|tiktok\.com|linkedin\.com|x\.com\/|twitter\.com/i.test(html);
      }
    }
  }

  if (cfg.pageSpeed) {
    const ps = await fetchPageSpeed(domain);
    out.pageSpeed = ps.score;
    out.mobileFriendly = ps.mobileFriendly;
  }

  return out;
}
