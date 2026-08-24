import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

const KEY = "webhookUrl";

export async function GET() {
  const row = await prisma.setting.findUnique({ where: { key: KEY } });
  return NextResponse.json({ url: row?.value ?? "" });
}

export async function PUT(req: Request) {
  const { url } = (await req.json()) as { url: string };
  if (url) {
    try {
      new URL(url);
    } catch {
      return NextResponse.json({ error: "invalid URL" }, { status: 400 });
    }
  }
  await prisma.setting.upsert({
    where: { key: KEY },
    create: { key: KEY, value: url },
    update: { value: url },
  });
  return NextResponse.json({ ok: true });
}

/** Pushes the given leads to the configured webhook as a single JSON POST. */
export async function POST(req: Request) {
  const { ids } = (await req.json()) as { ids: string[] };
  const row = await prisma.setting.findUnique({ where: { key: KEY } });
  const url = row?.value;
  if (!url) return NextResponse.json({ error: "no webhook URL configured in settings" }, { status: 400 });

  const leads = await prisma.lead.findMany({ where: { id: { in: ids } } });
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ leads, pushedAt: new Date().toISOString() }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) return NextResponse.json({ error: `webhook responded ${res.status}` }, { status: 502 });
  } catch (e) {
    return NextResponse.json(
      { error: `webhook request failed: ${e instanceof Error ? e.message : String(e)}` },
      { status: 502 },
    );
  }
  return NextResponse.json({ ok: true, count: leads.length });
}
