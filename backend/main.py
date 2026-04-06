"""
Polymarket AI Journalist — polling daemon: Gamma API → SQLite → anomaly detection → Tavily + Groq.
"""
from __future__ import annotations

import json
import logging
import os
import sqlite3
import statistics
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

import requests
from apscheduler.schedulers.background import BackgroundScheduler
from apscheduler.triggers.interval import IntervalTrigger
from dotenv import load_dotenv

# Optional AI clients (lazy)
_groq_client = None
_tavily_client = None

REPO_ROOT = Path(__file__).resolve().parent.parent
SCHEMA_PATH = REPO_ROOT / "schema.sql"
DEFAULT_DB = REPO_ROOT / "data" / "polymarket_journal.sqlite"
GAMMA_BASE = "https://gamma-api.polymarket.com"

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
    datefmt="%Y-%m-%d %H:%M:%S",
)
log = logging.getLogger("journalist")


def load_config() -> dict[str, Any]:
    load_dotenv(REPO_ROOT / ".env")
    db_path = os.environ.get("DATABASE_PATH", str(DEFAULT_DB))
    if not os.path.isabs(db_path):
        db_path = str(REPO_ROOT / db_path)
    slugs_raw = os.environ.get("MARKET_SLUGS", "").strip()
    slugs = [s.strip() for s in slugs_raw.split(",") if s.strip()]
    return {
        "database_path": db_path,
        "market_slugs": slugs,
        "poll_minutes": float(os.environ.get("POLL_INTERVAL_MINUTES", "5")),
        "groq_api_key": os.environ.get("GROQ_API_KEY", "").strip(),
        "tavily_api_key": os.environ.get("TAVILY_API_KEY", "").strip(),
        "groq_model": os.environ.get("GROQ_MODEL", "llama-3.3-70b-versatile"),
        "price_abs_threshold": float(os.environ.get("PRICE_SHOCK_ABS_THRESHOLD", "0.10")),
        "volume_spike_multiplier": float(os.environ.get("VOLUME_SPIKE_MULTIPLIER", "3.0")),
        "cooldown_minutes": float(os.environ.get("ANOMALY_COOLDOWN_MINUTES", "60")),
    }


def connect_db(path: str):
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(path, timeout=60.0)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    conn.execute("PRAGMA journal_mode = WAL;")
    conn.execute("PRAGMA busy_timeout = 60000;")
    return conn


def init_schema(conn) -> None:
    if not SCHEMA_PATH.is_file():
        log.error("schema.sql not found at %s", SCHEMA_PATH)
        sys.exit(1)
    cur = conn.execute(
        "SELECT name FROM sqlite_master WHERE type='table' AND name='markets'"
    )
    if cur.fetchone() is None:
        with open(SCHEMA_PATH, "r", encoding="utf-8") as f:
            conn.executescript(f.read())
        conn.commit()
        log.info("Applied schema from %s", SCHEMA_PATH)


def _parse_json_field(val: Any, default: Any) -> Any:
    if val is None:
        return default
    if isinstance(val, list):
        return val
    if isinstance(val, str):
        try:
            return json.loads(val)
        except json.JSONDecodeError:
            return default
    return default


def parse_gamma_market(raw: dict[str, Any]) -> Optional[dict[str, Any]]:
    """Normalize Gamma market JSON; returns None if unusable."""
    mid = raw.get("id") or raw.get("conditionId")
    if not mid:
        return None
    mid = str(mid)
    slug = raw.get("slug") or ""
    title = raw.get("question") or raw.get("title") or slug or mid
    outcomes = _parse_json_field(raw.get("outcomes"), [])
    prices = _parse_json_field(raw.get("outcomePrices"), [])
    if not prices and raw.get("outcomePrices") is not None:
        log.warning("Could not parse outcomePrices for market %s", mid)
    price = 0.0
    if isinstance(outcomes, list) and isinstance(prices, list) and prices:
        try:
            idx = 0
            for i, o in enumerate(outcomes):
                if isinstance(o, str) and o.lower() == "yes":
                    idx = i
                    break
            p = prices[idx] if idx < len(prices) else prices[0]
            price = float(p)
        except (TypeError, ValueError, IndexError):
            try:
                price = float(prices[0])
            except (TypeError, ValueError, IndexError):
                price = 0.0
    vol = raw.get("volumeNum")
    if vol is None and raw.get("volume") is not None:
        try:
            vol = float(raw["volume"])
        except (TypeError, ValueError):
            vol = None
    elif vol is not None:
        try:
            vol = float(vol)
        except (TypeError, ValueError):
            vol = None
    v24 = raw.get("volume24hr") or raw.get("volume24hrClob")
    if v24 is not None:
        try:
            v24 = float(v24)
        except (TypeError, ValueError):
            v24 = None
    active = 1 if str(raw.get("active", "true")).lower() in ("1", "true", "yes") else 0
    url_slug = slug or mid
    url = f"https://polymarket.com/event/{url_slug}" if url_slug else f"https://polymarket.com/market/{mid}"
    return {
        "id": mid,
        "slug": slug or mid,
        "title": title,
        "url": url,
        "active": active,
        "price": max(0.0, min(1.0, price)),
        "volume": vol,
        "volume_24hr": v24,
    }


def fetch_market_by_slug(session: requests.Session, slug: str) -> Optional[dict[str, Any]]:
    """Fetch a single market from Gamma by slug."""
    r = session.get(
        f"{GAMMA_BASE}/markets",
        params={"slug": slug, "limit": 1},
        timeout=30,
    )
    r.raise_for_status()
    data = r.json()
    if isinstance(data, list) and data:
        return parse_gamma_market(data[0])
    # Some deployments return { markets: [...] }
    if isinstance(data, dict):
        arr = data.get("markets") or data.get("data")
        if isinstance(arr, list) and arr:
            return parse_gamma_market(arr[0])
    r2 = session.get(f"{GAMMA_BASE}/markets/{slug}", timeout=30)
    if r2.ok:
        j = r2.json()
        if isinstance(j, dict) and j.get("id"):
            return parse_gamma_market(j)
    log.warning("No market found for slug=%s", slug)
    return None


def upsert_market(conn, m: dict[str, Any]) -> None:
    now = datetime.now(timezone.utc).isoformat()
    conn.execute(
        """
        INSERT INTO markets (id, slug, title, url, active, updated_at)
        VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          slug = excluded.slug,
          title = excluded.title,
          url = excluded.url,
          active = excluded.active,
          updated_at = excluded.updated_at
        """,
        (m["id"], m["slug"], m["title"], m["url"], m["active"], now),
    )


def insert_market_data(conn, market_id: str, price: float, volume: Optional[float], v24: Optional[float]) -> int:
    now = datetime.now(timezone.utc).isoformat()
    cur = conn.execute(
        """
        INSERT INTO market_data (market_id, snapshot_at, price, volume, volume_24hr)
        VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(market_id, snapshot_at) DO UPDATE SET
          price = excluded.price,
          volume = excluded.volume,
          volume_24hr = excluded.volume_24hr
        RETURNING id
        """,
        (market_id, now, price, volume, v24),
    )
    row = cur.fetchone()
    conn.commit()
    return int(row[0]) if row else -1


def recent_snapshots(conn, market_id: str, limit: int = 48) -> list[sqlite3.Row]:
    cur = conn.execute(
        """
        SELECT id, snapshot_at, price, volume, volume_24hr
        FROM market_data
        WHERE market_id = ?
        ORDER BY snapshot_at DESC
        LIMIT ?
        """,
        (market_id, limit),
    )
    return list(cur.fetchall())


def cooldown_active(
    conn, market_id: str, trigger_type: str, cooldown_minutes: float
) -> bool:
    cur = conn.execute(
        """
        SELECT 1 FROM anomalies
        WHERE market_id = ? AND trigger_type = ?
          AND datetime(detected_at) > datetime('now', ?)
        LIMIT 1
        """,
        (market_id, trigger_type, f"-{int(cooldown_minutes)} minutes"),
    )
    return cur.fetchone() is not None


def insert_anomaly(
    conn, market_id: str, trigger_type: str, details: dict[str, Any]
) -> int:
    now = datetime.now(timezone.utc).isoformat()
    cur = conn.execute(
        """
        INSERT INTO anomalies (market_id, detected_at, trigger_type, details_json)
        VALUES (?, ?, ?, ?)
        RETURNING id
        """,
        (market_id, now, trigger_type, json.dumps(details)),
    )
    row = cur.fetchone()
    conn.commit()
    return int(row[0])


def run_investigation(
    conn,
    cfg: dict[str, Any],
    market_title: str,
    anomaly_id: int,
    trigger_type: str,
    details: dict[str, Any],
) -> None:
    tavily_key = cfg["tavily_api_key"]
    groq_key = cfg["groq_api_key"]
    if not tavily_key or not groq_key:
        log.info("Skipping AI investigation (missing GROQ_API_KEY or TAVILY_API_KEY)")
        return

    direction = "move sharply"
    if trigger_type == "price_shock_up":
        direction = "surge higher"
    elif trigger_type == "price_shock_down":
        direction = "drop suddenly"
    elif trigger_type == "volume_spike":
        direction = "see unusually high trading volume"

    query = f"Why did prediction market odds on '{market_title}' {direction}? Breaking news today"

    try:
        from tavily import TavilyClient

        global _tavily_client
        if _tavily_client is None:
            _tavily_client = TavilyClient(api_key=tavily_key)
        search = _tavily_client.search(query=query, max_results=6)
        results = search.get("results") or []
    except Exception as e:
        log.exception("Tavily search failed: %s", e)
        return

    bullets = []
    urls = []
    for r in results:
        t = r.get("title") or ""
        u = r.get("url") or ""
        c = (r.get("content") or "")[:400]
        if u:
            urls.append(u)
        bullets.append(f"- {t}\n  URL: {u}\n  Snippet: {c}")

    context = "\n".join(bullets) if bullets else "(no search results)"

    system = """You are a careful financial and political journalist. Write factual, neutral copy.
Respond with ONLY a single JSON object (no markdown) with keys:
headline (string, <=120 chars),
summary (string, 2-4 short paragraphs),
source_urls (array of strings, URLs you relied on from the provided list)."""

    user = f"""Market question: {market_title}
Anomaly: {trigger_type}
Details: {json.dumps(details)}
Search results:
{context}

Use only plausible inferences from the search snippets. If evidence is thin, say so in the summary."""

    try:
        from groq import Groq

        global _groq_client
        if _groq_client is None:
            _groq_client = Groq(api_key=groq_key)
        completion = _groq_client.chat.completions.create(
            model=cfg["groq_model"],
            messages=[
                {"role": "system", "content": system},
                {"role": "user", "content": user},
            ],
            temperature=0.3,
            max_tokens=1024,
        )
        raw_text = (completion.choices[0].message.content or "").strip()
    except Exception as e:
        log.exception("Groq completion failed: %s", e)
        return

    parsed: Optional[dict[str, Any]] = None
    try:
        if raw_text.startswith("```"):
            raw_text = raw_text.strip("`").split("\n", 1)[-1]
            if raw_text.startswith("json"):
                raw_text = raw_text[4:].lstrip()
        parsed = json.loads(raw_text)
    except json.JSONDecodeError:
        log.warning("Groq returned non-JSON; storing fallback report")
        parsed = {
            "headline": "AI report (parse error)",
            "summary": raw_text[:2000],
            "source_urls": urls[:10],
        }

    headline = str(parsed.get("headline", "Market update"))[:500]
    summary = str(parsed.get("summary", ""))[:8000]
    src = parsed.get("source_urls") or urls
    if not isinstance(src, list):
        src = urls
    src = [str(u) for u in src if u][:20]

    now = datetime.now(timezone.utc).isoformat()
    conn.execute(
        """
        INSERT INTO ai_reports (anomaly_id, headline, summary, sources_json, created_at, model)
        VALUES (?, ?, ?, ?, ?, ?)
        """,
        (
            anomaly_id,
            headline,
            summary,
            json.dumps(src),
            now,
            cfg["groq_model"],
        ),
    )
    conn.commit()
    log.info("Saved ai_report for anomaly_id=%s", anomaly_id)


def detect_anomalies(
    conn,
    cfg: dict[str, Any],
    market_id: str,
    market_title: str,
    rows_desc: list,
) -> None:
    """
    rows_desc: newest first (from recent_snapshots).
    Price shock: abs(delta) >= PRICE_SHOCK_ABS_THRESHOLD OR relative change >= 10% vs previous snapshot.
    Volume spike: latest volume delta vs median prior delta >= VOLUME_SPIKE_MULTIPLIER.
    """
    if len(rows_desc) < 2:
        return

    newest = rows_desc[0]
    prev = rows_desc[1]
    p_new = float(newest["price"])
    p_old = float(prev["price"])
    abs_d = abs(p_new - p_old)
    rel_ok = p_old > 0.02 and abs((p_new - p_old) / p_old) >= 0.10
    abs_ok = abs_d >= cfg["price_abs_threshold"]

    if abs_ok or rel_ok:
        trig = "price_shock_up" if p_new > p_old else "price_shock_down"
        if not cooldown_active(conn, market_id, trig, cfg["cooldown_minutes"]):
            details = {
                "price_before": p_old,
                "price_after": p_new,
                "abs_delta": abs_d,
                "trigger_abs_threshold": cfg["price_abs_threshold"],
                "relative_met": rel_ok,
            }
            aid = insert_anomaly(conn, market_id, trig, details)
            run_investigation(conn, cfg, market_title, aid, trig, details)

    # Volume: need at least 3 points; compare last delta to median of older deltas
    if len(rows_desc) < 3:
        return
    chronological = list(reversed(rows_desc))
    deltas = []
    for i in range(1, len(chronological)):
        v_curr = chronological[i]["volume"]
        v_prev = chronological[i - 1]["volume"]
        if v_curr is None or v_prev is None:
            continue
        try:
            deltas.append(float(v_curr) - float(v_prev))
        except (TypeError, ValueError):
            continue
    if len(deltas) < 2:
        return
    last_delta = deltas[-1]
    hist = deltas[:-1]
    if last_delta <= 0:
        return
    med = statistics.median(hist) if hist else 0.0
    if med <= 0:
        return
    if last_delta >= cfg["volume_spike_multiplier"] * med:
        if not cooldown_active(conn, market_id, "volume_spike", cfg["cooldown_minutes"]):
            details = {
                "last_volume_delta": last_delta,
                "median_prior_delta": med,
                "multiplier": cfg["volume_spike_multiplier"],
            }
            aid = insert_anomaly(conn, market_id, "volume_spike", details)
            run_investigation(
                conn, cfg, market_title, aid, "volume_spike", details
            )


def poll_once(conn, session: requests.Session, cfg: dict[str, Any]) -> None:
    if not cfg["market_slugs"]:
        log.warning("MARKET_SLUGS is empty; nothing to poll")
        return

    for slug in cfg["market_slugs"]:
        try:
            m = fetch_market_by_slug(session, slug)
            if not m:
                continue
            upsert_market(conn, m)
            conn.commit()
            insert_market_data(conn, m["id"], m["price"], m["volume"], m["volume_24hr"])
            rows = recent_snapshots(conn, m["id"], limit=48)
            detect_anomalies(conn, cfg, m["id"], m["title"], rows)
        except requests.RequestException as e:
            log.error("Request error for slug=%s: %s", slug, e)
        except Exception as e:
            log.exception("Poll error for slug=%s: %s", slug, e)
        time.sleep(0.5)


def main() -> None:
    cfg = load_config()
    if not cfg["market_slugs"]:
        log.warning("Set MARKET_SLUGS in .env (comma-separated Polymarket slugs)")

    conn = connect_db(cfg["database_path"])
    init_schema(conn)

    session = requests.Session()
    session.headers.update({"User-Agent": "PolymarketAIJournalist/1.0"})

    log.info("Database: %s", cfg["database_path"])
    log.info("Polling every %s minutes: %s", cfg["poll_minutes"], cfg["market_slugs"])

    poll_once(conn, session, cfg)

    scheduler = BackgroundScheduler()
    scheduler.add_job(
        lambda: poll_once(conn, session, cfg),
        IntervalTrigger(minutes=cfg["poll_minutes"]),
        id="poll",
        replace_existing=True,
    )
    scheduler.start()

    try:
        while True:
            time.sleep(3600)
    except (KeyboardInterrupt, SystemExit):
        scheduler.shutdown(wait=False)
        conn.close()
        log.info("Stopped.")


if __name__ == "__main__":
    main()
