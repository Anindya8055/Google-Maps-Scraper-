import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

const COLUMNS = [
  "name",
  "category",
  "opportunityScore",
  "rating",
  "reviewCount",
  "domainRating",
  "hasSSL",
  "pageSpeed",
  "builder",
  "website",
  "email",
  "phone",
  "address",
  "status",
  "mapsUrl",
] as const;

function csvCell(v: unknown) {
  if (v == null) return "";
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export async function POST(req: Request) {
  const { ids, searchId } = (await req.json()) as { ids?: string[]; searchId?: string };

  const leads = await prisma.lead.findMany({
    where: ids?.length ? { id: { in: ids } } : searchId ? { searchId } : {},
    orderBy: { opportunityScore: "desc" },
  });

  const rows = [
    COLUMNS.join(","),
    ...leads.map((l) =>
      COLUMNS.map((c) => csvCell((l as Record<string, unknown>)[c])).join(","),
    ),
  ].join("\n");

  return new Response(rows, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="leadmap-${Date.now()}.csv"`,
    },
  });
}
