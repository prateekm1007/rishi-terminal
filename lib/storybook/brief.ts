// P2-STORYBOOK-DOCK: the "AI Brief & Risks" cards — THREE PURE per-asset
// builders over live facts only (signal / near-term risk / filing-or-protocol
// check). A missing input renders the "not observed" sentence; the result is
// `observed: false` so the card is styled as unavailable. No advice wording.
import { istStamp, pctOrDash, quoteText, type WindowFacts } from './facts';
import type { StorybookAsset } from './assetConfig';
import type { Curve } from './yieldShock';
import type { AthFacts, DominanceFacts, Tr } from './hero';

export interface BriefFacts {
  debtToEquity?: number | null; roce?: number | null; revenueCagrPct?: number | null;
  fundamentalsStamp?: { date: string | null; source: string | null } | null;
  window?: WindowFacts | null;
  dominance?: DominanceFacts | null; ath?: AthFacts | null; changePct?: number | null;
  policy?: { usd: number | null; usdDate: string | null; inr: number | null; inrDate: string | null } | null;
  provenance?: { state: string; source: string | null; time: string | null } | null;
  crosses?: { usd: number | null; eur: number | null; gbp: number | null } | null;
  spread?: number | null; metals?: { gold: number | null; silver: number | null } | null;
  curve?: Curve | null; in10y?: number | null;
}
export interface BriefCard { kind: 'signal' | 'risk' | 'check'; title: string; text: string; observed: boolean }

const tenorLines = (curve: Curve) => curve
  .map((p) => `${p.tenor} ${p.yieldPct === null ? '—' : `${p.yieldPct}%`}`)
  .join(' · ');

export function buildBriefCards(asset: StorybookAsset, f: BriefFacts, tr: Tr): BriefCard[] {
  const notObserved = tr('k.notObserved');
  // `observed` is false for every honest unavailable sentence (the UNAVAILABLE
  //  wording included) — the card styles as unavailable, never as a finding.
  const card = (kind: BriefCard['kind'], text: string | null, observed = text !== null): BriefCard =>
    ({ kind, title: tr(`k.${kind}`), text: text ?? notObserved, observed: text !== null && observed });
  const ok = (v: number | null | undefined): v is number => v !== null && v !== undefined && Number.isFinite(v);
  let checkObserved = true;

  let signal: string | null = null, risk: string | null = null, check: string | null = null;
  const w = f.window;
  const pos = w && w.positionPct !== null ? tr('k.windowHigh', { pos: String(w.positionPct), low: quoteText(asset, w.low), high: quoteText(asset, w.high) }) : null;
  const curve = f.curve ?? [];
  const y10 = curve.find((p) => p.tenor === '10Y')?.yieldPct ?? null, y2 = curve.find((p) => p.tenor === '2Y')?.yieldPct ?? null;
  const slope = y10 !== null && y2 !== null ? Number((y10 - y2).toFixed(4)) : null;

  switch (asset) {
    case 'stocks':
      const de = f.debtToEquity, rk = f.roce, rv = f.revenueCagrPct;
      signal = ok(rk) && ok(rv) && ok(de) ? tr('k.roce', { roce: rk.toFixed(1), rev: pctOrDash(rv).replace('%', ''), de: de.toFixed(2) }) : null;
      risk = ok(de) ? tr('k.de', { de: de.toFixed(2) }) : (pos ?? null);
      check = f.fundamentalsStamp && (f.fundamentalsStamp.date || f.fundamentalsStamp.source)
        ? tr('k.fundamentalsStamp', { date: f.fundamentalsStamp.date ?? '—', source: f.fundamentalsStamp.source ?? '—' }) : (checkObserved = false, tr('k.filingNotWired'));
      break;
    case 'crypto':
      signal = f.dominance && f.dominance.value !== null
        ? tr('k.dominance', { value: String(f.dominance.value), source: f.dominance.live ? (f.dominance.source ?? '—') : tr('modules.reference') }) : (pos ?? null);
      risk = f.ath && f.ath.fromAthPct !== null
        ? tr('k.athRisk', { fromAth: pctOrDash(f.ath.fromAthPct), change: pctOrDash(f.changePct) }) : (ok(f.changePct) ? tr('k.change', { change: pctOrDash(f.changePct) }) : null);
      checkObserved = false;
      check = tr('k.supplyNotInDataset');
      break;
    case 'forex':
      signal = ok(f.changePct) ? tr('k.rate', { rate: '—', change: pctOrDash(f.changePct) }) : (pos ?? null);
      risk = w && w.fromHighPct !== null ? tr('k.drawdown', { dd: Math.abs(w.fromHighPct).toFixed(2) }) : null;
      check = f.policy && (f.policy.usd !== null || f.policy.inr !== null)
        ? tr('k.policy', { usd: f.policy.usd === null ? '—' : f.policy.usd.toFixed(2), usdDate: f.policy.usdDate ?? '—', inr: f.policy.inr === null ? '—' : f.policy.inr.toFixed(2), inrDate: f.policy.inrDate ?? '—' }) : null;
      break;
    case 'commodities':
      signal = f.metals && (f.metals.gold !== null || f.metals.silver !== null)
        ? tr('k.metalsMove', { gold: pctOrDash(f.metals.gold), silver: pctOrDash(f.metals.silver) }) : (ok(f.changePct) ? tr('k.change', { change: pctOrDash(f.changePct) }) : null);
      risk = f.spread !== null && f.spread !== undefined ? tr('k.gold', { gold: pctOrDash(f.metals?.gold), spread: f.spread.toFixed(2) }) : (pos ?? null);
      check = f.provenance ? tr('k.provenance', { state: f.provenance.state, source: f.provenance.source ?? '—', time: istStamp(f.provenance.time) ?? '—' }) : null;
      break;
    case 'bonds':
      signal = y10 !== null ? tr('k.yieldLevel', { tenor: 'US 10Y', y: y10.toFixed(2), slope: slope === null ? '—' : slope.toFixed(2) }) : null;
      risk = slope !== null ? tr('k.slopeRisk', { slope: slope.toFixed(2), y10: y10 === null ? '—' : y10.toFixed(2) }) : null;
      check = ok(f.in10y) && y10 !== null ? tr('k.inGap', { gap: (y10 - (f.in10y as number)).toFixed(2) })
        : curve.some((p) => p.yieldPct !== null) ? tr('k.yieldsStamp', { lines: tenorLines(curve) }) : null;
      break;
  }
  void f.crosses;
  return [card('signal', signal), card('risk', risk), card('check', check, checkObserved)];
}
