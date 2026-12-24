// lib/alerts/kinds.ts (D3): the alert kinds, and which ones are offered.
//
// One list for the API, the evaluator and the page (rule 14). A kind the
// server cannot evaluate on sourced data is not offered: an alert that can
// never fire is worse than no alert. Client-safe (no server imports).

export const ALERT_KINDS = ['price_above', 'price_below', 'score_above', 'score_below', 'filing_new'] as const;

export type TriggerKind = (typeof ALERT_KINDS)[number];

const SCORE_OFF = 'Scores are built from placeholder data, so score alerts are not checked.';
const FILING_OFF = 'No filing source is connected, so filing alerts are not checked.';

/** Why a kind is not checked today; null means it is offered and checked. */
export const KIND_OFF_REASON: Record<TriggerKind, string | null> = {
  price_above: null,
  price_below: null,
  score_above: SCORE_OFF,
  score_below: SCORE_OFF,
  filing_new: FILING_OFF, // until D4 emits FILING events
};

export const OFFERED_KINDS: readonly TriggerKind[] = ALERT_KINDS.filter((k) => KIND_OFF_REASON[k] === null);

export function isPriceKind(kind: TriggerKind): boolean {
  return kind === 'price_above' || kind === 'price_below';
}
