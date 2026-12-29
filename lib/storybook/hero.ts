// P2-STORYBOOK-DOCK: the Story Mode hero, the verdict badge and the three
// chapter beats — PURE functions of live facts. Every sentence is a template
// in messages/{en,hi}.json (namespace `storybook`) rendered through the
// caller's `tr`; clauses whose input is missing are DROPPED (hero) or say
// "not observed" (beats). Nothing is invented; no clock, no randomness.
import type { PresentationState } from '@/lib/pricePresentation';
import { istStamp, pctOrDash, plainPct, priceText, quoteText, type WindowFacts } from './facts';
import type { StorybookAsset } from './assetConfig';
import type { Curve } from './yieldShock';

export interface Clause { template: string; params: Record<string, string> }
/** `tr('c.price', { name })` → the rendered sentence. */
export type Tr = (key: string, params?: Record<string, string>) => string;

export interface QuoteFacts {
  price: number | null; changePct: number | null; changeAbs: number | null;
  observedAt: string | null; source: string | null;
  state: PresentationState;
}
export interface DominanceFacts { value: number | null; live: boolean; source: string | null; asOf: string | null }
export interface AthFacts { fromAthPct: number | null; ath: number | null }
export interface Ma200Facts { price: number | null; ma: number | null }
export interface CrossesFacts { usd: number | null; eur: number | null; gbp: number | null }
export interface MetalsFacts { gold: number | null; silver: number | null }

export interface HeroInput {
  name: string; symbol: string;
  quote: QuoteFacts | null;
  /** From the 1Y observation series (windowFacts) — never a registry band. */
  window: WindowFacts | null;
  dominance?: DominanceFacts | null;
  ath?: AthFacts | null;
  ma200?: Ma200Facts | null;
  curve?: Curve | null;
  crosses?: CrossesFacts | null;
  spread?: number | null;
  metals?: MetalsFacts | null;
}
export interface HeroNarrative { headline: string; clauses: string[]; observedAt: string | null }

function rangeClause(w: WindowFacts | null, fmt: (v: number | null) => string): Clause | null {
  if (!w || w.positionPct === null) return null;
  return { template: 'c.range52', params: { low: fmt(w.low), high: fmt(w.high), pos: String(w.positionPct) } };
}
function curveParams(curve: Curve) {
  const at = (t: string) => { const y = curve.find((p) => p.tenor === t)?.yieldPct; return y === null || y === undefined ? '—' : String(y); };
  return { y2: at('2Y'), y5: at('5Y'), y10: at('10Y'), y30: at('30Y') };
}

export function buildHero(asset: StorybookAsset, input: HeroInput, tr: Tr): HeroNarrative {
  const q = input.quote;
  const price = q && q.price !== null && Number.isFinite(q.price) ? q.price : null;
  const change = q ? q.changePct : null;
  const headline = price === null
    ? tr('c.noQuote', { name: input.name })
    : tr(change === null ? 'c.priceNoChange' : 'c.price', {
        name: input.name, price: quoteText(asset, price),
        change: pctOrDash(change), time: istStamp(q?.observedAt) ?? '—', source: q?.source ?? '—',
      });
  const clauses: Clause[] = [];
  const r = rangeClause(input.window, (v) => quoteText(asset, v));
  if (r) clauses.push(r);
  switch (asset) {
    case 'crypto': {
      const d = input.dominance;
      if (d && d.value !== null) clauses.push(d.live
        ? { template: 'c.dominanceLive', params: { value: plainPct(d.value), source: d.source ?? '—', date: istStamp(d.asOf) ?? d.asOf ?? '—' } }
        : { template: 'c.dominanceRef', params: { value: plainPct(d.value) } });
      const a = input.ath;
      if (a && a.fromAthPct !== null) clauses.push({ template: 'c.ath', params: { fromAth: pctOrDash(a.fromAthPct), ath: a.ath === null ? '—' : priceText('usd-crypto', a.ath) } });
      const m = input.ma200;
      if (m && m.price !== null && m.ma !== null) clauses.push({ template: 'c.ma200', params: { side: tr(m.price >= m.ma ? 'c.above' : 'c.below'), ma: priceText('usd-crypto', m.ma) } });
      break;
    }
    case 'forex': {
      const c = input.crosses;
      if (c && (c.usd !== null || c.eur !== null || c.gbp !== null)) {
        clauses.push({ template: 'c.inrCross', params: { usd: priceText('fx-rate', c.usd), eur: priceText('fx-rate', c.eur), gbp: priceText('fx-rate', c.gbp) } });
      }
      break;
    }
    case 'commodities': {
      const s = input.spread;
      if (s !== null && s !== undefined) clauses.push({ template: 'c.spread', params: { spread: s.toFixed(2) } });
      const mt = input.metals;
      if (mt && (mt.gold !== null || mt.silver !== null)) clauses.push({ template: 'c.metals', params: { gold: pctOrDash(mt.gold), silver: pctOrDash(mt.silver) } });
      break;
    }
    case 'bonds': {
      const curve = input.curve ?? [];
      if (curve.some((p) => p.yieldPct !== null)) clauses.push({ template: 'c.usCurve', params: curveParams(curve) });
      const y10 = curve.find((p) => p.tenor === '10Y')?.yieldPct ?? null, y2 = curve.find((p) => p.tenor === '2Y')?.yieldPct ?? null;
      if (y10 !== null && y2 !== null) clauses.push({ template: 'c.slope', params: { slope: (y10 - y2).toFixed(2) } });
      break;
    }
    default: break; // stocks: the 200-D MA is not computed by any stock feed — no clause
  }
  return { headline, clauses: clauses.map((c) => tr(c.template, c.params)), observedAt: q?.observedAt ?? null };
}

export interface VerdictInput { allowed: boolean; score: number | null; scoresCount: number }
export function buildVerdictBadge(v: VerdictInput, tr: Tr): { tone: 'score' | 'none'; text: string; scoresCount: number } {
  return v.allowed && v.score !== null
    ? { tone: 'score', text: `${v.score}/100`, scoresCount: v.scoresCount }
    : { tone: 'none', text: tr('v.noVerdict'), scoresCount: 0 };
}

export interface ChapterFacts {
  name: string; quote: QuoteFacts | null; window: WindowFacts | null;
  dominance?: DominanceFacts | null; ma200?: Ma200Facts | null;
  debtToEquity?: number | null; roce?: number | null; revenueCagrPct?: number | null;
  ath?: AthFacts | null; changePct?: number | null;
  slope?: number | null; spread?: number | null; metals?: MetalsFacts | null;
}
export interface ChapterBeat { title: string; text: string }

export function buildChapterBeats(asset: StorybookAsset, f: ChapterFacts, tr: Tr): ChapterBeat[] {
  const notObserved = tr('b.notObserved', { name: f.name });
  const q = f.quote;
  const price = q && q.price !== null ? quoteText(asset, q.price) : null;
  const stand = price !== null
    ? tr('b.standText', { price, change: pctOrDash(q?.changePct), time: istStamp(q?.observedAt) ?? '—' })
    : notObserved;
  const w = f.window;
  const range = w && w.positionPct !== null ? tr('b.rangeText', { low: quoteText(asset, w.low), high: quoteText(asset, w.high), pos: String(w.positionPct) }) : null;
  const slope = f.slope !== null && f.slope !== undefined ? tr('b.slopeText', { slope: f.slope.toFixed(2) }) : null;
  let cycle: string;
  switch (asset) {
    case 'crypto': {
      const d = f.dominance;
      cycle = d && d.value !== null ? tr('b.dominanceText', { value: plainPct(d.value), source: d.live ? (d.source ?? '—') : tr('modules.reference') }) : (range ?? notObserved);
      break;
    }
    case 'bonds': cycle = slope ?? notObserved; break;
    default: cycle = range ?? notObserved;
  }
  let risk: string;
  switch (asset) {
    case 'stocks':
      risk = f.debtToEquity !== null && f.debtToEquity !== undefined && f.roce !== null && f.roce !== undefined && f.revenueCagrPct !== null && f.revenueCagrPct !== undefined
        ? tr('b.deText', { de: f.debtToEquity.toFixed(2), roce: f.roce.toFixed(1), rev: pctOrDash(f.revenueCagrPct).replace('%', '') }) : notObserved;
      break;
    case 'crypto':
      risk = f.ath && f.ath.fromAthPct !== null ? tr('b.athText', { fromAth: pctOrDash(f.ath.fromAthPct) }) : notObserved;
      break;
    case 'forex':
      risk = f.changePct !== null && f.changePct !== undefined ? tr('b.changeText', { change: pctOrDash(f.changePct) }) : notObserved;
      break;
    case 'commodities':
      risk = f.spread !== null && f.spread !== undefined ? tr('b.spreadText', { spread: f.spread.toFixed(2) })
        : f.metals && (f.metals.gold !== null || f.metals.silver !== null) ? tr('b.metalsText', { gold: pctOrDash(f.metals.gold), silver: pctOrDash(f.metals.silver) }) : notObserved;
      break;
    default: risk = slope ?? notObserved;
  }
  return [
    { title: tr('b.stand'), text: stand },
    { title: tr('b.cycle'), text: cycle },
    { title: tr('b.risk'), text: risk },
  ];
}
