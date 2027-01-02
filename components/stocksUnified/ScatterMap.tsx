// components/stocksUnified/ScatterMap.tsx — the "Quality vs. Valuation" map
// on /stocks (stocks-unified-v2 prototype; spec §3A). Server-rendered, zero
// client JS: every dot is a plain /stock/SYMBOL link, so it works before any
// script runs and the StocksUnifiedGate turns a click into a snippet drawer.
// Outliers are excluded upstream and counted here — never silently dropped.
import { SU_SCATTER_PE_MAX } from "@/lib/stocksUnified/contract";

export interface ScatterPoint {
  symbol: string;
  name: string;
  sector: string;
  pe: number;
  roe: number;
}

const W = 340;
const H = 245;
const PAD_L = 44;
const PAD_R = 18;
const PAD_T = 18;
const PAD_B = 40;
const ROE_MAX = 40;

export function ScatterMap({ points, excludedOutliers }: { points: readonly ScatterPoint[]; excludedOutliers: number }) {
  const x = (pe: number) => PAD_L + (Math.min(pe, SU_SCATTER_PE_MAX) / SU_SCATTER_PE_MAX) * (W - PAD_L - PAD_R);
  const y = (roe: number) => H - PAD_B - (Math.max(0, Math.min(roe, ROE_MAX)) / ROE_MAX) * (H - PAD_T - PAD_B);
  return (
    <section className="su-scatter" aria-label="Quality vs. valuation map" data-su-scatter data-su-excluded={excludedOutliers}>
      <div className="su-eyebrow">Quality vs. valuation map</div>
      <h2 className="su-h2">ROE (%) vs. trailing P/E (x)</h2>
      <p className="su-rail-note">Each dot is one stock. Select a dot to open its snippet.</p>
      {points.length === 0 ? (
        <p className="su-unavail">No stock in this view carries both an observed P/E and ROE.</p>
      ) : (
        <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={`Scatter plot of ${points.length} stocks: ROE against trailing P/E`}>
          <line x1={PAD_L} y1={H - PAD_B} x2={W - PAD_R} y2={H - PAD_B} stroke="var(--border-subtle)" />
          <line x1={PAD_L} y1={PAD_T} x2={PAD_L} y2={H - PAD_B} stroke="var(--border-subtle)" />
          <text x={(PAD_L + W - PAD_R) / 2} y={H - 8} textAnchor="middle" fontFamily="var(--font-mono)" fontSize="9.5" fill="var(--text-muted)">Trailing P/E (x) →</text>
          <text x="12" y={(PAD_T + H - PAD_B) / 2} textAnchor="middle" transform={`rotate(-90 12 ${(PAD_T + H - PAD_B) / 2})`} fontFamily="var(--font-mono)" fontSize="9.5" fill="var(--text-muted)">ROE (%)</text>
          {points.map((p) => (
            <a key={p.symbol} href={`/stock/${encodeURIComponent(p.symbol)}`} data-su-dot={p.symbol}>
              <circle cx={x(p.pe)} cy={y(p.roe)} r="5.5" fill="var(--accent)" stroke="var(--bg-elevated)" strokeWidth="1.5">
                <title>{`${p.symbol} · P/E ${p.pe.toFixed(1)}x · ROE ${p.roe.toFixed(1)}%`}</title>
              </circle>
              <text x={x(p.pe) + 8} y={y(p.roe) + 3} fontFamily="var(--font-mono)" fontSize="9" fill="var(--text-secondary)">{p.symbol}</text>
            </a>
          ))}
        </svg>
      )}
      {excludedOutliers > 0 ? <p className="su-rail-note">{excludedOutliers} stock{excludedOutliers === 1 ? "" : "s"} outside 0–{SU_SCATTER_PE_MAX}x P/E or without an ROE are not plotted.</p> : null}
    </section>
  );
}
