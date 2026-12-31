/**
 * Replay / story formatting pins (task replay-story-formatting, 2026-12-31).
 * Live defects at `5794bfb2`: BTC `-59.53%% from the all-time high` (a
 * signed-percent string pushed into a template that adds `%`), `below ▲
 * +0.12%` for VWAP (abs() before a signed formatter), `Volume ratio × ×0.70`,
 * S/R labels `Support 2492.39990234375`, and timeline chips `Thu, 31 De`
 * (`pubDate.slice(0, 10)` on an RFC-822 date).
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { eventDate, pctOrDash, plainPct } from '../lib/storybook/facts';
import { formatSignedPercent } from '../lib/priceChartContract';

const read = (...p: string[]) => readFileSync(join(process.cwd(), ...p), 'utf8');
const ATH_TEMPLATE = '{fromAth}% from the all-time high';

describe('ATH distance — one percent sign', () => {
  it('fail-first: the signed-percent helper doubles the sign inside the template; plainPct does not', () => {
    expect(ATH_TEMPLATE.replace('{fromAth}', pctOrDash(-59.53))).toBe('-59.53%% from the all-time high');
    expect(ATH_TEMPLATE.replace('{fromAth}', plainPct(-59.53))).toBe('-59.53% from the all-time high');
    expect(plainPct(null)).toBe('—');
  });

  it('bites: hero.ts never passes a %-suffixed string into the ATH templates', () => {
    const hero = read('lib', 'storybook', 'hero.ts');
    expect(hero).not.toContain("fromAth: pctOrDash(");
    expect(hero).toContain("fromAth: plainPct(a.fromAthPct)");
    expect(hero).toContain("fromAth: plainPct(f.ath.fromAthPct)");
  });
});

describe('VWAP distance — sign and word agree', () => {
  it('fail-first: abs() turned a below-VWAP reading into an upward arrow', () => {
    expect(formatSignedPercent(Math.abs(-0.12))).toBe('▲ +0.12%');
    expect(formatSignedPercent(-0.12)).toBe('▼ -0.12%');
    expect(formatSignedPercent(0.33)).toBe('▲ +0.33%');
  });

  it('bites: the panel formats the signed value', () => {
    const panel = read('components', 'replay', 'BarReplayPanel.tsx');
    expect(panel).not.toContain('formatSignedPercent(Math.abs(vwapPct))');
    expect(panel).toContain('formatSignedPercent(vwapPct)');
  });
});

describe('Volume ratio — one multiplication sign', () => {
  it('the value carries the ×, so no locale label may carry it too', () => {
    for (const file of ['en', 'hi', 'gu', 'mr', 'ta', 'te', 'bn', 'pseudo']) {
      const messages = JSON.parse(read('messages', `${file}.json`)) as { replay?: { volumeRatio?: string } };
      if (!messages.replay?.volumeRatio) return; // locale falls back to en for this key
      expect(messages.replay.volumeRatio, file).not.toContain('×');
    }
  });
});

describe('Support / resistance labels use the instrument precision contract', () => {
  it('bites: raw floats are never interpolated into the chart labels', () => {
    const chart = read('components', 'replay', 'ReplayChart.tsx');
    expect(chart).not.toContain('{supportText} {sr.support}');
    expect(chart).not.toContain('{resistanceText} {sr.resistance}');
    expect(chart).toContain('{supportText} {formatLevel(sr.support)}');
    expect(chart).toContain('{resistanceText} {formatLevel(sr.resistance)}');
    expect(read('components', 'replay', 'BarReplayPanel.tsx')).toContain("formatLevel={(v) => priceText(v) ?? '—'}");
  });
});

describe('Event dates — formatted, never sliced', () => {
  it('fail-first: slice(0, 10) truncates an RFC-822 date; eventDate formats it', () => {
    const pubDate = 'Thu, 31 Dec 2026 13:36:37 +0530';
    expect(pubDate.slice(0, 10)).toBe('Thu, 31 De');
    expect(eventDate(pubDate)).toBe('31 Dec 2026');
    expect(eventDate('2026-12-30T18:30:00.000Z')).toBe('31 Dec 2026'); // 00:00 IST next day
    expect(eventDate(null)).toBeNull();
    expect(eventDate('')).toBeNull();
    expect(eventDate('not a date')).toBeNull();
  });

  it('bites: no pubDate.slice remains in the storybook components', () => {
    expect(read('components', 'storybook', 'StoryMode.tsx')).not.toContain('pubDate.slice(0, 10)');
    expect(read('components', 'storybook', 'StorybookShell.tsx')).not.toContain('pubDate.slice(0, 10)');
    expect(read('components', 'storybook', 'StoryMode.tsx')).toContain("eventDate(e.pubDate) ?? '—'");
    expect(read('components', 'storybook', 'StorybookShell.tsx')).toContain('date: eventDate(e.pubDate)');
  });
});
