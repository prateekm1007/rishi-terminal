'use client';

/**
 * ONE Compare-matrix row — extracted from CompareTab (Task 2,
 * coder directions 2026-12-27) so the matrix's render path can be
 * rendered in a test.
 *
 * THE DEFECT THIS FILE FIXES: the tension cell called
 * `e.tension.split(' ')[0]`. After F007/D1 the verdict gate suppresses
 * every derived judgement on seed data, so `tension` arrives as `null`
 * and `.split` threw `TypeError: Cannot read properties of null` — adding
 * a single stock (TCS) to the arena crashed the Compare tab into its
 * error boundary. The spread cell also printed the raw value, so an
 * unobserved spread rendered as `null`/`NaN` text instead of `—`.
 *
 * The rule (C1/rule 16): an unobserved number renders `—`, never `0`,
 * `null` or `NaN`. A suppressed verdict is "not observed", not "zero
 * disagreement" — which is why the spread stays `null` here rather than
 * being coalesced to 0 before it is displayed.
 *
 * The formatters and cell styles live here (not duplicated) so the row
 * and the tab can never drift apart: CompareTab imports them.
 */

import Link from 'next/link';

import { formatChangePct } from '@/lib/portfolio/valuation';

/** One enriched Compare row — the shape CompareTab's `enriched` builds. */
export interface CompareMatrixRowModel {
  symbol: string;
  sector: string;
  /** The displayed quote, or null when nothing was observed (T14). */
  live: number | null;
  changePct: number | null;
  mktcap: number | null;
  consensus: number | null;
  pe: number | null;
  pb: number | null;
  roe: number | null;
  roce: number | null;
  de: number | null;
  fcfYield: number | null;
  /** Council tension label, or null when the verdict gate suppressed it. */
  tension: string | null;
  /** Max − min of the panel, or null when no spread was observed. */
  tensionSpread: number | null;
  /** Top-bull / top-bear Rishi names, or null when suppressed. */
  topBull: string | null;
  topBear: string | null;
}

export const STOCK_COLORS = [
  'var(--accent)', 'var(--accent)', 'var(--info-cyan)', '#F97316', '#A855F7',
  'var(--neg-fg)', '#14B8A6', 'var(--warn-fg)', '#6366F1', '#EC4899',
];

export const tdStyle: React.CSSProperties = {
  padding: '10px 8px',
  textAlign: 'right' as const,
  fontFamily: 'monospace',
  fontSize: 11,
};

function scoreColor(s: number | null | undefined): string {
  // PR-S: no score is not a bad score — muted, never the 0-red bucket.
  if (typeof s !== 'number' || !Number.isFinite(s)) return 'var(--text-muted)';
  return s >= 75 ? 'var(--accent)' : s >= 55 ? 'var(--accent)' : 'var(--neg-fg)';
}

/** PR-S: an absent verdict/consensus renders "—", never null/NaN text. */
function displayScore(s: number | null | undefined): string {
  return typeof s === 'number' && Number.isFinite(s) ? String(s) : '—';
}

function changeColor(v: number): string {
  return v > 0 ? 'var(--accent)' : v < 0 ? 'var(--neg-fg)' : 'var(--text-muted)';
}

function metricColor(val: number, lo: number, hi: number): string {
  return val >= hi ? 'var(--accent)' : val >= lo ? 'var(--accent)' : 'var(--neg-fg)';
}

function fmt(v: number | null, dec = 1, suffix = ''): string {
  if (v === null || !Number.isFinite(v)) return '—';
  return v.toFixed(dec) + suffix;
}

function fmtCr(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v) || v <= 0) return '—';
  if (v >= 100000) return (v / 100000).toFixed(1) + 'L Cr';
  return v.toLocaleString('en-IN', { maximumFractionDigits: 0 }) + ' Cr';
}

/** The tension words only ("Strong" of "Strong Consensus"); null → "—". */
export function tensionWord(tension: string | null | undefined): string {
  if (typeof tension !== 'string' || tension.trim() === '') return '—';
  return tension.split(' ')[0];
}

/** The Rishi surname only ("Warren Buffett" → "Warren"); null → "—". */
export function rishiShortName(name: string | null | undefined): string {
  if (typeof name !== 'string' || name.trim() === '') return '—';
  return name.split(' ')[0];
}

/** The spread cell text: an unobserved spread is "—", never 0/null/NaN. */
export function spreadLabel(spread: number | null | undefined): string {
  return typeof spread === 'number' && Number.isFinite(spread) ? String(spread) : '—';
}

export function CompareMatrixRow({
  row,
  index,
  onRemove,
}: {
  row: CompareMatrixRowModel;
  index: number;
  /** Remove this symbol from the arena (the ✕ cell). */
  onRemove?: (symbol: string) => void;
}) {
  const e = row;
  return (
    <tr
      style={{ borderBottom: '1px solid rgba(30,41,59,0.4)' }}
      onMouseEnter={ev => {
        (ev.currentTarget as HTMLTableRowElement).style.background = 'rgba(212,175,55,0.04)';
      }}
      onMouseLeave={ev => {
        (ev.currentTarget as HTMLTableRowElement).style.background = 'transparent';
      }}
    >
      <td style={{ ...tdStyle, textAlign: 'left', position: 'sticky', left: 0, background: '#0B1221', zIndex: 9 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <div style={{ width: 6, height: 6, borderRadius: '50%', background: STOCK_COLORS[index % STOCK_COLORS.length], flexShrink: 0 }} />
          <div>
            <Link href={`/stock/${e.symbol}`} style={{ color: 'var(--accent)', textDecoration: 'none', fontWeight: 800, fontSize: 12 }}>
              {e.symbol}
            </Link>
            <div style={{ fontSize: 9, color: 'var(--text-muted)', marginTop: 1 }}>{e.sector}</div>
          </div>
        </div>
      </td>
      <td style={{ ...tdStyle, color: 'var(--text-primary)' }}>{e.live !== null ? e.live.toLocaleString('en-IN') : '\u2014'}</td>
      <td style={{ ...tdStyle, color: e.changePct === null ? 'var(--text-muted)' : changeColor(e.changePct), fontWeight: 700 }}>
        {formatChangePct(e.changePct, 1)}
      </td>
      <td style={{ ...tdStyle, color: 'var(--text-secondary)', fontSize: 10 }}>{fmtCr(e.mktcap)}</td>
      <td style={{ ...tdStyle, textAlign: 'center' }}>
        <span style={{ fontWeight: 900, fontSize: 14, color: scoreColor(e.consensus) }}>{displayScore(e.consensus)}</span>
      </td>
      <td style={{ ...tdStyle, color: typeof e.pe === 'number' && e.pe > 0 ? metricColor(e.pe, 15, 30) : 'var(--text-muted)' }}>{fmt(e.pe, 1)}</td>
      <td style={{ ...tdStyle, color: typeof e.pb === 'number' && e.pb > 0 ? metricColor(e.pb, 1.5, 4) : 'var(--text-muted)' }}>{fmt(e.pb, 1)}</td>
      <td style={{ ...tdStyle, color: typeof e.roe === 'number' ? metricColor(e.roe, 12, 20) : 'var(--text-muted)' }}>{fmt(e.roe, 1)}</td>
      <td style={{ ...tdStyle, color: typeof e.roce === 'number' ? metricColor(e.roce, 15, 25) : 'var(--text-muted)' }}>{fmt(e.roce, 1)}</td>
      <td style={{ ...tdStyle, color: typeof e.de !== 'number' ? 'var(--text-muted)' : e.de > 1 ? 'var(--neg-fg)' : e.de > 0 ? 'var(--accent)' : 'var(--accent)' }}>{fmt(e.de, 2)}</td>
      <td style={{ ...tdStyle, color: typeof e.fcfYield === 'number' ? metricColor(e.fcfYield, 2, 5) : 'var(--text-muted)' }}>{fmt(e.fcfYield, 1)}</td>
      <td style={{ ...tdStyle, textAlign: 'center', fontSize: 10, color: typeof e.tensionSpread === 'number' && e.tensionSpread > 40 ? 'var(--neg-fg)' : 'var(--text-muted)' }}>
        {tensionWord(e.tension)} <span style={{ color: 'var(--text-ghost)' }}>({spreadLabel(e.tensionSpread)})</span>
      </td>
      <td style={{ ...tdStyle, textAlign: 'center', fontSize: 9, color: 'var(--accent)' }}>{rishiShortName(e.topBull)}</td>
      <td style={{ ...tdStyle, textAlign: 'center', fontSize: 9, color: 'var(--neg-fg)' }}>{rishiShortName(e.topBear)}</td>
      <td style={{ ...tdStyle, textAlign: 'center' }}>
        <button
          type="button"
          aria-label={`Remove ${e.symbol} from the arena`}
          onClick={() => onRemove?.(e.symbol)}
          style={{ background: 'none', border: 'none', color: 'var(--text-ghost)', cursor: 'pointer', fontSize: 14 }}
        >
          ✕
        </button>
      </td>
    </tr>
  );
}

export { scoreColor, displayScore, changeColor, metricColor, fmt, fmtCr };
