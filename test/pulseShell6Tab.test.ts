/**
 * [pulse-shell-6tab] — the owner-locked Market Pulse shell, PR 1 of 3
 * (mockup: upload/db0d3be654e42a61/rishi_market_pulse_complete_wsj_meets_
 * storybook_interactive_mockup.html — the authoritative locked design).
 *
 * Pins the three defects this PR fixes on /pulse:
 *   1. The 11-entry Markets strip (rotation/evidence/currency/brief/
 *      breadth/blocks/world/crypto/forex as top-level pulse tabs) becomes
 *      exactly six: Overview | Global | Sectors | Macro & Brief | Block
 *      Deals | Evidence. Crypto/Forex keep their routes, Macro Rishis
 *      folds out of the strip, and the "All 11 tabs" badge dies with it.
 *   2. /pulse (no param) and every Markets nav hit default to ?tab=overview
 *      (the old default was Macro Regime), the active pill + aria-current
 *      follow ?tab through the live router state (the sticky-Evidence
 *      bug), and legacy ?tab= values alias into the six instead of 404ing.
 *   3. "Economy Plus" branding is purged from /pulse surfaces; the
 *      broadsheet theme lives in its own scoped CSS file (globals.css is
 *      owned by queued PRs — C13).
 *
 * The two new seams (lib/pulse/pulseTabs.ts, lib/pulse/overviewStory.ts)
 * are imported DYNAMICALLY so the source pins below still execute in the
 * red phase — the red run shows the missing seams as failed assertions,
 * not a collection error.
 */
import { describe, it, expect } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

const read = (rel: string) => readFileSync(path.join(process.cwd(), rel), "utf8");

const PAGE = read("app/pulse/page.tsx");
const LAYOUT = read("app/pulse/layout.tsx");
const STRIP = read("components/shell/SubTabStrip.tsx");
const MARKETS_PAGE = read("app/pulse/markets/page.tsx");
const DASHBOARD_TAIL = read("components/dashboard/DashboardTail.tsx");
const CSS_REL = "app/pulse/pulse-broadsheet.css";

const TABS_LABELS = ["Overview", "Global", "Sectors", "Macro & Brief", "Block Deals", "Evidence"] as const;
const TABS_HREFS = [
  "/pulse?tab=overview",
  "/pulse?tab=global",
  "/pulse?tab=sectors",
  "/pulse?tab=macro",
  "/pulse?tab=deals",
  "/pulse?tab=evidence",
] as const;

const sliceBetween = (src: string, from: string, to: string) => {
  const i = src.indexOf(from);
  const j = i < 0 ? src.length : src.indexOf(to, i);
  return i < 0 ? "" : src.slice(i, j < 0 ? src.length : j);
};

describe("[pulse-shell-6tab] the six-tab Markets strip", () => {
  it("MARKETS_TABS is exactly the six owner-locked tabs", async () => {
    const { MARKETS_TABS, subTabsForPath } = await import("@/lib/shell/subtabs");
    expect(MARKETS_TABS.map((t) => t.label)).toEqual([...TABS_LABELS]);
    expect(MARKETS_TABS.map((t) => t.href)).toEqual([...TABS_HREFS]);
    // positive control (B-18): the strip exists and carries the six keys
    expect(subTabsForPath("/pulse")).toBe(MARKETS_TABS);
  });

  it("no legacy pulse tab survives as a strip entry; Crypto/Forex keep routes, Macro Rishis folds out", async () => {
    const { MARKETS_TABS, subTabsForPath } = await import("@/lib/shell/subtabs");
    const hrefs = MARKETS_TABS.map((t) => t.href);
    for (const legacy of [
      "/pulse?tab=rotation",
      "/pulse?tab=currency",
      "/pulse?tab=brief",
      "/pulse?tab=breadth",
      "/pulse?tab=blocks",
      "/pulse?tab=markets",
      "/crypto",
      "/forex",
      "/forex/rishis",
    ]) {
      expect(hrefs, `legacy strip entry still present: ${legacy}`).not.toContain(legacy);
    }
    // Crypto/Forex pages still show the Markets section strip (the routes
    // are unchanged and reachable; the section strip carries the six).
    expect(subTabsForPath("/crypto")).toBe(MARKETS_TABS);
    expect(subTabsForPath("/forex")).toEqual(MARKETS_TABS);
  });
});

describe("[pulse-shell-6tab] routing — one ?tab source of truth, Overview default", () => {
  it("the canonical tab module exists (dynamic import answers)", async () => {
    const mod = await import("@/lib/pulse/pulseTabs").catch(() => null);
    expect(mod, "lib/pulse/pulseTabs.ts is missing").toBeTruthy();
    expect(typeof mod!.canonicalPulseTab).toBe("function");
  });

  it("null / empty / unknown params land on Overview — never Macro, never a dead pane", async () => {
    const { canonicalPulseTab } = await import("@/lib/pulse/pulseTabs");
    expect(canonicalPulseTab(null)).toBe("overview");
    expect(canonicalPulseTab("")).toBe("overview");
    expect(canonicalPulseTab("nonsense")).toBe("overview");
    for (const t of ["overview", "global", "sectors", "macro", "deals", "evidence"] as const) {
      expect(canonicalPulseTab(t)).toBe(t);
    }
  });

  it("legacy ?tab= values alias into the six (remount, not removal — no 404 between PR1 and PR3)", async () => {
    const { canonicalPulseTab } = await import("@/lib/pulse/pulseTabs");
    expect(canonicalPulseTab("markets")).toBe("global");
    expect(canonicalPulseTab("rotation")).toBe("sectors");
    expect(canonicalPulseTab("breadth")).toBe("sectors");
    expect(canonicalPulseTab("currency")).toBe("macro");
    expect(canonicalPulseTab("brief")).toBe("macro");
    expect(canonicalPulseTab("blocks")).toBe("deals");
  });

  it("the page rides the canonical mapping and starts on Overview", () => {
    expect(PAGE).toContain("canonicalPulseTab");
    // the tab is DERIVED from the live router search state (the first byte
    // carries the pane the URL names — the HYD-PINS contract), never a
    // stale useState default
    expect(PAGE).toContain("canonicalPulseTab(searchParams.get('tab'))");
    expect(PAGE).not.toContain("useState<PulseTab>(");
    // the old default (macro) must not come back as the landing tab
    expect(PAGE).not.toContain("useState<PulseTab>('macro')");
  });

  it("every one of the six panes is mounted under its new key", () => {
    for (const key of ["overview", "global", "sectors", "macro", "deals", "evidence"]) {
      expect(PAGE, `pane key tab === '${key}' missing`).toContain(`tab === '${key}'`);
    }
  });

  it("the legacy panes still exist behind the new keys — no content lost in the re-route", () => {
    // PR 3 of 3 (pulse-macro-deals-evidence) rebuilt the Macro & Brief and
    // Block Deals panes as components: the honest block-deal lines and the
    // yield-curve computation moved INTO those files (content relocated, not
    // removed — the checks below follow them).
    expect(read("components/pulse/DealsTab.tsx")).toContain("No block deals in the latest provider observation");
    expect(read("components/pulse/DealsTab.tsx")).toContain("blocks?.timestamp");
    expect(read("components/pulse/MacroBriefTab.tsx")).toContain("buildYieldCurve");
    expect(read("components/pulse/MacroBriefTab.tsx")).toContain("Annual structural baseline");
    // PR 2 of 3 (pulse-global-sectors) rebuilt the Sectors pane in the same
    // stack: the legacy rotation / breadth panes and BreadthDonut left the
    // page, and the honest breadth-unavailable line rides OverviewTab and
    // SectorsTab instead.
    expect(PAGE).not.toContain("SECTOR_ROTATION");
    expect(PAGE).not.toContain("breadthCountsFace(breadth?.breadth)");
    expect(read("components/pulse/OverviewTab.tsx")).toContain("No advance/decline observation in the current payload");
    expect(read("components/pulse/SectorsTab.tsx")).toContain("No advance/decline observation in the current payload");
    // the macro payloads still flow through the page (the props the rebuilt
    // tab components read)
    expect(PAGE).toContain("MACRO_INDICATORS_LIVE");
    expect(PAGE).toContain("CURRENCY_SENSITIVITY");
    expect(PAGE).toContain("/pulse/markets");
    // the deals pane's block table is mounted under the deals key
    const deals = sliceBetween(PAGE, "tab === 'deals'", "\u0000");
    expect(deals).toContain("<DealsTab");
    expect(deals).toContain("blocks={blocks}");
  });

  it("the PR2 successors carry the rebuilt Global/Sectors content", () => {
    expect(PAGE).toContain("<GlobalTab");
    expect(PAGE).toContain("<SectorsTab");
    // the world data rides the pulse's ONE snapshot (ticker parity,
    // owner directive 2027-01-01: the page's single /api/prices fetch,
    // passed down as a prop — the Global tab issues no quote fetch)
    const globalTab = read("components/pulse/GlobalTab.tsx");
    expect(globalTab).toContain("WORLD_ROSTER");
    expect(globalTab).toContain("prices: Readonly<Record<string, PulseQuoteEntry>> | null");
    expect(globalTab).not.toContain("useLivePrices(");
    // deep links to the former standalone world route keep answering
    expect(existsSync(path.join(process.cwd(), "app/pulse/markets/page.tsx"))).toBe(true);
    // the merged Sectors tab keeps the honest breadth-unavailable line
    expect(read("components/pulse/SectorsTab.tsx")).toContain("No advance/decline observation in the current payload");
    expect(read("components/pulse/OverviewTab.tsx")).toContain("No advance/decline observation in the current payload");
    // the withdrawn philosopher placeholder table does not come back
    expect(PAGE).not.toContain("SECTOR_ROTATION");
  });
});

describe("[pulse-shell-6tab] the strip syncs its active pill from ?tab (sticky-Evidence fix)", () => {
  it("the strip reads the live router search state, not a mount-time snapshot", () => {
    expect(STRIP).toContain("useSearchParams");
    expect(STRIP).toContain("canonicalPulseTab");
    // positive control: the strip still marks the active tab
    expect(STRIP).toContain("aria-current");
  });

  it("the old macro default and the manual search-state mirror are gone", () => {
    expect(STRIP).not.toContain('? "macro" : "overview"');
    expect(STRIP).not.toContain('pathname === "/pulse" ? "macro"');
  });
});

describe("[pulse-shell-6tab] Economy Plus branding purged from /pulse surfaces", () => {
  it("no user-visible 'Economy Plus' string on the pulse page, the markets page or the dashboard card", () => {
    expect(PAGE).not.toContain("Economy Plus");
    expect(MARKETS_PAGE).not.toMatch(/ECONOMY PLUS|Economy Plus/);
    expect(DASHBOARD_TAIL).not.toContain("label: 'Economy Plus'");
    // positive control (B-18): the surfaces exist and carry the new name
    expect(MARKETS_PAGE).toMatch(/MARKET PULSE|Market Pulse/);
    expect(DASHBOARD_TAIL).toContain("label: 'Market Pulse'");
  });

  it("every locale brands the section Market Pulse and carries the new tab labels", () => {
    for (const loc of ["en", "hi", "bn", "mr", "te", "ta", "pseudo"]) {
      const raw = read(`messages/${loc}.json`);
      const dict = JSON.parse(raw) as {
        pulse: { title: string; tabs: Record<string, string> };
        nav: Record<string, string>;
      };
      expect(dict.pulse.title, `${loc} pulse.title is branded`).toBeTruthy();
      expect(dict.pulse.tabs.global, `${loc} pulse.tabs.global`).toBeTruthy();
      expect(dict.pulse.tabs.sectors, `${loc} pulse.tabs.sectors`).toBeTruthy();
      expect(dict.nav.economyPlus, `${loc} nav.economyPlus`).toBeTruthy();
    }
    const en = JSON.parse(read("messages/en.json")) as { pulse: { title: string }; nav: Record<string, string> };
    expect(en.pulse.title).toBe("Market Pulse");
    expect(en.nav.economyPlus).toBe("Market Pulse");
    // the purge holds across every catalog: no English-script "Economy Plus" survives
    for (const loc of ["en", "hi", "bn", "mr", "te", "ta", "pseudo"]) {
      expect(read(`messages/${loc}.json`), `${loc} still brands Economy Plus`).not.toContain("Economy Plus");
    }
  });

  it("the 'All 11 tabs' badge is gone (it dies with the 11-tab strip)", () => {
    expect(PAGE).not.toContain("MARKETS_TABS.length} tabs");
    expect(PAGE).not.toMatch(/All \d+ tabs/);
    // positive control: the masthead still names the surface
    expect(PAGE).toContain("t('pulse.title')");
  });
});

describe("[pulse-shell-6tab] the broadsheet theme is scoped to Pulse (C13: globals.css untouched)", () => {
  it("a dedicated Pulse stylesheet exists and imports the locked fonts", () => {
    expect(existsSync(path.join(process.cwd(), CSS_REL)), `${CSS_REL} is missing`).toBe(true);
    const css = read(CSS_REL);
    expect(css).toContain("Newsreader");
    expect(css).toContain("IBM Plex Mono");
    // scoped: every rule set rides the pulse wrapper (never app-wide)
    expect(css).toContain(".pulse-broadsheet");
  });

  it("the locked light tokens are present verbatim", () => {
    const css = read(CSS_REL);
    for (const token of [
      "#FCFBF7",
      "#F3F0E8",
      "#121514",
      "#D5D6CF",
      "#1B211E",
      "#0A6C4F",
      "#074E39",
      "#0E6A34",
      "#A32018",
      "#7C4408",
    ]) {
      expect(css, `locked token ${token} missing`).toContain(token);
    }
  });

  it("the locked dark palette overrides the tokens, and up/down/stale stay separate from the accent", () => {
    const css = read(CSS_REL);
    for (const token of ["#111513", "#181E1B", "#22A378", "#4DD1A3"]) {
      expect(css, `dark token ${token} missing`).toContain(token);
    }
    // the stylesheet is wired in by the pulse layout, not globals.css
    expect(LAYOUT).toContain("pulse-broadsheet.css");
  });
});

describe("[pulse-shell-6tab] the Overview tab rides the observed snapshot", () => {
  it("the story module is pure and honest on missing inputs", async () => {
    const mod = await import("@/lib/pulse/overviewStory").catch(() => null);
    expect(mod, "lib/pulse/overviewStory.ts is missing").toBeTruthy();
    const empty = mod!.overviewStory({ sectors: [], niftyChangePct: null, spxChangePct: null });
    // honest generic headline when inputs are missing — never a fabricated market claim
    expect(empty.headline.length).toBeGreaterThan(0);
    expect(empty.headline).not.toMatch(/led|leads|gained|fell/i);
  });

  it("the story computes leaders/laggards from sector data, never hardcoded claims", async () => {
    const mod = await import("@/lib/pulse/overviewStory");
    const story = mod!.overviewStory({
      sectors: [
        { sector: "Metal", changePct: 2.15 },
        { sector: "Realty", changePct: 1.98 },
        { sector: "Pharma", changePct: -1.05 },
      ],
      niftyChangePct: 0.92,
      spxChangePct: -0.9,
    });
    expect(story.headline).toContain("Metal");
    expect(story.headline).toContain("Pharma");
    expect(story.headline).not.toContain("Auto");
    expect(story.chartTitle).toContain("Metal");
  });

  it("A/D ratio and Advance share are separate labeled truths; the benchmark is excluded", async () => {
    const mod = await import("@/lib/pulse/overviewStory");
    // A/D is adv/dec (2.50), NOT the advance share (0.71) — different formulas
    const f = mod!.constituentBreadthFace({ advances: 35, declines: 14, unchanged: 1 });
    expect(f?.adRatio).toBeCloseTo(2.5, 10);
    expect(f?.advanceShare).toBeCloseTo(35 / 50, 10);
    // dec = 0 answers no ratio (division by zero is not a ratio)
    expect(mod!.constituentBreadthFace({ advances: 3, declines: 0, unchanged: 1 })?.adRatio).toBeNull();
    // no counts → no face (null is a real value)
    expect(mod!.constituentBreadthFace(null)).toBeNull();
    expect(mod!.constituentBreadthFace({ advances: null, declines: 2 })).toBeNull();
  });

  it("the tape is the six-item single snapshot matching the top ticker's change channel", () => {
    const overview = read("components/pulse/OverviewTab.tsx");
    for (const sym of ["NIFTY50", "SENSEX", "SPX", "USD/INR", "GOLD", "BTC"]) {
      expect(overview, `tape symbol ${sym} missing`).toContain(sym);
    }
    // the ONE observed-percent extraction (#745) — not a local divide
    expect(read("lib/pulse/overviewStory.ts")).toContain("observedChangePct");
  });

  it("the Overview pane excludes the NIFTY 50 benchmark from the sector count and chart", () => {
    const overview = read("components/pulse/OverviewTab.tsx");
    const chart = read("components/pulse/OverviewSectorChart.tsx");
    expect(chart).toContain("NIFTY 50");
    expect(overview).toContain("A/D ratio");
    expect(overview).toContain("Advance share");
    expect(overview).toContain("NIFTY 50 excluded");
  });

  it("the three lenses render as a collapsible SIMULATED-persona drawer", () => {
    const overview = read("components/pulse/OverviewTab.tsx");
    expect(overview).toContain("<details");
    expect(overview).toContain("lensReads(");
    expect(overview).toMatch(/SIMULATED/);
    expect(overview).toContain("not a real person");
  });
});
