import { prisma } from "./prisma";
import { DEFAULT_WEIGHTS, type ScoreWeights } from "./types";

const WEIGHTS_KEY = "scoreWeights";

export async function getWeights(): Promise<ScoreWeights> {
  const row = await prisma.setting.findUnique({ where: { key: WEIGHTS_KEY } });
  if (!row) return DEFAULT_WEIGHTS;
  try {
    return { ...DEFAULT_WEIGHTS, ...(JSON.parse(row.value) as Partial<ScoreWeights>) };
  } catch {
    return DEFAULT_WEIGHTS;
  }
}

export async function setWeights(w: Partial<ScoreWeights>): Promise<ScoreWeights> {
  const merged = { ...(await getWeights()), ...w };
  const value = JSON.stringify(merged);
  await prisma.setting.upsert({
    where: { key: WEIGHTS_KEY },
    create: { key: WEIGHTS_KEY, value },
    update: { value },
  });
  return merged;
}

export async function trackUsage(provider: string, units: number, cost: number) {
  if (units <= 0) return;
  await prisma.usageEvent.create({ data: { provider, units, cost } });
}

export async function monthlySpend() {
  const start = new Date();
  start.setDate(1);
  start.setHours(0, 0, 0, 0);
  const rows = await prisma.usageEvent.groupBy({
    by: ["provider"],
    where: { createdAt: { gte: start } },
    _sum: { cost: true, units: true },
  });
  return rows.map((r) => ({
    provider: r.provider,
    cost: r._sum.cost ?? 0,
    units: r._sum.units ?? 0,
  }));
}
