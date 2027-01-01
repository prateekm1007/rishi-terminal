/**
 * PULSE V7 DESK CHROME — the shared test snapshot (token:
 * pulse-v7-desk-chrome).
 *
 * A FIXTURE, not the mockup: every figure below is deliberately different
 * from the v7 designer file's exemplar numbers, so the desk builders are
 * proven to compute from whatever snapshot they are handed rather than
 * from a remembered example. Nulls are real: a missing change, a missing
 * OHLC leg and an all-null deal row are all present on purpose.
 */
import type { PulseQuoteEntry } from "@/lib/pulse/globalView";
import type { BlocksPayload } from "@/lib/pulse/dealsFace";

export const FIXTURE_OBSERVED_AT = "2026-12-30T10:11:12Z";

export const FIXTURE_PRICES: Record<string, PulseQuoteEntry> = {
  NIFTY50: { price: 24100.55, changePercent24h: 1.1, status: "CACHED", observedAt: FIXTURE_OBSERVED_AT },
  SENSEX: { price: 79300.05, changePercent24h: 0.6, status: "CACHED", observedAt: "2026-12-30T10:11:13Z" },
  BANK_NIFTY: { price: 51200.25, changePercent24h: 0.3, status: "CACHED", observedAt: "2026-12-30T10:11:14Z" },
  SPX: { price: 6100.25, changePercent24h: -0.4, status: "CACHED", observedAt: "2026-12-30T03:00:00Z" },
  DJI: { price: 43000.1, changePercent24h: -0.5, status: "CACHED", observedAt: null },
  IXIC: { price: 20100.75, changePercent24h: -0.6, status: "CACHED", observedAt: null },
  DAX: { price: 19000.4, changePercent24h: 0.2, status: "CACHED", observedAt: null },
  FTSE: { price: 8200.6, changePercent24h: 0.1, status: "CACHED", observedAt: null },
  // a print with no disclosed day change — the change must stay null
  HSI: { price: 21000.3, changePercent24h: null, status: "CACHED", observedAt: null },
  "USD/INR": { price: 88.1234, changePercent24h: -0.2, status: "CACHED", observedAt: null },
  GOLD: { price: 2900.5, changePercent24h: 1.3, status: "CACHED", observedAt: null },
  SILVER: { price: 31.25, changePercent24h: 2.4, status: "CACHED", observedAt: null },
  WTI: { price: 71.15, changePercent24h: 3.3, status: "CACHED", observedAt: null },
  BTC: { price: 62000.5, changePercent24h: 0.9, status: "CACHED", observedAt: null },
  ETH: { price: 3100.4, changePercent24h: 1.1, status: "CACHED", observedAt: null },
  "EUR/USD": { price: 1.0456, changePercent24h: -0.1, status: "LIVE", observedAt: null },
  // a cached spot with no session delta
  "USD/JPY": { price: 157.89, changePercent24h: null, status: "CACHED", observedAt: null },
};

export interface FixtureSectorRow {
  sector: string;
  last: number | null;
  changePct: number | null;
  open: number | null;
  high: number | null;
  low: number | null;
  prevClose: number | null;
}

export const FIXTURE_SECTORS: FixtureSectorRow[] = [
  { sector: "NIFTY 50", last: 24100.55, changePct: 1.1, open: 23900.1, high: 24150.9, low: 23850.75, prevClose: 23838.17 },
  { sector: "Metal", last: 9800.4, changePct: 1.9, open: 9700.1, high: 9820.6, low: 9650.3, prevClose: 9617.86 },
  { sector: "IT", last: 35000.2, changePct: 0.8, open: 34900.0, high: 35000.2, low: 34800.0, prevClose: 34722.1 },
  { sector: "Pharma", last: 21000.1, changePct: -0.7, open: 21200.0, high: 21250.3, low: 20900.4, prevClose: 21148.0 },
  // high equals low: the range is degenerate and the close-in-range read withholds
  { sector: "Flat", last: 100, changePct: 0, open: 100, high: 100, low: 100, prevClose: 100 },
  // a row with no OHLC legs at all
  { sector: "NoRange", last: 200, changePct: 0.5, open: null, high: null, low: 150, prevClose: null },
];

export const FIXTURE_BREADTH = {
  status: "LIVE",
  generatedAt: "2026-12-30T10:12:00.000Z",
  sectors: FIXTURE_SECTORS,
  equityBreadth: { advances: 31, declines: 17, unchanged: 2 },
  breadth: null,
};

export const FIXTURE_BLOCKS: BlocksPayload = {
  count: 2,
  timestamp: "30 Dec 2026 · 14:05 IST",
  deals: [
    { symbol: "ACME", quantity: 12000, price: 1500.25, value: 18, changePct: -1.2, side: "DISTRIBUTION", series: "BL" },
    // a provider row that disclosed nothing numeric — every figure stays null
    { symbol: "BETA", quantity: null, price: null, value: null, changePct: null, side: null, series: null },
  ],
};

/** An entirely unobserved snapshot — every builder must withhold, never guess. */
export const EMPTY_SNAPSHOT = {
  prices: null,
  breadth: null,
  breadthStatus: null,
  blocks: null,
};
