// S0G-1: static seed rows carry NO feed. Price-like fields are null
// (unavailable), never invented levels. A live index feed must supply
// these before any value is rendered.
export interface IndexData {
  symbol: string;
  name: string;
  value: number | null;
  change: number | null;
  changePct: number | null;
  high52w: number | null;
  low52w: number | null;
  pe: number | null;
  pb: number | null;
  dividend: number | null;
  flag?: string;
}

/** Render a seed-null price field honestly. */
export function formatIndexValue(v: number | null): string {
  return v === null ? 'Unavailable' : v.toLocaleString();
}

export const INDIAN_INDEXES: IndexData[] = [
  { symbol: 'NIFTY50',      name: 'Nifty 50',          value: null, change: null,  changePct: null, high52w: null, low52w: null, pe: null, pb: null, dividend: null, flag: 'IN' },
  { symbol: 'SENSEX',       name: 'BSE Sensex',         value: null, change: null,  changePct: null, high52w: null, low52w: null, pe: null, pb: null, dividend: null, flag: 'IN' },
  { symbol: 'NIFTYMIDCAP',  name: 'Nifty Midcap 50',   value: null, change: null,  changePct: null, high52w: null, low52w: null, pe: null, pb: null, dividend: null, flag: 'IN' },
  { symbol: 'NIFTYSMALL',   name: 'Nifty Smallcap 50', value: null, change: null,  changePct: null, high52w: null, low52w: null, pe: null, pb: null, dividend: null, flag: 'IN' },
  { symbol: 'NIFTYBANK',    name: 'Nifty Bank',         value: null, change: null,  changePct: null, high52w: null, low52w: null, pe: null, pb: null, dividend: null, flag: 'IN' },
  { symbol: 'NIFTYIT',      name: 'Nifty IT',           value: null, change: null,  changePct: null, high52w: null, low52w: null, pe: null, pb: null, dividend: null, flag: 'IN' },
];

export const GLOBAL_INDEXES: IndexData[] = [
  { symbol: 'SP500',   name: 'S&P 500',          value: null,  change: null,  changePct: null,  high52w: null,  low52w: null,  pe: null, pb: null, dividend: null, flag: 'US' },
  { symbol: 'NASDAQ',  name: 'NASDAQ Composite',  value: null, change: null, changePct: null,  high52w: null, low52w: null, pe: null, pb: null, dividend: null, flag: 'US' },
  { symbol: 'DAX',     name: 'DAX Germany',       value: null, change: null,  changePct: null,  high52w: null, low52w: null, pe: null, pb: null, dividend: null, flag: 'DE' },
  { symbol: 'FTSE',    name: 'FTSE 100 UK',       value: null,  change: null,  changePct: null,  high52w: null,  low52w: null,  pe: null, pb: null, dividend: null, flag: 'GB' },
  { symbol: 'NIKKEI',  name: 'Nikkei 225 Japan',  value: null, change: null, changePct: null,  high52w: null, low52w: null, pe: null, pb: null, dividend: null, flag: 'JP' },
  { symbol: 'HSI',     name: 'Hang Seng HK',      value: null, change: null, changePct: null, high52w: null, low52w: null, pe: null,  pb: null, dividend: null, flag: 'HK' },
];

export function getIndexBySymbol(symbol: string): IndexData | undefined {
  const all = [...INDIAN_INDEXES, ...GLOBAL_INDEXES];
  return all.find(idx => idx.symbol === symbol.toUpperCase());
}