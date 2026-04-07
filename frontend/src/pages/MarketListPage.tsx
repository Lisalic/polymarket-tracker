import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  fetchJson,
  type AnomalyRow,
  type LatestMarket,
  type Summary,
  type YesPreviewPoint,
  type YesPreviewResponse,
} from "../api";
import { YesPreviewSparkline } from "../components/YesPreviewSparkline";
import { formatNum, formatYesPercent } from "../format";

export function MarketListPage() {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [markets, setMarkets] = useState<LatestMarket[]>([]);
  const [anomalies, setAnomalies] = useState<AnomalyRow[]>([]);
  const [yesPreviewByMarket, setYesPreviewByMarket] = useState<
    Record<string, YesPreviewPoint[]>
  >({});

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [s, m, a, yp] = await Promise.all([
        fetchJson<Summary>("/api/summary"),
        fetchJson<{ items: LatestMarket[] }>("/api/markets/latest?limit=100"),
        fetchJson<{ items: AnomalyRow[] }>("/api/anomalies?limit=50"),
        fetchJson<YesPreviewResponse>(
          "/api/markets/yes-preview?limit=100&points=48",
        ),
      ]);
      setSummary(s);
      setMarkets(m.items);
      setAnomalies(a.items);
      const previewMap: Record<string, YesPreviewPoint[]> = {};
      for (const ser of yp.series) {
        previewMap[ser.market_id] = ser.points;
      }
      setYesPreviewByMarket(previewMap);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setSummary(null);
      setMarkets([]);
      setAnomalies([]);
      setYesPreviewByMarket({});
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const showAnomalies =
    (summary != null && summary.anomaly_rows > 0) || anomalies.length > 0;

  return (
    <>
      {error && (
        <div className="error-banner" role="alert">
          {error}
          <div
            style={{ marginTop: "0.5rem", opacity: 0.85, fontSize: "0.85rem" }}
          >
            Run <code className="mono">npm run dev</code> from{" "}
            <code className="mono">frontend/</code> so the dev middleware can
            read SQLite.
            <br />
            Ensure the scanner has written the DB (default{" "}
            <code className="mono">backend/market_data.sqlite</code>, or set{" "}
            <code className="mono">DATABASE_PATH</code> at the repo root).
          </div>
        </div>
      )}

      <div className="toolbar">
        <button type="button" onClick={() => void load()} disabled={loading}>
          {loading ? "Loading…" : "Refresh"}
        </button>
      </div>

      {summary && (
        <div className="stats">
          <div className="stat-card">
            <div className="label">Markets</div>
            <div className="value">{summary.distinct_markets.toLocaleString()}</div>
          </div>
          {summary.anomaly_rows > 0 && (
            <div className="stat-card">
              <div className="label">Anomalies</div>
              <div className="value">{summary.anomaly_rows.toLocaleString()}</div>
            </div>
          )}
        </div>
      )}

      <section className="section">
        <h2>Monitored markets</h2>
        {markets.length === 0 && !loading ? (
          <div className="empty-panel">No market snapshots yet.</div>
        ) : (
          <ul className="markets-tile-grid">
            {markets.map((row) => (
              <li key={row.market_id}>
                <button
                  type="button"
                  className="market-tile"
                  title={row.question ?? "Open market detail"}
                  onClick={() =>
                    navigate(
                      `/market/${encodeURIComponent(row.market_id)}`,
                    )
                  }
                >
                  <span className="market-tile-title">
                    {row.question ?? "—"}
                  </span>
                  <div className="market-tile-spark">
                    <YesPreviewSparkline
                      points={yesPreviewByMarket[row.market_id] ?? []}
                    />
                  </div>
                  <div className="market-tile-yes-block">
                    <span className="market-tile-yes-label">Yes</span>
                    <span className="market-tile-yes-value mono">
                      {formatYesPercent(row.price_yes)}
                    </span>
                  </div>
                  <div className="market-tile-volume">
                    <span className="market-tile-vol-label">Volume</span>
                    <span className="market-tile-vol-value mono">
                      {formatNum(row.volume)}
                    </span>
                  </div>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {showAnomalies && (
        <details className="anomalies-disclosure section">
          <summary>Recent anomalies</summary>
          <div className="table-wrap anomalies-table">
            {anomalies.length === 0 && !loading ? (
              <div className="empty">No anomalies recorded.</div>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>Type</th>
                    <th>Market ID</th>
                    <th>Detected</th>
                    <th>Details</th>
                  </tr>
                </thead>
                <tbody>
                  {anomalies.map((row) => (
                    <tr key={row.id}>
                      <td>
                        <span
                          className={`badge ${row.trigger_type === "volume" ? "badge-volume" : "badge-price"}`}
                        >
                          {row.trigger_type}
                        </span>
                      </td>
                      <td className="mono">{row.market_id}</td>
                      <td className="mono">{row.detected_ts}</td>
                      <td className="mono cell-details">
                        {JSON.stringify(row.details_parsed)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </details>
      )}
    </>
  );
}
