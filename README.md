# AI Journalist — Polymarket monitor

A small monorepo that watches selected [Polymarket](https://polymarket.com) markets via the public [Gamma API](https://docs.polymarket.com/developers/gamma-markets-api/fetch-markets-guide), stores price and volume snapshots in SQLite, flags statistical anomalies, and (optionally) runs a **Tavily** web search plus **Groq** LLM pass to draft short “wire service” explanations. A **Next.js** dashboard reads the same database file in read-only mode and charts the series with anomaly markers.

## Repository layout

| Path | Role |
|------|------|
| [`schema.sql`](schema.sql) | SQLite tables and indexes (applied by the backend on first run) |
| [`backend/main.py`](backend/main.py) | Polling daemon (APScheduler + requests + optional Groq/Tavily) |
| [`frontend/`](frontend/) | Next.js App Router UI + `/api/markets` JSON |
| [`data/`](data/) | Default location for the shared `.sqlite` file (ignored by git) |

## Prerequisites

- Python **3.11+** (tested with 3.14 locally)
- Node **20+** and npm

## Environment variables

Copy [`.env.example`](.env.example) to **`.env` at the repository root** (the backend loads this file automatically).

| Variable | Required | Description |
|----------|----------|-------------|
| `DATABASE_PATH` | No | SQLite file path. Default: `data/polymarket_journal.sqlite` under the repo root. Relative paths are resolved from the repo root, not the shell cwd. |
| `MARKET_SLUGS` | Yes* | Comma-separated Polymarket market **slugs** (from Gamma / the site URL). *Required for useful polling; daemon warns if empty. |
| `POLL_INTERVAL_MINUTES` | No | Default `5`. |
| `GROQ_API_KEY` | No | If missing, polling still runs but the investigation step is skipped. |
| `TAVILY_API_KEY` | No | Same as above. |
| `GROQ_MODEL` | No | Default `llama-3.3-70b-versatile`. |
| `PRICE_SHOCK_ABS_THRESHOLD` | No | Absolute probability move to flag (default `0.10`). |
| `VOLUME_SPIKE_MULTIPLIER` | No | Latest volume delta vs median prior delta (default `3.0`). |
| `ANOMALY_COOLDOWN_MINUTES` | No | Per market + trigger type (default `60`). |

**Frontend:** copy [`frontend/.env.example`](frontend/.env.example) to `frontend/.env.local` and set `DATABASE_PATH` to the **same** database file. Use an absolute path if you prefer (recommended in production).

## Run the backend

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -r requirements.txt
python main.py
```

Keep this process running. On first start it creates the DB (under `data/` by default), enables WAL mode, performs an immediate poll, then repeats on the interval.

### Volume and anomalies

Gamma’s `volume` field is treated as a **cumulative** (or otherwise monotonic) liquidity/volume figure: the daemon stores **deltas between snapshots** to detect spikes. Price shocks compare the latest snapshot to the previous one using both an absolute threshold (e.g. 10 points on a 0–1 scale) and a relative move (≥10% vs the prior price when the prior is above a small floor).

## Run the frontend

In a **second** terminal:

```bash
cd frontend
cp .env.example .env.local   # edit DATABASE_PATH to match the backend
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). The home page lists active markets; each card links to a detail page with a **Recharts** time series (price + volume) and **gold reference dots** at anomaly timestamps (snapped to the nearest stored snapshot). AI-generated headlines and sources appear when the daemon has successfully run Tavily + Groq for an anomaly.

### API routes (read-only)

- `GET /api/markets` — list markets with last snapshot fields  
- `GET /api/markets/[id]` — full series, anomalies, and nested `ai_reports`

## Running both processes

Use two terminals (or a process manager). The backend must run at least once before the frontend can open the database file. With WAL enabled, concurrent reads from Next.js and writes from Python are normally safe; keep `DATABASE_PATH` identical in both environments.

## Local notes

- [`progress.md`](progress.md) is listed in [`.gitignore`](.gitignore) for local “next steps” notes and is not committed.
- SQLite files under `data/` are gitignored; only [`data/.gitkeep`](data/.gitkeep) is tracked.
