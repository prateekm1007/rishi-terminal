// lib/bars/instrument.ts — P3-BARS-REPLAY: instrument identity at the bars
// trust boundary (C34). A symbol is served under an asset class ONLY when it
// belongs to that class's registry — the symbol was already validated by the
// single symbol gate (lib/registry/validateInput); this pins the CLASS.
import "server-only";
import { BONDS } from "@/data/bonds";
import { COMMODITIES } from "@/data/markets";
import { STOCKS } from "@/data/stocks";
import { CRYPTO_SYMBOL_SET } from "@/lib/registry/cryptoSymbols";
import { SLASHED } from "@/lib/registry/validateInput";
import type { BarsAsset } from "./types";

export function symbolBelongsToAsset(asset: BarsAsset, symbol: string): boolean {
  const s = symbol.toUpperCase();
  switch (asset) {
    case "stocks":
      return Object.prototype.hasOwnProperty.call(STOCKS, s);
    case "crypto":
      return CRYPTO_SYMBOL_SET.has(s);
    case "forex":
      return SLASHED.has(s);
    case "commodities":
      return COMMODITIES.some((c) => c.symbol.toUpperCase() === s);
    case "bonds":
      return BONDS.some((b) => b.symbol.toUpperCase() === s);
    default:
      return false;
  }
}
