// P4-SECONDARY-ROUTES: the Portfolio Lab story-arc headline, the
// Diversification Shield sleeve mapping and the Munger/Greenblatt
// conviction pick. PURE — every number comes from the caller's own
// portfolio data; an unobserved input renders an honest fallback, never 0.

export const SHIELD_MIN_PCT = 0;
export const SHIELD_MAX_PCT = 50;

/**
 * ASSUMPTION (stated in the UI, not a measured allocation): the shield is
 * split between an India 10Y G-Sec sleeve and Gold at a FIXED 70/30 ratio.
 */
export const SHIELD_GSEC_SHARE = 0.7;
export const SHIELD_GOLD_SHARE = 1 - SHIELD_GSEC_SHARE;

export const SHIELD_ASSUMPTION_TEXT =
  'Shield split assumption: 70% India 10Y G-Sec / 30% Gold (fixed ratio, illustrative)';

export interface SleeveInput {
  label: string;
  /** Market value of the sleeve; null = not observed (unpriced holding). */
  value: number | null;
}

export interface Sleeve {
  label: string;
  /** Percent of the simulated book, or null when the book is not priced. */
  pct: number | null;
}

export interface ShieldMapping {
  sleeves: Sleeve[];
  /** The clamped shield share in percent (0–50). */
  shieldPct: number;
  /** True when the book's total value is unknown → every pct is null. */
  available: boolean;
}

const round1 = (n: number) => Math.round(n * 10) / 10;

export function clampShieldPct(pct: number): number {
  if (!Number.isFinite(pct)) return SHIELD_MIN_PCT;
  return Math.min(SHIELD_MAX_PCT, Math.max(SHIELD_MIN_PCT, pct));
}

/**
 * Maps portfolio weights + shield share into sleeves: each holding keeps its
 * share of the (1 − shield) equity part; the shield becomes G-Sec + Gold.
 * Holdings with null value are listed with pct null (not coerced to 0).
 */
export function mapShieldSleeves(holdings: SleeveInput[], shieldPct: number): ShieldMapping {
  const shield = clampShieldPct(shieldPct);
  const known = holdings.filter(h => h.value !== null && Number.isFinite(h.value) && (h.value as number) > 0);
  const total = known.reduce((s, h) => s + (h.value as number), 0);
  const priced = holdings.length > 0 && known.length === holdings.length && total > 0;
  if (!priced) {
    return {
      shieldPct: shield,
      available: false,
      sleeves: holdings.map(h => ({ label: h.label, pct: null })),
    };
  }
  const equityShare = 100 - shield;
  const sleeves: Sleeve[] = holdings.map(h => {
    const v = h.value as number;
    return { label: h.label, pct: round1((v / total) * equityShare) };
  });
  if (shield > 0) {
    sleeves.push({ label: 'India 10Y G-Sec', pct: round1(shield * SHIELD_GSEC_SHARE) });
    sleeves.push({ label: 'Gold', pct: round1(shield * SHIELD_GOLD_SHARE) });
  }
  return { sleeves, shieldPct: shield, available: true };
}

export interface HeadlineInput {
  holdingsCount: number;
  /** The top winner by P&L %, or null when nothing is priced. */
  best: { symbol: string; plPct: number | null } | null;
  /** Top-5 concentration in percent of value, or null when unobserved. */
  top5Pct: number | null;
}

export type HeadlineState = 'empty' | 'unpriced' | 'ready' | 'partial';

export interface LabHeadline {
  text: string;
  state: HeadlineState;
}

const fmtPct = (p: number) => `${p >= 0 ? '+' : ''}${p.toFixed(1)}%`;

/** Story-arc headline from the portfolio's own data; honest fallbacks. */
export function buildLabHeadline(i: HeadlineInput): LabHeadline {
  if (i.holdingsCount <= 0) {
    return { state: 'empty', text: 'Your Portfolio is Empty — add a holding to start its story.' };
  }
  if (i.best === null || i.top5Pct === null) {
    return {
      state: 'unpriced',
      text: `Your ${i.holdingsCount} holding${i.holdingsCount === 1 ? '' : 's'} ${i.holdingsCount === 1 ? 'is' : 'are'} not priced yet — live quotes unavailable, nothing is estimated.`,
    };
  }
  if (i.best.plPct === null) {
    return { state: 'partial', text: `${i.best.symbol} leads your book; its P&L is not observed yet. Top 5 holdings carry ${i.top5Pct.toFixed(0)}% of value.` };
  }
  return {
    state: 'ready',
    text: `${i.best.symbol} leads your book at ${fmtPct(i.best.plPct)}; your top 5 holdings carry ${i.top5Pct.toFixed(0)}% of value — concentration risk is ${i.top5Pct >= 60 ? 'high' : i.top5Pct >= 40 ? 'moderate' : 'contained'}.`,
  };
}

const MUNGER = 'Munger';
const GREENBLATT = 'Greenblatt';

export interface VerdictLike {
  name: string;
  score: number | null;
}

export interface ConvictionPick {
  munger: number | null;
  greenblatt: number | null;
  /** False when no verdict set reached the caller at all. */
  available: boolean;
}

/** Munger vs Greenblatt conviction from an EXISTING full verdict set. */
export function pickConviction(verdicts: VerdictLike[] | null | undefined): ConvictionPick {
  if (!verdicts || verdicts.length === 0) return { munger: null, greenblatt: null, available: false };
  const find = (name: string) => verdicts.find(v => v.name === name)?.score ?? null;
  return { munger: find(MUNGER), greenblatt: find(GREENBLATT), available: true };
}

/** Descriptive read of the two scores — never advice. */
export function convictionRead(c: ConvictionPick): string {
  if (!c.available) return 'not available';
  if (c.munger === null || c.greenblatt === null) return 'not available';
  const diff = c.munger - c.greenblatt;
  if (Math.abs(diff) <= 10) return 'aligned';
  return diff > 0 ? 'Munger more convinced' : 'Greenblatt more convinced';
}
