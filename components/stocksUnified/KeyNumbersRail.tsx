// components/stocksUnified/KeyNumbersRail.tsx — the dossier's right-hand
// "Key Numbers" rail (stocks-unified v2/v9), server-rendered from the
// page's OWN first-byte data: the SSR quote peek and the resolved metrics.
// Every row shows what is known at render time or an explicit dash — a
// missing observation is never filled from another source.
import type { ReactNode } from "react";
import type { ResolvedStockMetrics } from "@/lib/scoring";
import { formatInr } from "@/lib/stocksUnified/contract";

export interface KeyNumbersRailProps {
  symbol: string;
  /** The SSR quote peek (lib/quotePath) — null renders "Unavailable". */
  price: number | null;
  quoteSource: string | null;
  resolved: ResolvedStockMetrics | null;
  /** Whether the registry maps this symbol to a chart instrument (declared, not verified bars). */
  hasChartMapping: boolean;
  /** Distinct canonical peer securities in the list. */
  peerCount: number;
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="su-rail-row">
      <span>{label}</span>
      <span className="su-num">{children}</span>
    </div>
  );
}

const dash = "—";

export function KeyNumbersRail({ symbol, price, quoteSource, resolved, hasChartMapping, peerCount }: KeyNumbersRailProps) {
  const m = resolved?.metrics ?? null;
  const seed = resolved ? resolved.seedStatus !== "sourced" : true;
  return (
    <aside className="su-rail" aria-label="Key numbers">
      <div className="su-rail-head">Key numbers</div>
      {/* v9 §4: one click to tab 6. A real href, so it works before hydration; data-su-tab lets the shell switch tabs without a reload. */}
      <a className="su-btn su-btn-accent su-rail-ask" href="?tab=wisdom" data-su-tab="wisdom">✦ Ask a Rishi →</a>
      <Row label="Symbol"><strong>{symbol}</strong></Row>
      <Row label="Price">{price !== null ? formatInr(price) : "Unavailable"}</Row>
      {quoteSource ? <div className="su-rail-note">as observed · {quoteSource}</div> : null}
      <Row label="P/E">{m?.pe != null ? `${m.pe.toFixed(1)}x` : dash}</Row>
      <Row label="ROE">{m?.roe != null ? `${m.roe.toFixed(1)}%` : dash}</Row>
      <Row label="D/E">{m?.debtToEquity != null ? `${m.debtToEquity.toFixed(2)}x` : dash}</Row>
      <div className="su-rail-note">{seed ? "metrics: illustrative seed" : "metrics: observed (delayed)"}</div>
      <Row label="History">{hasChartMapping ? "Available" : "Missing"}</Row>
      <Row label="Peers">{peerCount >= 2 ? peerCount : "Unavailable"}</Row>
    </aside>
  );
}
