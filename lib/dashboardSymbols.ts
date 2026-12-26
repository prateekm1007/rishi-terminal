// lib/dashboardSymbols.ts — U2 (founder round 7): the dashboard's symbol
// surface, shared by the SERVER page (app/page.tsx builds the SSR initial
// price snapshot from this list) and the CLIENT dashboard (renders the same
// sections). One source of truth — the snapshot and the sections can never
// disagree about which symbols the dashboard shows (Rule 14).
//
// Pure data, no server-only imports: the client component imports it too.

export const TICKER_SYMS = ["NIFTY50","SENSEX","BANK_NIFTY","SPX","DJI","IXIC","DAX","FTSE","HSI","BTC","ETH","GOLD","SILVER","WTI","SOL"];

/**
 * PR-W (1d821355): display labels for the ticker strip. The internal
 * symbol `BANK_NIFTY` rendered verbatim in the strip ("BANK_NIFTY");
 * labels come from here (the ONE owner), falling back to the symbol.
 * Internal keys stay (lib/livePrice, api/prices match on them).
 */
export const TICKER_LABELS: Record<string, string> = {
  NIFTY50: "NIFTY 50",
  BANK_NIFTY: "BANK NIFTY",
};

export const TOP_CRYPTO = [
  { symbol:"BTC", name:"Bitcoin",  icon:"₿", color:"#F7931A" },
  { symbol:"ETH", name:"Ethereum", icon:"Ξ", color:"#627EEA" },
  { symbol:"SOL", name:"Solana",   icon:"◎", color:"#9945FF" },
  { symbol:"BNB", name:"BNB",      icon:"B", color:"#F0B90B" },
];

/**
 * World indices. A level is **index points**, not a currency amount: the
 * auditor's 2026-12-25 production sweep found this widget printing
 * `$7,430.93`, `$50,539.15`, `$26,305.62` because the render hard-coded
 * `usd: true` for every row here, while `/pulse/markets` (the same data)
 * correctly showed bare points. The `usd` flag is now declared per row like
 * STATS, and every row here is `false` — a currency symbol on an index level
 * is a unit error, not a formatting preference.
 */
export const WORLD_MARKETS = [
  { label:"S&P 500",    sym:"SPX",  usd:false },
  { label:"Dow Jones",  sym:"DJI",  usd:false },
  { label:"Nasdaq",     sym:"IXIC", usd:false },
  { label:"DAX",        sym:"DAX",  usd:false },
  { label:"FTSE 100",   sym:"FTSE", usd:false },
  { label:"Hang Seng",  sym:"HSI",  usd:false },
];

export const STATS = [
  { label:"NIFTY 50",   sym:"NIFTY50",    usd:false },
  { label:"SENSEX",     sym:"SENSEX",     usd:false },
  { label:"BANK NIFTY", sym:"BANK_NIFTY", usd:false },
  { label:"Bitcoin",    sym:"BTC",        usd:true  },
  { label:"Gold / oz",  sym:"GOLD",       usd:true  },
];
