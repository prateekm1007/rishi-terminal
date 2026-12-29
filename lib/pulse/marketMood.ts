/**
 * Market Mood from NSE advances/declines (Slide 15).
 * A numeric 0–100 score is computed only when real observed A/D exists
 * (total > 0). Missing, null, or zero-total inputs stay unavailable —
 * never coerced to 0 / 100 · Bearish.
 *
 * P0-PARITY (founder order, 29 Dec 2026): this module is the ONE market-mood
 * definition in the product. Live audit at main @ 818502d8: the home card
 * printed "28 / 100 · Bearish" (this function over NSE constituent A/D) while
 * /pulse printed "BEARISH 27/100" from a second formula over two other inputs
 * (an 11-index sign ratio and a NIFTY leg). Both surfaces now read
 * `selectMarketMood` below, so they cannot disagree.
 */

export type MarketMoodLabel =
  | "Bearish"
  | "Cautiously Bearish"
  | "Neutral"
  | "Cautiously Bullish"
  | "Bullish";

export interface MarketMoodScore {
  score: number;
  label: MarketMoodLabel;
}

/** Band thresholds shared by every mood surface (score is 0–100). */
export function marketMoodBand(score: number): MarketMoodLabel {
  if (score >= 70) return "Bullish";
  if (score >= 55) return "Cautiously Bullish";
  if (score <= 30) return "Bearish";
  if (score <= 45) return "Cautiously Bearish";
  return "Neutral";
}

export function marketMoodFromAdvancesDeclines(
  advances: unknown,
  declines: unknown,
): MarketMoodScore | null {
  if (typeof advances !== "number" || typeof declines !== "number") return null;
  if (!Number.isFinite(advances) || !Number.isFinite(declines)) return null;
  if (advances < 0 || declines < 0) return null;
  const total = advances + declines;
  if (total <= 0) return null;
  const score = Math.round((advances / total) * 100);
  return { score, label: marketMoodBand(score) };
}

/**
 * The shared selector: the Market Mood of a `/api/pulse/breadth` payload.
 *
 * Reads ONLY `equityBreadth` — NSE NIFTY-50 constituent advances/declines.
 * The sector-index sign counts (`breadth.advances` / `breadth.declines` /
 * `breadth.advanceDeclineRatio`) are index counts, not stock A/D, and must
 * not yield a score (P0 live audit 2026-12-28). Missing, malformed, or
 * zero-total counts return null — the caller renders "—" + UNAVAILABLE.
 * Pure: no clock, no fetch.
 */
export function selectMarketMood(breadth: unknown): MarketMoodScore | null {
  if (!breadth || typeof breadth !== "object") return null;
  const equity = (breadth as { equityBreadth?: unknown }).equityBreadth;
  if (!equity || typeof equity !== "object") return null;
  const { advances, declines } = equity as { advances?: unknown; declines?: unknown };
  return marketMoodFromAdvancesDeclines(advances, declines);
}
