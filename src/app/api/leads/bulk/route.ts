import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { rootDomain } from "@/lib/enrich";

export const dynamic = "force-dynamic";

/**
 * Bulk lead actions used by the results table's selection toolbar.
 * action: "status" | "tag" | "untag" | "blacklist" | "markClient"
 */
export async function POST(req: Request) {
  const body = (await req.json()) as {
    ids: string[];
    action: "status" | "tag" | "untag" | "blacklist" | "markClient";
    value?: string;
  };
  const { ids, action, value } = body;
  if (!ids?.length) return NextResponse.json({ error: "ids required" }, { status: 400 });

  if (action === "status") {
    if (!value) return NextResponse.json({ error: "value required" }, { status: 400 });
    await prisma.lead.updateMany({ where: { id: { in: ids } }, data: { status: value } });
  } else if (action === "tag" || action === "untag") {
    if (!value?.trim()) return NextResponse.json({ error: "value required" }, { status: 400 });
    const tag = value.trim();
    const leads = await prisma.lead.findMany({ where: { id: { in: ids } } });
    await Promise.all(
      leads.map((l) => {
        const current = (l.tags ?? "").split(",").map((t) => t.trim()).filter(Boolean);
        const next =
          action === "tag"
            ? Array.from(new Set([...current, tag]))
            : current.filter((t) => t !== tag);
        return prisma.lead.update({ where: { id: l.id }, data: { tags: next.join(",") } });
      }),
    );
  } else if (action === "blacklist") {
    const leads = await prisma.lead.findMany({ where: { id: { in: ids } } });
    const domains = Array.from(
      new Set(leads.map((l) => rootDomain(l.website)).filter((d): d is string => Boolean(d))),
    );
    await Promise.all(
      domains.map((domain) =>
        prisma.blacklist.upsert({
          where: { domain },
          create: { domain, reason: "bulk blacklist from results table" },
          update: {},
        }),
      ),
    );
    return NextResponse.json({ ok: true, blacklisted: domains.length });
  } else if (action === "markClient") {
    const leads = await prisma.lead.findMany({ where: { id: { in: ids } } });
    const domains = Array.from(
      new Set(leads.map((l) => rootDomain(l.website)).filter((d): d is string => Boolean(d))),
    );
    await Promise.all(
      leads.map((l) =>
        rootDomain(l.website)
          ? prisma.client.upsert({
              where: { domain: rootDomain(l.website)! },
              create: { domain: rootDomain(l.website)!, name: l.name },
              update: {},
            })
          : null,
      ),
    );
    // Not a prospect anymore — drop them out of results now, not just future scrapes.
    await prisma.lead.deleteMany({ where: { id: { in: ids } } });
    return NextResponse.json({ ok: true, marked: domains.length });
  } else {
    return NextResponse.json({ error: "unknown action" }, { status: 400 });
  }

  return NextResponse.json({ ok: true, count: ids.length });
}
