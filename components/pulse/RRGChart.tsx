"use client";

/**
 * Four-quadrant rotation board (RRG layout). Plots lib/pulse/rrg.ts — a
 * SIMULATED proxy built from observed NSE sector-index values — and
 * says so in the badge and the limitation line. The honest unavailable
 * state renders when no sector can be placed.
 *
 * Label placement (token: pulse-overview-changes, 2027-01-01): labels come
 * from the ONE deterministic layout (rrgLabelLayout) — the old renderer's
 * fixed index-alternating offset put the Pharma label on the LAGGING
 * annotation and let near-origin labels overlap. A sector whose label
 * cannot be placed legibly keeps its dot and is listed in the legend
 * fallback below the board (its readings stay on the dot's title).
 */
import { Badge, Hint, Tile } from "@/components/v81/Bento";
import {
  buildRrgBoard,
  RRG_ANNOTATIONS,
  RRG_LIMITATION,
  RRG_VIEWBOX,
  rrgLabelLayout,
  rrgQuadrantLabel,
  type RrgInput,
} from "@/lib/pulse/rrg";

const QUADRANT_COLOR = { improving: "var(--info-cyan)", leading: "var(--accent)", lagging: "var(--neg-fg)", weakening: "var(--warn-fg)" } as const;

export function RRGChart({ input, generatedAt }: { input: RrgInput; generatedAt?: string | null }) {
  const board = buildRrgBoard(input);
  const layout = board ? rrgLabelLayout(board) : [];
  const unlabelled = layout.filter((p) => p.label === null);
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
          <svg viewBox={`0 0 ${RRG_VIEWBOX.w} ${RRG_VIEWBOX.h}`} className="sb-svg" style={{ maxHeight: 260 }} role="img" aria-label={`Simulated four-quadrant sector rotation board with ${board.points.length} sectors`}>
            <rect x="24" y="12" width="156" height="90" fill="var(--info-bg)" stroke="var(--border-subtle)" />
            <rect x="180" y="12" width="156" height="90" fill="var(--accent-bg)" stroke="var(--border-subtle)" />
            <rect x="24" y="102" width="156" height="90" fill="var(--neg-bg)" stroke="var(--border-subtle)" />
            <rect x="180" y="102" width="156" height="90" fill="var(--warn-bg)" stroke="var(--border-subtle)" />
            {RRG_ANNOTATIONS.map((a) => (
              <text key={a.text} x={a.x} y={a.y} fill={QUADRANT_COLOR[a.text.toLowerCase() as keyof typeof QUADRANT_COLOR]} fontSize="10" fontWeight="700" textAnchor={a.anchor}>
                {a.text}
              </text>
            ))}
            {layout.map((p) => (
              <g key={p.sector}>
                <circle cx={p.px} cy={p.py} r="6" fill={QUADRANT_COLOR[p.quadrant]} stroke="var(--bg-surface)" strokeWidth="2">
                  <title>{`${p.sector}: ${rrgQuadrantLabel(p.quadrant)} · rs ${p.rs.toFixed(2)} pts · momentum ${p.momentum.toFixed(2)} pts`}</title>
                </circle>
                {p.label && (
                  <text x={p.label.x} y={p.label.y} textAnchor={p.label.anchor} fontSize="9.5" fontWeight="700" fill="var(--text-secondary)">
                    {p.sector}
                  </text>
                )}
              </g>
            ))}
          </svg>
          {unlabelled.length > 0 && (
            <div className="ks" data-rrg-legend style={{ marginTop: 8, fontSize: 11 }}>
              Labels withheld where they would sit on the annotations or a neighbour — hover the dot for the reading:{" "}
              {unlabelled.map((p) => `${p.sector} (${rrgQuadrantLabel(p.quadrant)})`).join(" · ")}.
            </div>
          )}
          <div className="ks" style={{ marginTop: 8, fontSize: 11 }}>{RRG_LIMITATION}</div>
        </>
      )}
    </Tile>
  );
}
