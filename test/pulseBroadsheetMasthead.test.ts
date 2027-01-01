/**
 * Token: pulse-remove-legacy-board. The six Market Pulse tabs on the locked
 * broadsheet design — no legacy boxes above the tab panels, a flat hairline
 * masthead, and exactly one semantic <h1> per tab (the tab's own derived
 * headline).
 *
 * What this pins (each failed on the pre-change tree — see
 * docs/evidence/round-pulse-remove-legacy-board/red-green.txt):
 *   - /pulse no longer renders the page-level header board: the globe-emoji
 *     <h1>, the ".page-title-note" disclaimer line (the shell's own
 *     LegalDisclaimer carries it), the "Macro Intelligence · Philosopher
 *     Council · Regime Analysis" subtitle, the boxed MARKET MOOD tile, the
 *     lightning-bolt mood banner ("Weak undertone …"), the boxed CURRENT
 *     MACRO REGIME / CONSENSUS SCORE tile and the persistent Economist Lens
 *     strip. The Market Mood reads in the Overview's breadth aside, the
 *     macro regime statement lives in Macro & Brief, and the three lenses
 *     live in the Overview's collapsed drawer — with their chooser.
 *   - the duplicate CURRENCY IMPACT tile under Macro & Brief is gone; the
 *     honest FX-unavailable state lives in Macro & Brief's shock panel and
 *     the Global tab's Forex sub-view.
 *   - every tab renders exactly ONE <h1 class="pb-headline">; the masthead
 *     wordmark is not a heading.
 *   - the new Sectors / Global headlines and decks are derived from observed
 *     values only (lib/pulse/tabStories.ts): an unobserved roster withholds
 *     its clause, counts state their universe, and no mockup figure or
 *     sentence is typed in.
 *
 * The story module is imported DYNAMICALLY so the source pins still execute
 * in a red run (a missing seam shows as failed assertions, not a collection
 * error — the pulse-shell-6tab precedent).
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement, type ComponentProps, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { CURRENCY_SENSITIVITY, MACRO_INDICATORS } from "@/data/economyPlus/macroData";
import { OverviewTab } from "@/components/pulse/OverviewTab";
import { GlobalTab } from "@/components/pulse/GlobalTab";
import { SectorsTab } from "@/components/pulse/SectorsTab";
import { MacroBriefTab } from "@/components/pulse/MacroBriefTab";
import { DealsTab } from "@/components/pulse/DealsTab";
import { EvidenceTab } from "@/components/pulse/EvidenceTab";

const read = (rel: string) => readFileSync(path.join(process.cwd(), rel), "utf8");
const PAGE = read("app/pulse/page.tsx");
const OVERVIEW = read("components/pulse/OverviewTab.tsx");
const LEGAL = read("components/ui/LegalDisclaimer.tsx");

const sliceBetween = (src: string, from: string, to: string) => {
  const i = src.indexOf(from);
  const j = i < 0 ? src.length : src.indexOf(to, i);
  return i < 0 ? "" : src.slice(i, j < 0 ? src.length : j);
};

/** The locked mockup's exemplar figures — never typed into a render path. */
const MOCKUP_LITERALS = [
  "25,309.90", "82,115.24", "62,959.55", "7,265.61", "49,520.78", "24,493.17",
  "26,585.06", "10,960.29", "22,773.48", "93.58", "98.95", "118.78",
  "$1.79T", "$559.8B", "55.56%", "45.6", "$46B", "2.57", "72%",
];

const LENS_CONTEXT = {
  us10yPct: null, us2yPct: null, usdinr: null, usdinrChangePct: null,
  moodScore: null, topSector: null, worstSector: null,
};

describe("the legacy header board is gone from /pulse (pulse-remove-legacy-board)", () => {
  it("no page-level regime / council / mood box and no page-level lens strip", () => {
    for (const legacy of [
      "pulse.subtitle",
      "pulse.currentMacroRegime",
      "pulse.consensusScore",
      "pulse.macro.historicalAnalog",
      "pulse.councilRegimeRead",
      "mood.description",
      "page-title-note",
      "EconomistLens",
      "components/v81/Bento",
      "<Tile",
    ]) {
      expect(PAGE, `legacy surface still in app/pulse/page.tsx: ${legacy}`).not.toContain(legacy);
    }
  });

  it("the locale strings the boxes printed are no longer reachable from the page", () => {
    const en = JSON.parse(read("messages/en.json")) as { pulse: Record<string, string | Record<string, string>> };
    // positive control: these are the strings the removed boxes rendered
    expect(en.pulse.subtitle).toContain("Macro Intelligence");
    expect(en.pulse.subtitle).toContain("Philosopher Council");
    expect(en.pulse.currentMacroRegime).toBe("CURRENT MACRO REGIME");
    expect(en.pulse.consensusScore).toBe("CONSENSUS SCORE");
    expect((en.pulse.macro as Record<string, string>).currencyImpact).toContain("CURRENCY IMPACT");
    // …and the page no longer reads any of them
    for (const key of ["subtitle", "currentMacroRegime", "consensusScore"]) {
      expect(PAGE).not.toContain(`pulse.${key}`);
    }
    expect(PAGE).not.toContain("pulse.macro.currencyImpact");
  });

  it("the mood banner's wording never reaches the page (the description is not rendered)", () => {
    expect(PAGE).not.toContain("Weak undertone");
    expect(PAGE).not.toMatch(/mood\.description/);
  });

  it("the disclaimer is the shell's own block — /pulse no longer duplicates it", () => {
    expect(PAGE).not.toMatch(/className="page-title-note"/);
    expect(LEGAL).toContain("Macro indicators: reference series");
  });

  it("the masthead is a flat hairline: a wordmark that is NOT a heading, and one freshness badge", () => {
    expect(PAGE).toContain('className="pb-masthead"');
    expect(PAGE).toContain('className="pb-wordmark"');
    expect(PAGE).toContain("Rishi <span>{t('pulse.title')}</span>");
    // the page has no heading of its own — each tab owns the single <h1>
    expect(PAGE).not.toMatch(/<h1[\s>]/);
    // the badge is the breadth payload's own freshness, withheld without a payload (C35)
    expect(PAGE).toContain("{breadthStatus ?? 'UNAVAILABLE'}");
    const css = read("app/pulse/pulse-broadsheet.css");
    expect(css).toMatch(/\.pulse-broadsheet \.pb-masthead\s*\{[^}]*border-bottom:\s*2px solid var\(--pb-hair-strong\)/);
    expect(css).toMatch(/\.pulse-broadsheet \.pb-wordmark\s*\{[^}]*font-family:\s*var\(--pb-serif\)/);
    expect(css).not.toMatch(/\.pulse-broadsheet \.pb-masthead\s*\{[^}]*box-shadow/);
  });
});

describe("the duplicate CURRENCY IMPACT tile is gone from ?tab=macro", () => {
  it("the macro pane mounts MacroBriefTab and nothing else", () => {
    const pane = sliceBetween(PAGE, "tab === 'macro'", "tab === 'sectors'");
    expect(pane).toContain("<MacroBriefTab");
    expect(pane).not.toContain("CURRENCY IMPACT");
    expect(pane).not.toContain("currencyImpact");
    expect(pane).not.toContain("currencies");
    // the tile was the page's only consumer of /api/pulse/currency
    expect(PAGE).not.toContain("/api/pulse/currency");
    expect(PAGE).not.toContain("Fetching live currency rates");
  });

  it("the honest FX-unavailable state lives in Macro & Brief's shock panel", () => {
    const html = renderToStaticMarkup(
      createElement(MacroBriefTab, {
        indicators: MACRO_INDICATORS,
        wbMacro: null,
        wbDone: false,
        yieldQuotes: null,
        nowMs: 0,
        fxMatrix: CURRENCY_SENSITIVITY,
        fxBase: null,
        fxBaseObservedAt: null,
        regimeEstablished: false,
        breadth: null,
        blocks: null,
        prices: null,
      } as ComponentProps<typeof MacroBriefTab>),
    );
    expect(html).toContain("USD/INR spot not observed right now");
    expect(html).toContain("Nothing here is simulated until a level is observed");
    expect(html).not.toContain("CURRENCY IMPACT");
    expect(html).not.toContain("Fetching live currency rates");
  });
});

describe("every tab renders exactly one semantic <h1> — its own derived headline", () => {
  const tabs: Array<[string, ReactElement]> = [
    ["overview", createElement(OverviewTab, { prices: null, breadth: null, blocks: null, mood: { label: "Neutral", score: null }, breadthStatus: null, lensContext: LENS_CONTEXT })],
    ["global", createElement(GlobalTab, { prices: null })],
    ["sectors", createElement(SectorsTab, { breadth: null, breadthStatus: null })],
    ["macro", createElement(MacroBriefTab, { indicators: MACRO_INDICATORS, wbMacro: null, wbDone: false, yieldQuotes: null, nowMs: 0, fxMatrix: CURRENCY_SENSITIVITY, fxBase: null, fxBaseObservedAt: null, regimeEstablished: false, breadth: null, blocks: null, prices: null })],
    ["deals", createElement(DealsTab, { blocks: null })],
    ["evidence", createElement(EvidenceTab, { prices: null, wbMacro: null, yieldQuotes: null, nowMs: 0, indicators: MACRO_INDICATORS, fxMatrix: CURRENCY_SENSITIVITY })],
  ];

  for (const [tab, element] of tabs) {
    it(`?tab=${tab}: one <h1 class="pb-headline">, no demoted <h2 class="pb-headline">, no boxed Tile`, () => {
      const html = renderToStaticMarkup(element);
      expect(html.match(/<h1[\s>]/g) ?? [], `tab ${tab}: <h1> count`).toHaveLength(1);
      expect(html).toContain('<h1 class="pb-headline">');
      expect(html).not.toContain('<h2 class="pb-headline">');
      // nothing boxed sits above the headline — the dateline is the only thing before it
      const above = html.slice(0, html.indexOf('<h1 class="pb-headline">'));
      expect(above).not.toMatch(/class="card/);
      expect(above).toContain('class="pb-dateline"');
      // …and no bento box survives anywhere in the rebuilt tabs
      expect(html).not.toMatch(/class="card/);
    });
  }

  it("the source promotes every tab's headline to <h1 className=\"pb-headline\"> exactly once", () => {
    for (const rel of ["OverviewTab", "GlobalTab", "SectorsTab", "MacroBriefTab", "DealsTab", "EvidenceTab"]) {
      const src = read(`components/pulse/${rel}.tsx`);
      expect(src.match(/<h1 className="pb-headline">/g) ?? [], rel).toHaveLength(1);
      expect(src, rel).not.toContain('<h2 className="pb-headline">');
    }
  });
});

describe("the three lenses live only inside the Overview's collapsed drawer — with their chooser", () => {
  it("the drawer carries the lens chooser beside the reads", () => {
    expect(OVERVIEW).toContain("details className=\"pb-lenses\"");
    expect(OVERVIEW).toContain("<EconomistLens");
    const drawer = sliceBetween(OVERVIEW, "details className=\"pb-lenses\"", "</details>");
    expect(drawer).toContain("<EconomistLens");
    expect(drawer).toContain("<LensReads");
  });

  it("rendered: the chooser's radiogroup sits inside the closed drawer", () => {
    const html = renderToStaticMarkup(
      createElement(OverviewTab, { prices: null, breadth: null, blocks: null, mood: { label: "Neutral", score: null }, lensContext: LENS_CONTEXT }),
    );
    const drawer = sliceBetween(html, "<details class=\"pb-lenses\"", "</details>");
    expect(drawer).toContain('role="radiogroup"');
    expect(drawer).toContain('aria-label="Economist lens"');
    expect(html).not.toMatch(/<details[^>]*\sopen/);
  });
});

describe("the derived Sectors / Global stories — observed values only", () => {
  const sectors = (rows: Array<[string, number | null]>) => rows.map(([name, changePct]) => ({ name, changePct }));

  it("a mixed session names the counts with their universe and the two extremes", async () => {
    const { sectorsStory } = await import("@/lib/pulse/tabStories");
    const s = sectorsStory(sectors([["Metal", 2.15], ["Realty", 1.98], ["Pharma", -1.05], ["IT", 1.09]]));
    expect(s.headline).toBe("Metal leads 3 NSE sectors higher while Pharma lags");
    expect(s.deck).toBe(
      "3 NSE sector indices advance and 1 declines — 4 of 4 observed. Metal +2.15% · Pharma −1.05%. NIFTY 50 is the benchmark, never counted as a sector; every figure is an observed value.",
    );
  });

  it("a one-sided session has no 'while … lags' clause; a single advancer stays singular", async () => {
    const { sectorsStory } = await import("@/lib/pulse/tabStories");
    expect(sectorsStory(sectors([["Auto", 1.46], ["Metal", 0.2]])).headline).toBe("Auto leads 2 NSE sectors higher");
    expect(sectorsStory(sectors([["Auto", 1.46], ["Metal", 0.2]])).deck).toContain("2 NSE sector indices advance — 2 of 2 observed");
    expect(sectorsStory(sectors([["Auto", 0.2], ["Metal", -1], ["IT", -2], ["Pharma", -0.4]])).headline).toBe("Auto leads 1 NSE sector higher while IT lags");
    // a falling session is led by its largest decline
    expect(sectorsStory(sectors([["Realty", -0.9], ["Metal", -0.61]])).headline).toBe("Realty leads 2 NSE sectors lower");
  });

  it("an unobserved row is named, never counted as flat or zero", async () => {
    const { sectorsStory } = await import("@/lib/pulse/tabStories");
    const s = sectorsStory(sectors([["Auto", 0.4], ["Metal", null], ["IT", 0]]));
    expect(s.headline).toBe("Auto leads 1 NSE sector higher");
    expect(s.deck).toContain("1 NSE sector index advances, 1 is unchanged and 1 carries no observed change — 2 of 3 observed");
    const partial = sectorsStory(sectors([["Auto", 0.4], ["Metal", null]]));
    expect(partial.deck).toContain("1 NSE sector index advances and 1 carries no observed change — 1 of 2 observed");
  });

  it("nothing observed: the headline withholds — no count, no percent", async () => {
    const { sectorsStory } = await import("@/lib/pulse/tabStories");
    const rowSets: Array<Array<[string, number | null]>> = [[], [["Auto", null], ["Metal", null]]];
    for (const rows of rowSets) {
      const s = sectorsStory(sectors(rows));
      expect(s.headline).toBe("No sector move is observed in the current payload");
      expect(s.deck).toContain("Nothing is estimated");
      expect(`${s.headline} ${s.deck}`).not.toMatch(/\d+(\.\d+)?%|\b[1-9]\d* (?:NSE )?sector/);
    }
  });

  it("the Global story: world indices lead, crypto and USD/INR follow as their own clauses", async () => {
    const { globalStory } = await import("@/lib/pulse/tabStories");
    const world = sectors([
      ["S&P 500", -0.9], ["Nasdaq", -0.96], ["Nifty 50", 0.92], ["Sensex", 0.7], ["DAX", 0.34], ["FTSE 100", 0.11], ["Hang Seng", 0.22], ["Dow Jones", null],
    ]);
    const crypto = sectors([["Bitcoin", 1.44], ["Ethereum", 1.96], ["Polygon", -1.99], ["Sky", -1.76]]);
    const s = globalStory({ world, crypto, usdInr: { spot: 93.55, changePct: -0.07 } });
    expect(s.headline).toBe("Nifty 50 leads 5 world indices higher while Nasdaq lags");
    expect(s.deck).toBe(
      "5 world indices advance, 2 decline and 1 carries no observed change — 7 of 8 observed. 2 of 4 crypto assets with an observed change move higher. USD/INR 93.5500 (−0.07%). Every figure carries its own observation stamp — nothing is estimated.",
    );
  });

  it("the Global story withholds each unobserved clause", async () => {
    const { globalStory } = await import("@/lib/pulse/tabStories");
    const none = globalStory({ world: sectors([["S&P 500", null]]), crypto: [], usdInr: { spot: null, changePct: null } });
    expect(none.headline).toBe("World markets are not observed in the current snapshot");
    expect(none.deck).toBe(
      "No world-index day change is observed right now — nothing is estimated. No crypto day change is observed in the current snapshot. USD/INR is not observed right now.",
    );
    const cryptoOnly = globalStory({ world: [], crypto: sectors([["Bitcoin", 1.44], ["Ethereum", -0.2], ["Solana", null]]), usdInr: { spot: 93.55, changePct: null } });
    expect(cryptoOnly.deck).toContain("1 of 2 crypto assets with an observed change moves higher (1 unobserved)");
    expect(cryptoOnly.deck).toContain("USD/INR 93.5500.");
    // no world count is invented
    expect(cryptoOnly.deck).not.toMatch(/\d+ world indices? (?:advance|decline)/);
  });

  it("the story module hardcodes no mockup figure or exemplar sentence", () => {
    const src = read("lib/pulse/tabStories.ts");
    for (const literal of MOCKUP_LITERALS) {
      expect(src, `mockup literal ${literal} hardcoded in the story module`).not.toContain(literal);
    }
    for (const sentence of ["Nine sectors advance together", "Global capital favors India", "stands alone in retreat", "US equities cool"]) {
      expect(src).not.toContain(sentence);
    }
    expect(src).not.toMatch(/\bDate\.now\(|Math\.random\(/);
  });
});
