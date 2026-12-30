/**
 * "Your Portfolio Lab" summary for the Today page (v8.7 §01 / v8.7.1
 * blueprint: the hero's book-first card). PURE over the user's saved
 * holdings and observed prices; every figure is produced by the Phase 0
 * modules the Lab itself uses (lib/lab/money, lib/lab/returns) — no formula
 * is duplicated here.
 *
 * Data-integrity rules (locked PDF B.1):
 *   - a holding without a usable observed price contributes NOTHING to the
 *     totals and is counted as unpriced — never a zero;
 *   - daily P&L needs a disclosed absolute change (prev close = price −
 *     change); without it the day's figure is "—", not 0;
 *   - no saved holdings → an honest empty state, never a sample book.
 */
import { dailyPnl, isUsablePrice, toPaise } from '@/lib/lab/money';
import { hprDisplay } from '@/lib/lab/returns';

export interface LabSummaryHolding {
  symbol: string;
  shares: number;
  avgPrice: number;
}

export interface LabSummaryPrice {
  price: number | null;
  changeAbs?: number | null;
}

export interface LabSummaryInput {
  holdings: readonly LabSummaryHolding[];
  prices: Record<string, LabSummaryPrice | undefined>;
}

export interface LabSummary {
  holdingsCount: number;
  pricedCount: number;
  /** Σ shares × observed price, in paise — null when nothing is priced. */
  valuePaise: number | null;
  /** Σ shares × average price for the PRICED holdings only (so HPR compares like with like). */
  costPaise: number | null;
  /** Holding-period return over the priced holdings — null when nothing is priced. */
  hpr: { ratio: number | null; display: string };
  /** Σ shares × (price − prev close) over holdings that disclosed a change — null when none did. */
  dailyPnlPaise: number | null;
  topHolding: { symbol: string; weightPct: number } | null;
}

export function summarizeLab(input: LabSummaryInput): LabSummary {
  const { holdings, prices } = input;
  let valuePaise = 0;
  let costPaise = 0;
  let pricedCount = 0;
  let dailyPnlPaise: number | null = null;
  const valuesBySymbol: { symbol: string; valuePaise: number }[] = [];
  for (const h of holdings) {
    if (!Number.isFinite(h.shares) || h.shares <= 0) continue;
    const p = prices[h.symbol];
    if (!p || !isUsablePrice(p.price)) continue;
    const value = Math.round(toPaise(p.price) * h.shares);
    const cost = Math.round(toPaise(h.avgPrice) * h.shares);
    valuePaise += value;
    costPaise += cost;
    pricedCount += 1;
    valuesBySymbol.push({ symbol: h.symbol, valuePaise: value });
    const pnl = dailyPnl({ qty: h.shares, ltp: p.price, prevClose: typeof p.changeAbs === 'number' ? p.price - p.changeAbs : null });
    if (pnl.paise !== null) dailyPnlPaise = (dailyPnlPaise ?? 0) + pnl.paise;
  }
  const anythingPriced = pricedCount > 0;
  const top = valuesBySymbol.sort((a, b) => b.valuePaise - a.valuePaise)[0] ?? null;
  return {
    holdingsCount: holdings.length,
    pricedCount,
    valuePaise: anythingPriced ? valuePaise : null,
    costPaise: anythingPriced ? costPaise : null,
    hpr: hprDisplay(costPaise, valuePaise),
    dailyPnlPaise,
    topHolding: top && anythingPriced ? { symbol: top.symbol, weightPct: Math.round((top.valuePaise / valuePaise) * 1000) / 10 } : null,
  };
}
