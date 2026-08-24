import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

const ALLOWED = ["status", "notes", "tags", "followUpDate"] as const;

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const body = (await req.json()) as Record<string, unknown>;

  const data: Record<string, unknown> = {};
  for (const key of ALLOWED) {
    if (key in body) {
      data[key] =
        key === "followUpDate" && body[key] ? new Date(body[key] as string) : body[key];
    }
  }
  if (!Object.keys(data).length) {
    return NextResponse.json({ error: "nothing to update" }, { status: 400 });
  }

  // Log status changes to the activity timeline before they're overwritten — the flat `status`
  // column stays as the source of truth for filters/queries, but the transition itself is
  // otherwise lost the moment it's updated again.
  if ("status" in data) {
    const prev = await prisma.lead.findUnique({ where: { id }, select: { status: true } });
    if (prev && prev.status !== data.status) {
      await prisma.activity.create({
        data: {
          leadId: id,
          type: "status_change",
          meta: JSON.stringify({ from: prev.status, to: data.status }),
        },
      });
    }
  }

  const lead = await prisma.lead.update({ where: { id }, data });
  return NextResponse.json(lead);
}
