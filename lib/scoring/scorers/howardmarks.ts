import 'server-only';

import { Stock, RishiScore } from '../../types';
import { clamp } from '../../utils';
import type { ScoringContext } from '../../consensus/orchestrator';
import { licenseRefusal, SCORER_VERDICT_CONTRACT, noVerdictScore, observed, sectorRefusal, unknownAmong } from './verdictGuards';

export function scoreHowardMarks(input: Stock, ctx?: ScoringContext): RishiScore {
  // P0-3 (founder audit 2026-10-11): THE SECTOR GATE — a lender row is
  // never scored on the metrics its sector does not have (D/E, OPM,
  // FCF, P/NCAV, current ratio); Greenblatt refuses lenders entirely.
  const p03Refusal = sectorRefusal(input, "Howard Marks");
  if (p03Refusal) return p03Refusal;

  // P0-2 (founder audit 2026-10-11): a placeholder zero in a required
  // field is UNKNOWN — no verdict, never an interpretation of zero.
  const p02Missing = unknownAmong(input, SCORER_VERDICT_CONTRACT["Howard Marks"].required, ctx);
  if (p02Missing.length) return noVerdictScore(SCORER_VERDICT_CONTRACT["Howard Marks"], p02Missing);
  // P0-8 (founder directive 2026-10-11): the price-license gate — the
  // LAST refusal before the arithmetic. While the exchange-data license
  // is pending, a price-based framework does not publish verdicts.
  const p08Refusal = licenseRefusal("Howard Marks");
  if (p08Refusal) return p08Refusal;
  // P0-2b: the guard proved every required field observed — lift the
  // nullable classes to their observed types for the arithmetic below.
  const s = observed(input);

  const cycleScore = s.de <= 0.5 && s.pe <= 20 ? 100 : s.de > 2 || s.pe > 50 ? 20 : clamp(50 + (s.de <= 1.5 ? 25 : 0) + (s.pe <= 30 ? 25 : 0));
  const safetyScore = s.fcf > 0 && s.roe > 10 ? 100 : s.fcf > 0 ? 70 : 30;
  const asymmetryScore = (s.price / s.bvps) <= 1.5 ? 100 : (s.price / s.bvps) <= 3 ? 70 : clamp(100 - (s.price / s.bvps - 3) * 20);
  const opportunityScore = s.mktcap >= 100000 && s.mktcap <= 500000 ? 100 : clamp(50 + (s.mktcap >= 50000 ? 25 : 0) + (s.mktcap <= 800000 ? 25 : 0));
  const total = cycleScore * 0.30 + safetyScore * 0.25 + asymmetryScore * 0.25 + opportunityScore * 0.20;
  return { name: 'Howard Marks', full: 'Howard Marks', label: 'Risk Cycle', score: Math.round(total), scoreRaw: total, origin: 'Global', comps: [ { label: 'Cycle Position', v: cycleScore, wt: 30, detail: `Debt ${s.de}` }, { label: 'Safety Margin', v: safetyScore, wt: 25, detail: `FCF positive` }, { label: 'Asymmetric Payoff', v: asymmetryScore, wt: 25, detail: `P/B ${(s.price/s.bvps).toFixed(1)}x` }, { label: 'Market Opp', v: opportunityScore, wt: 20, detail: `Mktcap good` } ], insight: `Risk cycle analysis. ${total >= 75 ? 'Heads I win' : 'Unfavorable'}` };
}