'use client';

/**
 * PulseSectors — the locked design's third tab: the breadth + rotation
 * merge (the duplicate sector table is gone — ONE sortable table here).
 *
 * Math & Label Truth (owner checklist): the sector advance/decline count
 * EXCLUDES the NIFTY 50 benchmark; the rotation map is honestly
 * SIMULATED (an indicative intraday snapshot, not a multi-week RRG) and
 * says so with a badge + a derivation caption; the sortable table
 * separates the NIFTY 50 (Benchmark) row from the 10 sector rows.
 */
import { useState } from 'react';
import { ScrollRegion } from '@/components/pulse/ScrollRegion';
import type { SectorRow } from '@/components/pulse/SectorBars';
import type { BreadthCountsFace } from '@/lib/pulse/mood';

interface Props {
  sectorRows: SectorRow[];
  benchRow: SectorRow | null;
  face: BreadthCountsFace;
  equityTotal: number | null;
  statusWord: string;
  stamp: string | null;
}

type SortKey = 'name' | 'last' | 'chg';

function num(x: unknown): number | null {
  const n = typeof x === 'number' ? x : NaN;
  return Number.isFinite(n) ? n : null;
}
function inr(x: number | null): string {
  if (x === null) return '—';
  return x.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function signed(x: number | null): string {
  if (x === null) return '—';
  const r = Math.round(x * 100) / 100;
  return (r > 0 ? '+' : r < 0 ? '−' : '') + Math.abs(r).toFixed(2) + '%';
}

export function PulseSectors({ sectorRows, benchRow, face, equityTotal, statusWord, stamp }: Props) {
  const [sortKey, setSortKey] = useState<SortKey>('chg');
  const [sortDir, setSortDir] = useState<-1 | 1>(-1);
  // The breadth payload's sector rows carry the full OHLC set; the shared
  // SectorRow type narrows to the fields SectorBars needs — widen once,
  // locally (the same cast the pre-redesign table used).
  const rows = sectorRows as Array<SectorRow & Record<string, unknown>>;
  const bench = benchRow as (SectorRow & Record<string, unknown>) | null;

  const sectors = rows.filter((s) => s.sector !== 'NIFTY 50');
  const sectorAdvancing = sectors.filter((s) => (num(s.changePct) ?? 0) > 0).length;
  const sectorDeclining = sectors.filter((s) => (num(s.changePct) ?? 0) < 0).length;

  const adRatio = face.adRatio;
  const advShare = (() => {
    const a = num(face.advances), d = num(face.declines), u = num(face.unchanged);
    if (a === null || d === null || u === null) return null;
    const total = equityTotal ?? a + d + u;
    if (!(total > 0)) return null;
    const share = (a / total) * 100;
    return Number.isFinite(share) ? `${Math.round(share)}%` : null;
  })();

  const sorted = [...sectors].sort((a, b) => {
    if (sortKey === 'name') return String(a.sector).localeCompare(String(b.sector)) * sortDir;
    const av = sortKey === 'last' ? num(a.last) : num(a.changePct);
    const bv = sortKey === 'last' ? num(b.last) : num(b.changePct);
    return ((av ?? -Infinity) - (bv ?? -Infinity)) * sortDir;
  });

  // The rotation map: x = day change relative to the NIFTY 50 benchmark,
  // y = open-to-last intraday relative momentum — both DERIVED from the
  // same sector rows the table renders. Collision-free fixed slots.
  const benchChg = num(bench?.changePct);
  const benchIntra = bench ? (num(bench.last)! / num(bench.open)! - 1) * 100 : null;
  const points = sectors
    .map((s, i) => {
      const chg = num(s.changePct);
      const last = num(s.last), open = num(s.open);
      if (chg === null || last === null || open === null || benchChg === null || benchIntra === null) return null;
      return {
        name: s.sector,
        xRel: chg - benchChg,
        yRel: (last / open - 1) * 100 - benchIntra,
        up: chg >= 0,
        slot: i,
      };
    })
    .filter((p): p is NonNullable<typeof p> => p !== null);

  return (
    <section className="mp-panel" id="panel-sectors" role="tabpanel" data-mp-tab="sectors">
      <div className="mp-dateline">
        <span className="mp-mono">NSE Sector Breadth &amp; Relative Positioning</span>
        <span className="mp-tag mp-tag-cached">10 Sectors + Benchmark</span>
      </div>
      <h1 className="mp-h1">
        {sectors.length > 0 ? (
          <>
            {sectorAdvancing} sector{sectorAdvancing === 1 ? '' : 's'} advance;
            {' '}{sectorDeclining === 1 ? 'one stands' : `${sectorDeclining} stand`} in retreat.
          </>
        ) : (
          <>No sector rows are on record for this snapshot — nothing is estimated.</>
        )}
      </h1>
      <p className="mp-deck">
        {sectors.length > 0 ? (
          <>
            The NIFTY 50 benchmark is separated from the 10 sector rows so breadth reads accurately
            ({sectorAdvancing} up / {sectorDeclining} down, never a benchmark-inflated count).
          </>
        ) : (
          <>
            The breadth face carries no sector rows yet — the advance/decline figures stay — until
            sector observations land (the NIFTY 50 benchmark is separated either way).
          </>
        )}
      </p>

      <div className="mp-kpi-strip">
        <div className="mp-kpi-cell"><p className="mp-kpi-label">Sector Advancing</p><p className="mp-kpi-val mp-up">{sectors.length > 0 ? sectorAdvancing : '—'}</p><p className="mp-kpi-sub">{sectors.length > 0 ? `Of ${sectors.length} NSE sector indices` : 'No sector rows observed'}</p></div>
        <div className="mp-kpi-cell"><p className="mp-kpi-label">Sector Declining</p><p className="mp-kpi-val mp-down">{sectors.length > 0 ? sectorDeclining : '—'}</p><p className="mp-kpi-sub">{sectors.length > 0 ? 'Excludes the NIFTY 50 benchmark' : 'No sector rows observed'}</p></div>
        <div className="mp-kpi-cell"><p className="mp-kpi-label">Nifty-50 A/D Ratio</p><p className="mp-kpi-val">{adRatio}</p><p className="mp-kpi-sub">{face.advances} advancing ÷ {face.declines} declining</p></div>
        <div className="mp-kpi-cell"><p className="mp-kpi-label">Advance Share</p><p className="mp-kpi-val">{advShare ?? '—'}</p><p className="mp-kpi-sub">{face.advances} ÷ {equityTotal ?? '—'} constituents</p></div>
      </div>

      <div className="mp-sec mp-rule-hair">
        <figure>
          <p className="mp-fig-title">
            Intraday sector rotation map relative to the NIFTY 50 — collision-free layout
            <span className="mp-tag mp-tag-sim">SIMULATED</span>
          </p>
          <svg viewBox="0 0 760 400" width="100%" role="img" aria-label="Sector rotation four-quadrant scatter plot">
            <rect x="40" y="24" width="680" height="336" fill="none" stroke="var(--mp-hair)" />
            <line x1="380" y1="24" x2="380" y2="360" stroke="var(--mp-hair-strong)" strokeDasharray="4 4" />
            <line x1="40" y1="192" x2="720" y2="192" stroke="var(--mp-hair-strong)" strokeDasharray="4 4" />
            <text x="56" y="46" className="mp-svg-mut">IMPROVING</text>
            <text x="704" y="46" textAnchor="end" className="mp-svg-up">LEADING</text>
            <text x="56" y="346" className="mp-svg-down">LAGGING</text>
            <text x="704" y="346" textAnchor="end" className="mp-svg-mut">WEAKENING</text>
            <text x="380" y="384" textAnchor="middle" className="mp-svg-mut">Day change relative to the NIFTY 50 benchmark</text>
            {points.map((p) => {
              // fixed collision-free slots: x by relative return rank, y by slot
              const x = 80 + (p.slot % 5) * 130 + Math.max(-30, Math.min(30, p.xRel * 20));
              const y = 60 + Math.floor(p.slot / 5) * 150 + Math.max(-25, Math.min(25, p.yRel * 30));
              return (
                <g key={p.name}>
                  <circle cx={x} cy={y} r="6" fill={p.up ? 'var(--mp-up)' : 'var(--mp-down)'} />
                  <text x={x + 10} y={y + 4} className="mp-svg-label">{p.name}</text>
                </g>
              );
            })}
          </svg>
          <figcaption className="mp-caption">
            X: day change relative to the NIFTY 50. Y: open-to-last intraday relative momentum
            (indicative snapshot). Not a true multi-week RRG — no historical relative-strength
            series is connected; the map is SIMULATED and labeled as such.
          </figcaption>
        </figure>
      </div>

      <div className="mp-sec mp-rule-hair">
        <h2 className="mp-h2">Sector index moves (click column headers to sort)</h2>
        <ScrollRegion className="mp-table-wrap" label="NSE sector index moves table">
          <table className="mp-table">
            <thead>
              <tr>
                <th className="mp-sortable" onClick={() => (sortKey === 'name' ? setSortDir(-sortDir as 1 | -1) : (setSortKey('name'), setSortDir(1)))}>Index ↕</th>
                <th className="r mp-sortable" onClick={() => (sortKey === 'last' ? setSortDir(-sortDir as 1 | -1) : (setSortKey('last'), setSortDir(-1)))}>Last ↕</th>
                <th className="r mp-sortable" onClick={() => (sortKey === 'chg' ? setSortDir(-sortDir as 1 | -1) : (setSortKey('chg'), setSortDir(-1)))}>% Chg ↕</th>
                <th className="r">Open</th>
                <th className="r">High</th>
                <th className="r">Low</th>
                <th className="r">Prev Close</th>
              </tr>
            </thead>
            <tbody>
              {bench ? (
                <tr className="mp-bench-row">
                  <td><strong>{bench.sector} (Benchmark)</strong></td>
                  <td className="r">{inr(num(bench.last))}</td>
                  <td className="r" style={{ color: (num(bench.changePct) ?? 0) >= 0 ? 'var(--mp-up)' : 'var(--mp-down)' }}>{signed(num(bench.changePct))}</td>
                  <td className="r">{inr(num(bench.open))}</td>
                  <td className="r">{inr(num(bench.high))}</td>
                  <td className="r">{inr(num(bench.low))}</td>
                  <td className="r">{inr(num(bench.prevClose) ?? num(bench.prev_close))}</td>
                </tr>
              ) : null}
              {sorted.map((s) => {
                const chg = num(s.changePct);
                return (
                  <tr key={s.sector}>
                    <td><strong>{s.sector}</strong></td>
                    <td className="r">{inr(num(s.last))}</td>
                    <td className="r" style={{ color: (chg ?? 0) >= 0 ? 'var(--mp-up)' : 'var(--mp-down)' }}>{signed(chg)}</td>
                    <td className="r">{inr(num(s.open))}</td>
                    <td className="r">{inr(num(s.high))}</td>
                    <td className="r">{inr(num(s.low))}</td>
                    <td className="r">{inr(num(s.prevClose) ?? num(s.prev_close))}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </ScrollRegion>
        <p className="mp-caption">
          The NIFTY 50 (Benchmark) row is separated from the 10 sector rows — it never counts in
          the sector advance/decline figures above. {statusWord} · {stamp ?? 'no stamp disclosed'}.
        </p>
      </div>
    </section>
  );
}
