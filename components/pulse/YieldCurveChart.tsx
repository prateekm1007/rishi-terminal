"use client";

/**
 * US + India sovereign yield curve (v8.1 §4.A toggle / §4.C). Plots
 * lib/pulse/yieldCurve.ts — real tenors from the shared quote surface.
 * A missing tenor leaves a labelled gap; a stale observation keeps its
 * value but is badged STALE with its own observation date.
 */
import { Badge, Tile } from "@/components/v81/Bento";
import { ProvenanceBadge } from "@/components/v81/ProvenanceBadge";
import { buildYieldCurve, type QuoteLike } from "@/lib/pulse/yieldCurve";
import { ScrollRegion } from './ScrollRegion';

const PAD = 44;
const W = 680;
const H = 130;

export function YieldCurveChart({ quotes, nowMs }: { quotes: Record<string, QuoteLike | undefined> | null; nowMs: number }) {
  const c = buildYieldCurve(quotes, nowMs);
  const points = [...c.us.map((p) => ({ ...p, label: `US ${p.tenor}`, india: false })), ...(c.in10y ? [{ ...c.in10y, label: "IN 10Y", india: true }] : [])];
  const observed = points.filter((p) => p.yieldPct !== null);
  const lo = Math.min(...observed.map((p) => p.yieldPct), 4);
  const hi = Math.max(...observed.map((p) => p.yieldPct), 6.5);
  const span = Math.max(hi - lo, 0.5);
  const y = (v: number) => 96 - ((v - lo) / span) * 76;
  const x = (i: number) => PAD + (i * (W - PAD - 20)) / Math.max(1, points.length - 1);
  const linePts = c.us.map((p, i) => `${x(i)},${y(p.yieldPct)}`).join(" ");
  const area = c.us.length > 1 ? `${x(0)},96 ${linePts} ${x(c.us.length - 1)},96` : "";
  return (
    <Tile>
      <div className="row" style={{ marginBottom: 8 }}>
        <div>
          <h2>US + India Sovereign Yield Curve</h2>
          <div className="ks" style={{ textTransform: "uppercase", fontSize: 10.5, letterSpacing: ".04em" }}>percent per annum · each point carries its own observation stamp</div>
        </div>
        <Badge tone={c.slope2s10s === null ? "nt" : c.slope2s10s < 0 ? "rd" : "em"}>
          2s10s {c.slope2s10s === null ? "—" : `${c.slope2s10s >= 0 ? "+" : "−"}${Math.abs(c.slope2s10s).toFixed(2)} pts`}
        </Badge>
      </div>
      {observed.length === 0 ? (
        <div className="hint-box ks">No sovereign yield observation in the current payload — nothing is estimated.</div>
      ) : (
        // contained horizontal scroll under 560 px so the tenor labels stay legible
        <ScrollRegion label="Sovereign yield curve chart">
        <svg viewBox={`0 0 ${W} ${H}`} className="sb-svg" style={{ minWidth: 560 }} role="img" aria-label={`Sovereign yield curve: ${observed.map((p) => `${p.label} ${p.yieldPct.toFixed(2)}%`).join(", ")}`}>
          <defs>
            <linearGradient id="btYcFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.28" />
              <stop offset="100%" stopColor="var(--accent)" stopOpacity="0.02" />
            </linearGradient>
          </defs>
          <line x1={PAD - 10} y1="96" x2={W - 20} y2="96" stroke="var(--border-subtle)" strokeWidth="1" />
          <line x1={PAD - 10} y1="58" x2={W - 20} y2="58" stroke="var(--border-subtle)" strokeDasharray="3 4" strokeWidth="1" />
          {area ? <polygon points={area} fill="url(#btYcFill)" /> : null}
          {c.us.length > 1 ? <polyline points={linePts} fill="none" stroke="var(--accent)" strokeWidth="2.5" strokeLinejoin="round" /> : null}
          {points.map((p, i) =>
            p.yieldPct === null || p.yieldPct === undefined ? (
              <g key={p.label}>
                <text x={x(i)} y="96" textAnchor="middle" fontSize="10" fill="var(--text-muted)">—</text>
                <text x={x(i)} y="111" textAnchor="middle" fontSize="10" fill="var(--text-muted)" fontWeight={p.india ? 700 : 400}>{p.label}</text>
              </g>
            ) : (
              <g key={p.label}>
                <title>{`${p.label} ${p.yieldPct.toFixed(2)}% · ${p.source ?? "source n/a"} · observed ${p.observedAt ?? "n/a"}${p.stale ? " · STALE" : ""}`}</title>
                <circle cx={x(i)} cy={y(p.yieldPct)} r={p.india ? 4.5 : 4} fill={p.india ? "var(--violet)" : p.stale ? "var(--neg-fg)" : "var(--accent)"} />
                <text x={x(i)} y={y(p.yieldPct) - 9} textAnchor="middle" fontSize="10.5" fontWeight="700" fill={p.india ? "var(--violet)" : p.stale ? "var(--neg-fg)" : "var(--text-primary)"}>
                  {p.yieldPct.toFixed(2)}%
                </text>
                <text x={x(i)} y="111" textAnchor="middle" fontSize="10" fill="var(--text-muted)" fontWeight={p.india ? 700 : 400}>{p.label}</text>
              </g>
            ),
          )}
        </svg>
        </ScrollRegion>
      )}
      <div className="row" style={{ marginTop: 8, gap: 6 }}>
        {points.map((p) => (
          <span key={p.label} className="row" style={{ gap: 4, fontSize: 11 }}>
            <span className="ks">{p.label}</span>
            <ProvenanceBadge state={p.state} derivation={p.derivation} title={`${p.source ?? "source n/a"} · observed ${p.observedAt ?? "n/a"}`} />
          </span>
        ))}
        {c.indiaUsSpread !== null ? <Badge tone="pu">IN−US 10Y {c.indiaUsSpread.toFixed(2)} pts</Badge> : null}
      </div>
    </Tile>
  );
}
