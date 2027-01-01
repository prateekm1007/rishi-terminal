'use client';

import { ScrollRegion } from '@/components/pulse/ScrollRegion';

/**
 * PulseDeals — the locked design's fifth tab: the NSE block-deal window
 * with ONE as-of stamp, the summary totals, and the deal table whose
 * figures match the Overview exactly (both read the SAME /api/pulse/blocks
 * snapshot — the mockup's "2 deals vs 2 rows" parity contract).
 */
interface Props {
  blocks: any | null;
}

function n(x: unknown): number | null {
  const v = typeof x === 'number' ? x : NaN;
  return Number.isFinite(v) ? v : null;
}
function cr(x: number | null): string {
  if (x === null) return '—';
  return x.toLocaleString('en-IN', { maximumFractionDigits: 2 });
}
function signed(x: number | null): string {
  if (x === null) return '—';
  const r = Math.round(x * 100) / 100;
  return (r > 0 ? '+' : r < 0 ? '−' : '') + Math.abs(r).toFixed(2) + '%';
}

export function PulseDeals({ blocks }: Props) {
  const rows: any[] = Array.isArray(blocks?.rows) ? blocks.rows : [];
  const stamp = typeof blocks?.timestamp === 'string' ? blocks.timestamp : null;
  const count = n(blocks?.count) ?? rows.length;
  // Rule 3: blocks === null (no payload at all — fetch failed / not yet
  // served) is UNAVAILABILITY, so the count KPIs render —; a payload with
  // zero rows is a real "no deals this window" observation and renders the
  // honest zero.
  const hasPayload = blocks !== null;
  const totalValue = rows.reduce((s, r) => s + (n(r.valueCr) ?? n(r.value) ?? 0), 0);
  const distribution = rows.filter((r) => (n(r.change) ?? n(r.changePercent) ?? 0) < 0).length;
  const distributionShare = rows.length > 0 ? Math.round((distribution / rows.length) * 100) : null;

  return (
    <section className="mp-panel" id="panel-deals" role="tabpanel" data-mp-tab="deals">
      <div className="mp-dateline">
        <span className="mp-mono">{stamp ? `As of ${stamp}` : 'Block window — no stamp disclosed yet'}</span>
        <span className="mp-tag mp-tag-cached">NSE Block Window</span>
      </div>
      <h1 className="mp-h1">
        {count === 0
          ? 'No NSE block deals are on record for this window — none are estimated.'
          : `${count} institutional block print${count === 1 ? '' : 's'} totalling ₹${cr(totalValue)} Cr.`}
      </h1>
      <p className="mp-deck">
        One as-of stamp for the whole window; the figures here match the Overview&apos;s block-deal
        line exactly — both read the same snapshot, never a second fetch.
      </p>

      <div className="mp-kpi-strip">
        <div className="mp-kpi-cell"><p className="mp-kpi-label">Total Deals</p><p className="mp-kpi-val">{hasPayload ? count : '—'}</p><p className="mp-kpi-sub">Matches the Overview line</p></div>
        <div className="mp-kpi-cell"><p className="mp-kpi-label">Total Value</p><p className="mp-kpi-val">{hasPayload ? `₹${cr(totalValue)} Cr` : '—'}</p><p className="mp-kpi-sub">Sum of the rows below</p></div>
        <div className="mp-kpi-cell"><p className="mp-kpi-label">Distribution Share</p><p className="mp-kpi-val mp-down">{distributionShare === null ? '—' : `${distributionShare}%`}</p><p className="mp-kpi-sub">{rows.length > 0 ? `${distribution} of ${rows.length} deals closed lower` : 'no deal rows in the payload'}</p></div>
        <div className="mp-kpi-cell"><p className="mp-kpi-label">Series</p><p className="mp-kpi-val">{rows[0]?.series ?? '—'}</p><p className="mp-kpi-sub">NSE block deal window</p></div>
      </div>

      <ScrollRegion className="mp-table-wrap" label="NSE block deals table">
        <table className="mp-table">
          <thead>
            <tr>
              <th>Symbol</th>
              <th className="r">Quantity</th>
              <th className="r">Execution Price</th>
              <th className="r">Deal Value</th>
              <th className="r">Day Chg</th>
              <th>Flow Tag</th>
              <th>Series</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr><td colSpan={7} className="mp-mute">No block deal observation in the current payload — nothing is estimated.</td></tr>
            ) : (
              rows.map((r, i) => {
                const chg = n(r.change) ?? n(r.changePercent);
                return (
                  <tr key={`${r.symbol}-${i}`}>
                    <td><strong>{r.symbol}</strong></td>
                    <td className="r">{n(r.qty) !== null ? Number(r.qty).toLocaleString('en-IN') : '—'}</td>
                    <td className="r">{n(r.price) !== null ? `₹${Number(r.price).toLocaleString('en-IN', { minimumFractionDigits: 2 })}` : '—'}</td>
                    <td className="r">{(n(r.valueCr) ?? n(r.value)) !== null ? `₹${cr(n(r.valueCr) ?? n(r.value))} Cr` : '—'}</td>
                    <td className="r" style={{ color: (chg ?? 0) >= 0 ? 'var(--mp-up)' : 'var(--mp-down)' }}>{signed(chg)}</td>
                    <td><span className="mp-tag mp-tag-stale">{(chg ?? 0) < 0 ? 'DISTRIBUTION' : 'ACCUMULATION'}</span></td>
                    <td className="mp-mono">{r.series ?? '—'}</td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </ScrollRegion>
      <p className="mp-caption">
        Flow tag derives from the deal&apos;s own day change (closed lower = distribution) — a
        disclosed derivation, never a feed claim. When the feed has no fresh observation, none is
        estimated.
      </p>
    </section>
  );
}
