/**
 * The previous-close price implied by an observed quote (task lab-daily-pnl,
 * 2026-12-31).
 *
 * The defect this pins (live audit at `5794bfb2`): Portfolio Lab's
 * "Daily P&L (prev close) · Exact" read `+₹28.80` for TCS ×10 while the
 * Today card read `+₹701.00` for the same holding. OverviewTab rebuilt the
 * previous close as `price − quote.change`, but on the batch price route
 * `change` IS the percentage (`/api/prices/batch` sets `change` from the
 * provider's percent field and the rupee change lives in `changeAbs`). The
 * absolute change and the percentage change are different fields and must
 * never alias one another (C36).
 *
 * Order of evidence:
 *   1. `changeAbs` — the provider's absolute change, when disclosed.
 *   2. `changePercent24h` — the implied close `price / (1 + pct/100)`, when
 *      the percentage is finite and the implied base is positive.
 *   3. otherwise `null` — no previous close is known, so the day's P&L is
 *      UNAVAILABLE, never a measured zero (C1, C16).
 */
export interface QuoteChangeFields {
  price?: number | null;
  changeAbs?: number | null;
  changePercent24h?: number | null;
}

const finite = (v: number | null | undefined): v is number => typeof v === "number" && Number.isFinite(v);

export function previousCloseFromQuote(q: QuoteChangeFields): number | null {
  const price = finite(q.price) && q.price > 0 ? q.price : null;
  if (price === null) return null;
  if (finite(q.changeAbs)) return price - q.changeAbs;
  if (finite(q.changePercent24h)) {
    const base = 1 + q.changePercent24h / 100;
    if (base > 0) return price / base;
  }
  return null;
}
