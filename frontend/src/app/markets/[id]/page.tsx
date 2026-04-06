import Link from "next/link";
import { notFound } from "next/navigation";
import { AiReportFeed } from "@/components/AiReportFeed";
import { MarketChart } from "@/components/MarketChart";
import { getMarketDetail } from "@/lib/queries";

export const dynamic = "force-dynamic";

type PageProps = { params: Promise<{ id: string }> };

export default async function MarketPage({ params }: PageProps) {
  const { id } = await params;
  const decoded = decodeURIComponent(id);
  const detail = getMarketDetail(decoded);
  if (!detail) notFound();

  const { market, series, anomalies } = detail;
  const title = String(market.title ?? "Market");
  const url = String(market.url ?? "#");

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-200">
      <header className="border-b border-zinc-800 bg-black/40 px-6 py-6">
        <div className="mx-auto max-w-6xl">
          <Link
            href="/"
            className="font-mono text-xs text-cyan-600 hover:text-cyan-400 hover:underline"
          >
            ← markets
          </Link>
          <p className="mt-3 font-mono text-[10px] uppercase tracking-[0.3em] text-zinc-500">
            {String(market.slug)}
          </p>
          <h1 className="mt-2 font-serif text-2xl font-semibold text-zinc-50 sm:text-3xl">
            {title}
          </h1>
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-2 inline-block font-mono text-sm text-emerald-500 hover:text-emerald-400 hover:underline"
          >
            Open on Polymarket ↗
          </a>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-10 px-6 py-10">
        <section>
          <h2 className="font-mono text-[10px] uppercase tracking-[0.25em] text-zinc-500">
            Price & volume
          </h2>
          <p className="mt-1 text-sm text-zinc-600">
            Gold dots mark detected anomalies (snapped to nearest snapshot).
          </p>
          <div className="mt-4">
            <MarketChart series={series} anomalies={anomalies} />
          </div>
        </section>

        <section>
          <h2 className="font-mono text-[10px] uppercase tracking-[0.25em] text-zinc-500">
            AI news desk
          </h2>
          <div className="mt-4">
            <AiReportFeed anomalies={anomalies} />
          </div>
        </section>
      </main>
    </div>
  );
}
