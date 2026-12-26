// lib/forex/edgeFace.ts — PR-T3: a missing Forex value is UNAVAILABLE.
//
// ForexDetailClient derived `good = stockVal !== null && stockVal > avg`
// and rendered `good ? 'POSITIVE' : 'NEGATIVE'` — so a missing carry,
// valuation, volatility or rate gap (stockVal null) was rated "NEGATIVE"
// in red. Missing data is not a negative judgement: it is unavailable.

export type ForexEdgeRating = "POSITIVE" | "NEGATIVE" | "UNAVAILABLE";

export function forexEdgeRating(
  stockVal: number | null | undefined,
  sectorAvg: number | null | undefined,
  higherIsBetter: boolean,
): ForexEdgeRating {
  const v = typeof stockVal === "number" && Number.isFinite(stockVal) ? stockVal : null;
  const avg = typeof sectorAvg === "number" && Number.isFinite(sectorAvg) ? sectorAvg : null;
  if (v === null || avg === null) return "UNAVAILABLE";
  const good = higherIsBetter ? v > avg : v < avg;
  return good ? "POSITIVE" : "NEGATIVE";
}
