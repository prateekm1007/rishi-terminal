// lib/markets/indexDetail.ts — C3 (auditor 2026-12-25): the live overlay
// for the index detail page (/index/[symbol]).
//
// The defect: the detail page rendered data/indexes' STATIC seed rows
// verbatim — every price field null by design ("static seed rows carry
// NO feed") — so it showed "Current Value Unavailable" for NIFTY 50
// while the homepage tile and /pulse/markets showed the live 25,280.4
// from the SAME product. An available feed was being shown unavailable.
//
// The fix is a pure, fail-closed overlay (the tickerRowFace discipline
// of lib/markets/sourcedRow): a wire entry overlays the seed row ONLY
// when it discloses a source AND a finite positive price — the C35
// observation channel. A STATIC reference entry (price null,
// referencePrice carried separately) never overlays; a missing entry
// leaves the honest nulls (→ "Unavailable") untouched. Symbols with no
// feed mapping (NIFTYMIDCAP / NIFTYSMALL / NIFTYIT have no Yahoo index
// wire symbol) stay unavailable — never invented.
//
// Pure: no I/O, no clock. The page supplies entries from useLivePrices
// (the same hook the tiles use) keyed through INDEX_FEED_SYMBOLS.

import type { IndexData } from "@/data/indexes";
import { formatIstStamp, sourceDisplayName } from "@/lib/pricePresentation";

/** The minimum a wire entry must disclose to overlay a seed row —
 *  structurally the PriceData subset the page's hook returns. */
export interface IndexLiveEntry {
  price?: number | null;
  change?: number | null;
  changePercent24h?: number | null;
  source?: string | null;
  lastUpdated?: string | null;
}

/**
 * Detail-page symbol → wire symbol (the vocabulary useLivePrices /
 * /api/prices speaks, i.e. the keys of lib/livePrice's
 * YAHOO_INDEX_SYMBOLS). Renames: the detail table says SP500/NASDAQ/
 * NIFTYBANK/NIKKEI; the wire says SPX/IXIC/BANK_NIFTY/N225. Test pin:
 * every value here must exist in YAHOO_INDEX_SYMBOLS.
 */
export const INDEX_FEED_SYMBOLS: Record<string, string> = {
  NIFTY50: "NIFTY50",
  SENSEX: "SENSEX",
  NIFTYBANK: "BANK_NIFTY",
  SP500: "SPX",
  NASDAQ: "IXIC",
  DAX: "DAX",
  FTSE: "FTSE",
  NIKKEI: "N225",
  HSI: "HSI",
  NIFTYIT: "NIFTYIT",
};

/** A seed row after the live overlay; `liveAttribution` rides along when
 *  (and only when) a sourced observation supplied the values. */
export interface IndexDetailRow extends IndexData {
  liveAttribution?: string;
}

/** The unique wire symbols a set of detail rows needs from the feed. */
export function feedSymbolsForIndexes(indexes: readonly IndexData[]): string[] {
  const out = new Set<string>();
  for (const idx of indexes) {
    const wire = INDEX_FEED_SYMBOLS[idx.symbol];
    if (wire) out.add(wire);
  }
  return [...out];
}

function finiteNum(v: number | null | undefined): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

/**
 * Overlay one wire entry onto a seed row. Fail-closed: no entry, no
 * disclosed source, or no finite positive price → the row returns
 * UNCHANGED (seed nulls render "Unavailable", never a number).
 * Change/pct: disclosed values win; a missing one derives from the
 * disclosed other ONLY when every operand is present (null stays null
 * — Rule 16). The derivation is arithmetic on disclosed operands, and
 * the attribution line states the source + observation time beside it.
 */
export function overlayIndexLive(
  row: IndexData,
  entry: IndexLiveEntry | null | undefined,
): IndexDetailRow {
  if (
    !entry ||
    typeof entry.source !== "string" ||
    !entry.source ||
    !finiteNum(entry.price) ||
    entry.price <= 0
  ) {
    return row;
  }
  const price = entry.price;
  const disclosedChange = finiteNum(entry.change) ? entry.change : null;
  const disclosedPct = finiteNum(entry.changePercent24h) ? entry.changePercent24h : null;
  const change =
    disclosedChange ??
    (disclosedPct !== null && disclosedPct > -100
      ? price - price / (1 + disclosedPct / 100)
      : null);
  const changePct =
    disclosedPct ??
    (disclosedChange !== null && price - disclosedChange > 0
      ? (disclosedChange / (price - disclosedChange)) * 100
      : null);
  const asOf =
    typeof entry.lastUpdated === "string" &&
    entry.lastUpdated &&
    Number.isFinite(Date.parse(entry.lastUpdated))
      ? formatIstStamp(new Date(Date.parse(entry.lastUpdated)))
      : "—";
  return {
    ...row,
    value: price,
    change,
    changePct,
    liveAttribution: `${sourceDisplayName(entry.source)} · ${asOf}`,
  };
}
