"use client";

// N1 (round 3): the table receives the server-generated slim rows —
// consensus, category, and the free display fields come precomputed;
// the price overlay hydrates client-side as before. No scoring engine,
// no seed dataset in the bundle.
//
// W1 (master brief PR-W1): this component is CONTROLLED and
// PRESENTATIONAL. Search / sector / sort state lives in the URL (server
// mode) or in ScreenerClient's custom-query mode; the parent runs the
// whole-dataset query (lib/screener/query) BEFORE pagination and hands
// this table exactly one display slice. The pre-W1 table filtered and
// sorted its own 50-row prop — the live defects were slice-scoped
// search ("TCS" -> no rows), slice-scoped presets (Buffett -> page-1
// A* rows) and a PE sort keyed on a different value than the cell
// displayed. PE/ROE cells now render the canonical slim-row field
// itself (source "seed", labelled by the page banner): the sorted
// value and the displayed value are the same number, so neither the
// order nor the value can flip when an async fetch resolves (W1.4).
//
// Styling: INLINE (the ScreenerClient control convention). This repo
// ships no Tailwind — utility class names compiled to nothing, which
// is why the search box and sector select rendered as white native
// controls on the dark theme (W1.5). Inline styles + colorScheme dark
// make the controls match the design tokens in every browser.
import { useEffect, useMemo, useState, type CSSProperties } from "react";
import Link from "next/link";
import type { ScreenerPickerRow } from '@/lib/transport/slimWire';
import type { StocksQuery, StocksSortDir, StocksSortKey } from '@/lib/screener/query';

import { useLivePrices } from '@/hooks/useLivePrices';
import { DataValue } from '@/components/DataValue';
import { verdictsAllowed } from '@/lib/dataQuality';
import { IntelligenceBadge } from '@/components/screener/IntelligenceBadge';

export interface StockTableQuery {
  q: string;
  sector: string;
  sort: StocksSortKey;
  dir: StocksSortDir;
}

interface Props {
  /** The display slice — ALREADY filtered, sorted and paginated by the
   *  parent over the full dataset. This table never filters/sorts. */
  stocks: ScreenerPickerRow[];
  /** Full-dataset sector vocabulary (server-provided). */
  sectors: string[];
  query: StockTableQuery;
  onQueryChange: (patch: Partial<StockTableQuery>) => void;
  /** INT-D2: opening a row's intelligence drawer. The badge is a
   *  presentational affordance — the table itself imports NO
   *  intelligence module and fetches NOTHING (the ONE intelligence
   *  request happens on drawer open, ONE subject at a time, in the
   *  drawer ScreenerClient mounts once via next/dynamic ssr:false). */
  onOpenIntelligence?: (symbol: string) => void;
}

const controlStyle: CSSProperties = {
  background: 'var(--bg-surface)',
  color: 'var(--text-primary)',
  border: '1px solid var(--border)',
  borderRadius: 8,
  padding: '8px 14px',
  fontSize: 13,
  fontFamily: 'var(--font-mono)',
  colorScheme: 'dark',
  outline: 'none',
  minWidth: 0,
};

const thStyle: CSSProperties = {
  padding: '12px 16px',
  textAlign: 'left',
  fontFamily: 'var(--font-mono)',
  fontWeight: 600,
  fontSize: 12,
  letterSpacing: '0.04em',
  color: 'var(--text-secondary)',
  whiteSpace: 'nowrap',
};

const thRightStyle: CSSProperties = { ...thStyle, textAlign: 'right' };

const sortButtonStyle: CSSProperties = {
  background: 'none',
  border: 'none',
  padding: 0,
  font: 'inherit',
  color: 'inherit',
  cursor: 'pointer',
};

const tdStyle: CSSProperties = {
  padding: '12px 16px',
  fontFamily: 'var(--font-mono)',
  fontSize: 13,
  color: 'var(--text-secondary)',
  whiteSpace: 'nowrap',
};

export function StockTable({ stocks, sectors, query, onQueryChange, onOpenIntelligence }: Props) {
  // Search text is local (keystroke-latency free) and debounced into the
  // parent query; the parent's echo (query.q) re-syncs the input so a
  // server round-trip or a cleared preset can never strand stale text.
  const [searchText, setSearchText] = useState(query.q);
  const [syncedQ, setSyncedQ] = useState(query.q);
  // Adopt an external query change (server echo, cleared preset) during
  // render — the React-sanctioned alternative to an effect sync — but
  // only when the user has not typed ahead of the last sync, so a slow
  // server round-trip can never clobber in-flight keystrokes.
  if (query.q !== syncedQ) {
    setSyncedQ(query.q);
    if (searchText === syncedQ) setSearchText(query.q);
  }
  useEffect(() => {
    if (searchText === query.q) return;
    const timer = setTimeout(() => onQueryChange({ q: searchText }), 250);
    return () => clearTimeout(timer);
  }, [searchText, query.q, onQueryChange]);

  // Live quotes hydrate ONLY the displayed slice (50 symbols) — PRICE and
  // 24H are client observations over the reference dataset rows; when the
  // feed is down they render the honest em dash, never the seed price.
  const stockSymbols = useMemo(() => stocks.map(s => s.symbol), [stocks]);
  const { prices } = useLivePrices(stockSymbols);

  const handleSort = (key: StocksSortKey) => {
    if (query.sort === key) {
      onQueryChange({ sort: key, dir: query.dir === "desc" ? "asc" : "desc" });
    } else {
      onQueryChange({ sort: key, dir: key === "symbol" ? "asc" : "desc" });
    }
  };

  const sortIcon = (key: StocksSortKey) =>
    query.sort !== key ? "↕" : query.dir === "desc" ? "↓" : "↑";

  const sortHeader = (label: string, key: StocksSortKey) => (
    <button
      type="button"
      onClick={() => handleSort(key)}
      style={sortButtonStyle}
      aria-label={`Sort by ${label.toLowerCase()}`}
      title={`Sort by ${label.toLowerCase()}`}
    >
      {label} {sortIcon(key)}
    </button>
  );

  // Badge keyed on the REAL consensus categories (lib/consensus/engine.ts
  // categorize) — inline tints replace the dead utility classes (W1.5).
  const categoryBadgeStyle = (cat: string): CSSProperties => {
    if (cat === "Legendary Compounder" || cat === "High Conviction Quality") {
      return { background: 'rgba(34,197,94,0.12)', color: '#4ADE80', border: '1px solid rgba(34,197,94,0.35)' };
    }
    if (cat === "Value-Aligned Consensus" || cat === "Balanced Risk-Reward") {
      return { background: 'rgba(245,158,11,0.12)', color: '#FCD34D', border: '1px solid rgba(245,158,11,0.35)' };
    }
    return { background: 'rgba(239,68,68,0.12)', color: '#FCA5A5', border: '1px solid rgba(239,68,68,0.35)' };
  };

  return (
    <div style={{ width: '100%' }}>
      {/* Search & Filter */}
      <div style={{ marginBottom: 24, display: 'flex', flexDirection: 'column', gap: 16, flexWrap: 'wrap' }}>
        <input
          type="text"
          placeholder="Search symbols or company names..."
          value={searchText}
          onChange={e => setSearchText(e.target.value)}
          style={controlStyle}
          aria-label="Search symbols or company names"
        />
        {/* Audit retest 2026-10-02 (C.3): label-less select failed Lighthouse
            select-name — a screen reader announced nothing for this filter. */}
        <select
          value={query.sector}
          onChange={e => onQueryChange({ sector: e.target.value })}
          aria-label="Filter by sector"
          style={controlStyle}
        >
          {sectors.map(s => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </div>

      {/* Table — W1.1: EIGHT header cells for EIGHT body cells. The RISHI
          header names the intelligence-opener column; before W1 the badge
          cell was unheaded and every later column sat one place right of
          its label. PRICE / 24H carry no sort handler: they render live
          per-browser quotes, and a dataset sort over them is impossible
          server-side (and was slice-scoped client-side). */}
      <div style={{ overflowX: 'auto', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--bg-surface)' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
          <thead style={{ background: 'rgba(255,255,255,0.03)' }}>
            <tr style={{ borderBottom: '1px solid var(--border)' }}>
              <th style={thStyle}>{sortHeader("SYMBOL", "symbol")}</th>
              <th style={thStyle}>RISHI</th>
              <th style={thStyle}>NAME</th>
              <th style={thRightStyle} title="Live quote where available; seed prices are never shown as current">PRICE</th>
              <th style={thRightStyle} title="Live 24h change where available">24H</th>
              <th style={thRightStyle}>{sortHeader("PE", "pe")}</th>
              <th style={thRightStyle}>{sortHeader("ROE", "roe")}</th>
              <th style={thRightStyle}>{sortHeader("SCORE", "consensus")}</th>
            </tr>
          </thead>
          <tbody>
            {stocks.map((stock) => {
              const livePrice = prices[stock.symbol]?.price ?? null;
              const change24h = prices[stock.symbol]?.change ?? null;
              const changeColor =
                change24h === null || change24h === 0
                  ? 'var(--text-muted)'
                  : change24h > 0
                    ? 'var(--green)'
                    : 'var(--red)';
              return (
                <tr
                  key={stock.symbol}
                  style={{ borderBottom: '1px solid var(--border)' }}
                >
                  <td style={{ ...tdStyle, fontWeight: 700, color: 'var(--gold)' }}>
                    <Link href={`/stock/${stock.symbol}`} style={{ color: 'inherit', textDecoration: 'none' }}>
                      {stock.symbol}
                    </Link>
                  </td>
                  {/* INT-D2: the opener rides the row in its own cell —
                      a 28 px touch target with 32 px clearance to the
                      symbol link (the WCAG 2.2 target-size/offset gate).
                      A row without a resolvable symbol renders no badge
                      (defensive, honest). */}
                  <td style={{ ...tdStyle, paddingLeft: 8, paddingRight: 8 }}>
                    {onOpenIntelligence && stock.symbol ? (
                      <IntelligenceBadge symbol={stock.symbol} onOpen={onOpenIntelligence} />
                    ) : null}
                  </td>
                  <td style={{ ...tdStyle, fontFamily: 'var(--font-sans)', whiteSpace: 'normal' }}>
                    {stock.name}
                  </td>
                  <td
                    style={{ ...tdStyle, textAlign: 'right', fontWeight: 600, color: 'var(--gold)' }}
                    title={livePrice !== null ? "Live price" : "Live price unavailable \u2014 seed prices are never shown as current"}
                  >
                    {/* W1.6: INR price carries its currency mark. */}
                    {livePrice !== null ? '\u20B9' + livePrice.toFixed(2) : "\u2014"}
                  </td>
                  <td
                    style={{ ...tdStyle, textAlign: 'right', fontWeight: 600, color: changeColor }}
                    title={change24h !== null ? "Live 24h change" : "Live change unavailable"}
                  >
                    {change24h !== null ? (change24h > 0 ? "+" : "") + change24h.toFixed(2) + "%" : "\u2014"}
                  </td>
                  {/* W1.3/W1.4: the canonical slim-row value — the exact
                      number applyStocksQuery sorted by. No async overlay,
                      so the cell can never flip after mount. */}
                  <td style={{ ...tdStyle, textAlign: 'right' }}>
                    <DataValue sourced={{ value: stock.pe, source: "seed", asOf: null }} digits={1} unit="x" />
                  </td>
                  <td style={{ ...tdStyle, textAlign: 'right' }}>
                    <DataValue sourced={{ value: stock.roe, source: "seed", asOf: null }} digits={1} unit="%" />
                  </td>
                  <td style={{ ...tdStyle, textAlign: 'right' }}>
                    {verdictsAllowed(stock.dataQuality) ? (
                      <span
                        style={{
                          display: 'inline-block',
                          borderRadius: 9999,
                          padding: '4px 12px',
                          fontSize: 12,
                          fontWeight: 700,
                          ...categoryBadgeStyle(stock.category),
                        }}
                      >
                        <DataValue sourced={{ value: stock.consensus, source: "seed", asOf: null }} digits={0} />
                      </span>
                    ) : (
                      /* P0-1 (founder audit 2026-10-11): seed/missing rows show
                         NO verdict — the badge reads the dataQuality field. */
                      <span
                        style={{
                          display: 'inline-block',
                          borderRadius: 9999,
                          padding: '4px 12px',
                          fontSize: 12,
                          fontWeight: 600,
                          background: 'rgba(148,163,184,0.12)',
                          color: 'var(--text-secondary)',
                          border: '1px solid var(--border)',
                        }}
                        title={stock.dataQuality === "missing" ? "No usable data — no verdict produced" : "Illustrative seed data — no verdict produced"}
                      >
                        {stock.dataQuality === "missing" ? "no data · no verdict" : "seed · no verdict"}
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {stocks.length === 0 && (
        <div style={{ textAlign: 'center', padding: '32px 0', color: 'var(--text-muted)' }}>
          No stocks found matching your criteria.
        </div>
      )}
    </div>
  );
}

export type { StocksQuery };
