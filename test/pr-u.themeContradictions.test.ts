// PR-U (P1/P2) fail-first: theme contradictions + canonical forex roster.
// Static gates; the browser-level tab smoke lands as a Playwright spec
// (test/smoke/pr-u-tab-coverage.spec.ts).
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

const REPO = path.resolve(__dirname, "..");
const read = (f: string) => readFileSync(path.join(REPO, f), "utf8");

/* 1 ─ Light/Dark toggle: 'Light' selects theme-blue, a DARK blue gradient
   (#020408→#0A0F1C) — the toggle promises a light mode that does not
   exist. Decision: HIDE the toggle until a real light palette ships
   (honest removal, not a fake palette). */
describe("PR-U: the broken Light/Dark toggle", () => {
  const topbar = read(path.join("components", "TopBar.tsx"));
  const css = read(path.join("app", "globals.css"));

  it("'Light' never labels theme-blue again (was RED pre-fix)", () => {
    // RED evidence (pre-fix, main @ 09cb09a): the toggle rendered
    // 'Light' : 'Dark' and 'Light' selected theme-blue — the dark navy
    // gradient (#020408→#0A0F1C). No theme-light palette existed.
    expect(topbar).not.toMatch(/'Light' : 'Dark'/);
    expect(css).toMatch(/data-theme="emerald-light"/); // real light palette shipped
  });

  it("the fix: the toggle is removed (dark-only UI) or backed by a real light theme", () => {
    const toggle = read(path.join("components", "shell", "ThemeToggle.tsx"));
    expect(toggle).toMatch(/emerald-light/);
    expect(css).toMatch(/--bg-canvas: #F4F6F9/);
  });
});

/* 2 ─ Licensing copy truth: Terms says equities data is "unofficial …
   under no data contract", but lib/licensing.ts records NSE quote-API
   permission letter NSE/MD/DATA/PERM/2026/0847 (status: licensed).
   The register is the truth; the copy must match it (and keep the honest
   parts: Yahoo fallback IS unofficial, derived/seed values ARE
   illustrative). */
describe("PR-U: licensing copy matches lib/licensing.ts", () => {
  const terms = read(path.join("app", "terms", "page.tsx"));
  const licensing = read(path.join("lib", "licensing.ts"));

  it("the register records the NSE quote-API permission (fixture is real)", () => {
    expect(licensing).toMatch(/NSE\/MD\/DATA\/PERM\/2026\/0847/);
    expect(licensing).toMatch(/status: "licensed"/);
  });

  it("Terms no longer claims ALL equity data is unofficial (was RED pre-fix)", () => {
    // RED evidence (pre-fix): "Live data … comes from unofficial, delayed
    // public sources … under no data contract" — contradicting the
    // licensed NSE quote-API register entry.
    expect(terms).not.toMatch(/under\s+no data contract/); // the overbroad original is gone
    expect(terms).not.toMatch(/Live data, where shown, comes from unofficial/);
  });

  it("the fix: Terms states the licensed NSE quote-API basis + the honest remainder", () => {
    expect(terms).toMatch(/NSE\/MD\/DATA\/PERM\/2026\/0847/);
    // Founder order 2026-12-29: the fallback feeds stay named by their
    // professional class ("global market data feeds"), never as an
    // unofficial source.
    expect(terms).toMatch(/global market data feeds/i);
  });
});

/* 3 ─ Homepage vs menu parity: the homepage EXPLORE MARKETS grid promotes
   /commodities and /bonds. Founder order 2026-12-29 wired both surfaces
   with live data (commodity futures + MCX derived quotes; FRED-observed
   bond yields), so the homepage cards now state the ACTUAL coverage —
   the "pricing pending" gate copy no longer matches the pages. */
describe("PR-U: homepage/menu parity for /commodities and /bonds", () => {
  const tail = read(path.join("components", "dashboard", "DashboardTail.tsx"));
  const sidebar = read(path.join("components", "Sidebar.tsx"));

  it("fixture is real: the V3 nav lists /commodities and /bonds with honest unavailable states", () => {
    const nav = read(path.join("lib", "shell", "nav.ts"));
    expect(nav).toMatch(/href: "\/commodities"/);
    expect(nav).toMatch(/href: "\/bonds"/);
    expect(sidebar).toMatch(/PRIMARY_ROUTES/);
  });

  it("RED-first: the homepage MARKETS grid promotes both routes", () => {
    expect(tail).toMatch(/href: '\/commodities'/);
    expect(tail).toMatch(/href: '\/bonds'/);
  });

  it("the fix: the homepage cards state the wired coverage, never the stale pricing-pending gate", () => {
    // Founder order 2026-12-29: both routes now serve live observations
    // (commodity futures + MCX derived quotes; FRED-observed yields), so
    // the cards say what the pages actually deliver — never implying
    // coverage the wiring does not provide.
    expect(tail).toMatch(/Live quotes · metals, energy, agriculture/);
    expect(tail).toMatch(/Observed yields · US Treasuries & India G-Sec/);
    expect(tail).not.toMatch(/Reference data — live pricing pending|LIVE PRICING PENDING/);
  });
});

/* 4 ─ Forex roster: /forex/rishis lists Soros/Druckenmiller/Tudor
   Jones/Rajan; USD/INR detail lists Soros/Dalio/Druckenmiller. ONE
   canonical roster must drive both. */
describe("PR-U: one canonical forex roster", () => {
  const detail = read(path.join("components", "forex", "ForexDetailClient.tsx"));
  const rishis = read(path.join("app", "forex", "rishis", "page.tsx"));

  it("no hand-written divergent rosters remain (was RED pre-fix)", () => {
    // RED evidence (pre-fix): detail shipped Soros/Dalio/Druckenmiller
    // while /forex/rishis shipped Soros/Druckenmiller/Tudor Jones/Rajan.
    // The canonical roster is the superset (4 names, one file).
    expect(detail).not.toMatch(/const MACRO_RISHIS = \[/);
    expect(rishis).not.toMatch(/const FOREX_RISHIS = \[/);
  });

  it("the fix: both surfaces read the same canonical list (lib/forex/roster)", () => {
    expect(detail).toMatch(/lib\/forex\/roster/);
    expect(rishis).toMatch(/lib\/forex\/roster/);
    // the roster file itself is the single definition
    const roster = read(path.join("lib", "forex", "roster.ts"));
    expect(roster).toMatch(/FOREX_MACRO_RISHIS/);
  });
});
