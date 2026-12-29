// lib/registry/yahooTicker.ts — ONE symbol→Yahoo mapping for every route.
//
// P3-BARS-REPLAY: `yahooTickerFromSymbol` is MOVED here verbatim from
// app/api/history/route.ts (which now imports it) so /api/v1/bars reuses the
// same mapping instead of duplicating it (one source of truth, C34/C4).
import "server-only";
import { BONDS } from "@/data/bonds";
import { YAHOO_SPECIAL } from "@/lib/livePrice";
import { CRYPTO_SYMBOL_SET } from "@/lib/registry/cryptoSymbols";
import type { BarsAsset } from "@/lib/bars/types";

const BOND_SYMBOLS = new Set(BONDS.map((b) => b.symbol.toUpperCase()));

// PR-L: bond registry symbols have NO instrument price history. The old
// YAHOO_SPECIAL mapping served the ISSUER'S EQUITY candles as the bond's
// chart (RELIANCE.NS on /bonds/RELIANCE_CORP — a different instrument).
// Bonds answer "no instrument history" instead: the registry yield is a
// level, not a series, and an equity proxy is not a bond history.
function historyTicker(symbolRaw: string): string {
  const symbol = symbolRaw.toUpperCase().trim();

  // Special mappings (bonds excluded — no proxy histories)
  if (BOND_SYMBOLS.has(symbol)) return "";
  if (YAHOO_SPECIAL[symbol]) return YAHOO_SPECIAL[symbol];

  // Forex like USD/INR -> USDINR=X
  if (symbol.includes("/")) {
    const pair = symbol.replace("/", "");
    return `${pair}=X`;
  }

  // If already a Yahoo ticker format, leave it
  if (symbol.includes(".") || symbol.includes("=") || symbol.startsWith("^")) return symbol;

  // Default: assume NSE stock
  return `${symbol}.NS`;
}

/** The history route's mapping (verbatim): symbol → Yahoo chart ticker, or
 *  "" when the symbol has no instrument history (every bond registry symbol). */
export function yahooTickerFromSymbol(symbolRaw: string): string {
  return historyTicker(symbolRaw);
}

/** P3-BARS-REPLAY: the intraday-bars mapping. The history route never sent
 *  crypto to Yahoo (it has a CoinGecko branch), so a served crypto symbol
 *  would otherwise fall through to the NSE default (`BTC.NS` — a different
 *  instrument, C34). Served crypto symbols map to Yahoo's USD-quoted pair
 *  `<SYMBOL>-USD`; anything outside the served set has no intraday instrument. */
export function yahooIntradayTicker(asset: BarsAsset, symbol: string): string {
  const s = symbol.toUpperCase().trim();
  if (asset === "crypto") return CRYPTO_SYMBOL_SET.has(s) ? `${s}-USD` : "";
  return historyTicker(s);
}
