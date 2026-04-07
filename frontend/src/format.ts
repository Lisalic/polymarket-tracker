export function formatYesNo(yes: number | null, no: number | null): string {
  const y = yes != null && Number.isFinite(yes) ? yes.toFixed(3) : "?";
  const n = no != null && Number.isFinite(no) ? no.toFixed(3) : "?";
  return `${y} / ${n}`;
}

export function formatNum(v: number | null): string {
  if (v == null || !Number.isFinite(v)) return "—";
  return v.toLocaleString(undefined, { maximumFractionDigits: 2 });
}

/** `price_yes` is 0–1 from the API/DB. */
export function formatYesPercent(yes: number | null): string {
  if (yes == null || !Number.isFinite(yes)) return "—";
  return `${(yes * 100).toFixed(1)}%`;
}
