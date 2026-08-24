import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { runSearch } from "@/lib/runner";
import { DEFAULT_ENRICH, type EnrichConfig } from "@/lib/types";

export const dynamic = "force-dynamic";

/**
 * Hit this on a schedule (OS task scheduler / external cron) to re-run every
 * saved search whose autoRescan is on and whose interval has elapsed.
 * Also runs automatically in-process — see src/instrumentation.ts.
 */
export async function POST() {
  const due = await prisma.search.findMany({
    where: {
      autoRescan: true,
      status: { in: ["done", "failed"] },
    },
  });

  const ready = due.filter((s) => {
    const last = s.lastRescanAt ?? s.createdAt;
    const dueAt = new Date(last.getTime() + s.rescanDays * 86_400_000);
    return dueAt <= new Date();
  });

  for (const s of ready) {
    await prisma.search.update({
      where: { id: s.id },
      data: { status: "queued", step: "Scheduled re-scrape…", progress: 0, error: null, lastRescanAt: new Date() },
    });
    const cfg: EnrichConfig = s.enrichConfig ? JSON.parse(s.enrichConfig) : DEFAULT_ENRICH;
    void runSearch(s.id, cfg);
  }

  return NextResponse.json({ triggered: ready.map((s) => ({ id: s.id, query: s.query })) });
}

export async function GET() {
  const scheduled = await prisma.search.findMany({
    where: { autoRescan: true },
    select: { id: true, query: true, location: true, rescanDays: true, lastRescanAt: true, createdAt: true },
  });
  return NextResponse.json(scheduled);
}
