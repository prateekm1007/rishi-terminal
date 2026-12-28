/**
 * Market Mood from NSE advances/declines (Slide 15).
 * A numeric 0–100 score is computed only when real observed A/D exists
 * (total > 0). Missing, null, or zero-total inputs stay unavailable —
 * never coerced to 0 / 100 · Bearish.
 */

export type MarketMoodLabel = "Bearish" | "Neutral" | "Bullish";

export interface MarketMoodScore {
  score: number;
  label: MarketMoodLabel;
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
  const label: MarketMoodLabel = score >= 60 ? "Bullish" : score <= 40 ? "Bearish" : "Neutral";
  return { score, label };
}
