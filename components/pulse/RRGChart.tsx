"use client";

/**
 * Four-quadrant rotation board (RRG layout). Plots lib/pulse/rrg.ts — a
 * SIMULATED proxy built from observed NSE sector-index values — and
 * says so in the badge and the limitation line. The honest unavailable
 * state renders when no sector can be placed.
 */
import { Badge, Hint, Tile } from "@/components/v81/Bento";
import { buildRrgBoard, RRG_LIMITATION, rrgQuadrantLabel, type RrgInput } from "@/lib/pulse/rrg";

const QUADRANT_COLOR = { improving: "var(--info-cyan)", leading: "var(--accent)", lagging: "var(--neg-fg)", weakening: "var(--warn-fg)" } as const;

export function RRGChart({ input, generatedAt }: { input: RrgInput; generatedAt?: string | null }) {
  const board = buildRrgBoard(input);
  return (
    <Tile>
      <div className="row" style={{ marginBottom: 8 }}>
        <div>
          <h2>Sector Rotation — four-quadrant board vs NIFTY 50</h2>
          <div className="ks" style={{ textTransform: "uppercase", fontSize: 10.5, letterSpacing: ".04em" }}>
            x: relative day change · y: intraday relative open→last move{generatedAt ? ` · ${generatedAt.slice(11, 16)} UTC` : ""}
          </div>
        </div>
        <Badge tone="pu" title={RRG_LIMITATION}>
          SIMULATED
        </Badge>
      </div>
      {!board ? (
        <Hint title="Rotation board unavailable">
          No benchmark/sector observation in the current payload — no quadrant placement is estimated.
        </Hint>
      ) : (
        <>
          <svg viewBox="0 0 360 210" className="sb-svg" style={{ maxHeight: 260 }} role="img" aria-label={`Simulated four-quadrant sector rotation board with ${board.points.length} sectors`}>
            <rect x="24" y="12" width="156" height="90" fill="var(--info-bg)" stroke="var(--border-subtle)" />
            <rect x="180" y="12" width="156" height="90" fill="var(--accent-bg)" stroke="var(--border-subtle)" />
            <rect x="24" y="102" width="156" height="90" fill="var(--neg-bg)" stroke="var(--border-subtle)" />
            <rect x="180" y="102" width="156" height="90" fill="var(--warn-bg)" stroke="var(--border-subtle)" />
            <text x="34" y="28" fill="var(--info-cyan)" fontSize="10" fontWeight="700">IMPROVING</text>
            <text x="326" y="28" fill="var(--accent)" fontSize="10" fontWeight="700" textAnchor="end">LEADING</text>
            <text x="34" y="182" fill="var(--neg-fg)" fontSize="10" fontWeight="700">LAGGING</text>
            <text x="326" y="182" fill="var(--warn-fg)" fontSize="10" fontWeight="700" textAnchor="end">WEAKENING</text>
            {board.points.map((p, i) => {
              const x = 180 + (p.rs / board.extent.x) * 156;
              const y = 107 - (p.momentum / board.extent.y) * 95;
              // alternate label side so neighbouring names do not overlap
              const right = x < 270;
              return (
                <g key={p.sector}>
                  <circle cx={x} cy={y} r="6" fill={QUADRANT_COLOR[p.quadrant]} stroke="var(--bg-surface)" strokeWidth="2">
                    <title>{`${p.sector}: ${rrgQuadrantLabel(p.quadrant)} · rs ${p.rs.toFixed(2)} pts · momentum ${p.momentum.toFixed(2)} pts`}</title>
                  </circle>
                  <text x={right ? x + 10 : x - 10} y={y + 4 + (i % 2 === 0 ? 0 : 10)} textAnchor={right ? "start" : "end"} fontSize="9.5" fontWeight="700" fill="var(--text-secondary)">
                    {p.sector}
                  </text>
                </g>
              );
            })}
          </svg>
          <div className="ks" style={{ marginTop: 8, fontSize: 11 }}>{RRG_LIMITATION}</div>
        </>
      )}
    </Tile>
  );
}
