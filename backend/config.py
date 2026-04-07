import os
from pathlib import Path

try:
    from dotenv import load_dotenv
except ImportError:
    load_dotenv = None  # type: ignore[misc, assignment]

BACKEND_DIR = Path(__file__).resolve().parent
_REPO_ROOT = BACKEND_DIR.parent
if load_dotenv is not None:
    load_dotenv(_REPO_ROOT / ".env")

# --- Target Configuration ---
# The specific tag you want to monitor (case-insensitive in our search)
TARGET_TAG = "Trump"

# How often to poll the API (in seconds). 180 seconds = 3 minutes.
# Override with SCAN_INTERVAL_SECONDS in .env (see .env.example).
POLL_INTERVAL_SECONDS = int(os.getenv("SCAN_INTERVAL_SECONDS", "180"))

# --- API Configuration ---
GAMMA_EVENTS_URL = "https://gamma-api.polymarket.com/events"
PAGE_LIMIT = 100
API_SLEEP_TIME = 0.5  # Seconds to pause between pagination requests to avoid rate limits

# --- Database Configuration ---
# Default: backend/market_data.sqlite regardless of cwd. Override with DATABASE_PATH in .env.
DB_NAME = os.getenv("DATABASE_PATH") or str(BACKEND_DIR / "market_data.sqlite")
