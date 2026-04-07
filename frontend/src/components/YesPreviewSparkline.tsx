import type { YesPreviewPoint } from "../api";

const W = 120;
const H = 36;
const PAD = 3;

type Props = {
  points: YesPreviewPoint[];
};

/** SVG sparkline for Yes price (0–1 domain). Decorative only. */
export function YesPreviewSparkline({ points }: Props) {
  const vals = points
    .map((p) => p.price_yes)
    .filter((v): v is number => v != null && Number.isFinite(v))
    .map((v) => Math.min(1, Math.max(0, v)));

  if (vals.length === 0) {
    return null;
  }

  const iw = W - 2 * PAD;
  const ih = H - 2 * PAD;

  let pairs: string;
  if (vals.length === 1) {
    const y = PAD + (1 - vals[0]) * ih;
    pairs = `${PAD},${y} ${PAD + iw},${y}`;
  } else {
    pairs = vals
      .map((yes, i) => {
        const x = PAD + (i / (vals.length - 1)) * iw;
        const y = PAD + (1 - yes) * ih;
        return `${x},${y}`;
      })
      .join(" ");
  }

  return (
    <svg
      className="yes-preview-sparkline"
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio="none"
      aria-hidden
    >
      <polyline
        fill="none"
        stroke="var(--accent)"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={pairs}
      />
    </svg>
  );
}
