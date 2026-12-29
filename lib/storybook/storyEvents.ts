// P2-STORYBOOK-DOCK: pure Story-Strip maths. Dots come from exactly two
// real sources: (1) turning points computed over the fetched series and
// (2) dated news records the SAME /api/news aggregation already carries,
// matched to the symbol. Nothing is fabricated; no clock, no randomness.
import { istDate } from './facts';
import type { FeedCategory, StorybookAsset } from './assetConfig';
import { rollUpAskRishiContext } from './askRishi';

export interface TurnPoint { t: number; v: number; kind: 'high' | 'low' }
/** The Story chart's box in viewBox units and its pad (the same numbers StoryMode draws with). */
export const STORY_CHART_LAYOUT = { w: 600, h: 220, pad: 22 } as const;
/** Chart-dot contract (P2 follow-up, live BTC 1M chart showed 90+ overlapping dots):
 *  the visible dot is a 24x24 CSS-px button (.sb-dot) and the box is ≥ 308 CSS px wide
 *  on mobile, so one viewBox unit ≈ 0.51 CSS px there — two dots do not overlap when
 *  they sit ≥ 47 units apart on at least one axis. At most 8 turning-point dots. */
export const TURN_MAX_DOTS = 8;
export const TURN_MIN_SEP_UNITS = 47;
/** Local extrema of a series (strict on the left, non-strict on the right so
 *  a flat run yields one point). The neighbourhood is bounded by the series
 *  length so a short series still yields honest points. */
export function turningPoints(points: ReadonlyArray<{ t: number; v: number }>, window = 5): TurnPoint[] {
  const valid = (Array.isArray(points) ? points : []).filter((p) => p && Number.isFinite(p.t) && Number.isFinite(p.v));
  const n = valid.length;
  if (n < 3) return [];
  const k = Math.max(1, Math.min(window, Math.floor((n - 1) / 2)));
  const out: TurnPoint[] = [];
  for (let i = k; i + k < n; i++) {
    const v = valid[i].v;
    let high = true, low = true;
    for (let j = 1; j <= k; j++) {
      const a = valid[i - j].v, b = valid[i + j].v;
      if (!(v > a && v >= b)) high = false;
      if (!(v < a && v <= b)) low = false;
    }
    if (high) out.push({ t: valid[i].t, v, kind: 'high' });
    else if (low) out.push({ t: valid[i].t, v, kind: 'low' });
  }
  return out;
}

export interface NewsItemLike {
  id: string; headline: string; summary?: string | null; source: string;
  tags?: string[] | null; pubDate: string; url?: string | null;
}
export interface StoryEvent {
  id: string; headline: string; source: string; url: string | null;
  /** Verbatim upstream pubDate. */
  pubDate: string | null;
  /** Parsed epoch ms, or null when the upstream disclosed no parsable date. */
  t: number | null;
  category: FeedCategory;
}
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const CLASSIFIERS: Record<Exclude<FeedCategory, 'News'>, RegExp> = {
  Filings: /filing|annual report|exchange filing|disclosure|prospectus/i,
  Dividend: /dividend|buyback/i,
  Earnings: /\bQ[1-4]\b|quarter|results?|earnings|\bPAT\b|net profit|revenue/i,
  Macro: /\bFed\b|rate hike|rate cut|inflation|\bETF\b|\bSEC\b|regulat|macro|treasury|\bCPI\b|\bFOMC\b/i,
  'On-Chain': /on-chain|onchain|whale|supply|halving|hashrate|wallet|staking|network|validator/i,
  Sentiment: /fear|greed|sentiment|momentum|rally|sell-?off|liquidat/i,
};
/** Classify a headline into the class's feed pill. Order matters within a class. */
export function classifyHeadline(asset: StorybookAsset, text: string): FeedCategory {
  const order: Record<StorybookAsset, Exclude<FeedCategory, 'News'>[]> = {
    stocks: ['Filings', 'Dividend', 'Earnings'],
    crypto: ['Macro', 'On-Chain', 'Sentiment'],
    forex: [], commodities: [], bonds: [],
  };
  for (const c of order[asset]) if (CLASSIFIERS[c].test(text)) return c;
  return 'News';
}
/** Dated news records about THIS symbol (tag match, or a whole-word mention of
 *  the symbol / an asset name in the headline or summary). */
export function filterNewsForAsset(
  asset: StorybookAsset,
  items: ReadonlyArray<NewsItemLike> | null | undefined,
  symbol: string,
  names: readonly string[] = [],
): StoryEvent[] {
  const list: ReadonlyArray<NewsItemLike> = Array.isArray(items) ? (items as ReadonlyArray<NewsItemLike>) : [];
  const tokens = [symbol, ...names].map((s) => s.toLowerCase()).filter(Boolean);
  const sym = symbol.toLowerCase();
  const out: StoryEvent[] = [];
  for (const it of list) {
    if (!it || typeof it.headline !== 'string' || !it.headline) continue;
    const tagged = Array.isArray(it.tags) && it.tags.some((t) => typeof t === 'string' && t.toLowerCase() === sym);
    const text = `${it.headline} ${(it.summary ?? '')}`;
    const mentioned = tokens.some((tok) => new RegExp(`(^|[^a-z0-9])${escapeRe(tok)}([^a-z0-9]|$)`, 'i').test(text));
    if (!tagged && !mentioned) continue;
    const ms = typeof it.pubDate === 'string' && it.pubDate ? Date.parse(it.pubDate) : NaN;
    out.push({
      id: it.id, headline: it.headline, source: it.source ?? '—',
      url: typeof it.url === 'string' ? it.url : null,
      pubDate: typeof it.pubDate === 'string' && it.pubDate ? it.pubDate : null,
      t: Number.isFinite(ms) ? ms : null,
      category: classifyHeadline(asset, text),
    });
  }
  return out;
}
/** The verbatim handoff for a dated event (numbers/units untouched). */
export function storyEventContext(ev: Pick<StoryEvent, 'headline' | 'source' | 't' | 'pubDate'>, label: string): string {
  return rollUpAskRishiContext({ tag: label, date: istDate(ev.t) ?? ev.pubDate, numbers: [], source: `${ev.headline} — ${ev.source}` });
}
/** SVG path pieces for one series inside a box. */
export function seriesPath(points: ReadonlyArray<{ t: number; v: number }>, w: number, h: number, pad = 6): { line: string; area: string; xs: (t: number) => number; ys: (v: number) => number } | null {
  const f = points.length >= 2 ? points : [];
  if (f.length < 2) return null;
  let t0 = Infinity, t1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  for (const p of f) { t0 = Math.min(t0, p.t); t1 = Math.max(t1, p.t); v0 = Math.min(v0, p.v); v1 = Math.max(v1, p.v); }
  const tw = t1 - t0 || 1, vw = v1 - v0 || 1;
  const xs = (t: number) => pad + ((t - t0) / tw) * (w - 2 * pad);
  const ys = (v: number) => h - pad - ((v - v0) / vw) * (h - 2 * pad);
  const line = f.map((p, i) => `${i ? 'L' : 'M'}${xs(p.t).toFixed(1)},${ys(p.v).toFixed(1)}`).join(' ');
  const area = `${line} L${xs(f[f.length - 1].t).toFixed(1)},${h} L${xs(f[0].t).toFixed(1)},${h} Z`;
  return { line, area, xs, ys };
}

/** Local swing size of an extremum: how far a high sits above the lowest point (a low:
 *  below the highest) within `window` bars either side — the ranking used to pick dots. */
function prominence(valid: ReadonlyArray<{ t: number; v: number }>, at: TurnPoint, window: number): number {
  const i = valid.findIndex((p) => p.t === at.t);
  if (i < 0) return 0;
  const k = Math.max(1, Math.min(window, Math.floor((valid.length - 1) / 2)));
  let ext = at.kind === 'high' ? Infinity : -Infinity;
  for (let j = Math.max(0, i - k); j <= Math.min(valid.length - 1, i + k); j++) {
    if (j === i) continue;
    const v = valid[j].v;
    ext = at.kind === 'high' ? Math.min(ext, v) : Math.max(ext, v);
  }
  return at.kind === 'high' ? at.v - ext : ext - at.v;
}
/** The dots the Story chart draws: dated events inside the series range keep theirs
 *  first (in order), then the MOST PROMINENT local extrema — each only where its 24x24
 *  target clears every dot already placed (TURN_MIN_SEP_UNITS on at least one axis),
 *  at most TURN_MAX_DOTS. Pure: every position comes from the series' own scale. */
export interface PlaceStoryDotsOptions {
  /** Extremum window for turningPoints (default 5). */
  window?: number;
  /** Clearance in viewBox units — pass the value derived from the REAL chart
   *  width (StoryMode measures its box); the default is the 308px assumption. */
  minSepUnits?: number;
}
export function placeStoryDots<E extends { id: string; t: number }>(
  points: ReadonlyArray<{ t: number; v: number }> | null | undefined,
  events: ReadonlyArray<E> | null | undefined,
  layout: { w: number; h: number; pad: number } = STORY_CHART_LAYOUT,
  opts: PlaceStoryDotsOptions = {},
): { turns: TurnPoint[]; events: E[] } {
  const window = opts.window ?? 5;
  const minSep = Math.max(1, Math.round(opts.minSepUnits ?? TURN_MIN_SEP_UNITS));
  const valid = (Array.isArray(points) ? points : []).filter((p) => p && Number.isFinite(p.t) && Number.isFinite(p.v));
  const scale = valid.length ? seriesPath(valid, layout.w, layout.h, layout.pad) : null;
  if (!scale) return { turns: [], events: [] };
  const firstT = valid[0].t, lastT = valid[valid.length - 1].t;
  const nearest = (t: number) => { let bi = 0, bd = Infinity; valid.forEach((p, i) => { const d = Math.abs(p.t - t); if (d < bd) { bd = d; bi = i; } }); return valid[bi]; };
  const taken: Array<{ x: number; y: number }> = [];
  const free = (x: number, y: number) => taken.every((o) => Math.abs(x - o.x) >= minSep || Math.abs(y - o.y) >= minSep);
  const kept: E[] = [];
  for (const e of Array.isArray(events) ? events : []) {
    if (!e || !Number.isFinite(e.t) || e.t < firstT || e.t > lastT) continue;
    const p = nearest(e.t); const x = scale.xs(p.t), y = scale.ys(p.v);
    if (!free(x, y)) continue;
    taken.push({ x, y }); kept.push(e);
  }
  const cands = turningPoints(valid, window)
    .map((c) => ({ c, x: scale.xs(c.t), y: scale.ys(c.v), p: prominence(valid, c, window) }))
    .sort((a, b) => b.p - a.p || a.c.t - b.c.t);
  const turns: TurnPoint[] = [];
  for (const cd of cands) {
    if (turns.length >= TURN_MAX_DOTS) break;
    if (!free(cd.x, cd.y)) continue;
    taken.push({ x: cd.x, y: cd.y }); turns.push(cd.c);
  }
  turns.sort((a, b) => a.t - b.t);
  return { turns, events: kept };
}
