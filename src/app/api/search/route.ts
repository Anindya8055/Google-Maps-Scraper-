import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { runSearch } from "@/lib/runner";
import { DEFAULT_ENRICH, APIFY_COST_PER_PLACE, type EnrichConfig } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET() {
  const searches = await prisma.search.findMany({
    orderBy: { createdAt: "desc" },
    take: 25,
    include: { _count: { select: { leads: true } } },
  });
  return NextResponse.json(searches);
}

export async function POST(req: Request) {
  const body = (await req.json()) as {
    query?: string;
    location?: string;
    resultCount?: number;
    enrich?: Partial<EnrichConfig>;
  };

  const query = body.query?.trim();
  if (!query) {
    return NextResponse.json({ error: "query is required" }, { status: 400 });
  }
  const resultCount = Math.max(1, Math.min(500, body.resultCount ?? 20));
  const enrich: EnrichConfig = { ...DEFAULT_ENRICH, ...body.enrich };

  const search = await prisma.search.create({
    data: {
      query,
      location: body.location?.trim() || null,
      resultCount,
      enrichConfig: JSON.stringify(enrich),
      costEstimate: resultCount * APIFY_COST_PER_PLACE,
    },
  });

  // Fire and forget — the client polls /api/search/[id] for progress.
  void runSearch(search.id, enrich);

  return NextResponse.json({ id: search.id }, { status: 202 });
}
