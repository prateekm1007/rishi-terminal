// lib/replay/instrument.ts — P3-BARS-REPLAY: unit / currency honesty for the
// panel. Client-safe (no registry dataset is imported — the registry unit
// and the pair's quote currency arrive as props from the page that holds
// the record). PURE.
//
//   stocks      ₹ (INR)       — PRICE_CONTRACT "inr-equity"
//   crypto      $ (USD)       — PRICE_CONTRACT "usd-crypto"
//   forex       4 dp, unit-quoted — PRICE_CONTRACT "fx-rate"; unit "<quote> per <base>"
//   commodities 2 dp, unit-quoted — PRICE_CONTRACT "numeric"; unit = the registry's
//                data/markets.ts unit ("$/oz", "$/bbl") — the card carries it
//   bonds       never a price unit: a bond registry level is a yield, not a price
import type { PriceKind } from "@/lib/priceChartContract";
import type { BarsAsset } from "@/lib/bars/types";

export interface ReplayInstrument {
  kind: PriceKind;
  /** The unit text the Delta Card and the ask-context carry. */
  unitText: string;
}

export function replayInstrument(
  asset: BarsAsset,
  registry: { symbol?: string | null; unit?: string | null; quoteCurrency?: string | null } = {},
): ReplayInstrument {
  switch (asset) {
    case "stocks":
      return { kind: "inr-equity", unitText: "INR" };
    case "crypto":
      return { kind: "usd-crypto", unitText: "USD" };
    case "forex": {
      const [base, quote] = (registry.symbol ?? "").toUpperCase().split("/");
      const q = (registry.quoteCurrency ?? quote ?? "").toUpperCase();
      return { kind: "fx-rate", unitText: base && q ? `${q} per ${base}` : "quote currency not observed" };
    }
    case "commodities":
      return { kind: "numeric", unitText: registry.unit ?? "unit not observed" };
    case "bonds":
      return { kind: "numeric", unitText: "yield % (bond levels are not prices)" };
    default:
      return { kind: "numeric", unitText: "unit not observed" };
  }
}
