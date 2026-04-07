import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  Area,
  AreaChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { fetchJson, type HistoryRow, type LatestMarket } from "../api";
import { formatNum, formatYesNo } from "../format";

type ChartPoint = {
  t: number;
  price_yes: number | null;
  price_no: number | null;
  volume: number | null;
  liquidity: number | null;
};

const tooltipStyle = {
  backgroundColor: "var(--surface2)",
  border: "1px solid var(--border)",
  borderRadius: "8px",
  fontSize: "0.8rem",
  color: "var(--text)",
};

const legendStyle = { color: "var(--muted)", fontSize: "0.8rem" };

function toChartRows(items: HistoryRow[]): ChartPoint[] {
  return items.map((row) => ({
    t: Date.parse(row.timestamp),
    price_yes: row.price_yes,
    price_no: row.price_no,
    volume: row.volume,
    liquidity: row.liquidity,
  }));
}

function tickTime(v: number): string {
  if (!Number.isFinite(v)) return "";
  return new Date(v).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function MarketDetailPage() {
  const { marketId: rawId } = useParams<{ marketId: string }>();
  const marketId = rawId ? decodeURIComponent(rawId) : "";

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<HistoryRow[]>([]);
  const [latestMeta, setLatestMeta] = useState<LatestMarket | null>(null);

  const load = useCallback(async () => {
    if (!marketId) return;
    setLoading(true);
    setError(null);
    try {
      const historyUrl = `/api/markets/history?market_id=${encodeURIComponent(marketId)}&limit=2000`;
      const [h, latestRes] = await Promise.all([
        fetchJson<{ items: HistoryRow[] }>(historyUrl),
        fetchJson<{ items: LatestMarket[] }>("/api/markets/latest?limit=500"),
      ]);
      setHistory(h.items);
      const meta = latestRes.items.find((m) => m.market_id === marketId) ?? null;
      setLatestMeta(meta);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setHistory([]);
      setLatestMeta(null);
    } finally {
      setLoading(false);
    }
  }, [marketId]);

  useEffect(() => {
    void load();
  }, [load]);

  const chartData = useMemo(() => toChartRows(history), [history]);

  const lastRow = history.length > 0 ? history[history.length - 1] : null;

  if (!marketId) {
    return (
      <div className="detail-empty">
        <p>Invalid market.</p>
        <Link to="/">Back to dashboard</Link>
      </div>
    );
  }

  const title = latestMeta?.question ?? `Market ${marketId}`;
  const displayLiquidity =
    latestMeta?.liquidity ?? lastRow?.liquidity ?? null;
  const displayYes = latestMeta?.price_yes ?? lastRow?.price_yes ?? null;
  const displayNo = latestMeta?.price_no ?? lastRow?.price_no ?? null;
  const displayVol = latestMeta?.volume ?? lastRow?.volume ?? null;

  return (
    <div className="market-detail">
      <nav className="detail-nav">
        <Link to="/" className="back-link">
          ← Monitored markets
        </Link>
        <button
          type="button"
          className="detail-refresh"
          onClick={() => void load()}
          disabled={loading}
        >
          {loading ? "Loading…" : "Refresh"}
        </button>
      </nav>

      {error && (
        <div className="error-banner" role="alert">
          {error}
        </div>
      )}

      <header className="detail-header">
        <h2 className="detail-title">{title}</h2>
        <dl className="detail-meta">
          <div>
            <dt>Yes / No</dt>
            <dd className="mono">{formatYesNo(displayYes, displayNo)}</dd>
          </div>
          <div>
            <dt>Volume</dt>
            <dd className="mono">{formatNum(displayVol)}</dd>
          </div>
          <div>
            <dt>Liquidity</dt>
            <dd className="mono">{formatNum(displayLiquidity)}</dd>
          </div>
          <div>
            <dt>Market ID</dt>
            <dd className="mono wrap-id">{marketId}</dd>
          </div>
          {latestMeta?.event_id && (
            <div>
              <dt>Event ID</dt>
              <dd className="mono wrap-id">{latestMeta.event_id}</dd>
            </div>
          )}
        </dl>
      </header>

      {history.length === 0 && !loading ? (
        <div className="empty-panel">
          No history in the database for this market yet (or market id does not
          match snapshots).
        </div>
      ) : (
        <div className="charts-stack">
          <section className="chart-panel">
            <h3 className="chart-heading">Price over time</h3>
            <div className="chart-box">
              {chartData.length > 0 && (
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={chartData} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                    <XAxis
                      dataKey="t"
                      type="number"
                      domain={["dataMin", "dataMax"]}
                      tickFormatter={tickTime}
                      stroke="var(--muted)"
                      tick={{ fill: "var(--muted)", fontSize: 11 }}
                    />
                    <YAxis
                      domain={[0, 1]}
                      stroke="var(--muted)"
                      tick={{ fill: "var(--muted)", fontSize: 11 }}
                      width={36}
                    />
                    <Tooltip
                      labelFormatter={(v) =>
                        typeof v === "number" && Number.isFinite(v)
                          ? new Date(v).toLocaleString()
                          : String(v)
                      }
                      contentStyle={tooltipStyle}
                    />
                    <Legend wrapperStyle={legendStyle} />
                    <Line
                      type="monotone"
                      dataKey="price_yes"
                      name="Yes"
                      stroke="var(--accent)"
                      strokeWidth={2}
                      dot={false}
                      connectNulls
                    />
                    <Line
                      type="monotone"
                      dataKey="price_no"
                      name="No"
                      stroke="var(--price)"
                      strokeWidth={2}
                      dot={false}
                      connectNulls
                    />
                  </LineChart>
                </ResponsiveContainer>
              )}
            </div>
          </section>

          <section className="chart-panel">
            <h3 className="chart-heading">Volume over time</h3>
            <div className="chart-box">
              {chartData.length > 0 && (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={chartData} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                    <XAxis
                      dataKey="t"
                      type="number"
                      domain={["dataMin", "dataMax"]}
                      tickFormatter={tickTime}
                      stroke="var(--muted)"
                      tick={{ fill: "var(--muted)", fontSize: 11 }}
                    />
                    <YAxis
                      stroke="var(--muted)"
                      tick={{ fill: "var(--muted)", fontSize: 11 }}
                      width={52}
                    />
                    <Tooltip
                      labelFormatter={(v) =>
                        typeof v === "number" && Number.isFinite(v)
                          ? new Date(v).toLocaleString()
                          : String(v)
                      }
                      contentStyle={tooltipStyle}
                    />
                    <Area
                      type="monotone"
                      dataKey="volume"
                      name="Volume"
                      stroke="var(--volume)"
                      fill="var(--volume)"
                      fillOpacity={0.2}
                      strokeWidth={2}
                      connectNulls
                    />
                  </AreaChart>
                </ResponsiveContainer>
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
