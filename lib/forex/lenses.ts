/**
 * lib/forex/lenses — the pair-detail heuristic lenses, keyed by the roster.
 *
 * Task 5 (coder directions, 2026-12-27). THE DEFECT: the pair detail
 * branched on a Rishi's NAME —
 *
 *     if (rishiName === 'George Soros') { … }
 *     else if (rishiName === 'Ray Dalio') { … }   // Dalio is NOT in the roster
 *     else { … }
 *
 * — so the roster's own Tudor Jones and Rajan both fell through to one
 * shared "macro momentum" default, while the Dalio branch (a Rishi the
 * roster does not contain) was unreachable, and three prose lines in the
 * page named Dalio anyway. Two lists, drifting apart (C4: one source of
 * truth per concept).
 *
 * Now the input is the ROSTER ENTRY, the lens is chosen by its declared
 * `lensModel`, and every roster member has a real, distinct model. A name
 * the roster does not contain cannot reach a branch — it cannot even be
 * passed.
 *
 * Honest scope (rule 3): these are simulated lenses on public frameworks,
 * not the real investors' views, and the scores are deterministic
 * heuristic references — never the canonical Rishi consensus engine.
 */

import type { ForexPair } from '@/data/forex';
import type { ForexMacroRishi } from '@/lib/forex/roster';

export interface LensComponent {
  label: string;
  v: number;
  detail: string;
}

export interface LensResult {
  score: number | null;
  signal: string;
  reasoning: string;
  comps: LensComponent[];
}

/** The pair with a nullable 24h change (an unobserved move is null). */
export type LensPair = Omit<ForexPair, 'change24h'> & { change24h: number | null };

/**
 * Score a pair through the lens the roster entry declares.
 *
 * Fail-closed (S0G-2 / C2): with any input unobserved (spot, PPP, rate
 * differential, volatility) the result is `score: null` / `UNAVAILABLE` —
 * never a verdict computed from null-as-zero.
 */
export function scoreForexLens(pair: LensPair, rishi: ForexMacroRishi): LensResult {
  if (
    pair.spotRate === null ||
    pair.pppValue === null ||
    pair.pppValue === 0 ||
    pair.interestDiff.diff === null ||
    pair.volatility === null
  ) {
    return {
      score: null,
      signal: 'UNAVAILABLE',
      reasoning: 'Insufficient Data — no live price observation.',
      comps: [],
    };
  }

  const pppDev = Math.abs((pair.spotRate - pair.pppValue) / pair.pppValue * 100);
  const carryScore = Math.min(100, Math.max(0, 50 + pair.interestDiff.diff * 10));
  const volScore = pair.volatility < 5 ? 80 : pair.volatility < 7 ? 60 : 40;
  const pppScore = pppDev < 5 ? 80 : pppDev < 10 ? 60 : 40;
  const trendScore = pair.change24h != null && pair.change24h > 0 ? 65 : 45;
  const trendWords = pair.change24h == null ? 'unobserved' : pair.change24h > 0 ? 'bullish' : 'bearish';

  let totalScore = 0;
  let reasoning = '';

  switch (rishi.lensModel) {
    case 'reflexivity':
      // Sentiment/bias dominates: carry and trend carry the weight.
      totalScore = Math.round(carryScore * 0.35 + trendScore * 0.35 + volScore * 0.30);
      reasoning = `Reflexivity lens: ${pair.baseCurrency}/${pair.quoteCurrency} shows ${pair.interestDiff.diff > 0 ? 'positive' : 'negative'} carry of ${pair.interestDiff.diff.toFixed(2)}%. Market bias ${trendWords} on 24h trend.`;
      break;
    case 'macro-momentum':
      // Trend continuation dominates.
      totalScore = Math.round(trendScore * 0.40 + carryScore * 0.35 + volScore * 0.25);
      reasoning = `Macro momentum lens: ${pair.volatility.toFixed(1)}% volatility is ${pair.volatility < 5 ? 'low — trend continuation likely' : 'elevated — caution on sizing'}. Rate differential drives directional bias.`;
      break;
    case 'risk-first':
      // Defense first: volatility is half the score, and a crowded trend is
      // not a reason to add risk.
      totalScore = Math.round(volScore * 0.50 + trendScore * 0.25 + carryScore * 0.25);
      reasoning = `Risk-first lens: ${pair.volatility.toFixed(1)}% annualized volatility is ${pair.volatility < 5 ? 'contained — risk budget allows a position' : 'elevated — size down and define the stop first'}. Carry of ${pair.interestDiff.diff.toFixed(2)}% is secondary to drawdown risk.`;
      break;
    case 'policy-aware':
      // Policy stance and the PPP anchor dominate; spot momentum least.
      totalScore = Math.round(carryScore * 0.45 + pppScore * 0.35 + volScore * 0.20);
      reasoning = `Policy-aware lens: a ${pair.interestDiff.diff.toFixed(2)}% rate differential sets the regime, and PPP deviation of ${pppDev.toFixed(1)}% says the pair is ${pair.spotRate > pair.pppValue ? 'rich' : 'cheap'} versus fair value.`;
      break;
  }

  const signal = totalScore >= 70 ? 'BULLISH' : totalScore >= 50 ? 'NEUTRAL' : 'BEARISH';

  return {
    score: totalScore,
    signal,
    reasoning,
    comps: [
      { label: 'Carry Trade', v: Math.round(carryScore), detail: `${pair.interestDiff.diff.toFixed(2)}% rate differential` },
      { label: 'PPP Alignment', v: Math.round(pppScore), detail: `${pppDev.toFixed(1)}% from fair value` },
      { label: 'Volatility', v: Math.round(volScore), detail: `${pair.volatility.toFixed(1)}% annualized vol` },
      { label: 'Momentum', v: Math.round(trendScore), detail: pair.change24h == null ? '24h change not observed' : `${pair.change24h >= 0 ? '+' : ''}${pair.change24h.toFixed(2)}% 24h` },
    ],
  };
}
