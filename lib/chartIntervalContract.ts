// lib/chartIntervalContract.ts — the per-asset-class chart-interval
// contract for the shared AssetPriceChart (task nav-and-filters).
//
// C36 (a chart interval the source cannot serve is a fabricated promise):
// the control offers ONLY intervals the transport behind it —
// /api/history via hooks/usePriceHistory — actually serves for the class:
//   stock      Yahoo NSE equities: 5m intraday to 1mo bars. All nine.
//   forex      Yahoo =X pairs (validateInput canonicalises USDINR to
//              USD/INR to USDINR=X): all nine.
//   crypto     CoinGecko market_chart: 5-minutely (1D), hourly (1W),
//              daily (1M+). All nine.
//   commodity  Yahoo continuous futures: NO 1D — Yahoo's chart API
//              declares no range shorter than one month for these
//              contracts and returns zero bars for a 1-day request
//              (measured 2026-12-31 on GC=F/CL=F/ZC=F/HG=F/SI=F/NG=F —
//              lib/commodityDetail/bundle.ts UNAVAILABLE_REASONS).
//   bond       NO interval: the registry yield is a level, not a price
//              series — lib/registry/yahooTicker.ts maps every bond
//              symbol to "" (no instrument history; an issuer-equity
//              proxy would be a different instrument, C34).
//
// Unknown categories fail closed ([]); an unmapped class is never
// presumed to share another class's granularity.
import type { Timeframe } from '../hooks/usePriceHistory';

export const ASSET_CHART_INTERVALS: Readonly<Record<string, readonly Timeframe[]>> = {
  stock: ['1D', '1W', '1M', '3M', '6M', '1Y', '3Y', '5Y', 'MAX'],
  forex: ['1D', '1W', '1M', '3M', '6M', '1Y', '3Y', '5Y', 'MAX'],
  crypto: ['1D', '1W', '1M', '3M', '6M', '1Y', '3Y', '5Y', 'MAX'],
  commodity: ['1W', '1M', '3M', '6M', '1Y', '3Y', '5Y', 'MAX'],
  bond: [],
};

/** The intervals offered for an asset category; unknown classes fail closed. */
export function chartIntervalsFor(category: string | null | undefined): readonly Timeframe[] {
  if (!category) return [];
  return ASSET_CHART_INTERVALS[category] ?? [];
}

/** The honest line rendered when a class serves no interval at all. */
export const NO_INTERVAL_REASONS: Readonly<Record<string, string>> = {
  bond: 'No chart interval is served for bonds — the registry yield is a level, not a price series, and an issuer-equity proxy would be a different instrument.',
};
const NO_INTERVAL_DEFAULT = 'No chart interval is served for this asset class — an interval with no underlying data is never offered.';
export function noIntervalReason(category: string | null | undefined): string {
  if (!category) return NO_INTERVAL_DEFAULT;
  return NO_INTERVAL_REASONS[category] ?? NO_INTERVAL_DEFAULT;
}
