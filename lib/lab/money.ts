/**
 * lib/lab/money — v8.1 Portfolio Lab shared money layer (locked PDF p.4
 * "RData Truth Layer": EXACT DAILY P&L FIX, previous-close basis).
 *
 * Paise is the unit of record. Rupee inputs are finite-precision decimals and
 * drift in binary floats (2461.00 − 2492.40 is not a clean 31.40), so every
 * value is converted ONCE at the boundary via toPaise (nearest paise — a
 * paise-quoted price is the smallest meaningful unit) and every computation
 * runs in integer paise. The PDF acceptance fixture is pinned by
 * test/v81.returns.test.ts:
 *
 *   10 × (₹2,461.00 − ₹2,492.40) = −₹314.00   (EXACT, to the paise)
 *
 * and explicitly NOT the prototype's `qty × LTP × |%change|` path
 * (10 × 2461 × 1.26% = −₹310.09 — the number the PDF forbids).
 *
 * Display convention (founder fix queue 2027-01-01): the rupees part of
 * every formatted amount carries Indian digit grouping (en-IN, 2-2-3) —
 * "₹25,189.00", never "₹25189.00".
 */

export function isUsablePrice(p: number | null | undefined): p is number {
  return typeof p === "number" && Number.isFinite(p) && p > 0;
}

/**
 * Convert a rupee value to integer paise. `Math.round` (not floor) because a
 * paise-precise observation like 2492.40 must map to exactly 249240, and any
 * sub-paise residue is an encoding artifact, not value.
 */
export function toPaise(rupees: number): number {
  return Math.round(rupees * 100);
}

export function fromPaise(paise: number): number {
  return paise / 100;
}

export interface DailyPnlInput {
  /** Position quantity (whole or fractional units, as persisted). */
  qty: number;
  /** Latest trade price — a market observation. */
  ltp: number | null | undefined;
  /** Previous close — a market observation. */
  prevClose: number | null | undefined;
}

export interface DailyPnlResult {
  /** null when either observation is missing — an honest "—", never 0.00. */
  paise: number | null;
  /** Display string: "−₹314.00" / "+₹120.50" / "—" (unpriced). */
  display: string;
  /** True when a value was computed from two real observations. */
  priced: boolean;
}

/**
 * Daily P&L = Qty × (LTP − PreviousClose), previous-close basis. Paise-exact.
 *
 * Neither price usable (null / 0 / NaN / negative) ⇒ null: the surface
 * renders "—" — the same rule as UNPRICED_LABEL in lib/portfolio/valuation.ts
 * (a missing observation is never a stand-in value).
 */
export function dailyPnl(input: DailyPnlInput): DailyPnlResult {
  if (!isUsablePrice(input.ltp) || !isUsablePrice(input.prevClose)) {
    return { paise: null, display: "—", priced: false };
  }
  if (!Number.isFinite(input.qty)) {
    return { paise: null, display: "—", priced: false };
  }
  const deltaPaise = toPaise(input.ltp) - toPaise(input.prevClose);
  const result = Math.round(deltaPaise * input.qty);
  return { paise: result, display: formatSignedINR(result), priced: true };
}

/**
 * Indian digit grouping for the rupees part — en-IN, 2-2-3 (25,189 /
 * 2,46,123 / 12,34,56,789), the house convention (helpers.ts
 * formatCurrency and the LTP/price cells use toLocaleString('en-IN');
 * lib/priceChartContract.ts groupFixed implements the same ladder
 * deterministically). Computed arithmetically, no Intl — render paths stay
 * locale-independent (Rule 18).
 */
function groupIndianRupees(whole: string): string {
  if (whole.length <= 3) return whole;
  const head = whole.slice(0, -3);
  const tail = whole.slice(-3);
  return head.replace(/\B(?=(\d{2})+(?!\d))/g, ",") + "," + tail;
}

/** Signed ₹ display from integer paise (proper minus sign, 2 decimal
 *  places, Indian digit grouping on the rupees part). */
export function formatSignedINR(paise: number): string {
  const [whole, frac] = (Math.abs(paise) / 100).toFixed(2).split(".");
  const s = `₹${groupIndianRupees(whole!)}.${frac}`;
  if (paise < 0) return `−${s}`;
  if (paise > 0) return `+${s}`;
  return "₹0.00";
}

/** Unsigned ₹ display from integer paise, with optional digit count and
 *  Indian digit grouping on the rupees part. */
export function formatINR(paise: number, digits: 0 | 1 | 2 = 2): string {
  const abs = Math.abs(paise);
  const rupees = Math.floor(abs / 100);
  const rem = abs % 100;
  let s: string;
  if (digits === 0) s = groupIndianRupees(String(Math.round(abs / 100)));
  else if (digits === 1) {
    const tenths = Math.round(rem / 10);
    s = tenths === 0 ? groupIndianRupees(String(rupees)) : `${groupIndianRupees(String(rupees))}.${tenths}`;
  } else s = `${groupIndianRupees(String(rupees))}.${rem.toString().padStart(2, "0")}`;
  return `${paise < 0 ? "−" : ""}₹${s}`;
}

/**
 * Percentage display from a ratio (0.2305 → "+23.05%"). toFixed on
 * ratio×100 is the display contract — the TCS HPR fixture pins "23.05".
 * Non-finite input renders "—" (no fabricated 0.00%).
 */
export function formatPct(ratio: number, digits = 2, signed = true): string {
  const v = ratio * 100;
  if (!Number.isFinite(v)) return "—";
  const s = `${v < 0 ? "−" : signed ? "+" : ""}${Math.abs(v).toFixed(digits)}%`;
  return s;
}
