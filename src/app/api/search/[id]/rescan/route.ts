import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { runSearch } from "@/lib/runner";
import { DEFAULT_ENRICH, type EnrichConfig } from "@/lib/types";

export const dynamic = "force-dynamic";

/** Toggle/configure scheduled re-scraping for a saved search. */
export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const body = (await req.json()) as { autoRescan?: boolean; rescanDays?: number };
  const search = await prisma.search.update({
    where: { id },
    data: {
      ...(body.autoRescan != null ? { autoRescan: body.autoRescan } : {}),
      ...(body.rescanDays != null ? { rescanDays: Math.max(1, body.rescanDays) } : {}),
    },
  });
  return NextResponse.json(search);
}

/** Re-run this search right now (also used by the "rescrape" button). */
export async function POST(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const search = await prisma.search.findUnique({ where: { id } });
  if (!search) return NextResponse.json({ error: "not found" }, { status: 404 });

  await prisma.search.update({
    where: { id },
    data: { status: "queued", step: "Re-queued…", progress: 0, error: null, lastRescanAt: new Date() },
  });

  const cfg: EnrichConfig = search.enrichConfig ? JSON.parse(search.enrichConfig) : DEFAULT_ENRICH;
  void runSearch(id, cfg);

  return NextResponse.json({ ok: true });
}
