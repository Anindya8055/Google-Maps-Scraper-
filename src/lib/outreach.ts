export function hasAnthropicKey() {
  return Boolean(process.env.ANTHROPIC_API_KEY);
}

export type OutreachInput = {
  name: string;
  category: string | null;
  city: string | null;
  website: string | null;
  domainRating: number | null;
  hasSSL: boolean | null;
  pageSpeed: number | null;
  isDIYBuilder: boolean | null;
  builder: string | null;
  rating: number | null;
  reviewCount: number | null;
  scoreBreakdown: { label: string; points: number }[];
};

const SIGN_OFF =
  "\n\nIf this isn't useful to you, reply STOP and I won't follow up again.";

/** Deterministic fallback used when no ANTHROPIC_API_KEY is configured. */
function templateDraft(lead: OutreachInput): string {
  const pains: string[] = [];
  if (!lead.website) pains.push("you don't have a website Google can send people to");
  else {
    if (lead.domainRating != null && lead.domainRating < 15)
      pains.push("your site has almost no search authority (Domain Rating by Ahrefs)");
    if (lead.hasSSL === false) pains.push("your site isn't even loading over HTTPS");
    if (lead.pageSpeed != null && lead.pageSpeed < 50)
      pains.push(`your site scores ${lead.pageSpeed}/100 on Google's own speed test`);
    if (lead.isDIYBuilder) pains.push(`it's running on ${lead.builder ?? "a DIY builder"}`);
  }
  const hook =
    pains.length > 0
      ? `I noticed ${pains[0]}${pains[1] ? ` — and ${pains[1]}` : ""}.`
      : `I came across ${lead.name} while researching ${lead.category ?? "local businesses"} in ${lead.city ?? "your area"}.`;

  const gem =
    lead.rating != null && lead.rating >= 4.3 && (lead.reviewCount ?? 0) > 0 && (lead.reviewCount ?? 0) <= 60
      ? ` A ${lead.rating}-star business with only ${lead.reviewCount} reviews is exactly the kind of place that's underrated online — that's fixable.`
      : "";

  return (
    `Hi ${lead.name} team,\n\n${hook}${gem}\n\nI help local businesses fix exactly this kind of thing — happy to send over ` +
    `two or three concrete, no-obligation suggestions if you're open to it.${SIGN_OFF}`
  );
}

export async function generateOutreach(lead: OutreachInput): Promise<{ draft: string; source: "ai" | "template" }> {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return { draft: templateDraft(lead), source: "template" };

  const painPoints = lead.scoreBreakdown.map((b) => b.label).join("; ") || "no major weaknesses on file";

  try {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": key,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: "claude-sonnet-5",
        max_tokens: 300,
        messages: [
          {
            role: "user",
            content:
              `Write a short (under 120 words), specific, non-salesy first-touch cold email to a local business owner, offering SEO/web help. ` +
              `Business: ${lead.name} (${lead.category ?? "local business"}, ${lead.city ?? "unknown city"}). ` +
              `Website: ${lead.website ?? "none"}. Specific weak points found: ${painPoints}. ` +
              `Rating: ${lead.rating ?? "n/a"} stars, ${lead.reviewCount ?? 0} reviews. ` +
              `Open with the single most concrete, provable weak point — don't list all of them. No subject line, no greeting fluff, no "I hope this finds you well". ` +
              `End with exactly this opt-out line on its own line: "If this isn't useful to you, reply STOP and I won't follow up again."`,
          },
        ],
      }),
      signal: AbortSignal.timeout(30_000),
    });

    if (!res.ok) return { draft: templateDraft(lead), source: "template" };
    const json = (await res.json()) as { content?: { type: string; text?: string }[] };
    const text = json.content?.find((c) => c.type === "text")?.text?.trim();
    return text ? { draft: text, source: "ai" } : { draft: templateDraft(lead), source: "template" };
  } catch {
    return { draft: templateDraft(lead), source: "template" };
  }
}
