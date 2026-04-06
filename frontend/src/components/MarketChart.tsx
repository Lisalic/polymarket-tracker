"use client";

import {
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ReferenceDot,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { AnomalyRow, SeriesPoint } from "@/lib/queries";

type ChartRow = {
  t: string;
  price: number;
  volume: number | null;
};

function nearestPrice(series: SeriesPoint[], iso: string): number {
  const target = new Date(iso).getTime();
  if (!series.length) return 0;
  let best = series[0]!;
  let bestD = Math.abs(new Date(best.snapshot_at).getTime() - target);
  for (const p of series) {
    const d = Math.abs(new Date(p.snapshot_at).getTime() - target);
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  return best.price;
}

function nearestSnapshotAt(series: SeriesPoint[], iso: string): string {
  const target = new Date(iso).getTime();
  if (!series.length) return iso;
  let best = series[0]!;
  let bestD = Math.abs(new Date(best.snapshot_at).getTime() - target);
  for (const p of series) {
    const d = Math.abs(new Date(p.snapshot_at).getTime() - target);
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  return best.snapshot_at;
}

function buildRows(series: SeriesPoint[]): ChartRow[] {
  return series.map((p) => ({
    t: p.snapshot_at,
    price: p.price,
    volume: p.volume,
  }));
}

function formatTick(iso: string) {
  try {
    const d = new Date(iso);
    return `${d.getMonth() + 1}/${d.getDate()} ${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}`;
  } catch {
    return iso;
  }
}

export function MarketChart({
  series,
  anomalies,
}: {
  series: SeriesPoint[];
  anomalies: AnomalyRow[];
}) {
  const rows = buildRows(series);

  if (rows.length === 0) {
    return (
      <div className="flex h-[320px] items-center justify-center rounded-lg border border-zinc-800 bg-zinc-950/50 font-mono text-sm text-zinc-500">
        No time-series data yet. Wait for the backend to collect snapshots.
      </div>
    );
  }

  return (
    <div className="h-[380px] w-full rounded-lg border border-zinc-800 bg-zinc-950/50 p-2">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={rows} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
          <CartesianGrid stroke="#27272a" strokeDasharray="3 3" />
          <XAxis
            dataKey="t"
            tickFormatter={formatTick}
            stroke="#71717a"
            tick={{ fill: "#a1a1aa", fontSize: 10, fontFamily: "ui-monospace" }}
            minTickGap={24}
          />
          <YAxis
            yAxisId="price"
            domain={[0, 1]}
            tickFormatter={(v) => `${(Number(v) * 100).toFixed(0)}%`}
            stroke="#71717a"
            tick={{ fill: "#a1a1aa", fontSize: 10, fontFamily: "ui-monospace" }}
            width={44}
          />
          <YAxis
            yAxisId="vol"
            orientation="right"
            stroke="#52525b"
            tick={{ fill: "#71717a", fontSize: 10, fontFamily: "ui-monospace" }}
            width={56}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: "#09090b",
              border: "1px solid #27272a",
              borderRadius: 8,
              fontFamily: "ui-monospace, monospace",
              fontSize: 12,
            }}
            labelFormatter={(l) => new Date(String(l)).toLocaleString()}
            formatter={(value, name) => {
              const v = value as number | string | undefined;
              const n = String(name);
              if (n === "price" && v !== undefined)
                return [`${(Number(v) * 100).toFixed(1)}%`, "price"];
              if (n === "volume") return [v ?? "—", "volume"];
              return [v ?? "—", n];
            }}
          />
          <Legend wrapperStyle={{ fontFamily: "ui-monospace, monospace", fontSize: 11 }} />
          <Line
            yAxisId="price"
            type="monotone"
            dataKey="price"
            name="price"
            stroke="#34d399"
            strokeWidth={2}
            dot={false}
            isAnimationActive={false}
          />
          <Line
            yAxisId="vol"
            type="monotone"
            dataKey="volume"
            name="volume"
            stroke="#6366f1"
            strokeWidth={1}
            dot={false}
            isAnimationActive={false}
          />
          {anomalies.map((a) => {
            const xAt = nearestSnapshotAt(series, a.detected_at);
            const yAt = nearestPrice(series, a.detected_at);
            return (
              <ReferenceDot
                key={a.id}
                yAxisId="price"
                x={xAt}
                y={yAt}
                r={7}
                fill="#fbbf24"
                stroke="#f59e0b"
                strokeWidth={2}
              />
            );
          })}
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
