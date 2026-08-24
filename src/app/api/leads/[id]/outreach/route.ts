import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { generateOutreach } from "@/lib/outreach";

export const dynamic = "force-dynamic";

export async function POST(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const lead = await prisma.lead.findUnique({ where: { id } });
  if (!lead) return NextResponse.json({ error: "not found" }, { status: 404 });

  let breakdown: { label: string; points: number }[] = [];
  try {
    breakdown = JSON.parse(lead.scoreBreakdown ?? "[]");
  } catch {
    /* ignore malformed breakdown */
  }

  const { draft, source } = await generateOutreach({
    name: lead.name,
    category: lead.category,
    city: lead.city,
    website: lead.website,
    domainRating: lead.domainRating,
    hasSSL: lead.hasSSL,
    pageSpeed: lead.pageSpeed,
    isDIYBuilder: lead.isDIYBuilder,
    builder: lead.builder,
    rating: lead.rating,
    reviewCount: lead.reviewCount,
    scoreBreakdown: breakdown,
  });

  const updated = await prisma.lead.update({
    where: { id },
    data: { outreachDraft: draft },
  });

  return NextResponse.json({ lead: updated, source });
}
