import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { monthlySpend } from "@/lib/settings";

export const dynamic = "force-dynamic";

export async function GET() {
  const [totalLeads, hotLeads, byStatus, allLeads, spend, searches] = await Promise.all([
    prisma.lead.count(),
    prisma.lead.count({ where: { opportunityScore: { gte: 70 } } }),
    prisma.lead.groupBy({ by: ["status"], _count: { _all: true } }),
    prisma.lead.findMany({
      select: { category: true, city: true, domainRating: true, opportunityScore: true },
    }),
    monthlySpend(),
    prisma.search.count(),
  ]);

  function avgBy(key: "category" | "city") {
    const groups = new Map<string, { sum: number; n: number }>();
    for (const l of allLeads) {
      const k = (l[key] || "Unknown").trim();
      const dr = l.domainRating;
      if (dr == null) continue;
      const g = groups.get(k) ?? { sum: 0, n: 0 };
      g.sum += dr;
      g.n += 1;
      groups.set(k, g);
    }
    return Array.from(groups.entries())
      .map(([label, { sum, n }]) => ({ label, avgDR: Math.round((sum / n) * 10) / 10, count: n }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 10);
  }

  const scoreBuckets = [
    { label: "Cold (0-39)", count: allLeads.filter((l) => l.opportunityScore < 40).length },
    {
      label: "Warm (40-69)",
      count: allLeads.filter((l) => l.opportunityScore >= 40 && l.opportunityScore < 70).length,
    },
    { label: "Hot (70+)", count: allLeads.filter((l) => l.opportunityScore >= 70).length },
  ];

  return NextResponse.json({
    totalLeads,
    hotLeads,
    totalSearches: searches,
    byStatus: byStatus.map((s) => ({ status: s.status, count: s._count._all })),
    avgDRByCategory: avgBy("category"),
    avgDRByCity: avgBy("city"),
    scoreBuckets,
    spend,
  });
}
