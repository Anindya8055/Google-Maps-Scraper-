import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

/** All leads across every search — powers the CRM pipeline board. */
export async function GET() {
  const leads = await prisma.lead.findMany({
    orderBy: { updatedAt: "desc" },
    include: { search: { select: { query: true, location: true } } },
  });
  return NextResponse.json(leads);
}
