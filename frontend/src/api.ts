export type Summary = {
  snapshot_rows: number;
  distinct_markets: number;
  anomaly_rows: number;
  latest_snapshot_ts: string | null;
};

export type LatestMarket = {
  market_id: string;
  event_id: string | null;
  question: string | null;
  tag: string | null;
  volume: number | null;
  liquidity: number | null;
  price_yes: number | null;
  price_no: number | null;
  timestamp: string;
};

export type AnomalyRow = {
  id: number;
  market_id: string;
  detected_ts: string;
  trigger_type: string;
  details_parsed: Record<string, unknown>;
};

export type HistoryRow = {
  timestamp: string;
  price_yes: number | null;
  price_no: number | null;
  volume: number | null;
  liquidity: number | null;
};

export type YesPreviewPoint = {
  timestamp: string;
  price_yes: number | null;
};

export type YesPreviewSeries = {
  market_id: string;
  points: YesPreviewPoint[];
};

export type YesPreviewResponse = {
  series: YesPreviewSeries[];
};

export async function fetchJson<T>(path: string): Promise<T> {
  const r = await fetch(path);
  if (!r.ok) {
    let text = await r.text();
    try {
      const j = JSON.parse(text) as { error?: string; path?: string };
      if (j.error) {
        text = j.path ? `${j.error} (${j.path})` : j.error;
      }
    } catch {
      /* use raw text */
    }
    throw new Error(text || r.statusText);
  }
  return r.json() as Promise<T>;
}
