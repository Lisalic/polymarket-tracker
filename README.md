# Polymarket monitor

A small system that watches **Polymarket** prediction markets filtered by a configurable **event tag**, records repeated **snapshots** of each market’s question, volume, liquidity, and Yes/No prices into a **SQLite** database, and exposes a **web dashboard** that reads that database to show monitored markets, compact **Yes%** and volume summaries, **preview sparklines** of Yes price over recent snapshots, and **detail views** with fuller metadata and **price** and **volume** charts over time.

The ingestion side is a **Python** process that polls Polymarket’s **Gamma** HTTP API on a fixed interval and appends rows to a `market_snapshots` table. The presentation side is a **React** single-page application, developed with **Vite**, that obtains market data through **HTTP routes** implemented as **read-only SQLite** middleware in the Vite dev and preview servers (not a separate application server in that path).

Together, the pieces form a personal **monitor** for a slice of Polymarket activity: what markets match the tag, how their implied Yes probability and traded volume evolve snapshot-to-snapshot, and a place to inspect individual markets in more depth.
