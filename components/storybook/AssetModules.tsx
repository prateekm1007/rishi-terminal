'use client';
// P2-STORYBOOK-DOCK: the asset-specific modules. Each renders ONLY what a
// real feed supports; a missing input renders "—" / "not observed" /
// UNAVAILABLE. The yield-shock panel is the one interactive module: a
// parallel shift of each observed tenor, labelled "simulated" everywhere.
import { useMemo, useState } from 'react';
import { clampShockBps, curveSlope, shiftYieldCurve, SHOCK_MAX_BPS, SHOCK_MIN_BPS, SHOCK_STEP_BPS, type Curve } from '@/lib/storybook/yieldShock';
import { num, priceText } from '@/lib/storybook/facts';
import type { Tr } from '@/lib/storybook/hero';

const DASH = '—';

/* ── stocks ─────────────────────────────────────────────────────────── */
export interface RoeRow { symbol: string; name: string; roe: number | null; observed: boolean }
export function PeerRoeBar({ rows, self, tr }: { rows: readonly RoeRow[]; self: string; tr: Tr }) {
  return (
    <section className="sb-module" aria-label={tr('modules.peerRoe')} data-module="peer-roe" data-rows={rows.length}>
      <h3>{tr('modules.peerRoe')}</h3>
      {rows.length === 0 && <p className="sb-muted">{tr('modules.notObserved')}</p>}
      <ul className="sb-bars">
        {rows.map((r) => (
          <li key={r.symbol} className={r.symbol === self ? 'sb-self' : ''} data-observed={r.observed ? 'true' : 'false'}>
            <span className="sb-bars-label">{r.name}</span>
            <span className="sb-bars-track"><i style={{ width: `${r.roe === null ? 0 : Math.max(0, Math.min(100, r.roe))}%` }} /></span>
            <span className="sb-bars-value">{r.roe === null ? DASH : `${r.roe.toFixed(1)}%`}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export interface RadarAxis { label: string; score: number | null }
const AXIS_ANGLES = Array.from({ length: 5 }, (_, i) => -Math.PI / 2 + (i * 2 * Math.PI) / 5);
export function QualityRadar({ axes, tr }: { axes: readonly RadarAxis[]; tr: Tr }) {
  const R = 70, cx = 110, cy = 95;
  const pt = (angle: number, r: number) => ({ x: cx + Math.cos(angle) * r, y: cy + Math.sin(angle) * r });
  const missing = axes.length === 0 || axes.some((a) => a.score === null);
  const poly = AXIS_ANGLES.map((a, i) => pt(a, axes[i] && axes[i].score !== null ? (axes[i].score as number) / 100 * R : 0));
  return (
    <section className="sb-module" aria-label={tr('modules.radar')} data-module="quality-radar" data-missing={missing ? 'true' : 'false'}>
      <h3>{tr('modules.radar')}</h3>
      {axes.length === 0 && <p className="sb-muted">{tr('modules.notObserved')}</p>}
      {axes.length > 0 && (
        <svg viewBox="0 0 220 200" className="sb-radar" role="img" aria-label={tr('modules.radar')}>
          {[0.25, 0.5, 0.75, 1].map((k) => (
            <polygon key={k} points={AXIS_ANGLES.map((a) => { const p = pt(a, R * k); return `${p.x},${p.y}`; }).join(' ')} fill="none" stroke="rgba(148,163,184,0.25)" />
          ))}
          {AXIS_ANGLES.map((a, i) => { const p = pt(a, R); return <line key={i} x1={cx} y1={cy} x2={p.x} y2={p.y} stroke="rgba(148,163,184,0.25)" />; })}
          <polygon points={poly.map((p) => `${p.x},${p.y}`).join(' ')} fill="var(--sb-accent)" fillOpacity="0.25" stroke="var(--sb-accent)" />
          {AXIS_ANGLES.map((a, i) => { const p = pt(a, R + 22); const axis = axes[i]; return (
            <text key={i} x={p.x} y={p.y} textAnchor="middle" fontSize="8" fill="rgba(226,232,240,0.85)">
              {axis ? `${axis.label} ${axis.score === null ? tr('modules.notObserved') : axis.score}` : DASH}
            </text>); })}
        </svg>
      )}
    </section>
  );
}

export interface FyKpi { label: string; value: string; unit: string | null; observed: boolean }
/** Only the KPIs that exist render; audit badge, segments and risk callouts
 *  render their honest absent state (no such field/feed on this page). */
export function FyDigest({ kpis, tr }: { kpis: readonly FyKpi[]; tr: Tr }) {
  return (
    <section className="sb-module" aria-label={tr('modules.fy')} data-module="fy-digest">
      <h3>{tr('modules.fy')}</h3>
      <p className="sb-muted" data-fy-audit="absent">{tr('modules.auditAbsent')}</p>
      <dl className="sb-fy-kpis">
        {kpis.map((k) => (
          <div key={k.label} data-fy-observed={k.observed ? 'true' : 'false'}>
            <dt>{k.label}</dt><dd>{k.observed ? `${k.value}${k.unit ? ` ${k.unit}` : ''}` : DASH}</dd>
          </div>
        ))}
      </dl>
      <p className="sb-muted" data-fy-segments="absent">{tr('modules.segmentsAbsent')}</p>
      <p className="sb-muted" data-fy-risks="absent">{tr('modules.risksAbsent')}</p>
    </section>
  );
}

/* ── crypto ─────────────────────────────────────────────────────────── */
export function DominanceDonut({ value, live, source, asOf, tr }: { value: number | null; live: boolean; source: string | null; asOf: string | null; tr: Tr }) {
  const r = 40, c = 2 * Math.PI * r;
  const pct = value === null ? 0 : Math.max(0, Math.min(100, value));
  return (
    <section className="sb-module" aria-label={tr('modules.dominance')} data-module="dominance" data-live={live ? 'true' : 'false'}>
      <h3>{tr('modules.dominance')} <span className="sb-tag">{live ? 'LIVE' : tr('modules.reference')}</span></h3>
      {value === null ? <p className="sb-big">{DASH}</p> : (
        <div className="sb-donut">
          <svg viewBox="0 0 100 100" role="img" aria-label={`${tr('modules.dominance')} ${value}%`}>
            <circle cx="50" cy="50" r={r} fill="none" stroke="rgba(148,163,184,0.2)" strokeWidth="10" />
            <circle cx="50" cy="50" r={r} fill="none" stroke="var(--sb-accent)" strokeWidth="10" strokeDasharray={`${(pct / 100) * c} ${c}`} transform="rotate(-90 50 50)" />
          </svg>
          <span className="sb-donut-value">{value}%</span>
        </div>
      )}
      <p className="sb-muted">{source ?? DASH}{asOf ? ` · ${asOf}` : ''}</p>
    </section>
  );
}
export interface FngPoint { label: string; value: number | null }
/** Only real Fear & Greed observations (alternative.me via /api/crypto/analytics) — never a drawn fake trend. */
export function FearGreedTrend({ points, classification, tr }: { points: readonly FngPoint[]; classification: string | null; tr: Tr }) {
  const observed = points.filter((p) => p.value !== null);
  const max = Math.max(100, ...observed.map((p) => p.value as number));
  return (
    <section className="sb-module" aria-label={tr('modules.fng')} data-module="fng" data-observed={observed.length ? 'true' : 'false'}>
      <h3>{tr('modules.fng')}</h3>
      {observed.length === 0 && <p className="sb-muted" data-fng-unavailable="true">{tr('modules.fngUnavailable')}</p>}
      {observed.length > 0 && (
        <ul className="sb-bars">
          {points.map((p) => (
            <li key={p.label}><span className="sb-bars-label">{p.label}</span>
              <span className="sb-bars-track"><i style={{ width: `${p.value === null ? 0 : (p.value / max) * 100}%` }} /></span>
              <span className="sb-bars-value">{p.value === null ? DASH : p.value}</span></li>
          ))}
        </ul>
      )}
      {classification && <p className="sb-muted">{classification}</p>}
    </section>
  );
}
export interface SupplyRow { label: string; value: string | null; reference: boolean }
export function SupplyDigest({ rows, tr }: { rows: readonly SupplyRow[]; tr: Tr }) {
  return (
    <section className="sb-module" aria-label={tr('modules.supply')} data-module="supply">
      <h3>{tr('modules.supply')} <span className="sb-tag">{tr('modules.reference')}</span></h3>
      <p className="sb-muted" data-supply-absent="true">{tr('modules.supplyAbsent')}</p>
      <dl className="sb-fy-kpis">
        {rows.map((r) => (<div key={r.label}><dt>{r.label}</dt><dd>{r.value ?? DASH}{r.reference ? ` · ${tr('modules.reference')}` : ''}</dd></div>))}
      </dl>
    </section>
  );
}

/* ── forex ──────────────────────────────────────────────────────────── */
export function InrCrosses({ rows, tr }: { rows: ReadonlyArray<{ pair: string; rate: number | null }>; tr: Tr }) {
  return (
    <section className="sb-module" aria-label={tr('modules.crosses')} data-module="inr-crosses">
      <h3>{tr('modules.crosses')}</h3>
      <dl className="sb-fy-kpis">{rows.map((r) => (<div key={r.pair} data-observed={r.rate === null ? 'false' : 'true'}><dt>{r.pair}</dt><dd className="sb-mono">{priceText('fx-rate', r.rate)}</dd></div>))}</dl>
    </section>
  );
}
export interface YieldGapRow { label: string; value: number | null; source: string | null; asOf: string | null }
export function YieldGapBars({ rows, tr }: { rows: readonly YieldGapRow[]; tr: Tr }) {
  const max = Math.max(1, ...rows.map((r) => (r.value === null ? 0 : Math.abs(r.value))));
  return (
    <section className="sb-module" aria-label={tr('modules.yieldGap')} data-module="yield-gaps">
      <h3>{tr('modules.yieldGap')}</h3>
      <ul className="sb-bars">
        {rows.map((r) => (
          <li key={r.label} data-observed={r.value === null ? 'false' : 'true'}>
            <span className="sb-bars-label">{r.label}</span>
            <span className="sb-bars-track"><i style={{ width: `${r.value === null ? 0 : (Math.abs(r.value) / max) * 100}%` }} /></span>
            <span className="sb-bars-value">{r.value === null ? DASH : `${r.value.toFixed(2)}%`}</span>
            <span className="sb-muted">{r.source ?? DASH}{r.asOf ? ` · ${r.asOf}` : ''}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
/** Exact UTC tick provenance — observation timestamps verbatim from the wire. */
export function UtcProvenance({ rows }: { rows: ReadonlyArray<{ symbol: string; observedAt: string | null; source: string | null }> }) {
  return (
    <footer className="sb-provenance" data-module="utc-provenance" aria-label="UTC tick provenance">
      {rows.map((r) => (<div key={r.symbol} data-observed-at={r.observedAt ?? ''}><span className="sb-mono">{r.symbol}</span> · <time dateTime={r.observedAt ?? undefined}>{r.observedAt ?? DASH}</time> · {r.source ?? DASH}</div>))}
    </footer>
  );
}

/* ── commodities ────────────────────────────────────────────────────── */
export interface MetalFace { name: string; price: string; change: string; unit: string }
export function MetalsMove({ metals, tr }: { metals: readonly MetalFace[]; tr: Tr }) {
  return (
    <section className="sb-module" aria-label={tr('modules.metals')} data-module="metals">
      <h3>{tr('modules.metals')}</h3>
      <dl className="sb-fy-kpis">{metals.map((m) => (<div key={m.name} data-observed={m.price === DASH ? 'false' : 'true'}><dt>{m.name}</dt><dd className="sb-mono">{m.price}{m.unit ? ` ${m.unit}` : ''} · {m.change}</dd></div>))}</dl>
    </section>
  );
}
export function SpreadBars({ brent, wti, spread, tr }: { brent: number | null; wti: number | null; spread: number | null; tr: Tr }) {
  const max = Math.max(1, brent ?? 0, wti ?? 0);
  const rows = [{ label: 'BRENT', value: brent }, { label: 'WTI', value: wti }];
  return (
    <section className="sb-module" aria-label={tr('modules.spread')} data-module="spread" data-spread={spread ?? 'null'}>
      <h3>{tr('modules.spread')}</h3>
      <ul className="sb-bars">{rows.map((r) => (<li key={r.label}><span className="sb-bars-label">{r.label}</span><span className="sb-bars-track"><i style={{ width: `${r.value === null ? 0 : (r.value / max) * 100}%` }} /></span><span className="sb-bars-value">{r.value === null ? DASH : priceText('numeric', r.value)}</span></li>))}</ul>
      <p className="sb-mono" data-spread-value={spread ?? DASH}>{spread === null ? DASH : `${spread.toFixed(2)} USD/bbl`}</p>
    </section>
  );
}

/* ── bonds ───────────────────────────────────────────────────────────── */
export interface YieldRow { label: string; value: number | null; asOf: string | null }
export function GlobalYields({ rows, tr }: { rows: readonly YieldRow[]; tr: Tr }) {
  return (
    <section className="sb-module" aria-label={tr('modules.globalYields')} data-module="global-yields">
      <h3>{tr('modules.globalYields')}</h3>
      <dl className="sb-fy-kpis">{rows.map((r) => (<div key={r.label} data-observed={r.value === null ? 'false' : 'true'}><dt>{r.label}</dt><dd>{r.value === null ? DASH : `${num(r.value, 2)}%`}{r.asOf ? <small> · {r.asOf}</small> : null}</dd></div>))}</dl>
    </section>
  );
}
const CW = 600, CH = 180;
function tenorX(i: number, n: number) { return n <= 1 ? CW / 2 : 40 + (i / (n - 1)) * (CW - 80); }
function curvePath(curve: Curve, min: number, span: number) {
  const pts = curve.map((p, i) => ({ x: tenorX(i, curve.length), y: p.yieldPct === null ? null : CH - 20 - ((p.yieldPct - min) / span) * (CH - 40) })).filter((p) => p.y !== null);
  return pts.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)},${(p.y as number).toFixed(1)}`).join(' ');
}
export function YieldShockPanel({ curve, tr }: { curve: Curve; tr: Tr }) {
  const [shock, setShock] = useState(0);
  const shocked = useMemo(() => shiftYieldCurve(curve, shock), [curve, shock]);
  const live = curve.some((p) => p.yieldPct !== null);
  const values = [...curve, ...shocked].map((p) => p.yieldPct).filter((v): v is number => v !== null);
  const min = values.length ? Math.min(...values) - 0.3 : 0;
  const span = values.length ? Math.max(...values) - Math.min(...values) + 0.6 : 1;
  const slopeLive = curveSlope(curve, '10Y', '2Y'), slopeShocked = curveSlope(shocked, '10Y', '2Y');
  return (
    <section className="sb-module" aria-label={tr('modules.shock')} data-module="yield-shock" data-shock-bps={shock}>
      <h3>{tr('modules.shock')} <span className="sb-tag">{tr('modules.simulatedLabel')}</span></h3>
      <label className="sb-slider">
        <span>{tr('modules.shockBps')}</span>
        <input type="range" min={SHOCK_MIN_BPS} max={SHOCK_MAX_BPS} step={SHOCK_STEP_BPS} value={shock}
          onChange={(e) => setShock(clampShockBps(Number(e.target.value)))} aria-label={tr('modules.shock')} />
        <output data-shock-output>{shock > 0 ? '+' : ''}{shock} bps</output>
      </label>
      {!live && <p className="sb-muted" data-curve-unavailable="true">{tr('modules.notObserved')}</p>}
      {live && (
        <div className="sb-curves">
          <figure>
            <figcaption>{tr('modules.curve')} · <span className="sb-muted">{tr('chart.simulated')}</span></figcaption>
            <svg viewBox={`0 0 ${CW} ${CH}`} className="sb-chart-svg" role="img" aria-label={tr('modules.curve')}>
              <path d={curvePath(shocked, min, span)} fill="none" stroke="#94a3b8" strokeWidth="2" strokeDasharray="5 4" />
              <path d={curvePath(curve, min, span)} fill="none" stroke="var(--sb-accent)" strokeWidth="2" />
              {curve.map((p, i) => (<text key={p.tenor} x={tenorX(i, curve.length)} y={CH - 4} textAnchor="middle" fontSize="10" fill="rgba(226,232,240,0.8)">{p.tenor}</text>))}
            </svg>
            <figcaption className="sb-mono">{tr('k.slopeShort')} {slopeLive === null ? DASH : slopeLive.toFixed(2)} → {slopeShocked === null ? DASH : slopeShocked.toFixed(2)}</figcaption>
          </figure>
          <figure>
            <figcaption>{tr('modules.liveVsShocked')} · <span className="sb-muted">{tr('chart.simulated')}</span></figcaption>
            <svg viewBox={`0 0 ${CW} ${CH}`} className="sb-chart-svg" role="img" aria-label={tr('modules.liveVsShocked')}>
              {curve.map((p, i) => {
                const x = tenorX(i, curve.length);
                const h = (v: number | null) => (v === null ? 0 : ((v - min) / span) * (CH - 40));
                return (
                  <g key={p.tenor}>
                    <rect x={x - 14} y={CH - 20 - h(p.yieldPct)} width="12" height={h(p.yieldPct)} fill="var(--sb-accent)" />
                    <rect x={x + 2} y={CH - 20 - h(shocked[i]?.yieldPct ?? null)} width="12" height={h(shocked[i]?.yieldPct ?? null)} fill="#94a3b8" />
                    <text x={x} y={CH - 4} textAnchor="middle" fontSize="10" fill="rgba(226,232,240,0.8)">{p.tenor}</text>
                  </g>
                );
              })}
            </svg>
          </figure>
        </div>
      )}
    </section>
  );
}
