/**
 * v8.7 §01 — Today is the "signal-first briefing" home: the hero carries an
 * Ask Rishi command bar whose prompt chips are derived from what the page
 * observed, and the ONE Ask Rishi sheet (the shell's, over /api/chat)
 * opens prefilled. No second chat path, no fabricated chip values.
 *
 * Fail-first on main (f3f8cbbe): the hero had no command bar, no chips and
 * the shell had no way for a page to open the sheet with a question.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { buildAskChips } from '../lib/today/askChips';
import { summarizeLab } from '../lib/today/labSummary';
import { consumeAsk, MAX_QUESTION_CHARS, readAskRequest, requestAsk } from '../components/v81/askStore';

const read = (p: string) => readFileSync(p, 'utf8');

describe('Today hero prompt chips are derived from observed values only', () => {
  it('builds one chip per observed value plus the stress-test chip, in order', () => {
    expect(
      buildAskChips({ pick: { symbol: 'TCS', changePct: -1.2 }, heroClauses: ['NIFTY 50 ▼ 0.68%'], usdInrValue: '93.5670' }),
    ).toEqual([
      { label: 'TCS -1.20%', question: 'Why did TCS move -1.20% today?' },
      { label: 'Explain: NIFTY 50 ▼ 0.68%', question: "Explain today's market move: NIFTY 50 ▼ 0.68%. What is driving it?" },
      { label: 'USD/INR ₹93.5670', question: 'How does USD/INR at ₹93.5670 affect Indian equities?' },
      { label: 'Stress-test my book', question: 'Stress-test my portfolio and show me its biggest concentration risks.' },
    ]);
  });

  it('CONTROL — nothing observed means no invented chip: only the stress-test chip remains', () => {
    expect(buildAskChips({})).toEqual([{ label: 'Stress-test my book', question: 'Stress-test my portfolio and show me its biggest concentration risks.' }]);
    expect(buildAskChips({ pick: null, heroClauses: [], usdInrValue: null }).length).toBe(1);
  });

  it('a news headline is never an "Explain" chip; the first market-move clause is used, and long labels are shortened', () => {
    const chips = buildAskChips({ heroClauses: ['Top story: “2026 Review” — ET', 'USD/INR ₹93.57 ▲ 0.09%'] });
    expect(chips[0]).toEqual({
      label: 'Explain: USD/INR ₹93.57 ▲ 0.09%',
      question: "Explain today's market move: USD/INR ₹93.57 ▲ 0.09%. What is driving it?",
    });
    expect(buildAskChips({ heroClauses: ['Top story: “2026 Review” — ET'] }).some((c) => c.label.startsWith('Explain'))).toBe(false);
    const long = buildAskChips({ heroClauses: ['BANK NIFTY ▼ 12.34% on a very long observation line'] })[0].label;
    expect(long.length).toBe(32);
    expect(long.endsWith('…')).toBe(true);
  });

  it('a pick WITHOUT a disclosed change yields no pick chip (null is not 0)', () => {
    const chips = buildAskChips({ pick: { symbol: 'SBIN', changePct: null } });
    expect(chips.some((c) => c.label.startsWith('SBIN'))).toBe(false);
    expect(chips.length).toBe(1);
  });
});

describe('The Ask bar hands the question to the shell’s ONE Ask Rishi sheet', () => {
  it('the ask store trims, ignores empty questions, truncates to the route limit and clears on consume', () => {
    requestAsk('   ');
    expect(readAskRequest()).toBeNull();
    requestAsk('  Why did PSU Banks diverge?  ');
    const req = readAskRequest();
    expect(req?.question).toBe('Why did PSU Banks diverge?');
    if (req) consumeAsk(req);
    expect(readAskRequest()).toBeNull();
    requestAsk('x'.repeat(MAX_QUESTION_CHARS + 50));
    expect(readAskRequest()?.question.length).toBe(MAX_QUESTION_CHARS);
    const again = readAskRequest();
    if (again) consumeAsk(again);
  });

  it('TodayAskBar never calls an AI endpoint itself (one chat path — the shell sheet over /api/chat)', () => {
    const bar = read('components/dashboard/p1/TodayAskBar.tsx');
    expect(bar).not.toMatch(/fetch\(/);
    expect(bar).toMatch(/requestAsk\(/);
    expect(bar).toMatch(/data-today-ask-submit/);
    expect(bar).toMatch(/data-today-ask-chip=/);
  });

  it('TodayPanel passes only observed values into the chips and renders the bar in the hero', () => {
    const panel = read('components/dashboard/TodayPanel.tsx');
    // today-v8-integrated-today: the bar also carries the edition's standing prompts
    expect(panel).toMatch(/<TodayAskBar chips=\{askChips\} prompts=\{ASK_PROMPTS\} \/>/);
    expect(panel).toMatch(/usdInr\.value !== "—" \? usdInr\.value : null/);
    expect(panel).toMatch(/pick && pick\.symbol && !movers\.stale \? \{ symbol: pick\.symbol, changePct: movers\.snapshot\?\.pick\?\.changePct \?\? null \} : null/);
    // A stale snapshot loses every "today" claim — the hero's static copy included (P0 render rule).
    expect(read('components/dashboard/p1/TodayAskBar.tsx')).not.toMatch(/today's/i);
  });

  it('the shell opens its sheet prefilled from the ask store; the plain Ask Rishi button still opens it empty', () => {
    const shell = read('components/shell/AppShell.tsx');
    expect(shell).toMatch(/useSyncExternalStore\(subscribeAsk, readAskRequest/);
    expect(shell).toMatch(/const askQuestion = askRequest\?\.question \?\? ""/);
    expect(shell).toMatch(/defaultQuestion=\{askQuestion\}/);
    expect(shell).toMatch(/<AskRishiSheet key=\{askQuestion\}/);
    expect(shell).toMatch(/onClick=\{\(\) => setManualAskOpen\(true\)\}/);
    expect(shell).not.toMatch(/setAskQuestion|setAskOpen/); // no setState-in-effect for the ask flow
    // still exactly one chat sheet in the shell
    expect(shell.match(/<AskRishiSheet /g)?.length).toBe(1);
  });
});

describe('Today "Your Portfolio Lab" card — figures locked to the saved book via the Phase 0 modules', () => {
  it('reproduces the documented TCS example from the saved holding and the observed price (value, HPR, daily P&L)', () => {
    const s = summarizeLab({
      holdings: [{ symbol: 'TCS', shares: 10, avgPrice: 2000 }],
      prices: { TCS: { price: 2461, changeAbs: -31.4 } },
    });
    expect(s.holdingsCount).toBe(1);
    expect(s.valuePaise).toBe(2_461_000);
    expect(s.hpr.display).toBe('+23.05%');
    expect(s.dailyPnlPaise).toBe(-31_400);
    expect(s.topHolding).toEqual({ symbol: 'TCS', weightPct: 100 });
  });

  it('CONTROL — a holding without an observed price is counted as unpriced and contributes nothing (never zero)', () => {
    const s = summarizeLab({
      holdings: [
        { symbol: 'TCS', shares: 10, avgPrice: 2000 },
        { symbol: 'INFY', shares: 5, avgPrice: 1500 },
      ],
      prices: { TCS: { price: 2461, changeAbs: null } },
    });
    expect(s.pricedCount).toBe(1);
    expect(s.valuePaise).toBe(2_461_000);
    expect(s.dailyPnlPaise).toBeNull(); // no disclosed change → "—", not 0
    expect(s.topHolding).toEqual({ symbol: 'TCS', weightPct: 100 });
  });

  it('no saved holdings → the empty state (no sample book is substituted)', () => {
    expect(summarizeLab({ holdings: [], prices: {} })).toMatchObject({ holdingsCount: 0, pricedCount: 0, valuePaise: null, dailyPnlPaise: null, topHolding: null });
  });

  it('TodayPanel renders the card at the head of the numbers rail, and the card reads the same storage key as the Lab', () => {
    // Loaded on demand (bundle ratchet E6-02): the card is not in the first-load JS; the placeholder reserves its height.
    // v88 (founder order 2026-12-30): the card sat in its own titled section ("Your book") directly above the index cards.
    // today-v7-unified-intelligence (owner directive 2027-01-01): the v7 edition placed "Your book" in the bottom
    // workspace. today-v8-integrated-telligence (founder directive 2027-01-01 §3.F): "Your book" now OPENS the
    // numbers rail, ahead of the benchmark cards; every storage assertion is unchanged.
    const panel = read('components/dashboard/TodayPanel.tsx');
    const labAt = panel.indexOf('<TodayLabCardLazy initialPrices={initialPrices} />');
    expect(labAt).toBeGreaterThan(-1); // positive control: the lazy mount survives
    const railAt = panel.indexOf('id="market-rail"');
    expect(railAt).toBeGreaterThan(-1);
    expect(railAt).toBeLessThan(labAt); // the book opens the rail ...
    expect(labAt).toBeLessThan(panel.indexOf('<HomeMarketCards')); // ... ahead of the benchmark cards
    expect(labAt).toBeLessThan(panel.indexOf('data-today-tracking-footer'));
    expect(panel).toMatch(/<section[^>]*aria-labelledby="today-heading-your-book"[^>]*>\s*<TodayHeading[^>]*title="today\.yourBook"/);
    const lazy = read('components/dashboard/p1/TodayLabCardLazy.tsx');
    expect(lazy).toMatch(/dynamic\(\s*\(\) => import\("\.\/TodayLabCard"\)\.then/);
    expect(lazy).toMatch(/ssr: false/);
    expect(lazy).toMatch(/minHeight: 96/);
    expect(read('components/dashboard/p1/TodayLabCard.tsx').match(/minHeight: 96/g)?.length).toBe(2);
    const card = read('components/dashboard/p1/TodayLabCard.tsx');
    expect(card).toMatch(/PORTFOLIO_STORAGE_KEY/);
    expect(card).toMatch(/loadPortfolio\(\)\.holdings/);
    expect(card).not.toMatch(/fetch\(/);
  });
});
