import Link from "next/link";
import type { MarketRow } from "@/lib/queries";

function pct(n: number | null | undefined): string {
  if (n == null || Number.isNaN(n)) return "—";
  return `${(n * 100).toFixed(1)}%`;
}

export function MarketCard({ m }: { m: MarketRow }) {
  return (
    <Link
      href={`/markets/${encodeURIComponent(m.id)}`}
      className="group block rounded-lg border border-zinc-800 bg-zinc-950/80 p-5 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.04)] transition hover:border-emerald-700/60 hover:bg-zinc-900/90"
    >
      <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-zinc-500">
        market / {m.slug.slice(0, 32)}
        {m.slug.length > 32 ? "…" : ""}
      </p>
      <h2 className="mt-2 text-lg font-semibold leading-snug text-zinc-100 group-hover:text-emerald-300">
        {m.title}
      </h2>
      <div className="mt-4 flex flex-wrap gap-4 font-mono text-sm text-zinc-400">
        <span>
          <span className="text-zinc-600">implied </span>
          <span className="text-emerald-400" title="Primary outcome probability">
            {pct(m.last_price)}
          </span>
        </span>
        {m.last_snapshot_at ? (
          <span className="text-zinc-600">
            snap {new Date(m.last_snapshot_at).toLocaleString()}
          </span>
        ) : null}
      </div>
    </Link>
  );
}
