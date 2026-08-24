"use client";

import { useEffect, useState } from "react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell as PieCell,
  CartesianGrid,
} from "recharts";
import { AppHeader, ErrorBanner, Footnote, Panel, SkeletonRows, Stat } from "@/components/ui";

type DashboardData = {
  totalLeads: number;
  hotLeads: number;
  totalSearches: number;
  byStatus: { status: string; count: number }[];
  avgDRByCategory: { label: string; avgDR: number; count: number }[];
  avgDRByCity: { label: string; avgDR: number; count: number }[];
  scoreBuckets: { label: string; count: number }[];
  spend: { provider: string; cost: number; units: number }[];
};

const BUCKET_COLORS = ["var(--color-cold)", "var(--color-warm)", "var(--color-hot)"];

const tooltipStyle = {
  background: "#121519",
  border: "1px solid #232830",
  borderRadius: 6,
  fontSize: 12,
  fontFamily: "ui-monospace, monospace",
  color: "#e6eaf0",
};

export default function Dashboard() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = () => {
    setError(null);
    fetch("/api/dashboard")
      .then((r) => {
        if (!r.ok) throw new Error(`failed to load dashboard (${r.status})`);
        return r.json();
      })
      .then(setData)
      .catch((e) => setError(e instanceof Error ? e.message : "failed to load dashboard"));
  };

  useEffect(load, []);

  const totalSpend = data?.spend.reduce((a, s) => a + s.cost, 0) ?? 0;

  return (
    <main className="mx-auto max-w-[1400px] px-6 py-8">
      <AppHeader active="dashboard" />

      {error && (
        <div className="mb-4">
          <ErrorBanner message={error} onRetry={load} />
        </div>
      )}

      {!data ? (
        <SkeletonRows count={4} className="h-24" />
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            <Stat label="Total leads" value={data.totalLeads} />
            <Stat label="Hot leads (70+)" value={data.hotLeads} accent />
            <Stat label="Searches run" value={data.totalSearches} />
            <Stat label="Spend this month" value={`$${totalSpend.toFixed(2)}`} />
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Panel title="Leads by opportunity tier">
              <ResponsiveContainer width="100%" height={220}>
                <PieChart>
                  <Pie
                    data={data.scoreBuckets}
                    dataKey="count"
                    nameKey="label"
                    innerRadius={50}
                    outerRadius={85}
                    paddingAngle={2}
                  >
                    {data.scoreBuckets.map((_, i) => (
                      <PieCell key={i} fill={BUCKET_COLORS[i]} stroke="#0d0f12" />
                    ))}
                  </Pie>
                  <Tooltip contentStyle={tooltipStyle} />
                </PieChart>
              </ResponsiveContainer>
              <div className="mt-2 flex justify-center gap-4 text-xs">
                {data.scoreBuckets.map((b, i) => (
                  <span key={b.label} className="flex items-center gap-1.5 text-ink-400">
                    <span className="h-2 w-2 rounded-full" style={{ background: BUCKET_COLORS[i] }} />
                    {b.label}: {b.count}
                  </span>
                ))}
              </div>
            </Panel>

            <Panel title="Pipeline status">
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={data.byStatus} layout="vertical" margin={{ left: 10 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#232830" horizontal={false} />
                  <XAxis type="number" tick={{ fill: "#7b8595", fontSize: 11 }} stroke="#363d48" />
                  <YAxis
                    type="category"
                    dataKey="status"
                    tick={{ fill: "#a6b0be", fontSize: 11 }}
                    stroke="#363d48"
                    width={70}
                  />
                  <Tooltip contentStyle={tooltipStyle} cursor={{ fill: "#171b21" }} />
                  <Bar dataKey="count" fill="var(--color-amber-accent)" radius={[0, 3, 3, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </Panel>

            <Panel title="Avg Domain Rating by category">
              <ResponsiveContainer width="100%" height={260}>
                <BarChart data={data.avgDRByCategory} margin={{ left: -20 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#232830" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fill: "#7b8595", fontSize: 10 }}
                    stroke="#363d48"
                    angle={-30}
                    textAnchor="end"
                    height={60}
                  />
                  <YAxis tick={{ fill: "#7b8595", fontSize: 11 }} stroke="#363d48" />
                  <Tooltip contentStyle={tooltipStyle} cursor={{ fill: "#171b21" }} />
                  <Bar dataKey="avgDR" fill="var(--color-amber-accent)" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
              <Footnote>Domain Rating by Ahrefs</Footnote>
            </Panel>

            <Panel title="Avg Domain Rating by city">
              <ResponsiveContainer width="100%" height={260}>
                <BarChart data={data.avgDRByCity} margin={{ left: -20 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#232830" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fill: "#7b8595", fontSize: 10 }}
                    stroke="#363d48"
                    angle={-30}
                    textAnchor="end"
                    height={60}
                  />
                  <YAxis tick={{ fill: "#7b8595", fontSize: 11 }} stroke="#363d48" />
                  <Tooltip contentStyle={tooltipStyle} cursor={{ fill: "#171b21" }} />
                  <Bar dataKey="avgDR" fill="var(--color-amber-accent)" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
              <Footnote>Domain Rating by Ahrefs</Footnote>
            </Panel>
          </div>

          <Panel title="API credits spent this month">
            {data.spend.length === 0 ? (
              <p className="text-sm text-ink-400">No usage yet.</p>
            ) : (
              <table className="w-full text-sm">
                <thead className="text-xs uppercase text-ink-400">
                  <tr>
                    <th className="pb-2 text-left">Provider</th>
                    <th className="pb-2 text-right">Calls</th>
                    <th className="pb-2 text-right">Cost</th>
                  </tr>
                </thead>
                <tbody>
                  {data.spend.map((s) => (
                    <tr key={s.provider} className="border-t border-ink-800">
                      <td className="py-1.5 capitalize">{s.provider}</td>
                      <td className="py-1.5 text-right tabular-nums text-ink-400">{s.units}</td>
                      <td className="py-1.5 text-right tabular-nums text-amber-accent">${s.cost.toFixed(3)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Panel>
        </div>
      )}
    </main>
  );
}
