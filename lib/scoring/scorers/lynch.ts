import 'server-only';

import { Stock, RishiScore } from '../../types';
import { clamp } from '../../utils';
import type { ScoringContext } from '../../consensus/orchestrator';
import { licenseRefusal, SCORER_VERDICT_CONTRACT, noVerdictScore, observed, sectorRefusal, unknownAmong } from './verdictGuards';

export function scoreLynch(input: Stock, ctx?: ScoringContext): RishiScore {
  // P0-3 (founder audit 2026-10-11): THE SECTOR GATE — a lender row is
  // never scored on the metrics its sector does not have (D/E, OPM,
  // FCF, P/NCAV, current ratio); Greenblatt refuses lenders entirely.
  const p03Refusal = sectorRefusal(input, "Lynch");
  if (p03Refusal) return p03Refusal;

  // P0-2 (founder audit 2026-10-11): a placeholder zero in a required
  // field is UNKNOWN — no verdict, never an interpretation of zero.
  const p02Missing = unknownAmong(input, SCORER_VERDICT_CONTRACT["Lynch"].required, ctx);
  if (p02Missing.length) return noVerdictScore(SCORER_VERDICT_CONTRACT["Lynch"], p02Missing);
  // P0-8 (founder directive 2026-10-11): the price-license gate — the
  // LAST refusal before the arithmetic. While the exchange-data license
  // is pending, a price-based framework does not publish verdicts.
  const p08Refusal = licenseRefusal("Lynch");
  if (p08Refusal) return p08Refusal;
  // P0-2b: the guard proved every required field observed — lift the
  // nullable classes to their observed types for the arithmetic below.
  const s = observed(input);

  const peg = s.pe / Math.max(1, s.epscagr);
  const pegS = clamp(peg <= 1 ? 100 : peg <= 1.5 ? 70 : Math.max(0, 100 - (peg - 1) * 50));
  const gS = clamp(s.epscagr >= 15 ? 100 : s.epscagr * 6.67);
  const cfS = s.fcf > 0 ? 100 : 0;
  const stS = clamp(s.revcagr >= 12 ? 100 : s.revcagr * 8.33);
  const total = pegS * 0.30 + gS * 0.25 + cfS * 0.20 + stS * 0.15 + 50 * 0.10;
  return {
    name: 'Lynch', full: 'Peter Lynch', label: 'GARP',
    score: Math.round(total), scoreRaw: total, origin: 'Global',
    comps: [
      { label: 'PEG Ratio', v: pegS, wt: 30, detail: `PEG ${peg.toFixed(2)} (P/E ${s.pe} ÷ ${s.epscagr}% growth)` },
      { label: 'EPS Growth Rate', v: gS, wt: 25, detail: `${s.epscagr}% CAGR target >15%` },
      { label: 'Free Cash Flow', v: cfS, wt: 20, detail: `${Math.round(s.fcf / 1000)}K Cr ${s.fcf > 0 ? 'positive' : 'negative'}` },
      { label: 'Revenue Story', v: stS, wt: 15, detail: `${s.revcagr}% revenue growth` },
      { label: 'Neutral Base', v: 50, wt: 10, detail: 'design constant — the scorer holds a neutral 50 at 10% weight (S2-05: published, not hidden)' },
    ],
    insight: `PEG ${peg.toFixed(2)} · EPS CAGR ${s.epscagr}% · Rev ${s.revcagr}%. ${peg <= 1 ? "Paying below 1x for growth — Lynch sweet spot." : peg <= 1.5 ? "Reasonable GARP." : "Growth not worth the price."}`
  };
}
