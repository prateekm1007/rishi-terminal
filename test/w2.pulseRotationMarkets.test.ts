// PR-W2 (49e8b5ff): /pulse Sector Rotation monotonic bias + Currency
// no-exposure honesty (all locale datasets) and Markets regime parity
// (one classify function for cards + Global Regime Map, observed-only
// flow counts, exact as-of date instead of a bare "24h").
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { SECTOR_ROTATION as EN_ROTATION, CURRENCY_SENSITIVITY as EN_CURRENCY } from '../data/economyPlus/macroData';
import { SECTOR_ROTATION as HI_ROTATION, CURRENCY_SENSITIVITY as HI_CURRENCY } from '../data/economyPlus/macroData.hi';
import { SECTOR_ROTATION as BN_ROTATION, CURRENCY_SENSITIVITY as BN_CURRENCY } from '../data/economyPlus/macroData.bn';
import { SECTOR_ROTATION as MR_ROTATION, CURRENCY_SENSITIVITY as MR_CURRENCY } from '../data/economyPlus/macroData.mr';
import { SECTOR_ROTATION as TE_ROTATION, CURRENCY_SENSITIVITY as TE_CURRENCY } from '../data/economyPlus/macroData.te';
import { SECTOR_ROTATION as TA_ROTATION, CURRENCY_SENSITIVITY as TA_CURRENCY } from '../data/economyPlus/macroData.ta';
import {
  classifyMarketRegime,
  flowForRegime,
  summarizeFlows,
  netFlowLabel,
  formatAsOfIST,
} from '../lib/pulse/marketsRegime';

type Rot = { sector: string; consensus: number; forwardBias: string; biasColor: string };
type Cur = {
  sector: string; revenueExposure: string; costExposure: string;
  inrDepreciation1pct: number; inrAppreciation1pct: number;
  netBias: string; biasColor: string;
};

const ROTATIONS: Record<string, Rot[]> = {
  en: EN_ROTATION as unknown as Rot[],
  hi: HI_ROTATION as unknown as Rot[],
  bn: BN_ROTATION as unknown as Rot[],
  mr: MR_ROTATION as unknown as Rot[],
  te: TE_ROTATION as unknown as Rot[],
  ta: TA_ROTATION as unknown as Rot[],
};
const CURRENCIES: Record<string, Cur[]> = {
  en: EN_CURRENCY as unknown as Cur[],
  hi: HI_CURRENCY as unknown as Cur[],
  bn: BN_CURRENCY as unknown as Cur[],
  mr: MR_CURRENCY as unknown as Cur[],
  te: TE_CURRENCY as unknown as Cur[],
  ta: TA_CURRENCY as unknown as Cur[],
};
const NEUTRAL_WORD: Record<string, string> = {
  en: 'Neutral', hi: 'तटस्थ', bn: 'Neutral', mr: 'Neutral', te: 'Neutral', ta: 'Neutral',
};

describe('W2 rotation: one monotonic consensus→bias mapping (all locales)', () => {
  it('en: equal consensus gets equal bias; no outranking (Auto/FMCG 65, Energy 62, Metals 49 = Realty 48)', () => {
    const by = Object.fromEntries(EN_ROTATION.map((s) => [s.sector, s]));
    expect(by['Auto'].forwardBias).toBe(by['FMCG'].forwardBias);
    expect(by['Auto'].forwardBias).toBe('Supportive');
    expect(by['FMCG'].biasColor).toBe('#10B981');
    expect(by['Energy'].forwardBias).toBe('Neutral');
    expect(by['Energy'].biasColor).toBe('#F59E0B');
    expect(by['Metals']?.forwardBias ?? by['Metal'].forwardBias).toBe('Critical');
    expect(by['Realty'].forwardBias).toBe('Critical');
    expect(by['Realty'].biasColor).toBe('#F97316');
  });

  it('en: sector names match the breadth API labels (Metal / Infra, not Metals / Infrastructure)', () => {
    const names = EN_ROTATION.map((s) => s.sector);
    expect(names).toContain('Metal');
    expect(names).toContain('Infra');
    expect(names).not.toContain('Metals');
    expect(names).not.toContain('Infrastructure');
  });

  it.each(Object.entries(ROTATIONS))('%s: sorted by consensus, bias labels form contiguous groups (max 3) and equal consensus ⇒ equal bias+color', (_loc, rows) => {
    const sorted = [...rows].sort((a, b) => a.consensus - b.consensus);
    const groups: string[] = [];
    for (const r of sorted) {
      if (groups[groups.length - 1] !== r.forwardBias) groups.push(r.forwardBias);
    }
    expect(new Set(groups).size).toBe(groups.length); // no label reappears after leaving it
    expect(groups.length).toBeLessThanOrEqual(3);
    const byConsensus = new Map<number, Set<string>>();
    const colorByBias = new Map<string, Set<string>>();
    for (const r of rows) {
      byConsensus.set(r.consensus, new Set([...(byConsensus.get(r.consensus) ?? []), r.forwardBias]));
      colorByBias.set(r.forwardBias, new Set([...(colorByBias.get(r.forwardBias) ?? []), r.biasColor]));
    }
    for (const biases of byConsensus.values()) expect(biases.size).toBe(1);
    for (const colors of colorByBias.values()) expect(colors.size).toBe(1);
  });
});

describe('W2 currency: no-exposure rows carry no fabricated FX sensitivity (all locales)', () => {
  it.each(Object.entries(CURRENCIES))('%s: REV None + COST None ⇒ 0.0 sensitivity, neutral bias, amber', (loc, rows) => {
    const isNone = (v: string) => v === 'None' || v.includes('कोई नहीं');
    const target = rows.find((r) => isNone(r.revenueExposure) && isNone(r.costExposure));
    expect(target, `${loc} must have the no-exposure row`).toBeTruthy();
    expect(target!.inrDepreciation1pct).toBe(0);
    expect(target!.inrAppreciation1pct).toBe(0);
    expect(target!.netBias).toBe(NEUTRAL_WORD[loc]);
    expect(target!.biasColor).toBe('#F59E0B');
  });
});

describe('W2 markets: single regime classifier for cards and the regime map', () => {
  it('thresholds are the card thresholds, shared verbatim', () => {
    expect(classifyMarketRegime(2)).toBe('Risk-On');
    expect(classifyMarketRegime(1.5)).toBe('Cautious');
    expect(classifyMarketRegime(0.51)).toBe('Cautious');
    expect(classifyMarketRegime(0.5)).toBe('Neutral');
    expect(classifyMarketRegime(0)).toBe('Neutral');
    expect(classifyMarketRegime(-0.5)).toBe('Neutral');
    expect(classifyMarketRegime(-0.51)).toBe('Defensive');
    expect(classifyMarketRegime(-1.5)).toBe('Defensive');
    expect(classifyMarketRegime(-1.51)).toBe('Risk-Off');
    expect(classifyMarketRegime(null)).toBe('Unavailable');
    expect(classifyMarketRegime(undefined)).toBe('Unavailable');
    expect(classifyMarketRegime(Number.NaN)).toBe('Unavailable');
  });

  it('every card regime has exactly one flow word', () => {
    expect(flowForRegime('Risk-On')).toBe('Inflow');
    expect(flowForRegime('Cautious')).toBe('Moderate In');
    expect(flowForRegime('Neutral')).toBe('Sideways');
    expect(flowForRegime('Defensive')).toBe('Moderate Out');
    expect(flowForRegime('Risk-Off')).toBe('Outflow');
    expect(flowForRegime('Unavailable')).toBe('—');
  });

  it('flow counts cover observed markets only — missing is never "neutral"', () => {
    const s = summarizeFlows([2, -2, 0.2, null, undefined]);
    expect(s).toMatchObject({ observed: 3, missing: 2, inflows: 1, outflows: 1, neutral: 1 });
    expect(netFlowLabel(s)).toBe('Balanced Flow');
    expect(netFlowLabel(summarizeFlows([2, 1, -0.2]))).toBe('Net Global Inflow');
    expect(netFlowLabel(summarizeFlows([-2, -1]))).toBe('Net Global Outflow');
    expect(netFlowLabel(summarizeFlows([null, null]))).toBe('Unavailable');
  });

  it('as-of renders the IST calendar date of the observation, never a bare duration', () => {
    expect(formatAsOfIST('2026-12-23T04:05:00Z')).toBe('23 Dec 2026');
    expect(formatAsOfIST('2026-12-23T19:00:00Z')).toBe('24 Dec 2026'); // 00:30 IST next day
    expect(formatAsOfIST(null)).toBeNull();
    expect(formatAsOfIST(undefined)).toBeNull();
    expect(formatAsOfIST('not-a-date')).toBeNull();
  });

  it('WorldMarketsGrid uses the shared classifier and never coerces a missing change to 0', () => {
    const src = readFileSync(resolve(__dirname, '../components/markets/WorldMarketsGrid.tsx'), 'utf8');
    expect(src).toContain('classifyMarketRegime');
    expect(src).toContain('classifyMarketRegime(avgChange)');
    expect(src).not.toContain('changePercent24h ?? 0');
    expect(src).toContain('vs prev close');
  });
});
