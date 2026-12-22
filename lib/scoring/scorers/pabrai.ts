import 'server-only';

import { Stock, RishiScore } from '../../types';
import { clamp } from '../../utils';
import type { ScoringContext } from '../../consensus/orchestrator';
import { licenseRefusal, SCORER_VERDICT_CONTRACT, noVerdictScore, observed, sectorRefusal, unknownAmong } from './verdictGuards';

/**
 * W4 (founder round-10) saturation fix: every component was a STEP
 * function at thresholds most of the universe passes (field profile on
 * the 916-stock seed: promo >= 50 for 35%, promo >= 30 for 91%,
 * D/E <= 0.5 AND FCF > 0 for 88%), so 35.6% of stocks scored >= 95 and
 * the scorer carried almost no ranking information near the top.
 *
 * The criteria and their directions are UNCHANGED (Pabrai's Dhandho:
 * clone proven businesses with aligned, low-risk owners at prices where
 * uncertainty is priced in) — each component is now a GRADED ramp over
 * the same field, positioned at the data's quantiles so the pass region
 * itself discriminates:
 *   - Clone: 35 at promoter 35%, 0 at 0%, 100 from 57.75% (the ramp's
 *     exact clamp point: 35 + 22.75 x 100/35; was flat 100 for >= 50%)
 *     — pinned by test/scorerBoundaries.test.ts, not the review draft's
 *     "0 at 35%".
 *   - Owner: 0 at 20% → 100 at 60% (was flat 100 for >= 30% — 91%!)
 *   - Low risk: 100 at D/E 0 declining to 0 at D/E 100/45 (~2.22),
 *     x0.6 without FCF
 *   - Uncertainty discount: 100 at P/E 10 → 0 at 40 (was flat 100 <= 20)
 */
export function scorePabrai(input: Stock, ctx?: ScoringContext): RishiScore {
  // P0-3 (founder audit 2026-10-11): THE SECTOR GATE — a lender row is
  // never scored on the metrics its sector does not have (D/E, OPM,
  // FCF, P/NCAV, current ratio); Greenblatt refuses lenders entirely.
  const p03Refusal = sectorRefusal(input, "Pabrai");
  if (p03Refusal) return p03Refusal;

  // P0-2 (founder audit 2026-10-11): a placeholder zero in a required
  // field is UNKNOWN — no verdict, never an interpretation of zero.
  const p02Missing = unknownAmong(input, SCORER_VERDICT_CONTRACT["Pabrai"].required, ctx);
  if (p02Missing.length) return noVerdictScore(SCORER_VERDICT_CONTRACT["Pabrai"], p02Missing);
  // P0-8 (founder directive 2026-10-11): the price-license gate — the
  // LAST refusal before the arithmetic. While the exchange-data license
  // is pending, a price-based framework does not publish verdicts.
  const p08Refusal = licenseRefusal("Pabrai");
  if (p08Refusal) return p08Refusal;
  // P0-2b: the guard proved every required field observed — lift the
  // nullable classes to their observed types for the arithmetic below.
  const s = observed(input);

  const cloneS = clamp(35 + (s.promo - 35) * (100 / 35));
  const ownerS = clamp((s.promo - 20) * 2.5);
  const lowRiskS = clamp(Math.round(clamp(100 - s.de * 45) * (s.fcf > 0 ? 1 : 0.6)));
  const uncertainS = clamp(100 - Math.max(0, s.pe - 10) * (100 / 30));
  const total = cloneS * 0.30 + ownerS * 0.25 + lowRiskS * 0.25 + uncertainS * 0.20;
  return {
    name: 'Pabrai', full: 'Mohnish Pabrai', label: 'Dhandho Cloner',
    score: Math.round(total), scoreRaw: total, origin: 'Global',
    comps: [
      { label: 'Clone Score', v: cloneS, wt: 30, detail: `Promoter ${s.promo}% (cloning insiders)` },
      { label: 'Owner Operator', v: ownerS, wt: 25, detail: `${s.promo}% skin in game` },
      { label: 'Low Risk', v: lowRiskS, wt: 25, detail: `D/E ${s.de.toFixed(2)} · FCF ${s.fcf > 0 ? '+' : '-'}` },
      { label: 'High Uncertainty Discount', v: uncertainS, wt: 20, detail: `P/E ${s.pe} target <10` },
    ],
    insight: `Dhandho: ${s.promo}% promoter · D/E ${s.de.toFixed(2)} · P/E ${s.pe}. ${total >= 75 ? 'Heads I win, tails I do not lose much!' : 'Risk/reward not asymmetric enough.'}`
  };
}
