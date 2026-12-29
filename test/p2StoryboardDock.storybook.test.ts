// P2-STORYBOOK-DOCK: Storybook v4 shell + dual-tab Advisor Dock — pure
// builders, yield-shock maths, Ask-Rishi roll-up, null-safety and source pins.
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { ASSET_ACCENTS, STORYBOOK_TIMEFRAMES, FEED_FILTERS, DOCK_PERSONAS } from '@/lib/storybook/assetConfig';
import { buildHero, buildChapterBeats, buildVerdictBadge, type QuoteFacts } from '@/lib/storybook/hero';
import { buildBriefCards, type BriefFacts } from '@/lib/storybook/brief';
import { shiftYieldCurve, shiftYield, clampShockBps, SHOCK_MIN_BPS, SHOCK_MAX_BPS } from '@/lib/storybook/yieldShock';
import { rollUpAskRishiContext, buildChatRequestBody, parseChatResponse } from '@/lib/storybook/askRishi';
import { commodityFace, windowFacts, istStamp, pctOrDash } from '@/lib/storybook/facts';
import { turningPoints, placeStoryDots, filterNewsForAsset, seriesPath, STORY_CHART_LAYOUT, TURN_MAX_DOTS, TURN_MIN_SEP_UNITS } from '@/lib/storybook/storyEvents';

const en = JSON.parse(readFileSync('messages/en.json', 'utf8')) as Record<string, unknown>;
const T = (key: string, params: Record<string, string> = {}): string => { let o: unknown = (en.storybook as Record<string, unknown>); for (const k of key.split('.')) o = (o as Record<string, unknown> | null)?.[k]; return String(o ?? key).replace(/\{(\w+)\}/g, (_m, k: string) => params[k] ?? ''); };
const read = (p: string) => { const s = readFileSync(p, 'utf8'); expect(s.length).toBeGreaterThan(50); return s; };
const honest = (strings: string[]) => strings.forEach((s) => expect(s).not.toMatch(/NaN|undefined|\bnull\b|Infinity/));

describe('A — accents, badges, pills, personas', () => {
  it('accent/badge table is exact', () => {
    expect(ASSET_ACCENTS.stocks).toEqual({ accent: '#00d07a', inkLight: '#047857', badge: 'COMPANY BIOGRAPHY' });
    expect(ASSET_ACCENTS.crypto).toEqual({ accent: '#f59e0b', inkLight: '#92400e', badge: 'CYCLE ARENA' });
    expect(ASSET_ACCENTS.forex).toEqual({ accent: '#60a5fa', inkLight: '#1e40af', badge: 'CURRENCY TUG-OF-WAR' });
    expect(ASSET_ACCENTS.commodities).toEqual({ accent: '#eab308', inkLight: '#854d0e', badge: 'WORLD FORCES BOARD' });
    expect(ASSET_ACCENTS.bonds).toEqual({ accent: '#a78bfa', inkLight: '#5b21b6', badge: 'GRAVITY MACHINE' });
  });
  // P3-BARS-REPLAY re-pin: the disabled "ships with Bar Replay (P3)" entry is gone —
  // 10m is now a Story-Mode action pill that jumps to the mounted Bar Replay panel,
  // and the history-driving list holds only the seven real timeframes (none disabled).
  it('timeframe pills: the 10m pill jumps to Bar Replay (P3), the rest drive the existing history path', () => {
    expect(STORYBOOK_TIMEFRAMES.map((p) => p.id)).toEqual(['1D', '1W', '1M', '6M', '1Y', '5Y', 'MAX']);
    STORYBOOK_TIMEFRAMES.forEach((p) => expect(p.disabled).toBe(false));
    const story = read('components/storybook/StoryMode.tsx');
    expect(story).toMatch(/data-tf="10m" data-replay-jump="true"/);
    expect(story).toContain("tr('chart.jumpReplay')");
    expect(T('chart.jumpReplay')).toContain('Bar Replay');
  });
  it('filter pills per class', () => {
    expect(FEED_FILTERS.stocks).toEqual(['All', 'Filings', 'Earnings', 'Dividend']);
    expect(FEED_FILTERS.crypto).toEqual(['All', 'Macro', 'On-Chain', 'Sentiment']);
    ['forex', 'commodities', 'bonds'].forEach((a) => expect(FEED_FILTERS[a as 'forex']).toEqual(['All', 'News']));
  });
  it('dock personas: class personas flagged honestly; only registry ids are chat-resolvable', () => {
    expect(DOCK_PERSONAS.stocks).toHaveLength(21);
    DOCK_PERSONAS.stocks.forEach((p) => { expect(p.chatId).toBe(p.id); expect(p.origin).toBe('registry'); });
    const fx = DOCK_PERSONAS.forex.find((p) => p.name === 'George Soros');
    expect(fx?.chatId).toBe('soros');
    DOCK_PERSONAS.crypto.filter((p) => p.origin === 'class').forEach((p) => expect(p.chatId).toBeNull());
    ['crypto', 'commodities', 'bonds'].forEach((a) =>
      expect(DOCK_PERSONAS[a as 'crypto'].filter((p) => p.origin === 'registry')).toHaveLength(21));
    // forex: Soros is ONE persona — the class entry resolves to the registry id, so the registry group is 20
    expect(DOCK_PERSONAS.forex.filter((p) => p.origin === 'registry')).toHaveLength(20);
    expect(new Set(DOCK_PERSONAS.forex.map((p) => p.id)).size).toBe(DOCK_PERSONAS.forex.length);
  });
});

describe('B — hero, beats, verdict badge (missing inputs drop clauses)', () => {
  const empty: QuoteFacts = { price: null, changePct: null, changeAbs: null, observedAt: null, source: null, state: 'unavailable' };
  const quote: QuoteFacts = { price: 1187.7, changePct: -1.63, changeAbs: -19.3, observedAt: '2026-10-05T04:14:59Z', source: 'yahoo', state: 'live' };
  it('no quote → honest headline, zero clauses, no fabricated number', () => {
    const h = buildHero('stocks', { name: 'RELIANCE', symbol: 'RELIANCE', quote: empty, window: null }, T);
    expect(h.clauses).toHaveLength(0);
    expect(h.headline).toMatch(/not observed/i);
    honest([h.headline]);
  });
  it('stocks hero names price, change, observation time, source and the 52-week window', () => {
    const h = buildHero('stocks', { name: 'RELIANCE', symbol: 'RELIANCE', quote, window: windowFacts([{ t: 1, v: 900 }, { t: 2, v: 1200 }, { t: 3, v: 1187.7 }]) }, T);
    expect(h.headline).toContain('₹1,187.70');
    expect(h.headline).toContain('-1.63%');
    expect(h.headline).toContain('Mon 5 Oct, 09:44 IST');
    expect(h.clauses.join(' | ')).toContain('52-week');
    expect(h.clauses.join(' | ')).toContain('₹900.00–₹1,200.00');
    expect(h.clauses.join(' | ')).not.toMatch(/\d\.\d{4,}/);
    honest([h.headline, ...h.clauses]);
  });
  it('per-asset extras with missing inputs are dropped', () => {
    for (const a of ['stocks', 'crypto', 'forex', 'commodities', 'bonds'] as const) {
      const h = buildHero(a, { name: 'X', symbol: 'X', quote: empty, window: null }, T);
      expect(h.clauses).toHaveLength(0);
      honest([h.headline]);
    }
  });
  it('chapter beats: three, each naming its number or saying not observed', () => {
    const none = buildChapterBeats('stocks', { name: 'X', quote: empty, window: null }, T);
    expect(none).toHaveLength(3);
    none.forEach((b) => expect(b.text).toMatch(/not observed/i));
    const some = buildChapterBeats('stocks', { name: 'X', quote, window: windowFacts([{ t: 1, v: 900 }, { t: 2, v: 1200 }, { t: 3, v: 1187.7 }]) }, T);
    expect(some[0].text).toContain('₹1,187.70');
    expect(some[1].text).toContain('52-week');
    honest(some.map((b) => b.text));
  });
  it('verdict badge uses existing verdict data or the honest No Verdict state', () => {
    expect(buildVerdictBadge({ allowed: true, score: 68, scoresCount: 21 }, T)).toMatchObject({ tone: 'score', text: '68/100' });
    expect(buildVerdictBadge({ allowed: false, score: null, scoresCount: 0 }, T).text).toMatch(/No Verdict/i);
  });
});

describe('C — AI Brief & Risks cards', () => {
  it('three cards; every missing input says not observed / unavailable', () => {
    for (const a of ['stocks', 'crypto', 'forex', 'commodities', 'bonds'] as const) {
      const cards = buildBriefCards(a, {} as BriefFacts, T);
      expect(cards.map((c) => c.kind)).toEqual(['signal', 'risk', 'check']);
      cards.forEach((c) => { expect(c.observed).toBe(false); expect(c.text).toMatch(/not observed|UNAVAILABLE|not wired/i); });
      honest(cards.map((c) => c.text));
    }
  });
  it('debt-free D/E is reported as observed, never coerced', () => {
    const [sig, risk] = buildBriefCards('stocks', { debtToEquity: 0, roce: 22.5, revenueCagrPct: 9.1 } as BriefFacts, T);
    expect(sig.observed).toBe(true);
    expect(risk.text).toContain('0.00');
    expect(risk.observed).toBe(true);
  });
});

describe('D — yield shock maths', () => {
  it('bounds and clamp', () => {
    expect(SHOCK_MIN_BPS).toBe(-100); expect(SHOCK_MAX_BPS).toBe(100);
    expect(clampShockBps(-250)).toBe(-100); expect(clampShockBps(250)).toBe(100);
    expect(clampShockBps(NaN)).toBe(0); expect(clampShockBps(35)).toBe(35);
  });
  it('parallel shift; null stays null', () => {
    expect(shiftYield(null, 50)).toBeNull();
    expect(shiftYield(4.1234, 50)).toBe(4.6234);
    expect(shiftYield(4.1234, -100)).toBe(3.1234);
    const out = shiftYieldCurve([{ tenor: '2Y', years: 2, yieldPct: 4.1 }, { tenor: '10Y', years: 10, yieldPct: null }], 25);
    expect(out[0].yieldPct).toBeCloseTo(4.35, 8); expect(out[1].yieldPct).toBeNull();
  });
});

describe('E — Ask Rishi roll-up and wire', () => {
  it('verbatim numbers/units preserved; nulls dropped', () => {
    expect(rollUpAskRishiContext({ tag: 'Filing', date: '12 Mar 2026', numbers: [{ label: 'Revenue', value: '₹1,23,456', unit: 'Cr' }, { label: 'PAT', value: '9,876', unit: null }], source: 'NSE filings' }))
      .toBe('Filing · 12 Mar 2026 · Revenue ₹1,23,456 Cr · PAT 9,876 · Source: NSE filings');
    expect(rollUpAskRishiContext({ tag: 'Story event', date: null, numbers: [], source: null })).toBe('Story event');
  });
  it('request shape = the /api/chat contract, bounded, no invented insightRef', () => {
    const body = buildChatRequestBody({ personaId: 'damani', message: '  hello  ', symbol: 'RELIANCE' });
    expect(body).toEqual({ personaId: 'damani', message: 'hello', symbol: 'RELIANCE' });
    expect(body).not.toHaveProperty('insightRef');
    expect(buildChatRequestBody({ personaId: 'damani', message: 'x'.repeat(3000), symbol: 'BTC' }).message).toHaveLength(2000);
  });
  it('reads the pinned wire `text` + provenance detail; `answer` is not the contract', () => {
    const ok = parseChatResponse(200, { text: 'hi', provenance: { provider: 'p', model: 'm', generatedAt: '2026-12-30T00:00:00Z', grounded: false, claimsVerified: false, groundingMode: 'context-only', claims: [], groundingRejections: [] } });
    expect(ok).toMatchObject({ phase: 'answered', text: 'hi' });
    expect(ok.detail.length).toBeGreaterThan(0);
    expect(parseChatResponse(200, { answer: 'x' }).phase).toBe('unavailable');
    expect(parseChatResponse(200, { text: 't', provenance: {} }).detail).toEqual(['no detail returned']);
    expect(parseChatResponse(429, { error: 'Daily chat quota exhausted' })).toMatchObject({ phase: 'refused', text: 'Daily chat quota exhausted' });
  });
});

describe('F — null-safety (commodities formatting)', () => {
  it('commodity face never trims null and never prints a reference as a price', () => {
    expect(commodityFace(null, 'USD/oz')).toEqual({ price: '—', change: '—', unit: 'USD/oz' });
    expect(commodityFace({ price: 2450.12, changePercent24h: 0.5, status: 'LIVE', source: 'x' }, null)).toEqual({ price: '2,450.12', change: '▲ +0.50%', unit: '' });
    expect(commodityFace({ price: 2400, changePercent24h: 1, status: 'STATIC', source: 'static-commodities' }, 'USD/oz').price).toBe('—');
  });
  it('series window facts fail closed', () => {
    expect(windowFacts([])).toBeNull();
    expect(windowFacts([{ t: 1, v: 10 }, { t: 2, v: 20 }, { t: 3, v: 15 }])).toMatchObject({ high: 20, low: 10, last: 15, positionPct: 50 });
    expect(istStamp(null)).toBeNull();
    expect(istStamp('2026-10-05T04:14:59Z')).toBe('Mon 5 Oct, 09:44 IST');
    expect(pctOrDash(null)).toBe('—');
    expect(pctOrDash(1.5)).toBe('+1.50%');
  });
  it('turning points and symbol-tagged news are the only dot/event sources', () => {
    expect(turningPoints([{ t: 1, v: 10 }, { t: 2, v: 20 }, { t: 3, v: 15 }, { t: 4, v: 5 }, { t: 5, v: 12 }], 1).map((p) => p.t)).toEqual([2, 4]);
    const items = [
      { id: 'a', headline: 'Reliance Industries quarterly results', summary: '', source: 'ET', category: '', subCategory: '', time: '', minutesAgo: 1, impact: 'NEUTRAL' as const, tags: ['RELIANCE'], isBreaking: false, isTrending: false, region: 'INDIA' as const, url: '', pubDate: '2026-03-12T10:00:00Z' },
      { id: 'b', headline: 'Dividend declared', summary: '', source: 'ET', category: '', subCategory: '', time: '', minutesAgo: 2, impact: 'NEUTRAL' as const, tags: ['RELIANCE'], isBreaking: false, isTrending: false, region: 'INDIA' as const, url: '', pubDate: '2026-02-01T10:00:00Z' },
      { id: 'c', headline: 'Unrelated storm', summary: '', source: 'ET', category: '', subCategory: '', time: '', minutesAgo: 3, impact: 'NEUTRAL' as const, tags: ['TCS'], isBreaking: false, isTrending: false, region: 'INDIA' as const, url: '', pubDate: '' },
    ];
    const out = filterNewsForAsset('stocks', items, 'RELIANCE', ['Reliance']);
    expect(out.map((e) => e.category)).toEqual(['Earnings', 'Dividend']);
  });
});

describe('G — source pins: five pages mount the shell; existing modules stay', () => {
  const pages: Array<[string, string, string]> = [
    ['app/stock/[symbol]/page.tsx', 'stocks', 'StockPageClient'],
    ['app/crypto/[symbol]/page.tsx', 'crypto', 'CryptoDetailClient'],
    ['app/forex/[pair]/page.tsx', 'forex', 'ForexDetailClient'],
    ['app/commodities/[symbol]/page.tsx', 'commodities', 'CommodityDetailClient'],
    ['app/bonds/[symbol]/page.tsx', 'bonds', 'BondDetailClient'],
  ];
  it('positive control + mounts + legacy references', () => {
    for (const [p, key, legacy] of pages) {
      expect(existsSync(p)).toBe(true);
      const s = read(p);
      expect(s).toContain("from '@/components/storybook/StorybookIsland'");
      expect(s).toContain(`<StorybookIsland asset="${key}"`);
      expect(s).toContain(legacy);
      expect(s).toContain('data-storybook-pro-details');
    }
  });
  it('dock: empty query box, two tabs, no min-height on the dock body', () => {
    const dock = read('components/storybook/AdvisorDock.tsx');
    expect(dock).toContain('<textarea');
    expect(dock).toContain('value={question}');
    const shellSrc = read('components/storybook/StorybookShell.tsx');
    expect(shellSrc).toContain('export function useAskRishi()');
    expect(shellSrc).toContain('askRishiWithContext = useCallback(');
    expect(shellSrc).toContain('onHandoff={askRishiWithContext}');
    for (const f of ['components/storybook/StoryMode.tsx', 'components/storybook/ProMode.tsx']) {
      const src = read(f);
      expect(src.match(/data-ask-rishi-handoff=\{/g)?.length).toBe(src.match(/onClick=\{\(\) => onHandoff\(/g)?.length);
    }
    ['Ask Rishi', 'AI Brief & Risks'].forEach((s) => expect(dock).toContain(s));
    expect(dock).toContain("tr('ask.detail')");
    expect((en.storybook as Record<string, Record<string, string>>).ask.detail).toBe('Show detail ▾');
    expect(dock).toMatch(/<textarea[\s\S]*value=\{question\}/);
    const css = read('components/storybook/storybook.css');
    expect(css).not.toMatch(/\.sb-dock-body\s*\{[^}]*min-height/);
    expect(css).not.toMatch(/\.sb-dock-sticky\s*\{[^}]*min-height/);
    expect(css).toMatch(/\.sb-shell\s*\{[^}]*min-height:\s*100vh/);
    expect(css).toMatch(/\.sb-island-loading\s*\{[^}]*min-height:\s*100vh/);
    // first-paint footprint: the CSS must be imported by the page-level island, not only the dynamic chunk
    expect(read('components/storybook/StorybookIsland.tsx')).toContain("import './storybook.css'");
    expect(read('components/storybook/StorybookShell.tsx')).not.toContain("import './storybook.css'");
  });
  it('chart slot, honest states, handoff attributes', () => {
    const shell = read('components/storybook/StorybookShell.tsx') + read('components/storybook/StoryMode.tsx') + read('components/storybook/ProMode.tsx');
    expect(shell).toContain('data-storybook-chart-slot');
    expect(shell).toContain("tr('chart.slot')");
    expect(shell).toContain("tr('chart.noEvents')");
    // P3-BARS-REPLAY re-pin: the "Bar Replay arrives with P3" note is now the panel
    // itself, mounted in BOTH modes, and the shell receives its rishi:ask handoff.
    expect(shell.match(/<BarReplayPanel asset=\{asset\} symbol=\{symbol\} name=\{name\} \/>/g)?.length).toBe(2);
    expect(shell).toContain('window.addEventListener(RISHI_ASK_EVENT, onAsk)');
    expect(shell).toContain('askRishiWithContext(context)');
    expect((en.storybook as Record<string, Record<string, string>>).chart.slot).toBe('TOUCH ANY DOT FOR THE STORY');
    expect((en.storybook as Record<string, Record<string, string>>).chart.noEvents).toBe('No dated events on record');
    expect((en.storybook as Record<string, Record<string, string>>).chart.replayNote).toBeUndefined();
    expect(shell).toContain('data-ask-rishi-handoff');
    expect(shell).not.toMatch(/insightRef\s*:/);
  });
});

describe('H — live-data defects fixed on main (follow-up fix on the merged phase)', () => {
  // The live BTC 1M chart rendered 90+ overlapping turning-point dots (desktop AND
  // mobile): every local extremum of a noisy series became a 24x24 button that
  // partially covered its neighbours (axe target-size: 93 nodes, all inside the shell).
  const empty: QuoteFacts = { price: null, changePct: null, changeAbs: null, observedAt: null, source: null, state: 'unavailable' };
  const noisy = Array.from({ length: 120 }, (_, i) => ({ t: i + 1, v: 100 + 8 * Math.sin(i / 1.5) + ((i * 7919) % 13) + i / 10 }));
  const pos = (p: { t: number; v: number }) => { const s = seriesPath(noisy, STORY_CHART_LAYOUT.w, STORY_CHART_LAYOUT.h, STORY_CHART_LAYOUT.pad); if (!s) throw new Error('scale'); return { x: s.xs(p.t), y: s.ys(p.v) }; };
  const apart = (a: { t: number; v: number }, b: { t: number; v: number }) => { const pa = pos(a), pb = pos(b); return Math.max(Math.abs(pa.x - pb.x), Math.abs(pa.y - pb.y)); };

  it('placeStoryDots: at most TURN_MAX_DOTS dots, chronological, none overlapping another', () => {
    expect(turningPoints(noisy).length).toBeGreaterThan(20); // positive control: the raw extrema are many
    const dots = placeStoryDots(noisy, [], STORY_CHART_LAYOUT);
    expect(dots.turns.length).toBe(TURN_MAX_DOTS);
    expect(dots.turns.map((d) => d.t)).toEqual([...dots.turns].map((d) => d.t).sort((a, b) => a - b));
    for (let i = 0; i < dots.turns.length; i += 1) for (let j = i + 1; j < dots.turns.length; j += 1) {
      expect(apart(dots.turns[i], dots.turns[j])).toBeGreaterThanOrEqual(TURN_MIN_SEP_UNITS);
    }
  });

  it('placeStoryDots: dated events keep their dots first; turning dots stay clear of them; out-of-range events get none', () => {
    const events = [{ id: 'a', t: 10 }, { id: 'b', t: 11 }, { id: 'out', t: 999 }];
    const dots = placeStoryDots(noisy, events, STORY_CHART_LAYOUT);
    expect(dots.events.map((e) => e.id)).toContain('a');
    expect(dots.events.map((e) => e.id)).not.toContain('out');
    expect(dots.events.length).toBeLessThanOrEqual(2); // two events on neighbouring bars cannot both keep a 24px target
    for (const e of dots.events) for (const d of dots.turns) expect(apart({ t: e.t, v: noisy[e.t - 1].v }, d)).toBeGreaterThanOrEqual(TURN_MIN_SEP_UNITS);
  });

  it('short or empty series place no dots and never throw', () => {
    expect(placeStoryDots([], [], STORY_CHART_LAYOUT)).toEqual({ turns: [], events: [] });
    expect(placeStoryDots([{ t: 1, v: 1 }], [{ id: 'a', t: 1 }], STORY_CHART_LAYOUT).turns).toEqual([]);
  });

  it('turningPoints itself is unchanged — every local extremum (the cap lives in placeStoryDots)', () => {
    expect(turningPoints([{ t: 1, v: 10 }, { t: 2, v: 20 }, { t: 3, v: 15 }, { t: 4, v: 5 }, { t: 5, v: 12 }], 1).map((p) => p.t)).toEqual([2, 4]);
  });

  it('the hero prints dominance with two decimals (live showed "55.26182769183%")', () => {
    const h = buildHero('crypto', { name: 'Bitcoin', symbol: 'BTC', quote: empty, window: null, dominance: { value: 55.26182769183, live: true, source: 'coinmarketcap-global-metrics', asOf: '2026-12-29T19:09:59.999Z' } }, T);
    expect(h.clauses.join(' | ')).toContain('55.26%');
    expect(h.clauses.join(' | ')).not.toMatch(/\d+\.\d{3,}/);
    const none = buildHero('crypto', { name: 'Bitcoin', symbol: 'BTC', quote: empty, window: null, dominance: { value: 55.26182769183, live: false, source: null, asOf: null } }, T);
    expect(none.clauses.join(' | ')).toContain('55.26%');
  });
});

describe('I — dot clearance follows the REAL chart width (on the live 390px view the smallest gap was exactly 24px)', () => {
  const noisy = Array.from({ length: 120 }, (_, i) => ({ t: i + 1, v: 100 + 8 * Math.sin(i / 1.5) + ((i * 7919) % 13) + i / 10 }));
  const apart = (a: { t: number; v: number }, b: { t: number; v: number }) => { const s = seriesPath(noisy, STORY_CHART_LAYOUT.w, STORY_CHART_LAYOUT.h, STORY_CHART_LAYOUT.pad); if (!s) throw new Error('scale'); const pa = { x: s.xs(a.t), y: s.ys(a.v) }, pb = { x: s.xs(b.t), y: s.ys(b.v) }; return Math.max(Math.abs(pa.x - pb.x), Math.abs(pa.y - pb.y)); };
  it('placeStoryDots honours an explicit clearance (a 360px phone needs ≥ 52 units for 24 CSS px)', () => {
    for (const minSepUnits of [47, 54, 61]) {
      const dots = placeStoryDots(noisy, [], STORY_CHART_LAYOUT, { minSepUnits });
      expect(dots.turns.length).toBeGreaterThan(0);
      expect(dots.turns.length).toBeLessThanOrEqual(TURN_MAX_DOTS);
      for (let i = 0; i < dots.turns.length; i += 1) for (let j = i + 1; j < dots.turns.length; j += 1) expect(apart(dots.turns[i], dots.turns[j]), `clearance ${minSepUnits}: ${dots.turns[i].t}/${dots.turns[j].t}`).toBeGreaterThanOrEqual(minSepUnits);
    }
  });
  it('the default clearance stays the 308px assumption (47 units)', () => {
    expect(TURN_MIN_SEP_UNITS).toBe(47);
  });
  it('StoryMode measures its chart box and passes the derived clearance — no dots before the first measure', () => {
    const story = read('components/storybook/StoryMode.tsx');
    expect(story).toContain('clientWidth');
    expect(story).toMatch(/Math\.ceil\(\(24 \* W\) \/ Math\.max\(1, el\.clientWidth\)\) \+ 2/);
    expect(story).toContain('placeStoryDots(points, dated, STORY_CHART_LAYOUT, { minSepUnits: minSep })');
    expect(story).toMatch(/minSep === null \? \{ turns: \[\], events: \[\] \}/);
    expect(story).toMatch(/ref=\{boxRef\}/);
  });
});
