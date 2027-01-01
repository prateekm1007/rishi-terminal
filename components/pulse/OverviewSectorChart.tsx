"use client";

/**
 * The Overview tab's 10-sector horizontal bar chart (token:
 * pulse-shell-6tab). Deterministic, theme-aware inline SVG following the
 * #745 chart conventions (pure render over observed rows; CSS-variable
 * colors; no clock, no randomness). The NIFTY 50 benchmark row is
 * EXCLUDED — the chart shows the 10 NSE sector indices so the advancing
 * count reconciles beside it. A sector with no disclosed change renders
 * no bar and an honest dash (rule 3 / R9 §17).
 */
import { sectorBreadthCounts, signedPct, tapeAsOf, type StorySector } from "@/lib/pulse/overviewStory";

function finite(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "string" && v.trim() !== "") {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

export function OverviewSectorChart({
  sectors,
  title,
  status,
  generatedAt,
}: {
  sectors: readonly StorySector[] | null;
  title: string;
  status?: string | null;
  generatedAt?: string | null;
}) {
  // NIFTY 50 excluded: the benchmark is not one of the 10 sector indices.
  const rows = (sectors ?? [])
    .filter((s) => s.sector !== "NIFTY 50")
    .map((s) => ({ name: s.sector, pct: finite(s.changePct) }))
    .sort((a, b) => (b.pct ?? -Infinity) - (a.pct ?? -Infinity));
  const counts = sectorBreadthCounts(sectors ?? []);

  if (rows.length === 0) {
    return (
      <section className="pb-sec-rule-hair">
        <p className="pb-fig-title">{title}</p>
        <p className="pb-p">
          No sector observation in the current payload — nothing is estimated. The chart renders
          when the breadth payload carries sector rows.
        </p>
      </section>
    );
  }

  // Fixed geometry: labels column, a zero axis at ZX, a deterministic
  // scale from the largest observed move (never a clock or random).
  const ROW_H = 34;
  const TOP = 8;
  const height = TOP + rows.length * ROW_H + 30;
  // The plot area is x ∈ [PLOT_LEFT, PLOT_RIGHT]; the sector-name column ends
  // at x = PLOT_LEFT. The zero axis sits at the MIDPOINT so the two halves are
  // equal: one scale then fits the largest move whichever side it falls on.
  // (The axis used to sit at x = 250 with 480 px to its right and 250 px to
  // its left — on a session whose largest move was negative the widest bar ran
  // into the name column and covered it; even the design's exemplar day put
  // the −1.05 % bar at x = 48.)
  const PLOT_LEFT = 250;
  const RIGHT = 730;
  const ZX = (PLOT_LEFT + RIGHT) / 2;
  const HALF = RIGHT - ZX;
  const maxAbs = Math.max(0.25, ...rows.map((r) => Math.abs(r.pct ?? 0)));
  // round the scale up to a clean quarter-percent grid multiple of 0.5
  const span = Math.max(0.5, Math.ceil(maxAbs * 2) / 2);
  const scale = HALF / span;
  const gridlines = [1, 2, 3, 4, 5].map((k) => span >= k || k === 1 ? k : null).filter((k): k is number => k !== null && k <= Math.ceil(span)).slice(0, 4);

  return (
    <section className="pb-sec-rule-hair" aria-label="NSE sector day-change bar chart">
      <p className="pb-fig-title">{title}</p>
      <svg
        viewBox={`0 0 760 ${height}`}
        width="100%"
        role="img"
        aria-label={`NSE sector daily returns bar chart: ${counts.advancing} advancing, ${counts.declining} declining, NIFTY 50 excluded`}
        style={{ display: "block" }}
      >
        {/* the zero axis */}
        <line x1={ZX} y1={TOP - 4} x2={ZX} y2={height - 26} stroke="var(--pb-hair-strong)" strokeWidth="1.5" />
        {/* guide lines at whole percents within the scale */}
        {gridlines.map((k) => {
          const x = ZX + k * scale;
          if (x > RIGHT) return null;
          return (
            <g key={`g${k}`}>
              <line x1={x} y1={TOP} x2={x} y2={height - 26} stroke="var(--pb-hair)" strokeDasharray="3 3" />
              <text x={x} y={height - 12} textAnchor="middle" fontSize="11.5" fill="var(--pb-mute)" fontFamily="var(--pb-mono)">+{k}.0%</text>
            </g>
          );
        })}
        {(() => {
          const x = ZX - scale;
          if (span < 1 || x < 4) return null;
          return (
            <g>
              <line x1={x} y1={TOP} x2={x} y2={height - 26} stroke="var(--pb-hair)" strokeDasharray="3 3" />
              <text x={x} y={height - 12} textAnchor="middle" fontSize="11.5" fill="var(--pb-mute)" fontFamily="var(--pb-mono)">−1.0%</text>
            </g>
          );
        })()}
        {rows.map((r, i) => {
          const y = TOP + i * ROW_H;
          const p = r.pct;
          const w = p === null ? 0 : Math.min(HALF, Math.abs(p) * scale);
          const x = p !== null && p < 0 ? ZX - w : ZX;
          const fill = p === null ? "var(--pb-hair)" : p >= 0 ? "var(--pb-up)" : "var(--pb-down)";
          // A decliner's value prints just RIGHT of the zero axis (the locked
          // design's placement): left of the bar it would sit in the name column.
          const labelX = p === null ? ZX + 8 : p >= 0 ? Math.min(RIGHT - 8, x + w + 8) : ZX + 8;
          const anchor = "start";
          return (
            <g key={r.name}>
              <title>{`${r.name}: ${signedPct(p)}${generatedAt ? ` · observed ${tapeAsOf(generatedAt) ?? "—"}` : ""}`}</title>
              <text x={238} y={y + 15} textAnchor="end" fontSize="12.5" fontWeight="500" fill="var(--pb-ink)" fontFamily="var(--pb-sans)">
                {r.name}
              </text>
              {p === null ? (
                <text x={ZX + 8} y={y + 15} fontSize="12.5" fill="var(--pb-mute)" fontFamily="var(--pb-mono)">—</text>
              ) : (
                <>
                  <rect x={x} y={y} width={Math.max(1, w)} height={18} fill={fill} />
                  <text x={labelX} y={y + 15} textAnchor={anchor} fontSize="12.5" fontWeight="500" fill={fill} fontFamily="var(--pb-mono)">
                    {signedPct(p)}
                  </text>
                </>
              )}
            </g>
          );
        })}
      </svg>
      <p className="pb-figcaption">
        {counts.advancing} advancing · {counts.declining} declining
        {counts.unobserved > 0 ? ` · ${counts.unobserved} unobserved` : ""} — NSE sector indices, NIFTY 50 excluded
        (the benchmark is not counted as a sector, so the count reconciles to the 10 sector rows).
        {status ? ` · ${status}` : ""}
        {generatedAt ? ` · observed ${generatedAt.slice(11, 16)} UTC` : ""}
      </p>
    </section>
  );
}
