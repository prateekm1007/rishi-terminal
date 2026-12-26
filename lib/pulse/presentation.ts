/**
 * lib/pulse/presentation — PR-W (1d821355): the ONE owner of the pulse
 * page's format/gate decisions that used to live inline in
 * app/pulse/page.tsx (rule 14):
 *
 *   - formatSignedPct: a move that rounds to 0.00 renders WITHOUT a sign.
 *     The old `(p >= 0 ? '+' : '') + p.toFixed(2)` printed "-0.00%" for a
 *     -0.001% wobble — a signed zero is a formatting artifact, not data.
 *   - formatMacroValue: value/unit spacing. "658USD Bn" read as one token;
 *     percent units stay glued ("4.85%"), word units take a space ("6.7 % YoY"
 *     keeps the space its unit already carries).
 *   - evidenceRegimeMatch: the "CURRENT REGIME MATCH" badge is gated on the
 *     ACTUAL indicator values in the same dataset. The cpi-pharma card's
 *     condition is "CPI above 5%" — at CPI 4.85% the badge must not render.
 *     Conditions the static dataset cannot verify (capex streaks, GDP
 *     deceleration, pause duration) earn NO badge: unverifiable is not a
 *     match (C1). The card's own regimeMatch flag remains necessary but is
 *     never sufficient.
 *   - pulsePricesFace: the overview grid's provenance line derives from the
 *     entries' own statuses + disclosed observation times
 *     (aggregatePresentationState / latestObservedAt — the shared owners).
 *     A Saturday replay of Friday's close is CACHED with Friday's time,
 *     never an unlabelled "live" grid with no timestamp (C35).
 */

import {
  aggregatePresentationState,
  latestObservedAt,
  type PresentationEntry,
  type PresentationState,
} from "@/lib/pricePresentation";

/** Signed percent with no signed zero: -0.001 -> "0.00%", null -> "—". */
export function formatSignedPct(p: number | null | undefined): string {
  if (p === null || p === undefined || !Number.isFinite(p)) return "—";
  const rounded = Number(p.toFixed(2));
  if (rounded === 0) return "0.00%";
  return `${rounded > 0 ? "+" : "-"}${Math.abs(rounded).toFixed(2)}%`;
}

/** "658" + "USD Bn" -> "658 USD Bn"; "4.85" + "%" -> "4.85%". */
export function formatMacroValue(value: string, unit: string): string {
  if (!unit) return value;
  // A bare "%" glues to its number; every other unit (word units, or a
  // suffixed percent like "% YoY") takes a separating space.
  return unit === "%" ? `${value}%` : `${value} ${unit}`;
}

export interface MacroIndicatorLike {
  label: string;
  value: string;
  unit?: string;
  trend?: string;
}

export interface EvidenceCardLike {
  id: string;
  regimeMatch: boolean;
}

function indicatorValue(indicators: readonly MacroIndicatorLike[], label: string): number | null {
  const ind = indicators.find((i) => i.label === label);
  if (!ind) return null;
  const n = Number(ind.value);
  return Number.isFinite(n) ? n : null;
}

/**
 * Whether the CURRENT REGIME MATCH badge may render for an evidence card.
 * Only conditions verifiable from the shipped indicator set can match;
 * everything else fails closed.
 */
export function evidenceRegimeMatch(
  card: EvidenceCardLike,
  indicators: readonly MacroIndicatorLike[],
): boolean {
  if (!card.regimeMatch) return false;
  switch (card.id) {
    case "cpi-pharma": {
      const cpi = indicatorValue(indicators, "CPI Inflation");
      return cpi !== null && cpi > 5;
    }
    default:
      return false;
  }
}

export interface PulsePricesFace {
  state: PresentationState;
  observedAtIso: string | null;
}

/**
 * The overview prices' provenance face: aggregate state (weakest tile
 * wins) + the latest disclosed observation time. Both derivations live in
 * lib/pricePresentation (the ONE owner); this only adapts the pulse
 * entry shape to it.
 */
export function pulsePricesFace(
  entries: Array<PresentationEntry & { observedAt?: string | null; lastUpdated?: string | null }>,
): PulsePricesFace {
  return {
    state: aggregatePresentationState(entries),
    observedAtIso: latestObservedAt(entries),
  };
}
