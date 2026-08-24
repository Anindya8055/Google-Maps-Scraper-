import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const search = await prisma.search.findUnique({
    where: { id },
    include: { leads: { orderBy: { opportunityScore: "desc" } } },
  });
  if (!search) return NextResponse.json({ error: "not found" }, { status: 404 });
  return NextResponse.json(search);
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  await prisma.search.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
