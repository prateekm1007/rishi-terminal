"use client";

import { useEffect, useMemo, useState, type CSSProperties } from "react";
import Link from "next/link";
import type { ScreenerPickerRow } from "@/lib/transport/slimWire";
import type { StocksQuery, StocksSortDir, StocksSortKey } from "@/lib/screener/query";
import { useLivePrices } from "@/hooks/useLivePrices";
import { DataValue } from "@/components/DataValue";
import { verdictsAllowed } from "@/lib/dataQuality";
import { IntelligenceBadge } from "@/components/screener/IntelligenceBadge";
import { StatusBadge } from "@/components/StatusBadge";
import { sourceDisplayName } from "@/lib/pricePresentation";
import type { ScreenerMedians } from "@/lib/stocksUnified/types";

export interface StockTableQuery {
  q: string;
  sector: string;
  sort: StocksSortKey;
  dir: StocksSortDir;
}

interface Props {
  stocks: ScreenerPickerRow[];
  sectors: string[];
  query: StockTableQuery;
  onQueryChange: (patch: Partial<StockTableQuery>) => void;
  onOpenIntelligence?: (symbol: string) => void;
  /** stocks-unified-v9 §3.4: medians over the whole filtered set (server-computed), with each column's coverage. */
  filteredMedians?: ScreenerMedians;
  /** registry symbol → canonical instrument_id (v9 compare: the canonical ID column). */
  instrumentIds?: Readonly<Record<string, string>>;
}

type QuoteFilter = "all" | "seeded" | "live";

const controlStyle: CSSProperties = {
  background: "var(--bg-surface)",
  color: "var(--text-primary)",
  border: "1px solid var(--border-subtle)",
  borderRadius: 8,
  padding: "8px 14px",
  fontSize: 13,
  fontFamily: "var(--font-mono)",
  outline: "none",
  minWidth: 0,
  colorScheme: "light",
};

export function StockTable({ stocks, sectors, query, onQueryChange, onOpenIntelligence, filteredMedians, instrumentIds }: Props) {
  const [searchText, setSearchText] = useState(query.q);
  const [syncedQ, setSyncedQ] = useState(query.q);
  const [quoteFilter, setQuoteFilter] = useState<QuoteFilter>("all");
  if (query.q !== syncedQ) {
    setSyncedQ(query.q);
    if (searchText === syncedQ) setSearchText(query.q);
  }
  useEffect(() => {
    if (searchText === query.q) return;
    const timer = setTimeout(() => onQueryChange({ q: searchText }), 250);
    return () => clearTimeout(timer);
  }, [searchText, query.q, onQueryChange]);

  const stockSymbols = useMemo(() => stocks.map((s) => s.symbol), [stocks]);
  const { prices, loading: pricesLoading } = useLivePrices(stockSymbols);

  const visible = stocks.filter((stock) => {
    const live = prices[stock.symbol];
    const hasLive = typeof live?.price === "number" && live.price > 0;
    if (quoteFilter === "live") return hasLive;
    if (quoteFilter === "seeded") return stock.dataQuality === "seed" || stock.pe !== null;
    return true;
  });

  const handleSort = (key: StocksSortKey) => {
    if (query.sort === key) {
      onQueryChange({ sort: key, dir: query.dir === "desc" ? "asc" : "desc" });
    } else {
      onQueryChange({ sort: key, dir: key === "symbol" ? "asc" : "desc" });
    }
  };

  return (
    <div style={{ width: "100%" }}>
      <div style={{ marginBottom: 16, display: "flex", flexDirection: "column", gap: 12 }}>
        <input
          type="text"
          placeholder="Search symbols or company names..."
          value={searchText}
          onChange={(e) => setSearchText(e.target.value)}
          style={controlStyle}
          aria-label="Search symbols or company names"
        />
        <select
          value={query.sector}
          onChange={(e) => onQueryChange({ sector: e.target.value })}
          aria-label="Filter by sector"
          style={controlStyle}
        >
          {sectors.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }} role="group" aria-label="Quote provenance filter">
          {([
            ["all", "All"],
            ["seeded", "Seeded"],
            ["live", "Live"],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={quoteFilter === id ? "filter-pill active" : "filter-pill"}
              onClick={() => setQuoteFilter(id)}
              style={{
                borderRadius: 999,
                padding: "6px 12px",
                border: "1px solid var(--border-subtle)",
                background: quoteFilter === id ? "var(--accent-bg)" : "var(--bg-surface)",
                color: quoteFilter === id ? "var(--accent)" : "var(--text-secondary)",
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="stocks-table-wrap">
        <table className="stocks-screener-table">
          <thead>
            <tr>
              <th className="su-cb" scope="col"><span className="su-sr-only">Compare</span></th>
              <th>
                <button type="button" onClick={() => handleSort("symbol")} aria-label="Sort by symbol">
                  Symbol
                </button>
              </th>
              <th>Price</th>
              <th>
                <button type="button" onClick={() => handleSort("pe")} aria-label="Sort by pe">
                  P/E
                </button>
              </th>
              <th>P/B</th>
              <th>ROE</th>
              <th>Source</th>
              <th>Verdict</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((stock) => {
              const live = prices[stock.symbol];
              const livePrice = typeof live?.price === "number" && live.price > 0 ? live.price : null;
              const source =
                livePrice !== null
                  ? sourceDisplayName(live?.source) ?? live?.source ?? "observed"
                  : stock.dataQuality === "seed"
                    ? "seed"
                    : "unavailable";
              return (
                <tr key={stock.symbol}>
                  {/* stocks-unified-v9 §3.4: compare picker. The cell stops propagation so ticking never opens a drawer. */}
                  <td className="cb-cell" onClick={(e) => e.stopPropagation()}>
                    <input
                      type="checkbox"
                      aria-label={`Compare ${stock.symbol}`}
                      data-cmp-symbol={stock.symbol}
                      data-cmp-name={stock.name}
                      data-cmp-sector={stock.sector}
                      data-cmp-pe={stock.pe ?? ""}
                      data-cmp-roe={stock.roe ?? ""}
                      data-cmp-id={instrumentIds?.[stock.symbol] ?? ""}
                    />
                  </td>
                  <td data-label="Symbol">
                    {/* WCAG 2.2 AA target-size (axe gate): the symbol link
                        beside the 28px intelligence badge must itself meet
                        the 24px minimum — as a bare inline text link it
                        measured 15px tall with 22.6px neighbour clearance
                        and failed the /stocks axe scan once the P/B+ROE
                        columns changed the row geometry. */}
                    <Link href={`/stock/${stock.symbol}`} style={{ color: "var(--text-primary)", fontWeight: 700, display: "inline-flex", alignItems: "center", minHeight: 24 }}>
                      {stock.symbol}
                    </Link>
                    {onOpenIntelligence && stock.symbol ? (
                      <span style={{ marginLeft: 8, display: 'inline-flex', verticalAlign: 'middle' }}>
                        <IntelligenceBadge symbol={stock.symbol} onOpen={onOpenIntelligence} />
                      </span>
                    ) : null}
                    <div style={{ fontSize: 11, color: "var(--text-muted)" }}>{stock.name}</div>
                  </td>
                  <td data-label="Price">
                    {livePrice === null && pricesLoading ? (
                      <span style={{ color: "var(--text-muted)" }} aria-label="Connecting to price feed">…</span>
                    ) : livePrice !== null ? (
                      // P1 (live audit 2026-12-28): the price cell dropped the
                      // ₹ unit — every other INR price surface on the terminal
                      // prefixes it. Indian grouping keeps 2 decimals.
                      "₹" + livePrice.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
                    ) : (
                      <span style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
                        — <StatusBadge axis="observation" status="UNAVAILABLE" />
                      </span>
                    )}
                  </td>
                  <td data-label="P/E">
                    {stock.pe !== null ? (
                      <span style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
                        <DataValue sourced={{ value: stock.pe, source: "seed", asOf: null }} digits={1} unit="x" />
                        {stock.dataQuality === "seed" ? <StatusBadge axis="provenance" kind="SEEDED" /> : null}
                      </span>
                    ) : (
                      <span style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
                        — <StatusBadge axis="observation" status="UNAVAILABLE" />
                      </span>
                    )}
                  </td>
                  <td data-label="P/B">
                    {stock.pb !== null ? (
                      <span style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
                        <DataValue sourced={{ value: stock.pb, source: "seed", asOf: null }} digits={1} unit="x" />
                        {stock.dataQuality === "seed" ? <StatusBadge axis="provenance" kind="SEEDED" /> : null}
                      </span>
                    ) : pricesLoading ? (
                      <span style={{ color: "var(--text-muted)" }}>…</span>
                    ) : (
                      <span style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
                        — <StatusBadge axis="observation" status="UNAVAILABLE" />
                      </span>
                    )}
                  </td>
                  <td data-label="ROE">
                    {stock.roe !== null && stock.roe !== 0 ? (
                      <span style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
                        <DataValue sourced={{ value: stock.roe, source: "seed", asOf: null }} digits={1} unit="%" />
                        {stock.dataQuality === "seed" ? <StatusBadge axis="provenance" kind="SEEDED" /> : null}
                      </span>
                    ) : (
                      <span style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
                        — <StatusBadge axis="observation" status="UNAVAILABLE" />
                      </span>
                    )}
                  </td>
                  <td data-label="Source">{source}</td>
                  <td data-label="Verdict">
                    {verdictsAllowed(stock.dataQuality) ? (
                      <DataValue sourced={{ value: stock.consensus, source: "seed", asOf: null }} digits={0} />
                    ) : (
                      <span>No verdict</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
          {filteredMedians && (
            <tfoot className="su-tfoot">
              <tr data-su-medians data-su-rows={filteredMedians.rows}>
                <td className="cb-cell" />
                <td>
                  Median · {filteredMedians.rows.toLocaleString("en-IN")} matching rows
                  {filteredMedians.observed.price < filteredMedians.rows ? ` (price over ${filteredMedians.observed.price.toLocaleString("en-IN")} with an observation)` : ""}
                </td>
                <td className="su-num">{filteredMedians.price !== null ? "₹" + filteredMedians.price.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "—"}</td>
                <td className="su-num">{filteredMedians.pe !== null ? filteredMedians.pe.toFixed(1) + "x" : "—"}</td>
                <td>—</td>
                <td className="su-num">{filteredMedians.roe !== null ? filteredMedians.roe.toFixed(1) + "%" : "—"}</td>
                <td />
                <td />
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      {visible.length === 0 && (
        <div style={{ textAlign: "center", padding: "32px 0", color: "var(--text-muted)" }}>
          No stocks found matching your criteria.
        </div>
      )}
    </div>
  );
}

export type { StocksQuery };
