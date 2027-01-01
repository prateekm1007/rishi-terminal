/**
 * lib/search/instrumentSearch.ts — the canonical instrument search index
 * (token: today-v8-audit-defects).
 *
 * The live Chromium audit (2027-01-01) found `NIFTY` answering "No results
 * found" while NIFTY 50 was quoted on the same page: the search route's
 * candidate set was built from the stock, crypto, commodity, forex and
 * bond registries only — the index registry (data/indexes, served at
 * /index/[symbol]) was never a candidate, and matching was symbol-exact /
 * symbol-prefix / name-includes with no common-name aliases.
 *
 * This module is the ONE owner of the index rows search offers and of the
 * alias table that maps a reader's word ("NIFTY", "BANKNIFTY", "S&P") to
 * the registry symbol. Everything is derived from data/indexes (Rule 14 —
 * no second ticker list): a row exists here only if getIndexBySymbol knows
 * it, so a hit always resolves to a page that renders.
 *
 * Pure: no I/O, no clock.
 */

import { INDIAN_INDEXES, GLOBAL_INDEXES, getIndexBySymbol, type IndexData } from "@/data/indexes";

export type SearchCategory = "stock" | "crypto" | "commodity" | "forex" | "bond" | "index";

export interface IndexSearchRow {
  symbol: string;
  name: string;
  category: "index";
  url: string;
}

/** Every registry index, in registry order (India first, then global). */
export const INDEX_SEARCH_ROWS: readonly IndexSearchRow[] = [
  ...INDIAN_INDEXES,
  ...GLOBAL_INDEXES,
].map((idx: IndexData) => ({
  symbol: idx.symbol,
  name: idx.name,
  category: "index" as const,
  url: `/index/${idx.symbol}`,
}));

/**
 * Common reader words → registry symbol. Keys are upper-case, punctuation
 * folded to a single space (the same normalisation every query gets).
 * An alias is listed only when getIndexBySymbol resolves its target, so a
 * retired registry row can never leave a dead alias behind.
 */
const RAW_ALIASES: ReadonlyArray<readonly [string, string]> = [
  ["NIFTY", "NIFTY50"],
  ["NIFTY 50", "NIFTY50"],
  ["NIFTY50", "NIFTY50"],
  ["NSE", "NIFTY50"],
  ["SENSEX", "SENSEX"],
  ["BSE", "SENSEX"],
  ["BANKNIFTY", "NIFTYBANK"],
  ["BANK NIFTY", "NIFTYBANK"],
  ["NIFTY BANK", "NIFTYBANK"],
  ["NIFTY MIDCAP", "NIFTYMIDCAP"],
  ["MIDCAP", "NIFTYMIDCAP"],
  ["NIFTY SMALLCAP", "NIFTYSMALL"],
  ["SMALLCAP", "NIFTYSMALL"],
  ["NIFTY IT", "NIFTYIT"],
  ["SPX", "SP500"],
  ["S&P", "SP500"],
  ["S&P 500", "SP500"],
  ["SP500", "SP500"],
  ["NASDAQ", "NASDAQ"],
  ["IXIC", "NASDAQ"],
  ["DAX", "DAX"],
  ["FTSE", "FTSE"],
  ["FTSE 100", "FTSE"],
  ["NIKKEI", "NIKKEI"],
  ["NIKKEI 225", "NIKKEI"],
  ["HSI", "HSI"],
  ["HANG SENG", "HSI"],
];

/** Punctuation-folded upper-case form: "s&p 500" → "S P 500"? No — the
 *  ampersand is a word character here ("S&P" is how readers type it). */
export function normalizeQuery(raw: string): string {
  return raw.trim().toUpperCase().replace(/\s+/g, " ");
}

function normalizeAliasKey(alias: string): string {
  return normalizeQuery(alias);
}

/** alias (normalised) → registry symbol, dead targets removed. */
export const INDEX_ALIASES: ReadonlyMap<string, string> = new Map(
  RAW_ALIASES
    .filter(([, target]) => getIndexBySymbol(target) !== undefined)
    .map(([alias, target]) => [normalizeAliasKey(alias), target] as const),
);

/** The alias targets a query resolves to (itself when it already is one). */
export function aliasTargets(q: string): string[] {
  const out: string[] = [];
  const hit = INDEX_ALIASES.get(q);
  if (hit) out.push(hit);
  return out;
}

/**
 * The match score for one candidate against a normalised query. Lower is
 * better; 9 means "no match" (the caller drops the row).
 *
 *   0  symbol exact, or an alias that resolves to this symbol
 *   1  symbol starts with the query
 *   2  name contains the query
 *   3  an alias for this symbol starts with the query ("NIFTY B…")
 */
export function matchInstrument(
  sym: string,
  name: string,
  q: string,
  aliases: readonly string[] = [],
): number {
  const S = sym.toUpperCase();
  const N = name.toUpperCase();
  if (S === q) return 0;
  if (aliases.includes(q)) return 0;
  if (S.startsWith(q)) return 1;
  if (N.includes(q)) return 2;
  if (aliases.some((a) => a.startsWith(q))) return 3;
  return 9;
}

/** The aliases that resolve to one registry symbol (for matchInstrument). */
export function aliasesFor(symbol: string): string[] {
  const out: string[] = [];
  for (const [alias, target] of INDEX_ALIASES) {
    if (target === symbol) out.push(alias);
  }
  return out;
}
