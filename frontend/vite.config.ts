import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import type { Connect } from "vite";
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import Database from "better-sqlite3";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function resolveDbPath(env: Record<string, string>, repoRoot: string): string {
  const fromEnv = env.DATABASE_PATH;
  if (fromEnv?.trim()) {
    return path.isAbsolute(fromEnv) ? fromEnv : path.resolve(repoRoot, fromEnv);
  }
  return path.join(repoRoot, "backend", "market_data.sqlite");
}

function sendJson(
  res: Connect.ServerResponse,
  status: number,
  body: unknown
): void {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(body));
}

function sqliteApiMiddleware(repoRoot: string, mode: string): Connect.NextHandleFunction {
  const env = loadEnv(mode, repoRoot, "");
  const dbPath = resolveDbPath(env, repoRoot);
  let db: Database.Database | null = null;

  const getDb = (): Database.Database | null => {
    if (!fs.existsSync(dbPath)) {
      return null;
    }
    if (!db) {
      db = new Database(dbPath, { readonly: true, fileMustExist: true });
    }
    return db;
  };

  return (req, res, next) => {
    const rawUrl = req.url ?? "/";
    if (!rawUrl.startsWith("/api/")) {
      return next();
    }

    const pathname = new URL(rawUrl, "http://vite.local").pathname;

    try {
      if (pathname === "/api/summary") {
        const conn = getDb();
        if (!conn) {
          return sendJson(res, 503, {
            error: "Database file not found",
            path: dbPath,
          });
        }
        const row = conn
          .prepare(
            `SELECT
              (SELECT COUNT(*) FROM market_snapshots) AS snapshot_rows,
              (SELECT COUNT(DISTINCT market_id) FROM market_snapshots) AS distinct_markets,
              (SELECT MAX(timestamp) FROM market_snapshots) AS latest_snapshot_ts`
          )
          .get() as {
          snapshot_rows: number;
          distinct_markets: number;
          latest_snapshot_ts: string | null;
        };
        return sendJson(res, 200, {
          snapshot_rows: row.snapshot_rows,
          distinct_markets: row.distinct_markets,
          anomaly_rows: 0,
          latest_snapshot_ts: row.latest_snapshot_ts,
        });
      }

      if (pathname === "/api/markets/latest") {
        const conn = getDb();
        if (!conn) {
          return sendJson(res, 503, {
            error: "Database file not found",
            path: dbPath,
          });
        }
        const limitParam = new URL(rawUrl, "http://vite.local").searchParams.get("limit");
        const limit = Math.min(500, Math.max(1, parseInt(limitParam ?? "100", 10) || 100));
        const rows = conn
          .prepare(
            `SELECT s.market_id, s.event_id, s.question, s.tag, s.volume, s.liquidity,
                    s.price_yes, s.price_no, s.timestamp
             FROM market_snapshots s
             INNER JOIN (
               SELECT market_id, MAX(timestamp) AS max_ts
               FROM market_snapshots
               GROUP BY market_id
             ) t ON s.market_id = t.market_id AND s.timestamp = t.max_ts
             ORDER BY s.timestamp DESC
             LIMIT ?`
          )
          .all(limit) as Array<{
          market_id: string;
          event_id: string | null;
          question: string | null;
          tag: string | null;
          volume: number | null;
          liquidity: number | null;
          price_yes: number | null;
          price_no: number | null;
          timestamp: string;
        }>;
        return sendJson(res, 200, { items: rows });
      }

      if (pathname === "/api/markets/yes-preview") {
        const conn = getDb();
        if (!conn) {
          return sendJson(res, 503, {
            error: "Database file not found",
            path: dbPath,
          });
        }
        const params = new URL(rawUrl, "http://vite.local").searchParams;
        const limitParam = params.get("limit");
        const limitMarkets = Math.min(
          500,
          Math.max(1, parseInt(limitParam ?? "100", 10) || 100),
        );
        const pointsParam = params.get("points");
        const pointsPer = Math.min(
          120,
          Math.max(1, parseInt(pointsParam ?? "48", 10) || 48),
        );
        const flatRows = conn
          .prepare(
            `WITH latest AS (
               SELECT market_id, MAX(timestamp) AS max_ts
               FROM market_snapshots
               GROUP BY market_id
             ),
             picked AS (
               SELECT s.market_id
               FROM market_snapshots s
               INNER JOIN latest l ON s.market_id = l.market_id AND s.timestamp = l.max_ts
               ORDER BY s.timestamp DESC
               LIMIT ?
             ),
             ranked AS (
               SELECT s.market_id, s.timestamp, s.price_yes,
                      ROW_NUMBER() OVER (
                        PARTITION BY s.market_id ORDER BY s.timestamp DESC
                      ) AS rn
               FROM market_snapshots s
               INNER JOIN picked p ON p.market_id = s.market_id
             )
             SELECT market_id, timestamp, price_yes
             FROM ranked
             WHERE rn <= ?
             ORDER BY market_id, timestamp ASC`
          )
          .all(limitMarkets, pointsPer) as Array<{
          market_id: string;
          timestamp: string;
          price_yes: number | null;
        }>;

        const byMarket = new Map<
          string,
          Array<{ timestamp: string; price_yes: number | null }>
        >();
        for (const row of flatRows) {
          let arr = byMarket.get(row.market_id);
          if (!arr) {
            arr = [];
            byMarket.set(row.market_id, arr);
          }
          arr.push({
            timestamp: row.timestamp,
            price_yes: row.price_yes,
          });
        }
        const series = Array.from(byMarket.entries()).map(
          ([market_id, points]) => ({
            market_id,
            points,
          }),
        );
        return sendJson(res, 200, { series });
      }

      if (pathname === "/api/markets/history") {
        const conn = getDb();
        if (!conn) {
          return sendJson(res, 503, {
            error: "Database file not found",
            path: dbPath,
          });
        }
        const params = new URL(rawUrl, "http://vite.local").searchParams;
        const marketId = params.get("market_id")?.trim();
        if (!marketId) {
          return sendJson(res, 400, { error: "Missing market_id query parameter" });
        }
        const limitParam = params.get("limit");
        const limit = Math.min(
          5000,
          Math.max(1, parseInt(limitParam ?? "2000", 10) || 2000),
        );
        const rows = conn
          .prepare(
            `SELECT timestamp, price_yes, price_no, volume, liquidity
             FROM (
               SELECT timestamp, price_yes, price_no, volume, liquidity
               FROM market_snapshots
               WHERE market_id = ?
               ORDER BY timestamp DESC
               LIMIT ?
             ) AS recent
             ORDER BY timestamp ASC`
          )
          .all(marketId, limit) as Array<{
          timestamp: string;
          price_yes: number | null;
          price_no: number | null;
          volume: number | null;
          liquidity: number | null;
        }>;
        return sendJson(res, 200, { items: rows });
      }

      if (pathname === "/api/anomalies") {
        return sendJson(res, 200, { items: [] });
      }

      sendJson(res, 404, { error: "Not found" });
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      sendJson(res, 500, { error: message });
    }
  };
}

export default defineConfig(({ mode }) => {
  const repoRoot = path.resolve(__dirname, "..");

  return {
    envDir: repoRoot,
    plugins: [
      {
        name: "sqlite-read-api",
        enforce: "pre",
        configureServer(server) {
          server.middlewares.use(sqliteApiMiddleware(repoRoot, mode));
        },
        configurePreviewServer(server) {
          server.middlewares.use(sqliteApiMiddleware(repoRoot, mode));
        },
      },
      react(),
    ],
    server: {
      port: 5173,
    },
  };
});
