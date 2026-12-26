/**
 * W2.4 (master brief PR-W2) — is a historical correlation's condition ACTUALLY
 * satisfied by the macro snapshot on screen?
 *
 * Live audit finding (`/pulse?tab=evidence`): four correlation cards carried
 * a hand-authored `regimeMatch: true`, so the page badged
 * "✓ CURRENT REGIME MATCH" beside "CPI > 5% + Repo Rate Paused → Pharma
 * Outperforms" while the Macro tab reported CPI at 4.85%. A stored boolean
 * can drift from the data it is supposed to summarise; the badge is a claim
 * about the CURRENT snapshot and must be evaluated against it.
 *
 * The evaluator is deliberately conservative (Constitution C1 — never state
 * what you have not verified):
 *
 *  - a numeric comparison over a metric we can read (CPI above 5%) is
 *    evaluated against the snapshot;
 *  - a clause that asserts PERSISTENCE or a multi-period pattern
 *    ("3+ meetings", "consecutive", "extended pause", "YoY for 2+ years")
 *    cannot be verified from a single snapshot and makes the whole condition
 *    `unverifiable` — the card then says so instead of claiming a match;
 *  - no readable comparison at all → `unverifiable`.
 */

export type ConditionVerdict = 'match' | 'mismatch' | 'unverifiable';

export interface ConditionEvaluation {
  verdict: ConditionVerdict;
  /** The sentence shown to the reader — always non-empty. */
  note: string;
  /** Metric/value pairs that were actually checked (evidence). */
  checked: Array<{ metric: string; actual: number; operator: string; threshold: number }>;
}

/** Snapshot metric label -> the vocabulary a condition may use. */
const METRIC_ALIASES: ReadonlyArray<{ pattern: RegExp; label: string }> = [
  { pattern: /^cpi/i, label: 'CPI Inflation' },
  { pattern: /^core\s*cpi/i, label: 'Core CPI' },
  { pattern: /^wpi/i, label: 'WPI Inflation' },
  { pattern: /^repo/i, label: 'RBI Repo Rate' },
  { pattern: /g-?sec/i, label: '10Y G-Sec Yield' },
  { pattern: /^gdp/i, label: 'GDP Growth' },
  { pattern: /^m3/i, label: 'M3 Money Supply' },
  { pattern: /debt/i, label: 'Govt Debt / GDP' },
];

/** Words that assert a multi-period pattern the snapshot cannot prove. */
const PERSISTENCE = /(consecutive|meetings|extended pause|for\s+\d+\+|sustained|consecutive years|yoy for|decelerates|grows|months|quarters|years)/i;

const COMPARISON = /(core\s*cpi|wpi|cpi|repo(?:\s*rate)?|g-?sec[^ ]*|gdp(?:\s*growth)?|m3|debt(?:\s*\/\s*gdp)?)[^%]{0,24}?(above|below|greater than|less than|>|<)\s*(\d+(?:\.\d+)?)\s*%?/gi;

/** Read a numeric value out of an indicator's `value` string. */
function numericValue(value: string): number | null {
  const n = Number(String(value ?? '').replace(/[^0-9.+-]/g, ''));
  return Number.isFinite(n) ? n : null;
}

function resolveLabel(raw: string): string | null {
  const cleaned = raw.trim().replace(/\s+/g, ' ');
  for (const alias of METRIC_ALIASES) {
    if (alias.pattern.test(cleaned)) return alias.label;
  }
  return null;
}

export function evaluateRegimeCondition(
  condition: string,
  indicators: ReadonlyArray<{ label: string; value: string }>,
): ConditionEvaluation {
  const text = String(condition ?? '');
  const byLabel = new Map(indicators.map((i) => [i.label, numericValue(i.value)]));

  const comparisons: ConditionEvaluation['checked'] = [];
  const unmatched: string[] = [];
  let cursor = 0;

  for (const m of text.matchAll(COMPARISON)) {
    const start = m.index ?? 0;
    if (start > cursor) unmatched.push(text.slice(cursor, start));
    cursor = start + m[0].length;

    const label = resolveLabel(m[1] ?? '');
    const actual = label ? byLabel.get(label) ?? null : null;
    if (!label || actual === null) {
      // A comparison we cannot map onto the snapshot is not evidence.
      unmatched.push(m[0]);
      continue;
    }
    const op = m[2] ?? '';
    const threshold = Number(m[3]);
    comparisons.push({
      metric: label,
      actual,
      operator: op,
      threshold,
    });
  }
  if (cursor < text.length) unmatched.push(text.slice(cursor));

  const remainder = unmatched.join(' ').trim();
  const persistence = PERSISTENCE.test(remainder) || PERSISTENCE.test(text);

  if (comparisons.length === 0) {
    return {
      verdict: 'unverifiable',
      note: 'Condition not machine-readable against the current macro snapshot — no match is claimed.',
      checked: [],
    };
  }

  const failed = comparisons.filter(({ actual, operator, threshold }) => {
    const isAbove = /^(above|greater than|>)$/i.test(operator.trim());
    return isAbove ? !(actual > threshold) : !(actual < threshold);
  });

  if (failed.length > 0) {
    const f = failed[0]!;
    return {
      verdict: 'mismatch',
      note: `Condition not met today: ${f.metric} is ${f.actual}, not ${f.operator} ${f.threshold}.`,
      checked: comparisons,
    };
  }

  if (persistence) {
    return {
      verdict: 'unverifiable',
      note: 'The numeric leg holds today, but the condition also requires a multi-period pattern the snapshot cannot verify — no match is claimed.',
      checked: comparisons,
    };
  }

  if (remainder.length > 0) {
    return {
      verdict: 'unverifiable',
      note: 'Part of this condition cannot be checked against the snapshot — no match is claimed.',
      checked: comparisons,
    };
  }

  return {
    verdict: 'match',
    note: 'Every part of this condition is satisfied by the current macro snapshot.',
    checked: comparisons,
  };
}
