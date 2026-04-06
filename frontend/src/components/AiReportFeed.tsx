import type { AnomalyRow } from "@/lib/queries";

function parseSources(json: string): string[] {
  try {
    const v = JSON.parse(json) as unknown;
    return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export function AiReportFeed({ anomalies }: { anomalies: AnomalyRow[] }) {
  const items = anomalies
    .filter((a) => a.reports.length > 0)
    .flatMap((a) =>
      a.reports.map((r) => ({
        anomaly: a,
        report: r,
      })),
    )
    .sort(
      (x, y) =>
        new Date(y.report.created_at).getTime() -
        new Date(x.report.created_at).getTime(),
    );

  if (items.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-zinc-800 bg-zinc-950/40 p-6 font-mono text-sm text-zinc-500">
        No AI reports yet. When the daemon detects an anomaly and API keys are
        set, headlines will appear here.
      </div>
    );
  }

  return (
    <ul className="space-y-4">
      {items.map(({ anomaly, report }) => {
        const sources = parseSources(report.sources_json);
        return (
          <li
            key={report.id}
            className="rounded-lg border border-zinc-800 bg-zinc-950/80 p-4"
          >
            <p className="font-mono text-[10px] uppercase tracking-widest text-amber-500/90">
              {anomaly.trigger_type.replace(/_/g, " ")} ·{" "}
              {new Date(anomaly.detected_at).toLocaleString()}
            </p>
            <h3 className="mt-2 font-serif text-xl text-zinc-100">
              {report.headline}
            </h3>
            <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-zinc-400">
              {report.summary}
            </p>
            {sources.length > 0 ? (
              <ul className="mt-3 space-y-1 border-t border-zinc-800/80 pt-3 font-mono text-xs text-cyan-600/90">
                {sources.map((u) => (
                  <li key={u}>
                    <a
                      href={u}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="break-all hover:text-cyan-400 hover:underline"
                    >
                      {u}
                    </a>
                  </li>
                ))}
              </ul>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
