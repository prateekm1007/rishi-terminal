/**
 * The forex macro lens — pure scoring behind the pair-detail Rishi cards.
 *
 * THE DEFECT THIS FILE FIXES (audit 2026-12-27, P1): `components/forex/
 * ForexDetailClient.tsx` both displayed a roster that does not contain Ray
 * Dalio (`lib/forex/roster.ts` — Soros, Druckenmiller, Tudor Jones, Rajan)
 * AND named Dalio in its consensus card ("Soros, Dalio and Druckenmiller
 * are real analysts"), its PPP prose ("Ray Dalio's debt cycle model
 * suggests…") and its carry prose ("Dalio suggests…"). The scoring function
 * even carried a `rishiName === 'Ray Dalio'` branch that could never fire,
 * because Dalio is not in the roster. A named Rishi the product does not
 * show is a claim about provenance that is false on its face (C1/C4).
 *
 * It also fixes a second honesty defect found while doing it: every Rishi
 * name that was not Soros or Dalio fell through ONE generic `else` branch,
 * so Tudor Jones and Rajan were served identical scores under different
 * faces — a cloned number presented as two independent judgments (C29).
 *
 * Rules encoded here:
 *   - The lens roster IS `lib/forex/roster.ts`; a name with no registered
 *     lens returns `null` (rendered "—"), never a borrowed formula.
 *   - Unobserved inputs (spot / PPP / carry / volatility) return `null`,
 *     never a score computed from null-as-zero (S0G-2, C34).
 *   - Prose names no Rishi: the numbers are a deterministic heuristic on
 *     public frameworks, not an investor's view (rule 31 wording).
 */

import { FOREX_MACRO_RISHIS } from './roster';

export interface MacroLensInput {
  baseCurrency: string;
  quoteCurrency: string;
  /** Live spot, or null when unobserved. */
  spotRate: number | null;
  /** PPP fair value, or null when unobserved. Zero is not a fair value. */
  pppValue: number | null;
  /** Policy-rate differential (base − quote), or null. */
  interestDiff: number | null;
  /** Annualised volatility %, or null. */
  volatility: number | null;
  /** 24h change %, or null when unobserved. */
  change24h: number | null;
}

export interface MacroLensResult {
  /** null = no verdict (unobserved inputs, or no lens for this name). */
  score: number | null;
  signal: 'BULLISH' | 'NEUTRAL' | 'BEARISH' | 'UNAVAILABLE';
  reasoning: string;
  comps: Array<{ label: string; v: number; detail: string }>;
}

interface Lens {
  /** Weights over the four components; they always sum to 1. */
  weights: { carry: number; ppp: number; vol: number; trend: number };
  reasoning: (ctx: {
    input: MacroLensInput;
    pppDev: number;
    carryScore: number;
    volScore: number;
    pppScore: number;
    trendScore: number;
  }) => string;
}

/**
 * One lens per canonical roster name. Keyed by the roster name string, and
 * `test/forexLensRoster.test.ts` asserts the key set equals the roster, so a
 * roster change cannot silently orphan a lens (or invent one).
 */
const LENSES: Record<string, Lens> = {
  'George Soros': {
    // Reflexivity: the trend and the carry tell you which bias is being
    // pressed; volatility says whether the bias can run.
    weights: { carry: 0.35, ppp: 0, vol: 0.3, trend: 0.35 },
    reasoning: ({ input, carryScore, volScore, trendScore }) =>
      `Reflexivity lens: ${input.baseCurrency}/${input.quoteCurrency} shows ` +
      `${(input.interestDiff ?? 0) > 0 ? 'positive' : 'negative'} carry of ` +
      `${(input.interestDiff ?? 0).toFixed(2)}%. Market bias ` +
      `${input.change24h == null ? 'unobserved' : input.change24h > 0 ? 'bullish' : 'bearish'} on the 24h trend. ` +
      `Carry ${carryScore}/100, volatility ${volScore}/100, trend ${trendScore}/100.`,
  },
  'Stanley Druckenmiller': {
    // Macro momentum: the rate differential is the engine, the trend is the
    // trigger, and the volatility regime decides whether to press.
    weights: { carry: 0.4, ppp: 0, vol: 0.2, trend: 0.4 },
    reasoning: ({ input, carryScore, volScore, trendScore }) =>
      `Macro momentum lens: the ${(input.interestDiff ?? 0).toFixed(2)}% policy-rate ` +
      `differential sets the direction (${carryScore}/100), the 24h trend is ` +
      `${input.change24h == null ? 'unobserved' : `${input.change24h.toFixed(2)}%`} ` +
      `(${trendScore}/100), and volatility of ${(input.volatility ?? 0).toFixed(1)}% ` +
      `sets position size (${volScore}/100).`,
  },
  'Paul Tudor Jones': {
    // Defence first: volatility and trend are weighted above carry; an
    // unstable regime caps the score no matter how attractive the carry is.
    weights: { carry: 0.2, ppp: 0, vol: 0.4, trend: 0.4 },
    reasoning: ({ input, carryScore, volScore, trendScore }) =>
      `Risk-first macro lens: volatility of ${(input.volatility ?? 0).toFixed(1)}% ` +
      `(${volScore}/100) and the 24h trend (${trendScore}/100) dominate; the ` +
      `${(input.interestDiff ?? 0).toFixed(2)}% carry contributes least ` +
      `(${carryScore}/100) because the first job is not losing.`,
  },
  'Raghuram Rajan': {
    // Policy credibility: PPP and carry are the signal; credibility is worth
    // less when the price is far from fair value, so PPP is weighted first.
    weights: { carry: 0.3, ppp: 0.4, vol: 0.3, trend: 0 },
    reasoning: ({ input, pppDev, pppScore, carryScore, volScore }) =>
      `Policy-aware lens: the spot sits ${pppDev.toFixed(1)}% from PPP fair value ` +
      `(${pppScore}/100), the policy-rate differential is ` +
      `${(input.interestDiff ?? 0).toFixed(2)}% (${carryScore}/100) and volatility ` +
      `of ${(input.volatility ?? 0).toFixed(1)}% (${volScore}/100) decides how much ` +
      `of that is a capital-flow story rather than noise.`,
  },
};

/** The roster names that actually have a lens registered. */
export const FOREX_LENS_NAMES = Object.keys(LENSES);

export function scoreMacroRishi(input: MacroLensInput, rishiName: string): MacroLensResult {
  const unavailable = (reasoning: string): MacroLensResult => ({
    score: null,
    signal: 'UNAVAILABLE',
    reasoning,
    comps: [],
  });

  if (
    input.spotRate === null ||
    input.pppValue === null ||
    input.pppValue === 0 ||
    input.interestDiff === null ||
    input.volatility === null
  ) {
    return unavailable('Insufficient Data — no live price observation.');
  }

  const lens = LENSES[rishiName];
  if (!lens) {
    // Never borrow another Rishi's formula: no lens = no verdict.
    return unavailable(`No forex macro lens is registered for "${rishiName}".`);
  }

  const pppDev = Math.abs(((input.spotRate - input.pppValue) / input.pppValue) * 100);
  const carryScore = Math.min(100, Math.max(0, 50 + input.interestDiff * 10));
  const volScore = input.volatility < 5 ? 80 : input.volatility < 7 ? 60 : 40;
  const pppScore = pppDev < 5 ? 80 : pppDev < 10 ? 60 : 40;
  const trendScore = input.change24h != null && input.change24h > 0 ? 65 : 45;

  const w = lens.weights;
  const totalScore = Math.round(
    carryScore * w.carry + pppScore * w.ppp + volScore * w.vol + trendScore * w.trend,
  );

  const signal = totalScore >= 70 ? 'BULLISH' : totalScore >= 50 ? 'NEUTRAL' : 'BEARISH';

  return {
    score: totalScore,
    signal,
    reasoning: lens.reasoning({
      input,
      pppDev,
      carryScore,
      volScore,
      pppScore,
      trendScore,
    }),
    comps: [
      {
        label: 'Carry Trade',
        v: Math.round(carryScore),
        detail: `${input.interestDiff.toFixed(2)}% rate differential`,
      },
      {
        label: 'PPP Alignment',
        v: Math.round(pppScore),
        detail: `${pppDev.toFixed(1)}% from fair value`,
      },
      {
        label: 'Volatility',
        v: Math.round(volScore),
        detail: `${input.volatility.toFixed(1)}% annualised vol`,
      },
      {
        label: 'Momentum',
        v: Math.round(trendScore),
        detail:
          input.change24h == null
            ? '24h change not observed'
            : `${input.change24h >= 0 ? '+' : ''}${input.change24h.toFixed(2)}% 24h`,
      },
    ],
  };
}

/**
 * The disclosure line, generated from the roster so it can never name a
 * Rishi the page does not show. First-name form, Oxford-comma list.
 */
export function forexLensDisclosure(): string {
  const names = FOREX_MACRO_RISHIS.map((r) => r.name.split(' ')[0]);
  const list =
    names.length <= 1
      ? names.join('')
      : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
  return (
    'Deterministic heuristic reference scores — not the canonical Rishi consensus engine (lib/scoring). ' +
    `Rishi names mark simulated lenses on public frameworks — ${list} are real analysts, and these scores are NOT their views.`
  );
}
