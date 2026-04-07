import json
import os
import sqlite3
import time
from collections import defaultdict
from pathlib import Path

import requests

# --- Configuration ---
GAMMA_EVENTS_URL = "https://gamma-api.polymarket.com/events"
DEFAULT_USER_AGENT = "polymarket-tag-market-discovery/1.0 (+local research)"


def _db_path() -> Path:
    return Path(__file__).resolve().parent / "tag_market.sqlite"


def _env_int(key: str, default: int) -> int:
    raw = os.environ.get(key)
    if raw is None or raw.strip() == "":
        return default
    return int(raw)


def _env_float(key: str, default: float) -> float:
    raw = os.environ.get(key)
    if raw is None or raw.strip() == "":
        return default
    return float(raw)


def load_config() -> dict:
    return {
        "db_path": _db_path(),
        "limit": _env_int("GAMMA_EVENTS_PAGE_LIMIT", 100),
        "page_sleep_seconds": _env_float("GAMMA_PAGE_SLEEP_SECONDS", 0.5),
        "request_timeout_seconds": _env_int("HTTP_TIMEOUT_SECONDS", 60),
        "max_fetch_retries": _env_int("HTTP_MAX_RETRIES", 5),
    }


def _tag_display_name(raw_tag) -> str:
    if isinstance(raw_tag, dict):
        label = raw_tag.get("label")
        if label is not None and str(label).strip():
            return str(label).strip()
        slug = raw_tag.get("slug")
        if slug is not None and str(slug).strip():
            return str(slug).strip()
        tid = raw_tag.get("id")
        if tid is not None and str(tid).strip():
            return str(tid).strip()
        return ""
    return str(raw_tag).strip()


def init_db(db_path: Path) -> sqlite3.Connection:
    """Initializes the SQLite database and creates the tags table."""
    db_path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(db_path)
    cursor = conn.cursor()
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS tags (
            tag TEXT PRIMARY KEY,
            active_market_count INTEGER,
            market_ids TEXT
        )
    """)
    conn.commit()
    return conn


def _fetch_events_page(
    session: requests.Session,
    url: str,
    offset: int,
    limit: int,
    timeout: int,
    max_retries: int,
) -> list:
    params = {
        "active": "true",
        "closed": "false",
        "limit": limit,
        "offset": offset,
    }
    last_err: Exception | None = None
    for attempt in range(max_retries):
        try:
            response = session.get(url, params=params, timeout=timeout)
            response.raise_for_status()
            events = response.json()
            if not isinstance(events, list):
                return []
            return events
        except (requests.RequestException, ValueError) as e:
            last_err = e
            time.sleep(min(2**attempt, 60))
    raise RuntimeError(f"Gamma /events fetch failed at offset={offset}") from last_err


def fetch_and_aggregate_tags(cfg: dict) -> dict[str, set[str]]:
    """Polls Polymarket, extracts tags, and maps them to active market IDs."""
    offset = 0
    limit = cfg["limit"]
    timeout = cfg["request_timeout_seconds"]
    retries = cfg["max_fetch_retries"]
    sleep_s = cfg["page_sleep_seconds"]

    tag_mapping: dict[str, set[str]] = defaultdict(set)

    session = requests.Session()
    session.headers["User-Agent"] = os.environ.get("HTTP_USER_AGENT", DEFAULT_USER_AGENT)

    print("Starting Polymarket Gamma API crawl for tags...")

    while True:
        events = _fetch_events_page(session, GAMMA_EVENTS_URL, offset, limit, timeout, retries)

        if not events:
            break

        for event in events:
            if not isinstance(event, dict):
                continue
            active_markets: list[str] = []
            for m in event.get("markets", []) or []:
                if not isinstance(m, dict):
                    continue
                mid = m.get("id")
                if mid is None:
                    continue
                if m.get("active") and not m.get("closed"):
                    active_markets.append(str(mid))

            if not active_markets:
                continue

            for raw_tag in event.get("tags", []) or []:
                tag_name = _tag_display_name(raw_tag)
                if tag_name:
                    tag_mapping[tag_name].update(active_markets)

        print(f"Processed offset {offset}... (Found {len(events)} events)")

        if len(events) < limit:
            break

        offset += limit
        time.sleep(sleep_s)

    return tag_mapping


def save_to_db(conn: sqlite3.Connection, db_path: Path, tag_mapping: dict[str, set[str]]) -> None:
    """Replaces tag rows with a full snapshot from this crawl."""
    cursor = conn.cursor()
    print(f"\nWriting {len(tag_mapping)} unique tags to '{db_path}'...")

    records = []
    for tag, market_ids_set in tag_mapping.items():
        market_ids_list = sorted(market_ids_set)
        market_count = len(market_ids_list)
        if market_count > 0:
            records.append((tag, market_count, json.dumps(market_ids_list)))

    cursor.execute("DELETE FROM tags")
    if records:
        cursor.executemany(
            """
            INSERT INTO tags (tag, active_market_count, market_ids)
            VALUES (?, ?, ?)
            """,
            records,
        )

    conn.commit()
    print(f"Successfully saved {len(records)} tags to the database.")


def main() -> None:
    cfg = load_config()
    db_path = cfg["db_path"]
    conn = init_db(db_path)
    try:
        tag_mapping = fetch_and_aggregate_tags(cfg)
        save_to_db(conn, db_path, tag_mapping)
        if not tag_mapping:
            print("No tags with active markets were found in this crawl.")
    finally:
        conn.close()


if __name__ == "__main__":
    main()
