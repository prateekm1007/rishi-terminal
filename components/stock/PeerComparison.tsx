'use client';

import Link from 'next/link';
import { useMemo } from 'react';
import { Stock } from '@/lib/types';
import { useLivePrices, type PriceData } from '@/hooks/useLivePrices';
import { useBulkFundamentals } from '@/hooks/useFundamentals';

import type { PeerStock } from '@/data/stockDetails';
import { peerRatioProvenance, type PeerBulk } from './detail/evidenceState';

interface Props {
  stock: Stock;
  peers: PeerStock[];
  /** Y2 (Round 12): the regen-time cache peek (mapped via
   *  dashboardSnapshot.toPriceData on the server) — peer prices ride
   *  the first byte with their own observation labels instead of "—".
   *  Missing symbols are simply absent: the honest "—" renders and the
   *  mount revalidation fills them (never a seed fallback). */
  initialPrices?: Record<string, PriceData>;
}

/** One P/E or ROE cell: the value plus where it came from. */
interface Ratio {
  value: number | null;
  provenance: 'live' | 'seed' | 'missing';
}

/** Evidence honesty (owner order 2026-12-31): the live bulk value wins for
 *  every row; a value that falls back to the stock record is the typed seed
 *  and is LABELLED as such in the cell; nothing else is shown. A bulk
 *  envelope only counts as live through the shared liveness classifier —
 *  a `source: "static"` envelope is the seed, not a capture. */
function ratioOf(bulk: Record<string, PeerBulk | undefined>, symbol: string, recordValue: number | null | undefined, key: 'pe' | 'roe'): Ratio {
  const provenance = peerRatioProvenance(bulk[symbol], recordValue, key);
  if (provenance === 'live') return { value: bulk[symbol]![key] ?? null, provenance };
  if (provenance === 'seed') return { value: recordValue as number, provenance };
  return { value: null, provenance: 'missing' };
}

const RATIO_TITLE: Record<Ratio['provenance'], string> = {
  live: 'Live fundamentals feed',
  seed: 'Seed record value — illustrative, not an observation',
  missing: 'Not available — no live value and no seed value is shown as a number',
};

function RatioCell({ ratio, unit }: { ratio: Ratio; unit: string }) {
  const provenance = ratio.provenance;
  if (ratio.value == null) return <>{'—'}</>;
  return (
    <span data-provenance={provenance} data-sd-seed-label={provenance === 'seed' ? 'seed' : undefined} title={RATIO_TITLE[provenance]}>
      {safeFixed(ratio.value)}
      {unit}
      {provenance === 'seed' && (
        <span
          data-sd-seed-tag
          style={{
            display: 'inline-block', marginLeft: 6, padding: '0 4px', fontSize: 9, fontWeight: 700,
            letterSpacing: '0.06em', textTransform: 'uppercase' as const, lineHeight: '14px',
            color: 'var(--text-muted)', border: '1px solid var(--border-subtle)', borderRadius: 4,
          }}
        >
          seed
        </span>
      )}
    </span>
  );
}

const safeFixed = (v: unknown, d = 1) => {
  const n = Number(v);
  return isNaN(n) ? 'N/A' : n.toFixed(d);
};

export function PeerComparison({ stock, peers, initialPrices }: Props) {
  // T18 fix: hooks were called after an early return — a real rules-of-hooks
  // bug. Compute with guarded defaults instead; the null render decision
  // happens at the end.
  const symbols = useMemo(
    () => [stock?.symbol, ...(peers ?? []).map(p => p.symbol)].filter(Boolean) as string[],
    [stock?.symbol, peers]
  );

  // Y2: hydrate from the SSR peek — the mount revalidation still runs
  // (useLivePrices revalidates on mount regardless of initialPrices).
  const { prices } = useLivePrices(symbols, 60000, initialPrices);
  const { fundamentals: bulkFund } = useBulkFundamentals(symbols);

  if (!stock || !peers) return null;

  const allStocks = [
    {
      symbol: stock.symbol,
      name: stock.name,
      // T14: no seed fallback — em dash rendered when the live feed is down
      price: prices[stock.symbol]?.price ?? null,
      // Y4 (Round 12): market caps are LIVE or blank. The old seed-mktcap
      // fallback rendered placeholder artifacts as data (AUBANK "300.0K
      // Cr"); /api/fundamentals' static fallback now nulls seed market
      // caps, so a miss stays a miss.
      marketCap: bulkFund[stock.symbol]?.marketCap ?? null,
      // R15-E + P0-2: a placeholder-zero/null seed P/E is MISSING data —
      // the live value wins when present, otherwise null renders "—",
      // never "0.00x" (Y4 forbidden shape; rule 16). The data layer now
      // carries the placeholder class as null directly. A record value that
      // is shown is the seed and carries the seed label (evidence honesty).
      pe: ratioOf(bulkFund, stock.symbol, stock.pe !== null && stock.pe > 0 ? stock.pe : null, 'pe'),
      roe: ratioOf(bulkFund, stock.symbol, stock.roe !== null && stock.roe !== 0 ? stock.roe : null, 'roe'),
      isCurrent: true,
    },
    ...peers.map(p => ({
      symbol: p.symbol,
      name: p.name,
      price: prices[p.symbol]?.price ?? null,
      marketCap: bulkFund[p.symbol]?.marketCap ?? null,
      pe: ratioOf(bulkFund, p.symbol, p.pe, 'pe'),
      roe: ratioOf(bulkFund, p.symbol, p.roe, 'roe'),
      isCurrent: false,
    })),
  ];

  return (
    <div style={{
      background: 'var(--bg-surface)',
      border: '1px solid var(--border-subtle)',
      borderRadius: 16,
      padding: 24,
    }}>
      <div style={{
        fontFamily: 'Cinzel, serif',
        fontWeight: 700,
        color: 'var(--text-primary)',
        fontSize: 18,
        marginBottom: 24,
      }}>
        Peer Comparison
      </div>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>
              {['Company', 'Price', 'Market Cap', 'P/E', 'ROE'].map(h => (
                <th key={h} style={{
                  fontSize: 11, fontWeight: 700, color: 'var(--text-muted)',
                  textTransform: 'uppercase' as const, letterSpacing: '0.08em',
                  padding: '8px 12px', textAlign: 'left', borderBottom: '1px solid var(--border-subtle)',
                }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {allStocks.map((s, idx) => (
              <tr
                key={idx}
                data-sd-peer
                data-symbol={s.symbol}
                style={{
                  background: s.isCurrent ? 'rgba(212,175,55,0.06)' : 'transparent',
                  borderLeft: s.isCurrent ? '3px solid var(--accent)' : '3px solid transparent',
                }}
              >
                <td style={{ padding: '10px 12px' }}>
                  <Link href={`/stock/${s.symbol}`} style={{ textDecoration: 'none' }}>
                    <div style={{
                      fontWeight: 600, color: 'var(--text-primary)', fontSize: 13,
                      transition: 'color 0.15s',
                    }}
                      onMouseEnter={e => (e.currentTarget as HTMLDivElement).style.color = 'var(--accent)'}
                      onMouseLeave={e => (e.currentTarget as HTMLDivElement).style.color = 'var(--text-primary)'}
                    >
                      {s.name}
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{s.symbol}</div>
                  </Link>
                </td>
                <td style={{ padding: '10px 12px', color: 'var(--text-primary)', fontSize: 13, fontWeight: 500 }}>
                  <span title={s.price == null ? "Live price unavailable \u2014 seed prices are never shown as current" : "Live price"}>
                    {s.price == null ? "\u2014" : "\u20B9" + safeFixed(s.price, 2)}
                  </span>
                </td>
                <td style={{ padding: '10px 12px', color: 'var(--text-secondary)', fontSize: 13 }}>
                  {s.marketCap != null && s.marketCap > 0 ? `${safeFixed(s.marketCap / 1000)}K Cr` : '—'}
                </td>
                <td style={{ padding: '10px 12px', color: 'var(--text-secondary)', fontSize: 13 }}>
                  {/* R15-E: missing/placeholder P/E renders "—" (rule 3/16); a seed value is labelled seed */}
                  <RatioCell ratio={s.pe} unit="x" />
                </td>
                <td style={{ padding: '10px 12px', color: 'var(--text-secondary)', fontSize: 13 }}>
                  <RatioCell ratio={s.roe} unit="%" />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}