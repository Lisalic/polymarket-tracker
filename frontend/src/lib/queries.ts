import { openReadonlyDb } from "@/lib/db";

export type MarketRow = {
  id: string;
  slug: string;
  title: string;
  url: string;
  active: number;
  updated_at: string;
  last_price: number | null;
  last_volume: number | null;
  last_snapshot_at: string | null;
};

export function getMarketsList(): MarketRow[] {
  const db = openReadonlyDb();
  try {
    return db
      .prepare(
        `
        SELECT
          m.id,
          m.slug,
          m.title,
          m.url,
          m.active,
          m.updated_at,
          (SELECT price FROM market_data md
           WHERE md.market_id = m.id
           ORDER BY md.snapshot_at DESC LIMIT 1) AS last_price,
          (SELECT volume FROM market_data md
           WHERE md.market_id = m.id
           ORDER BY md.snapshot_at DESC LIMIT 1) AS last_volume,
          (SELECT snapshot_at FROM market_data md
           WHERE md.market_id = m.id
           ORDER BY md.snapshot_at DESC LIMIT 1) AS last_snapshot_at
        FROM markets m
        WHERE m.active = 1
        ORDER BY m.title COLLATE NOCASE
        `,
      )
      .all() as MarketRow[];
  } finally {
    db.close();
  }
}

export type SeriesPoint = {
  snapshot_at: string;
  price: number;
  volume: number | null;
  volume_24hr: number | null;
};

export type AnomalyRow = {
  id: number;
  detected_at: string;
  trigger_type: string;
  details_json: string | null;
  reports: Array<{
    id: number;
    headline: string;
    summary: string;
    sources_json: string;
    created_at: string;
    model: string | null;
  }>;
};

export function getMarketDetail(marketId: string): {
  market: Record<string, unknown>;
  series: SeriesPoint[];
  anomalies: AnomalyRow[];
} | null {
  const db = openReadonlyDb();
  try {
    const market = db
      .prepare(
        `SELECT id, slug, title, url, active, updated_at FROM markets WHERE id = ?`,
      )
      .get(marketId) as Record<string, unknown> | undefined;

    if (!market) return null;

    const series = db
      .prepare(
        `
        SELECT snapshot_at, price, volume, volume_24hr
        FROM market_data
        WHERE market_id = ?
        ORDER BY snapshot_at ASC
        `,
      )
      .all(marketId) as SeriesPoint[];

    const anomalies = db
      .prepare(
        `
        SELECT id, detected_at, trigger_type, details_json
        FROM anomalies
        WHERE market_id = ?
        ORDER BY detected_at ASC
        `,
      )
      .all(marketId) as Array<{
        id: number;
        detected_at: string;
        trigger_type: string;
        details_json: string | null;
      }>;

    const reportsStmt = db.prepare(
      `
      SELECT id, headline, summary, sources_json, created_at, model
      FROM ai_reports
      WHERE anomaly_id = ?
      ORDER BY created_at DESC
      `,
    );

    const anomaliesWithReports: AnomalyRow[] = anomalies.map((a) => ({
      ...a,
      reports: reportsStmt.all(a.id) as AnomalyRow["reports"],
    }));

    return { market, series, anomalies: anomaliesWithReports };
  } finally {
    db.close();
  }
}
