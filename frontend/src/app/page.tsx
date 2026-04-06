import Link from "next/link";
import { MarketCard } from "@/components/MarketCard";
import { getMarketsList } from "@/lib/queries";

export const dynamic = "force-dynamic";

export default function Home() {
  let markets: ReturnType<typeof getMarketsList> = [];
  let error: string | null = null;
  try {
    markets = getMarketsList();
  } catch (e) {
    error = e instanceof Error ? e.message : "Could not open database.";
  }

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-200">
      <header className="border-b border-zinc-800 bg-black/40 px-6 py-6 backdrop-blur-sm">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.35em] text-emerald-500/90">
              Polymarket wire
            </p>
            <h1 className="mt-1 font-serif text-3xl font-semibold tracking-tight text-zinc-50">
              AI Journalist
            </h1>
            <p className="mt-2 max-w-xl text-sm text-zinc-500">
              Live odds, volume snapshots, anomaly highlights, and Groq-written
              context — all read directly from the shared SQLite ledger.
            </p>
          </div>
          <Link
            href="/api/markets"
            className="font-mono text-xs text-cyan-600 hover:text-cyan-400 hover:underline"
          >
            GET /api/markets →
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 py-10">
        {error ? (
          <div
            role="alert"
            className="rounded-lg border border-amber-900/60 bg-amber-950/30 p-4 font-mono text-sm text-amber-200/90"
          >
            <p className="font-semibold text-amber-400">Database unavailable</p>
            <p className="mt-2 text-amber-200/80">{error}</p>
          </div>
        ) : markets.length === 0 ? (
          <p className="font-mono text-sm text-zinc-500">
            No active markets in the database yet. Start the Python daemon with
            valid <code className="text-emerald-500">MARKET_SLUGS</code>.
          </p>
        ) : (
          <div className="grid gap-5 sm:grid-cols-2">
            {markets.map((m) => (
              <MarketCard key={m.id} m={m} />
            ))}
          </div>
        )}
      </main>

      <footer className="border-t border-zinc-900 py-6 text-center font-mono text-[10px] uppercase tracking-widest text-zinc-600">
        read-only dashboard · better-sqlite3
      </footer>
    </div>
  );
}
