/**
 * lib/pulse/overviewChange.ts — the ONE observed-percent extraction for the
 * /pulse overview tiles (token: pulse-overview-changes, 2027-01-01).
 *
 * Live defect: the Overview tiles printed a fabricated "0.00%" for every
 * index while the shell ticker showed the real move. The production wire
 * (/api/prices, quotePath.ts) carries the percent change on `change`
 * ("Percent change when the source disclosed it") and `changePercent24h`
 * (the ticker's channel, lib/markets/sourcedRow.tickerRowFace) — but the
 * page's local getPct treated `change` as an ABSOLUTE move and computed
 * (change / price) * 100: NIFTY 0.92% on 25,309.9 became 0.0036% → "0.00%".
 * That is the B-41 incident class (absolute change and percentage change
 * aliased; C36). This module is the root-cause fix: one pure extraction
 * both surfaces' semantics agree on — the canonical `changePercent24h`
 * first, then the legacy percent channels — and NOTHING is ever divided
 * by a price or read off `changeAbs` (the absolute channel).
 *
 * `null` is a real value (C36): an entry that disclosed no change answers
 * null, and the tile renders "—". A disclosed 0 is a genuine flat
 * observation and answers 0. Missing inputs propagate — never coerced.
 */

/** The change channels a /api/prices wire entry can disclose. */
export interface ObservedChangeSource {
  /** Percent change when the source disclosed one (quotePath contract). */
  change?: number | string | null;
  /** Legacy percent spellings kept for older payload shapes. */
  changePercent?: number | string | null;
  percentChange?: number | string | null;
  pChange?: number | string | null;
  /** The canonical percent channel — the field the shell ticker reads. */
  changePercent24h?: number | string | null;
  /** The ABSOLUTE move. Never a percent; never aliased (B-41). */
  changeAbs?: number | string | null;
  [key: string]: unknown;
}

/** Finite number from a number or a numeric string; null otherwise. */
function finiteChange(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "string" && v.trim() !== "") {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/**
 * The observed percent change on a wire quote entry, or null when the
 * entry disclosed none. Reads the canonical `changePercent24h` first (the
 * ticker's channel — one wire, one percent), then the legacy percent
 * names. Never divides by the price; never returns `changeAbs`.
 */
export function observedChangePct(entry: ObservedChangeSource | null | undefined): number | null {
  if (!entry || typeof entry !== "object") return null;
  const canonical = finiteChange(entry.changePercent24h);
  if (canonical !== null) return canonical;
  const legacy: (keyof ObservedChangeSource)[] = ["changePercent", "percentChange", "pChange", "change"];
  for (const k of legacy) {
    const v = finiteChange(entry[k]);
    if (v !== null) return v;
  }
  return null;
}
