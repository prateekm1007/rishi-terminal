/**
 * v8.7 Master Implementation Spec §01 / §07 — the shell exposes NINE
 * first-class destinations (Today, Markets, Stocks, Commodities, Bonds,
 * Portfolio Lab, News, Alerts, Rishis); Crypto and Forex are Markets
 * sub-destinations; Pricing sits under account/access; the Full Audit list
 * and the raw 9-Field Metric Registry are internal tooling and are NOT
 * customer-facing shell controls. No route is removed.
 *
 * Fail-first on main before this slice (f3f8cbbe): the primary bar carried
 * twelve destinations, Pricing was one of them, and the shell rendered a
 * "Full Audit (26)" button plus a "9-Field Metric Registry" badge.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import {
  ACCESS_ROUTES,
  isInMarketsSection,
  MARKET_ROUTES,
  PRIMARY_ROUTES,
  PRIMARY_ROUTE_COUNT,
  SHELL_ROUTES,
} from '../lib/shell/nav';
import { subTabsForPath } from '../lib/shell/subtabs';

const read = (p: string) => readFileSync(p, 'utf8');
/** The shell source with comments removed, so a comment that EXPLAINS the removal cannot satisfy the pin. */
const shell = read('components/shell/AppShell.tsx')
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/^\s*\/\/.*$/gm, '');
const hrefs = (routes: { href: string }[]) => routes.map((r) => r.href);

/** The twelve destinations the pre-v8.7 bar carried — every one must remain reachable from the shell. */
const PRE_V87_NAV = ['/', '/stocks', '/lab', '/alerts', '/crypto', '/forex', '/commodities', '/bonds', '/pulse', '/rishis', '/news', '/pricing'];

describe('v8.7 §01 — nine first-class destinations', () => {
  it('the primary bar is exactly the nine screens of the spec, in spec order', () => {
    expect(hrefs(PRIMARY_ROUTES)).toEqual(['/', '/pulse', '/stocks', '/commodities', '/bonds', '/lab', '/news', '/alerts', '/rishis']);
    expect(PRIMARY_ROUTE_COUNT).toBe(9);
    expect(PRIMARY_ROUTES.find((r) => r.href === '/pulse')?.label).toBe('Markets');
  });

  it('Crypto and Forex are Markets sub-destinations (routes kept); Pricing is under account/access', () => {
    expect(hrefs(MARKET_ROUTES)).toEqual(['/crypto', '/forex']);
    expect(ACCESS_ROUTES.map((r) => r.href)).toContain('/pricing');
    expect(PRIMARY_ROUTES.map((r) => r.href)).not.toContain('/pricing');
  });

  it('CONTROL — no pre-v8.7 destination was dropped from the shell', () => {
    const reachable = new Set(hrefs(SHELL_ROUTES));
    for (const href of PRE_V87_NAV) expect(reachable.has(href), `${href} is no longer reachable from the shell`).toBe(true);
  });

  it('the Markets section owns /pulse, /crypto and /forex pages, and nothing else', () => {
    for (const p of ['/pulse', '/pulse?tab=macro', '/crypto', '/crypto/BTC', '/forex', '/forex/rishis']) expect(isInMarketsSection(p), p).toBe(true);
    for (const p of ['/', '/stocks', '/lab', '/commodities', '/bonds', '/cryptox']) expect(isInMarketsSection(p), p).toBe(false);
  });

  it('the section tab strip carries Crypto and Forex on every Markets page', () => {
    const pulse = hrefs(subTabsForPath('/pulse'));
    expect(pulse).toContain('/crypto');
    expect(pulse).toContain('/forex');
    expect(pulse.slice(0, 9)).toEqual([
      '/pulse?tab=overview', '/pulse?tab=macro', '/pulse?tab=rotation', '/pulse?tab=evidence',
      '/pulse?tab=currency', '/pulse?tab=brief', '/pulse?tab=breadth', '/pulse?tab=blocks', '/pulse/markets',
    ]);
    expect(hrefs(subTabsForPath('/crypto'))).toEqual(pulse);
    expect(hrefs(subTabsForPath('/forex'))).toEqual([...pulse, '/forex/rishis']);
    // v8.8 chart-first Stock Detail workspace (founder order): /stock/<symbol>
    // owns its navigation (one page, four zones, a scroll-aware anchor bar),
    // so the shell strip becomes ONE "Back to Screener" link — never the eight
    // identical pills the founder's audit found. Spec §05: "no duplicate
    // global shell"; the stock page still returns to /stocks with its state.
    // Fail-first: the pre-v8.8 pin here read `.length).toBe(8)`.
    const stockStrip = subTabsForPath('/stock/RELIANCE');
    expect(stockStrip).toEqual([{ href: '/stocks', label: 'Screener' }]);
    expect(subTabsForPath('/stock/TCS')).toEqual(stockStrip);
    // CONTROL: other sections' strips are untouched
    expect(subTabsForPath('/lab').length).toBe(5);
    expect(subTabsForPath('/forex/USDINR').length).toBe(8);
  });

  it('the Markets label and the access labels exist in every locale catalog', () => {
    const catalogs = readdirSync('messages').filter((f) => f.endsWith('.json'));
    expect(catalogs.length).toBeGreaterThanOrEqual(8);
    for (const f of catalogs) {
      const nav = JSON.parse(read(`messages/${f}`)).nav;
      for (const key of ['marketsSection', 'privacy', 'terms']) expect(nav[key], `${f}: nav.${key}`).toBeTypeOf('string');
    }
  });
});

describe('v8.7 §07 — internal tooling stays out of the customer shell', () => {
  it('the shell renders no Full Audit control and no raw Metric Registry badge', () => {
    expect(shell).not.toMatch(/FullAuditDrawer/);
    expect(shell).not.toMatch(/data-shell-audit/);
    expect(shell).not.toMatch(/data-shell-registry/);
    expect(shell).not.toMatch(/Full Audit/);
    expect(shell).not.toMatch(/9-Field Metric Registry/);
    expect(shell).not.toMatch(/AUDIT_ITEM_COUNT/);
  });

  it('CONTROL — the user-facing entries stay: Ask Rishi, Sign in, the account menu with Pricing, the Evidence Drawer primitive', () => {
    expect(shell).toMatch(/data-shell-ask/);
    expect(shell).toMatch(/href="\/auth\/signin"/);
    expect(shell).toMatch(/data-shell-account/);
    expect(shell).toMatch(/ACCESS_ROUTES\.map/);
    expect(existsSync('components/v81/Drawer.tsx')).toBe(true);
    expect(existsSync('components/v81/ProvenanceBadge.tsx')).toBe(true);
  });

  it('the raw registry stays reachable for QA only, through the #metric-registry URL fragment', () => {
    expect(shell).toMatch(/window\.location\.hash === "#metric-registry"/);
    expect(shell).toMatch(/MetricRegistryDrawer/);
  });

  it('the Full Audit list lives at /methodology/audit, noindex, from the same 26-item module', () => {
    const page = read('app/methodology/audit/page.tsx');
    expect(page).toMatch(/AUDIT_ITEMS/);
    expect(page).toMatch(/index: false/);
    expect(existsSync('components/v81/FullAuditDrawer.tsx')).toBe(false);
    expect(existsSync('components/v81/auditItems.ts')).toBe(true);
  });
});
