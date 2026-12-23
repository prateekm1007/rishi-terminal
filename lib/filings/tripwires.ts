/**
 * lib/filings/tripwires — D4B Thesis Tripwires and invalidation rules.
 *
 * A tripwire is a USER-CONFIRMED factual condition over VERIFIED filing
 * facts only (hash + verbatim quote + page, via lib/filings/verifier.ts).
 * Wording must stay factual — advice vocabulary (buy/sell, target
 * price, accumulate/reduce) is rejected by `validateTripwire`, and an
 * unconfirmed tripwire never fires. Facts without provenance
 * (sha256/url) are ignored fail-closed.
 *
 * Invalidation is explicit and deterministic: a later-published verified
 * fact for the same symbol+field supersedes the earlier one, so a stale
 * guidance premise cannot keep firing. This module does not touch the
 * pre-registered thesis state machine (lib/intelligence/thesis.ts keeps
 * its invalidator set intentionally empty pending pre-registration).
 *
 * NOT WIRED (C21): nothing creates, stores, or evaluates tripwires on a
 * schedule yet — that wiring follows the D3 server evaluator.
 */

export interface VerifiedFact {
  symbol: string;
  field: "promoter_holding_pct" | "revenue_growth_pct";
  value: number;
  /** Verbatim quote the value was read from. */
  quote: string;
  page: number;
  url: string;
  sha256: string;
  publishedAt: string;
}

export type TripwireCondition =
  | { type: "fact_below"; field: VerifiedFact["field"]; threshold: number }
  | { type: "fact_above"; field: VerifiedFact["field"]; threshold: number };

export interface ThesisTripwire {
  id: string;
  symbol: string;
  /** Factual wording only. Advice vocabulary is rejected. */
  wording: string;
  condition: TripwireCondition;
  confirmedBy: string;
  confirmedAt: string;
}

const ADVICE_WORDING = /\b(buy|sell|accumulate|reduce|hold|target price|recommend|underweight|overweight)\b/i;

export function validateTripwire(tw: ThesisTripwire): string[] {
  const errors: string[] = [];
  if (typeof tw.id !== "string" || tw.id.trim().length === 0) errors.push("id is required");
  if (typeof tw.symbol !== "string" || tw.symbol.trim().length === 0) errors.push("symbol is required");
  if (typeof tw.wording !== "string" || tw.wording.trim().length === 0) {
    errors.push("wording is required");
  } else if (ADVICE_WORDING.test(tw.wording)) {
    errors.push("wording must be factual — advice vocabulary (buy/sell/target price/…) is not allowed");
  }
  if (typeof tw.confirmedBy !== "string" || tw.confirmedBy.trim().length === 0) {
    errors.push("confirmedBy is required — a tripwire fires only after user confirmation");
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(tw.confirmedAt) || Number.isNaN(Date.parse(tw.confirmedAt))) {
    errors.push("confirmedAt must be an ISO date");
  }
  if (!Number.isFinite(tw.condition.threshold)) errors.push("condition.threshold must be finite");
  return errors;
}

export interface TripwireFire {
  tripwireId: string;
  symbol: string;
  field: VerifiedFact["field"];
  observedValue: number;
  threshold: number;
  /** The verified fact that crossed the threshold. */
  fact: VerifiedFact;
}

/** True only for facts carrying full provenance. */
function isProvenanced(f: VerifiedFact): boolean {
  return (
    typeof f.sha256 === "string" &&
    /^[0-9a-f]{64}$/.test(f.sha256) &&
    typeof f.url === "string" &&
    f.url.startsWith("http") &&
    Number.isFinite(f.value)
  );
}

/** Drop facts superseded by a later-published fact for the same symbol+field. */
export function applyInvalidation(facts: readonly VerifiedFact[]): VerifiedFact[] {
  const latestByKey = new Map<string, VerifiedFact>();
  for (const f of facts) {
    if (!isProvenanced(f)) continue;
    const key = `${f.symbol}:${f.field}`;
    const prev = latestByKey.get(key);
    if (!prev || f.publishedAt > prev.publishedAt) latestByKey.set(key, f);
  }
  return [...latestByKey.values()].sort(
    (a, b) => a.symbol.localeCompare(b.symbol) || a.field.localeCompare(b.field),
  );
}

/**
 * Evaluate tripwires against facts. Invalid tripwires (unconfirmed,
 * advice wording, bad dates) never fire. Only the latest, provenanced
 * fact per symbol+field is considered.
 */
export function evaluateTripwires(
  tripwires: readonly ThesisTripwire[],
  facts: readonly VerifiedFact[],
): TripwireFire[] {
  const current = applyInvalidation(facts);
  const fires: TripwireFire[] = [];
  for (const tw of tripwires) {
    if (validateTripwire(tw).length > 0) continue;
    const fact = current.find((f) => f.symbol === tw.symbol && f.field === tw.condition.field);
    if (!fact) continue;
    const crossed =
      tw.condition.type === "fact_below"
        ? fact.value < tw.condition.threshold
        : fact.value > tw.condition.threshold;
    if (crossed) {
      fires.push({
        tripwireId: tw.id,
        symbol: tw.symbol,
        field: tw.condition.field,
        observedValue: fact.value,
        threshold: tw.condition.threshold,
        fact,
      });
    }
  }
  return fires;
}
