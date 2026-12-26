/**
 * PR-W4 / PR-W3 (master brief) — user-facing copy integrity pins.
 *
 * Every assertion names a live audit finding. The rule behind all of them is
 * Constitution C1: UI text must describe the product as it actually is, and
 * internal identifiers (audit codes, roadmap tracks, module paths) must not
 * leak into copy a visitor reads.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import en from '@/messages/en.json';

const read = (p: string) => readFileSync(join(process.cwd(), p), 'utf8');

const USER_FACING = [
  'app/bonds/page.tsx',
  'app/bonds/rishis/page.tsx',
  'app/bonds/screener/page.tsx',
  'app/commodities/page.tsx',
  'app/crypto/page.tsx',
  'app/forex/page.tsx',
  'app/forex/pairs/page.tsx',
  'app/methodology/page.tsx',
  'components/dashboard/TodayPanel.tsx',
  'components/crypto/CryptoDetailClient.tsx',
  'components/commodities/CommodityDetailClient.tsx',
  'components/forex/ForexDetailClient.tsx',
  'components/bonds/BondDetailClient.tsx',
];

/** Comments explain history by quoting the old code — only strings count. */
function stringLiteralsOnly(src: string): string {
  return src
    .split('\n')
    .filter((line) => {
      const t = line.trim();
      return !t.startsWith('//') && !t.startsWith('*') && !t.startsWith('/*');
    })
    .join('\n');
}

describe('W4.3 — internal identifiers never reach the UI', () => {
  it.each(USER_FACING)('%s carries no audit code or module path in its markup', (file) => {
    const code = stringLiteralsOnly(read(file));
    for (const leak of ['(AUDIT P0)', 'AUDIT P0)', 'engine (lib/scoring)', '(P0-1)']) {
      expect(code, `${file} still contains "${leak}"`).not.toContain(leak);
    }
  });

  it('the methodology index no longer publishes the roadmap track code', () => {
    expect(read('app/methodology/page.tsx')).not.toContain('S2-03');
  });

  it('the dispersion methodology page is public prose (no file, function or rule ids)', () => {
    const doc = read('docs/methodology/dispersion.md');
    for (const leak of ['lib/consensus/orchestrator.ts', 'lib/consensus/dispersion.ts', 'dispersion.test.ts',
      'buildConsensus', 'sanitizeConsensus', 'tensionSpread', 'T11', 'rule 16', 'rule 3']) {
      expect(doc, `dispersion.md still names "${leak}"`).not.toContain(leak);
    }
    // positive control: the metric itself is still documented (the phrase
    // wraps across a line in the source, so match its stem)
    expect(doc).toContain('population standard');
    expect(doc).toContain('deviation');
    expect(doc).toContain('σ');
  });
});

describe('W4.2 — the disclaimer modal spaces its source line', () => {
  it('a space binds the source line to the following sentence', () => {
    const modal = read('components/ui/DisclaimerModal.tsx');
    expect(modal).toContain("{sourceLine}{' '}");
    expect(modal).not.toMatch(/\{sourceLine\}\s*\n\s*Data may be delayed/);
  });
});

describe('W4.1 — the theme control names the themes that exist', () => {
  const bar = read('components/TopBar.tsx');
  // comments explain the removed claim by quoting it — only code counts.
  const barCode = stringLiteralsOnly(bar);

  it('does not offer a Light theme the app does not have', () => {
    expect(barCode).not.toContain("'Light'");
    expect(barCode).not.toContain('☀');
  });

  it('names the two real variants and applies a saved choice on mount', () => {
    expect(bar).toContain("'Blue'");
    expect(bar).toContain("'Black'");
    expect(bar).toContain('applyThemeClass');
    // the saved preference is applied to the document, not just to state
    expect(bar).toMatch(/useEffect\([\s\S]*applyThemeClass\(next\)/);
  });
});

describe('W3.3 — the lab namespace exists (no humanized keys as UI text)', () => {
  const lab = (en as Record<string, Record<string, unknown>>).lab as Record<string, unknown>;
  const USED = [
    'scoreHeader',
    'promoteButton',
    'remove',
    'sort',
    'conviction',
    'promoteDialog',
  ];

  it('en.json declares every `lab.*` key the watchlist renders', () => {
    expect(lab).toBeTruthy();
    for (const key of USED) expect(lab, `lab.${key} missing`).toHaveProperty(key);
    const sort = lab.sort as Record<string, string>;
    expect(sort.change24h).toBe('Change (24h)');
    const dialog = lab.promoteDialog as Record<string, string>;
    for (const k of ['promote', 'holdings', 'shares', 'suggested', 'keepInWatchlist', 'confirm', 'cancel']) {
      expect(dialog, `lab.promoteDialog.${k} missing`).toHaveProperty(k);
    }
  });

  it('the lab page provides the namespace', () => {
    const page = read('app/lab/page.tsx');
    expect(page).toContain('overview, lab }');
  });
});

describe('W3.3 — a suppressed verdict renders as missing, never as 0 or 1', () => {
  const watchlist = read('components/lab/WatchlistTab.tsx');

  it('never coerces a null consensus to 0', () => {
    expect(watchlist).not.toContain('row?.consensus ?? 0');
  });

  it('renders the council conviction as an em dash when there is no verdict', () => {
    expect(watchlist).toContain("i.rishiConviction ?? '\\u2014'");
    expect(watchlist).toContain('no verdict — seed data');
  });

  it('refuses to promote a holding without an observed price', () => {
    expect(watchlist).toContain('No live quote for');
    expect(watchlist).toContain('avgPrice === null');
  });
});

describe('W4.2 — the legal pages publish a reachable contact state', () => {
  it('terms and privacy render the one contact source instead of a dead "contact us"', () => {
    for (const page of ['app/terms/page.tsx', 'app/privacy/page.tsx']) {
      const src = read(page);
      expect(src, `${page} must import the contact config`).toContain('@/lib/legal/contact');
      expect(src).toContain('CONTACT_EMAIL');
    }
  });

  it('the config never invents an address', () => {
    const cfg = read('lib/legal/contact.ts');
    // positive control: the variable name is the documented contract
    expect(cfg).toContain('NEXT_PUBLIC_CONTACT_EMAIL');
    expect(cfg).not.toMatch(/@rishi-terminal\.(com|app|in)/);
  });
});
