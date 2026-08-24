export type EnrichConfig = {
  domainRating: boolean;
  ssl: boolean;
  pageSpeed: boolean;
  builder: boolean;
  email: boolean;
  social: boolean;
  domainAge: boolean;
};

export const DEFAULT_ENRICH: EnrichConfig = {
  domainRating: true,
  ssl: true,
  pageSpeed: false,
  builder: true,
  email: true,
  social: true,
  domainAge: false,
};

export type ScoreWeights = {
  noWebsite: number;
  lowDR: number;
  lowDRThreshold: number;
  noSSL: number;
  slowSite: number;
  slowThreshold: number;
  diyBuilder: number;
  hiddenGem: number;
  hiddenGemMinRating: number;
  hiddenGemMaxReviews: number;
  noSocial: number;
};

export const DEFAULT_WEIGHTS: ScoreWeights = {
  // No website is the single strongest buying signal — weighted so a no-website lead with the
  // hidden-gem bonus can still cross the "hot" threshold, instead of being capped below it.
  noWebsite: 60,
  lowDR: 25,
  lowDRThreshold: 15,
  noSSL: 15,
  slowSite: 10,
  slowThreshold: 50,
  diyBuilder: 10,
  hiddenGem: 10,
  hiddenGemMinRating: 4.3,
  hiddenGemMaxReviews: 60,
  noSocial: 5,
};

// Apify Google Maps Scraper is pay-per-result; ~$3 / 1,000 places mid-tier.
export const APIFY_COST_PER_PLACE = 0.003;

export type LeadSignals = {
  website?: string | null;
  domainRating?: number | null;
  hasSSL?: boolean | null;
  pageSpeed?: number | null;
  isDIYBuilder?: boolean | null;
  hasSocial?: boolean | null;
  rating?: number | null;
  reviewCount?: number | null;
};

export type ScoreLine = { label: string; points: number };

export function scoreLead(
  s: LeadSignals,
  w: ScoreWeights = DEFAULT_WEIGHTS,
): { score: number; breakdown: ScoreLine[] } {
  const breakdown: ScoreLine[] = [];

  if (!s.website) {
    breakdown.push({ label: "No website at all", points: w.noWebsite });
  } else {
    if (s.domainRating != null && s.domainRating < w.lowDRThreshold)
      breakdown.push({
        label: `Domain Rating ${s.domainRating} (< ${w.lowDRThreshold})`,
        points: w.lowDR,
      });
    if (s.hasSSL === false)
      breakdown.push({ label: "No HTTPS / invalid SSL", points: w.noSSL });
    if (s.pageSpeed != null && s.pageSpeed < w.slowThreshold)
      breakdown.push({
        label: `PageSpeed ${s.pageSpeed} (< ${w.slowThreshold})`,
        points: w.slowSite,
      });
    if (s.isDIYBuilder)
      breakdown.push({ label: "DIY site builder detected", points: w.diyBuilder });
    // DIY builders (Wix/Squarespace/etc.) commonly inject social links client-side, which our
    // static-HTML check can't see — don't penalize a false negative we can't actually detect.
    if (s.hasSocial === false && !s.isDIYBuilder)
      breakdown.push({ label: "No social presence found", points: w.noSocial });
  }

  // Great business, invisible online — the best kind of lead. Only counts alongside an actual
  // weak-SEO signal (or no website at all) — a strong-SEO site with few reviews isn't "needs our
  // help," it's just a young business, and shouldn't inflate its opportunity score.
  if (
    (!s.website || breakdown.length > 0) &&
    (s.rating ?? 0) >= w.hiddenGemMinRating &&
    (s.reviewCount ?? 0) > 0 &&
    (s.reviewCount ?? 0) <= w.hiddenGemMaxReviews
  ) {
    breakdown.push({
      label: `${s.rating}★ but only ${s.reviewCount} reviews`,
      points: w.hiddenGem,
    });
  }

  const raw = breakdown.reduce((a, b) => a + b.points, 0);
  return { score: Math.max(0, Math.min(100, Math.round(raw))), breakdown };
}

export function temperature(score: number): "hot" | "warm" | "cold" {
  if (score >= 70) return "hot";
  if (score >= 40) return "warm";
  return "cold";
}
