"use client";

/**
 * Advance/Decline donut. Prefers the NIFTY-50 constituent counts
 * (`equityBreadth`, the SAME input as Market Mood); falls back to the
 * sector-index sign counts with that basis named. No observation → the
 * honest unavailable state, never a zero-filled ring.
 *
 * P0-1 (live audit 2027-01-01): the center number and caption called
 * this proportion an "A/D ratio" while the A/D RATIO Kpi on the same
 * tab means advances ÷ declines — 0.72 beside 10.00, two formulas under
 * one label. The metric is unchanged (it matches the ring); only its
 * name is honest now: advancing share.
 */
import { Badge, Tile } from "@/components/v81/Bento";

interface Counts {
  advances: number | null;
  declines: number | null;
  unchanged: number | null;
}

function n(v: unknown): number | null {
  const x = typeof v === "number" ? v : NaN;
  return Number.isFinite(x) ? x : null;
}

export function BreadthDonut({
  equity,
  indexLevel,
  status,
  generatedAt,
}: {
  equity: Counts | null | undefined;
  indexLevel: Counts | null | undefined;
  status?: string | null;
  generatedAt?: string | null;
}) {
  type Resolved = { advances: number; declines: number; unchanged: number; total: number };
  const pick = (c: Counts | null | undefined): Resolved | null => {
    if (!c) return null;
    const a = n(c.advances);
    const d = n(c.declines);
    const u = n(c.unchanged) ?? 0;
    if (a === null || d === null) return null;
    const total = a + d + u;
    return total > 0 ? { advances: a, declines: d, unchanged: u, total } : null;
  };
  const equityCounts = pick(equity);
  const indexCounts = pick(indexLevel);
  const source: { c: Resolved; basis: string } | null = equityCounts
    ? { c: equityCounts, basis: "NIFTY-50 constituents" }
    : indexCounts
      ? { c: indexCounts, basis: "sector indices" }
      : null;
  // P0-1: this is a SHARE of movers advancing (matches the ring), not an
  // A/D ratio — advances ÷ declines keeps its one meaning at the Kpi.
  const advShare = source && source.c.advances + source.c.declines > 0 ? source.c.advances / (source.c.advances + source.c.declines) : null;
  // arc geometry: circumference of r=40 is 251.3
  const C = 251.3;
  const seg = (v: number) => (v / (source?.c.total ?? 1)) * C;
  return (
    <Tile>
      <div className="row" style={{ marginBottom: 8 }}>
        <div>
          <h2>Advance / Decline</h2>
          <div className="ks" style={{ textTransform: "uppercase", fontSize: 10.5, letterSpacing: ".04em" }}>{source ? source.basis : "no observation"}{generatedAt ? ` · ${generatedAt.slice(11, 16)} UTC` : ""}</div>
        </div>
        {source ? <Badge tone={status === "LIVE" ? "em" : "sky"}>{status === "LIVE" ? "LIVE" : "CACHED"}</Badge> : <Badge tone="nt">UNAVAILABLE</Badge>}
      </div>
      {!source ? (
        <div className="hint-box ks">No advance/decline observation in the current payload — nothing is estimated.</div>
      ) : (
        <div className="row" style={{ alignItems: "center", gap: 14, flexWrap: "wrap" }}>
          <svg viewBox="0 0 116 116" width="116" height="116" role="img" aria-label={`${source.c.advances} advancing, ${source.c.declines} declining, ${source.c.unchanged} unchanged (${source.basis})`}>
            <circle cx="58" cy="58" r="40" fill="none" stroke="var(--surface-3)" strokeWidth="14" />
            {source.c.advances > 0 ? (
              <circle cx="58" cy="58" r="40" fill="none" stroke="var(--accent)" strokeWidth="14" strokeDasharray={`${seg(source.c.advances)} ${C}`} transform="rotate(-90 58 58)" />
            ) : null}
            {source.c.declines > 0 ? (
              <circle
                cx="58"
                cy="58"
                r="40"
                fill="none"
                stroke="var(--neg-fg)"
                strokeWidth="14"
                strokeDasharray={`${seg(source.c.declines)} ${C}`}
                strokeDashoffset={-seg(source.c.advances)}
                transform="rotate(-90 58 58)"
              />
            ) : null}
            <text x="58" y="56" fill="var(--text-primary)" fontSize="22" fontWeight="800" textAnchor="middle" fontFamily="ui-monospace, Menlo, monospace">
              {advShare === null ? "—" : advShare.toFixed(2)}
            </text>
            <text x="58" y="72" fill="var(--text-muted)" fontSize="8" fontWeight="700" textAnchor="middle">ADV SHARE</text>
          </svg>
          <div className="stack" style={{ gap: 6, flex: 1, minWidth: 160 }}>
            <div className="row"><span className="ks"><span className="pos">●</span> Advancing</span><strong className="mono pos">{source.c.advances}</strong></div>
            <div className="row"><span className="ks"><span className="neg">●</span> Declining</span><strong className="mono neg">{source.c.declines}</strong></div>
            <div className="row"><span className="ks"><span className="muted">●</span> Unchanged</span><strong className="mono">{source.c.unchanged}</strong></div>
            <div className="ks" style={{ fontSize: 11 }}>Advancing share = advances ÷ (advances + declines) · {source.basis}</div>
          </div>
        </div>
      )}
    </Tile>
  );
}
