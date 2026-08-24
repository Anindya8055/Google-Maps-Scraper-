import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { rootDomain } from "@/lib/enrich";

export const dynamic = "force-dynamic";

export async function GET() {
  const rows = await prisma.blacklist.findMany({ orderBy: { createdAt: "desc" } });
  return NextResponse.json(rows);
}

export async function POST(req: Request) {
  const body = (await req.json()) as { domain?: string; reason?: string };
  const domain = rootDomain(body.domain);
  if (!domain) return NextResponse.json({ error: "invalid domain" }, { status: 400 });
  const row = await prisma.blacklist.upsert({
    where: { domain },
    create: { domain, reason: body.reason || null },
    update: { reason: body.reason || undefined },
  });
  return NextResponse.json(row);
}

export async function DELETE(req: Request) {
  const { id } = (await req.json()) as { id: string };
  await prisma.blacklist.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
