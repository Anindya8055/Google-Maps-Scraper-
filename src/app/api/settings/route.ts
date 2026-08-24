import { NextResponse } from "next/server";
import { getWeights, setWeights, monthlySpend } from "@/lib/settings";
import type { ScoreWeights } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET() {
  const [weights, spend] = await Promise.all([getWeights(), monthlySpend()]);
  return NextResponse.json({
    weights,
    spend,
    keys: {
      apify: Boolean(process.env.APIFY_TOKEN),
      ahrefs: Boolean(process.env.AHREFS_API_KEY),
      pagespeed: Boolean(process.env.PAGESPEED_API_KEY),
      anthropic: Boolean(process.env.ANTHROPIC_API_KEY),
    },
  });
}

export async function PUT(req: Request) {
  const body = (await req.json()) as Partial<ScoreWeights>;
  return NextResponse.json(await setWeights(body));
}
