/**
 * Task commodity-pro-units-subtitles (2026-12-31) — three live defects on the
 * commodity detail page's Storybook Pro view (observed live at 9a7babda,
 * headless browser, 2026-12-31):
 *
 *  1. the Pro comparative subtitle read "Gold vs Silver (the asset vs Silver)"
 *     on every non-gold page (/commodities/WTI included) — a fixed Gold/Silver
 *     literal instead of the ACTIVE instrument's name (C34: copy never names
 *     another instrument);
 *  2. the METALS 1D MOVE module stamped the PAGE instrument's unit on the
 *     GOLD and SILVER rows — "GOLD 3,584.80 $/bbl · +1.45%" and
 *     "SILVER 42.48 $/bbl · +4.70%" on /commodities/WTI (a crude-oil unit on
 *     metals rows; C34: a value is never displayed with another instrument's
 *     unit);
 *  3. the intraday bar replay could sit on "LOADING BARS…" forever: the bars
 *     fetch had no deadline, so a request that never settled (stalled
 *     connection, held proxy) left the spinner as the terminal state for
 *     never-observed bars instead of the explicit UNAVAILABLE (C1/C36).
 */
import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { COMPARATIVE } from '@/lib/storybook/assetConfig';

const read = (...p: string[]) => readFileSync(join(process.cwd(), ...p), 'utf8');
const SHELL = read('components', 'storybook', 'StorybookShell.tsx');
const PANEL = read('components', 'replay', 'BarReplayPanel.tsx');
const MODULES = read('components', 'storybook', 'AssetModules.tsx');

describe('defect 1 — the Pro comparative note names the ACTIVE instrument (C34)', () => {
  it('fail-first: the commodities note is no fixed asset literal (it read "Gold vs Silver" on the WTI page)', () => {
    expect(COMPARATIVE.commodities.note).not.toMatch(/Gold/);
  });

  it('the commodities note is a template on the ACTIVE instrument', () => {
    expect(COMPARATIVE.commodities.note).toBe('{name} vs Silver (the asset vs Silver)');
  });

  it('comparativeNote expands the active instrument — WTI names no metal it is not', async () => {
    const { comparativeNote } = await import('@/lib/storybook/assetConfig');
    expect(comparativeNote('commodities', 'Crude Oil WTI')).toBe('Crude Oil WTI vs Silver (the asset vs Silver)');
    expect(comparativeNote('commodities', 'Crude Oil WTI')).not.toContain('Gold');
    // the gold page reads byte-identical to the pre-fix literal
    expect(comparativeNote('commodities', 'Gold')).toBe('Gold vs Silver (the asset vs Silver)');
  });

  it('bites: the shell renders the derived note, never the raw table literal', () => {
    expect(SHELL).toContain('note: comparativeNote(asset, name)');
    expect(SHELL).not.toContain('note: COMPARATIVE[asset].note');
  });

  it('class-generic notes carry no template and pass through unchanged (no drive-by copy change)', async () => {
    const { comparativeNote } = await import('@/lib/storybook/assetConfig');
    for (const a of ['stocks', 'crypto', 'forex', 'bonds'] as const) {
      expect(COMPARATIVE[a].note).not.toContain('{name}');
      expect(comparativeNote(a, 'Any Name')).toBe(COMPARATIVE[a].note);
    }
  });
});

describe('defect 2 — each METALS row carries its OWN unit (C34)', () => {
  it('fail-first: the face builder no longer stamps the PAGE instrument unit on the metals rows', () => {
    expect(SHELL).not.toMatch(/unit:\s*typeof unit === 'string' \? unit : ''/);
  });

  it("commodityUnitFor answers the row's OWN registry unit", async () => {
    const { commodityUnitFor } = await import('@/lib/storybook/assetConfig');
    expect(commodityUnitFor('GOLD')).toBe('$/oz');
    expect(commodityUnitFor('SILVER')).toBe('$/oz');
    expect(commodityUnitFor('WTI')).toBe('$/bbl');
    expect(commodityUnitFor('BRENT')).toBe('$/bbl');
    expect(commodityUnitFor('NATGAS')).toBe('$/MMBtu');
    // a symbol outside the registry carries no unit at all — never a borrowed one
    expect(commodityUnitFor('NOT-A-REGISTRY-SYMBOL')).toBe('');
  });

  it('bites: the metals face reads the registry unit for its own symbol', () => {
    expect(SHELL).toContain('unit: commodityUnitFor(key)');
  });

  it('positive control: the module renders the unit after the price', () => {
    expect(MODULES).toContain("{m.price}{m.unit ? ` ${m.unit}` : ''} · {m.change}");
  });
});

describe('defect 3 — a stalled bars request is never an eternal LOADING (C1/C36)', () => {
  it('fail-first: the bars fetch is bounded by a deadline', () => {
    expect(PANEL).toContain('LOAD_DEADLINE_MS');
  });

  it('a request that never settles resolves to the explicit UNAVAILABLE state within the deadline', async () => {
    const { loadBars, LOAD_DEADLINE_MS } = await import('@/components/replay/BarReplayPanel');
    // A stalled route: the fetch never answers on its own and only rejects
    // when aborted — exactly how a browser fetch behaves on a dead connection.
    const stalled = (_url: string, init?: { signal?: AbortSignal }) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () =>
          reject(new DOMException('The operation was aborted.', 'AbortError')));
      });
    vi.stubGlobal('fetch', stalled);
    try {
      vi.useFakeTimers();
      const pending = loadBars('commodities', 'WTI', '10m', new AbortController().signal);
      await vi.advanceTimersByTimeAsync(LOAD_DEADLINE_MS);
      const state = await pending;
      expect(state).toMatchObject({
        key: 'commodities:WTI:10m',
        symbol: 'WTI',
        bars: [],
        source: 'unavailable',
        sourceLabel: 'the bars request timed out',
      });
    } finally {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    }
  });

  it('a settled unavailable answer stays the same explicit state (positive control — the live behavior today)', async () => {
    const { loadBars } = await import('@/components/replay/BarReplayPanel');
    vi.stubGlobal('fetch', async () => new Response(
      JSON.stringify({
        symbol: 'WTI', tf: '10m', source: 'unavailable',
        sourceLabel: 'Yahoo Finance · unavailable — intraday bars not observed', bars: [],
      }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    ));
    try {
      const state = await loadBars('commodities', 'WTI', '10m', new AbortController().signal);
      expect(state).toMatchObject({
        source: 'unavailable', bars: [],
        sourceLabel: 'Yahoo Finance · unavailable — intraday bars not observed',
      });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('a settled bars answer still parses (the deadline never eats real data)', async () => {
    const { loadBars } = await import('@/components/replay/BarReplayPanel');
    const bar = (ts: number, c: number) => ({ ts, label: 'x', o: c, h: c, l: c, c, v: 1 });
    vi.stubGlobal('fetch', async () => new Response(
      JSON.stringify({
        symbol: 'WTI', tf: '10m', source: 'delayed',
        sourceLabel: 'Yahoo Finance · delayed · 5m bars rolled to 10m',
        bars: [bar(1, 80), bar(2, 81)],
      }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    ));
    try {
      const state = await loadBars('commodities', 'WTI', '10m', new AbortController().signal);
      expect(state.source).toBe('delayed');
      expect(state.bars).toHaveLength(2);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('bites: the panel renders the unavailable FetchState as the explicit UNAVAILABLE text', () => {
    expect(PANEL).toContain("current?.source === 'unavailable'");
    expect(PANEL).toContain("t('replay.unavailable')");
  });
});
