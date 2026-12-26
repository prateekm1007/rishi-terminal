/**
 * Portfolio valuation — one place that answers "what is this position worth?".
 *
 * Consultant finding (2026-12-26): adding `10 TCS @ ₹2,000` with no live or
 * dated quote displayed **₹2,000 current price, ₹20,000 market value, 0.00%
 * return**. The cause was a fallback in three separate tabs:
 *
 *   HoldingsTab      `quotePrice > 0 ? quotePrice : h.avgPrice`
 *   IntelligenceTab  `prices[sym]?.price ?? h.avgPrice`
 *   OverviewTab      `prices[sym]?.price ?? h.avgPrice` (and a second copy)
 *
 * A cost basis is not a price. When the buy price is substituted, the gain is
 * mathematically zero by construction — the screen cannot ever show anything
 * but 0.00%, and the user reads that as "the market says I'm flat" instead of
 * "I have no observation". The constitution's rule is the same one used for
 * every other surface: an absent observation is `null`, never a stand-in.
 *
 * So: cost basis is always known and always shown; current price, market value,
 * unrealised P&L and return are `null` unless a genuine quote exists.
 */

export const UNPRICED_LABEL = "Unavailable";

export interface PositionInput {
  shares: number;
  /** The user's average buy price. Always known, never a market observation. */
  avgPrice: number;
  /** A real quote. `null`/`undefined`/`0`/`NaN`/negative all mean "no observation". */
  quotePrice: number | null | undefined;
}

export interface PositionValuation {
  shares: number;
  avgPrice: number;
  /** shares × avgPrice — known even when unpriced. */
  costBasis: number;
  /** null when there is no usable quote. */
  currentPrice: number | null;
  marketValue: number | null;
  unrealizedPnL: number | null;
  /** null when there is no quote, or when cost basis is zero. */
  returnPct: number | null;
  priced: boolean;
}

/** A quote is usable only if it is a finite number strictly greater than zero. */
export function isUsableQuote(q: number | null | undefined): q is number {
  return typeof q === "number" && Number.isFinite(q) && q > 0;
}

export function valuePosition(input: PositionInput): PositionValuation {
  const shares = Number.isFinite(input.shares) ? input.shares : 0;
  const avgPrice = Number.isFinite(input.avgPrice) ? input.avgPrice : 0;
  const costBasis = shares * avgPrice;

  if (!isUsableQuote(input.quotePrice)) {
    return {
      shares,
      avgPrice,
      costBasis,
      currentPrice: null,
      marketValue: null,
      unrealizedPnL: null,
      returnPct: null,
      priced: false,
    };
  }

  const currentPrice = input.quotePrice;
  const marketValue = shares * currentPrice;
  const unrealizedPnL = marketValue - costBasis;
  const returnPct = costBasis > 0 ? (unrealizedPnL / costBasis) * 100 : null;

  return { shares, avgPrice, costBasis, currentPrice, marketValue, unrealizedPnL, returnPct, priced: true };
}

export interface PortfolioTotals {
  /** Always known: Σ shares × avgPrice. */
  totalCost: number;
  /** null when NOT ONE position carries a quote. */
  totalMarketValue: number | null;
  /** null unless every position is priced — a partial total is not a total. */
  totalUnrealizedPnL: number | null;
  totalReturnPct: number | null;
  /** True when some positions are priced and some are not. */
  partial: boolean;
  pricedCount: number;
  unpricedCount: number;
  unpricedSymbols: string[];
}

/**
 * Portfolio totals.
 *
 * A sum over the priced subset is *partial*, and a partial sum presented as the
 * portfolio's value is the same lie as a cost basis presented as a price — so
 * `totalMarketValue` is only non-null when every position is priced. Callers
 * that want to show something useful for the priced subset get `partial: true`
 * and the unpriced symbols, and must label them as such.
 */
export function summarizePositions(
  positions: Array<{ symbol: string } & PositionInput>,
): PortfolioTotals {
  let totalCost = 0;
  let pricedValue = 0;
  let pricedCost = 0;
  let pricedCount = 0;
  const unpricedSymbols: string[] = [];

  for (const p of positions) {
    const v = valuePosition(p);
    totalCost += v.costBasis;
    if (v.priced) {
      pricedCount += 1;
      pricedValue += v.marketValue as number;
      pricedCost += v.costBasis;
    } else {
      unpricedSymbols.push(p.symbol);
    }
  }

  const unpricedCount = unpricedSymbols.length;
  const allPriced = unpricedCount === 0 && pricedCount > 0;
  const pricedPnL = pricedValue - pricedCost;

  return {
    totalCost,
    totalMarketValue: allPriced ? pricedValue : null,
    totalUnrealizedPnL: allPriced ? pricedPnL : null,
    totalReturnPct: allPriced && pricedCost > 0 ? (pricedPnL / pricedCost) * 100 : null,
    partial: pricedCount > 0 && unpricedCount > 0,
    pricedCount,
    unpricedCount,
    unpricedSymbols,
  };
}

/**
 * A change percentage with no observation renders as an em dash — never `0%`.
 *
 * Watchlist and Compare both did `prices[sym]?.changePercent24h ?? 0`, and the
 * cell printed `(i.changePct ?? 0) >= 0 ? '+' : ''` + `toFixed(2)` — so a
 * missing observation became a confident, green, "**+0.00%**".
 */
export function formatChangePct(value: number | null | undefined, digits = 2): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return "—";
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toFixed(digits)}%`;
}

/**
 * W3.3 (master brief PR-W3): a signed stress impact is labelled by its
 * sign. The X-Ray printed `Math.abs(impact)` under the literal word
 * "Loss" for every scenario — so a USDINR +10% shock that GAINED an
 * IT-heavy book +4.0% still read "Loss: 981". Positive → "Gain",
 * negative → "Loss", zero/non-finite → "No change".
 */
export function stressImpactLabel(impact: number): "Gain" | "Loss" | "No change" {
  if (!Number.isFinite(impact) || impact === 0) return "No change";
  return impact > 0 ? "Gain" : "Loss";
}
