/**
 * components/pulse/micro/MicroDiagrams.tsx — the v7 McCloud pass's pure
 * hairline micro-diagrams (token: pulse-v7-mccloud-edition). Three
 * geometric shapes, zero multi-line axes and zero invented trend lines:
 *
 *   - MicroSplit  — a two-tone proportion split (breadth, flow skew,
 *     coverage denominators);
 *   - MicroZero   — a single hairline with a centre zero-tick and one bar
 *     on the observed side (a signed day change vs. 0%);
 *   - MicroRange  — a Low–High band with a 50% mid-tick and a dot at the
 *     close-in-range position (Tufte OHLC conviction).
 *
 * All inputs are clamped percentages derived from observations by the
 * caller; the shapes are aria-hidden decoration (the numbers they sketch
 * are stated in the surrounding text — one formula per label, rule 2).
 */
'use client';

function clampPct(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(100, v));
}

export function MicroSplit({ parts }: { parts: ReadonlyArray<{ pct: number; color: string }> }) {
  const total = parts.reduce((s, p) => s + clampPct(p.pct), 0);
  const scale = total > 0 ? 100 / total : 0;
  return (
    <span className="pb-micro-split" aria-hidden="true">
      {parts.map((p, i) => (
        <span key={i} style={{ width: `${(clampPct(p.pct) * scale).toFixed(2)}%`, background: p.color }} />
      ))}
    </span>
  );
}

export function MicroZero({
  side,
  widthPct,
  color,
}: {
  side: "left" | "right";
  widthPct: number;
  color: string;
}) {
  const w = clampPct(widthPct) / 2; // the bar never crosses the zero tick
  return (
    <span className="pb-micro-zero" aria-hidden="true">
      <span
        className="pb-micro-zero-bar"
        style={side === "left" ? { right: "50%", width: `${w}%`, background: color } : { left: "50%", width: `${w}%`, background: color }}
      />
      <span className="pb-micro-zero-tick" />
    </span>
  );
}

export function MicroRange({ fillPct, color }: { fillPct: number; color: string }) {
  const f = clampPct(fillPct);
  return (
    <span className="pb-micro-range" aria-hidden="true">
      <span className="pb-micro-range-fill" style={{ width: `${f}%`, background: color }} />
      <span className="pb-micro-range-mid" />
      <span className="pb-micro-range-dot" style={{ left: `${f}%` }} />
    </span>
  );
}
