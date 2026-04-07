import sqlite3
import config
from datetime import datetime

def get_connection():
    """Returns a connection to the SQLite database."""
    return sqlite3.connect(config.DB_NAME)

def init_db():
    """Creates the tables if they don't exist."""
    conn = get_connection()
    cursor = conn.cursor()
    
    # We use a snapshot table to record the state of the market at a specific time
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS market_snapshots (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            market_id TEXT,
            event_id TEXT,
            question TEXT,
            tag TEXT,
            volume REAL,
            liquidity REAL,
            price_yes REAL,
            price_no REAL,
            timestamp DATETIME
        )
    """)
    
    # Create an index to make querying by market and time much faster later
    cursor.execute("""
        CREATE INDEX IF NOT EXISTS idx_market_time 
        ON market_snapshots (market_id, timestamp)
    """)
    
    conn.commit()
    conn.close()

def save_snapshots(markets_data):
    """Inserts a batch of market data into the database."""
    if not markets_data:
        return
        
    conn = get_connection()
    cursor = conn.cursor()
    
    current_time = datetime.utcnow().isoformat()
    
    records = []
    for m in markets_data:
        records.append((
            m.get('market_id'),
            m.get('event_id'),
            m.get('question'),
            config.TARGET_TAG,
            m.get('volume', 0.0),
            m.get('liquidity', 0.0),
            m.get('price_yes', 0.0),
            m.get('price_no', 0.0),
            current_time
        ))
        
    cursor.executemany("""
        INSERT INTO market_snapshots 
        (market_id, event_id, question, tag, volume, liquidity, price_yes, price_no, timestamp)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    """, records)
    
    conn.commit()
    conn.close()