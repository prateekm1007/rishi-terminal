// P4-SECONDARY-ROUTES: SAMPLE alert-rule text for the anonymous /alerts page.
// PURE. Every rule is built from the kinds the server really offers
// (lib/alerts/kinds — never a kind that is not checked), a registry-checked
// symbol supplied by the caller, and thresholds/observations the caller has;
// a missing number renders "—", never a hard-coded price or yield.

import { OFFERED_KINDS, type TriggerKind } from './kinds';

/** The exact label the sample block carries (do not paraphrase). */
export const SAMPLE_RULES_LABEL = 'Sample rules — illustration, not active';

export const SAMPLE_LABEL = 'SAMPLE';

const VERB: Record<TriggerKind, string> = {
  price_above: 'is at or above',
  price_below: 'is at or below',
  score_above: 'score is at or above',
  score_below: 'score is at or below',
  filing_new: 'files a new filing',
};

export function formatRupeeThreshold(threshold: number | null): string {
  if (threshold === null || !Number.isFinite(threshold) || threshold <= 0) return '—';
  return `₹${threshold.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
}

export function formatPercentYield(yieldPct: number | null): string {
  if (yieldPct === null || !Number.isFinite(yieldPct)) return '—';
  return `${yieldPct.toFixed(2)}%`;
}

export interface SampleRuleInput {
  kind: TriggerKind;
  /** Already registry-checked by the caller; '' renders "—". */
  symbol: string;
  threshold: number | null;
}

/** A sample rule for an OFFERED kind; a kind the server never checks is refused (null). */
export function describeSampleRule(rule: SampleRuleInput): string | null {
  if (!OFFERED_KINDS.includes(rule.kind)) return null;
  const symbol = rule.symbol && rule.symbol.trim() ? rule.symbol.trim().toUpperCase() : '—';
  if (rule.kind === 'filing_new') return `Alert when ${symbol} ${VERB.filing_new}`;
  const target = rule.kind.startsWith('price') ? formatRupeeThreshold(rule.threshold) : (rule.threshold ?? '—');
  return `Alert when ${symbol} ${VERB[rule.kind]} ${target}`;
}

/** The macro sample: a bps move from a yield the caller observed (else "—"). */
export function describeMacroRule(
  label: string,
  bps: number | null,
  liveYieldPct: number | null,
): string {
  const move = bps === null || !Number.isFinite(bps) ? '—' : `+${Math.round(bps)} bps`;
  return `Alert when ${label} moves ${move} from ${formatPercentYield(liveYieldPct)}`;
}
