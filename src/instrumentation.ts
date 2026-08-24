/**
 * Runs once when the Next.js server starts. Ticks hourly and re-runs any
 * saved search with autoRescan on whose interval has elapsed — this is what
 * makes "Scheduled re-scrape" actually scheduled without external cron.
 * For serverless/edge deployments this hook never fires long-running timers,
 * so also hit POST /api/cron/rescan from an external scheduler in that case.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  const TICK_MS = 60 * 60 * 1000;

  const tick = async () => {
    try {
      const { prisma } = await import("@/lib/prisma");
      const { runSearch } = await import("@/lib/runner");
      const { DEFAULT_ENRICH } = await import("@/lib/types");

      const due = await prisma.search.findMany({
        where: { autoRescan: true, status: { in: ["done", "failed"] } },
      });
      const ready = due.filter((s) => {
        const last = s.lastRescanAt ?? s.createdAt;
        return new Date(last.getTime() + s.rescanDays * 86_400_000) <= new Date();
      });
      for (const s of ready) {
        await prisma.search.update({
          where: { id: s.id },
          data: { status: "queued", step: "Scheduled re-scrape…", progress: 0, error: null, lastRescanAt: new Date() },
        });
        void runSearch(s.id, s.enrichConfig ? JSON.parse(s.enrichConfig) : DEFAULT_ENRICH);
      }
    } catch (err) {
      console.error("[scheduled-rescan] tick failed:", err);
    }
  };

  setInterval(tick, TICK_MS);
  void tick();
}
