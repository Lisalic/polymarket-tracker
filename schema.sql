-- Polymarket AI Journalist — shared SQLite schema

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS markets (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  url TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS market_data (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  market_id TEXT NOT NULL REFERENCES markets(id) ON DELETE CASCADE,
  snapshot_at TEXT NOT NULL,
  price REAL NOT NULL,
  volume REAL,
  volume_24hr REAL,
  UNIQUE (market_id, snapshot_at)
);

CREATE INDEX IF NOT EXISTS idx_market_data_market_snapshot
  ON market_data (market_id, snapshot_at);

CREATE TABLE IF NOT EXISTS anomalies (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  market_id TEXT NOT NULL REFERENCES markets(id) ON DELETE CASCADE,
  detected_at TEXT NOT NULL,
  trigger_type TEXT NOT NULL,
  details_json TEXT
);

CREATE INDEX IF NOT EXISTS idx_anomalies_market_detected
  ON anomalies (market_id, detected_at);

CREATE TABLE IF NOT EXISTS ai_reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  anomaly_id INTEGER NOT NULL REFERENCES anomalies(id) ON DELETE CASCADE,
  headline TEXT NOT NULL,
  summary TEXT NOT NULL,
  sources_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  model TEXT
);

CREATE INDEX IF NOT EXISTS idx_ai_reports_anomaly
  ON ai_reports (anomaly_id);
