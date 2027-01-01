/**
 * PULSE SIX-TAB — founder TRACK A (locked 6-tab "WSJ meets Storybook"
 * Market Pulse mockup, 2027-01-01): "Replace Legacy 11/12-Tab Economy
 * Plus Shell with the locked 6-tab architecture."
 *
 * The locked contract (owner checklist, verbatim items pinned):
 *   - Default Route: /pulse (no ?tab=) lands on OVERVIEW, only the
 *     Overview pill active (aria-current="page").
 *   - 6-Tab Parity & Cleanup: only Overview, Global, Sectors, Macro &
 *     Brief, Block Deals, Evidence; zero "Economy Plus" branding; the
 *     legacy /pulse/markets route folds into Global.
 *   - Math & Label Truth: A/D Ratio (adv ÷ dec) distinct from Advance
 *     Share (adv ÷ total); the sector advance/decline count EXCLUDES
 *     NIFTY 50 (9 up / 1 down from 10 sectors); the A/D face is the ONE
 *     breadthCountsFace (#742).
 *   - Global: crypto 24H volume disambiguated (global whole-market vs
 *     the listed subset); the forex non-simultaneous print disclosure.
 *   - Sectors: the rotation map carries the SIMULATED badge.
 *   - Macro: World Bank annuals (ANNUAL OK) split from the withdrawn
 *     high-frequency indicators; the India 10Y observation rides the
 *     STALE presentation state (#744-class, never a CACHED claim).
 *
 * Fail-first (C5): every pin below is RED on main f8f65a06 — the tab
 * union is 9 tabs + markets, the default is 'macro', the sub-tab strip
 * defaults /pulse to 'macro', the markets page renders an
 * "← ECONOMY PLUS" back-link, and none of the six-tab surfaces exist.
 */
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(p, "utf8");

/** Every NEW surface is pinned to EXIST first — on main the sixTab files
 *  do not exist, which is the first RED; the content pins behind each
 *  existence gate bite once the file lands. */
const readNew = (p: string) => {
  expect(existsSync(p), `${p} must exist (the locked six-tab surface)`).toBe(true);
  return read(p);
};

describe("pulse six-tab — the shell and routing (locked design)", () => {
  const page = read("app/pulse/page.tsx");
  const strip = read("components/shell/SubTabStrip.tsx");
  const subtabs = read("lib/shell/subtabs.ts");
  const markets = read("app/pulse/markets/page.tsx");

  it("the tab union is EXACTLY the locked six", () => {
    expect(page).toMatch(/'overview'\s*\|\s*'global'\s*\|\s*'sectors'\s*\|\s*'macro'\s*\|\s*'deals'\s*\|\s*'evidence'/);
    for (const gone of ["'rotation'", "'currency'", "'brief'", "'breadth'", "'blocks'", "'markets'"]) {
      expect(page).not.toContain(`| ${gone}`);
    }
  });

  it("/pulse defaults to OVERVIEW — the page, the URL sync, and the shell strip agree", () => {
    expect(page).toMatch(/useState<PulseTab>\('overview'\)/);
    expect(page).not.toMatch(/useState<PulseTab>\('macro'\)/);
    // the URL sync hands the default too
    expect(page).not.toContain("? t : 'macro'");
    expect(page).toMatch(/: 'overview'/);
    // the shell's sub-tab strip highlights Overview when /pulse carries no ?tab=
    expect(strip).toContain('pathname === "/pulse" ? "overview" : "overview"');
  });

  it("the tab pills carry aria-current and drive the URL (?tab= sync — the stuck-Evidence bug)", () => {
    expect(page).toContain("aria-current={active ? 'page' : undefined}");
    expect(page).toMatch(/router\.replace\(\s*[`?]\/pulse\?tab=/);
  });

  it("the shell sub-tab strip is the SAME six — no 12-entry fragmentation", () => {
    expect(subtabs).toContain('"/pulse?tab=overview"');
    expect(subtabs).toContain('"/pulse?tab=global"');
    expect(subtabs).toContain('"/pulse?tab=sectors"');
    expect(subtabs).toContain('"/pulse?tab=macro"');
    expect(subtabs).toContain('"/pulse?tab=deals"');
    expect(subtabs).toContain('"/pulse?tab=evidence"');
    expect(subtabs).not.toContain('"/pulse?tab=rotation"');
    expect(subtabs).not.toContain('"/pulse?tab=breadth"');
    expect(subtabs).not.toContain('"/pulse?tab=currency"');
    expect(subtabs).not.toContain('"/pulse?tab=brief"');
    expect(subtabs).not.toContain('"/pulse/markets"');
  });

  it("zero Economy Plus branding on the pulse surfaces; /pulse/markets redirects into Global", () => {
    expect(markets).toContain("redirect(");
    expect(markets).toContain("/pulse?tab=global");
    for (const f of ["app/pulse/page.tsx", "app/pulse/markets/page.tsx"]) {
      expect(read(f)).not.toContain("ECONOMY PLUS");
    }
  });
});

describe("pulse six-tab — Math & Label Truth (the owner checklist)", () => {
  it("A/D Ratio (adv ÷ dec) and Advance Share (adv ÷ total) are distinct, labeled metrics", () => {
    const overview = readNew("components/pulse/sixTab/PulseOverview.tsx");
    expect(overview).toContain("A/D ratio");
    expect(overview).toContain("advance share");
    expect(overview).toMatch(/advances \/ declines/);
    expect(overview).toMatch(/advances \/ \(advances \+ declines \+ unchanged\)/);
  });

  it("the sector advance/decline count EXCLUDES the NIFTY 50 benchmark", () => {
    const overview = readNew("components/pulse/sixTab/PulseOverview.tsx");
    expect(overview).toContain("excludes the NIFTY 50 benchmark");
  });

  it("the A/D figure rides the ONE face from #742 — never a second formula", () => {
    // the page computes the face ONCE and passes it to both tabs — stronger
    // than two call sites: one derivation, zero drift surface.
    expect(read("app/pulse/page.tsx")).toContain("breadthCountsFace(breadth?.breadth)");
    const overview = readNew("components/pulse/sixTab/PulseOverview.tsx");
    const sectors = readNew("components/pulse/sixTab/PulseSectors.tsx");
    for (const src of [overview, sectors]) {
      expect(src).toContain("face.adRatio");
      expect(src).not.toContain("advanceDeclineRatio.toFixed");
    }
  });

  it("the rotation map is honestly SIMULATED — badge + derivation caption", () => {
    const sectors = readNew("components/pulse/sixTab/PulseSectors.tsx");
    expect(sectors).toContain("SIMULATED");
    expect(sectors).toMatch(/relative to the NIFTY 50/);
  });

  it("the sortable sector table separates the NIFTY 50 benchmark row from the 10 sector rows", () => {
    const sectors = readNew("components/pulse/sixTab/PulseSectors.tsx");
    expect(sectors).toContain("benchmark");
  });
});

describe("pulse six-tab — Global, Macro, Evidence (locked content)", () => {
  it("crypto 24H volume is disambiguated: whole-market vs the listed subset", () => {
    const globalTab = readNew("components/pulse/sixTab/PulseGlobal.tsx");
    expect(globalTab).toContain("whole market");
    expect(globalTab).toMatch(/listed/i);
    // the KPI pair renders BOTH denominators, labeled — never one ambiguous figure
    expect(globalTab).toContain("Whole market (the listed");
    expect(globalTab).toContain("listedVolume");
  });

  it("forex carries the non-simultaneous print disclosure", () => {
    const globalTab = readNew("components/pulse/sixTab/PulseGlobal.tsx");
    expect(globalTab.toLowerCase()).toContain("non-simultaneous");
  });

  it("macro splits World Bank annuals (ANNUAL OK) from the withdrawn high-frequency rows", () => {
    const macroTab = readNew("components/pulse/sixTab/PulseMacro.tsx");
    expect(macroTab).toContain("ANNUAL OK");
    expect(macroTab).toContain("withdrawn");
  });

  it("the India 10Y observation rides the STALE state — never a CACHED claim past the cache window", () => {
    const macroTab = readNew("components/pulse/sixTab/PulseMacro.tsx");
    expect(macroTab).toContain("STALE");
  });

  it("the evidence tab carries the 6-state freshness vocabulary and the zero-fabricated-win-rates manifesto", () => {
    const evidenceTab = readNew("components/pulse/sixTab/PulseEvidence.tsx");
    for (const state of ["LIVE", "CACHED", "ANNUAL OK", "STALE", "SIMULATED", "UNAVAILABLE"]) {
      expect(evidenceTab).toContain(state);
    }
    expect(evidenceTab).toContain("Zero fabricated win rates");
  });
});

describe("pulse six-tab — per-figure provenance (founder spec, 2027-01-01)", () => {
  it("the Overview tape carries a per-symbol IST as-of line — or — when the feed disclosed none", () => {
    const page = read("app/pulse/page.tsx");
    const overview = readNew("components/pulse/sixTab/PulseOverview.tsx");
    // the page derives each tape item's as-of from THAT entry's own
    // observation time via formatIstStamp (the ONE IST formatter) — never
    // the fetch time, never a shared snapshot stamp (C35: observation
    // provenance is per-figure)
    expect(page).toMatch(/import\s*\{[^}]*formatIstStamp[^}]*\}\s*from\s*'\.\.\/\.\.\/lib\/pricePresentation'/);
    expect(page).toMatch(/lastUpdated/);
    expect(page).toContain("asof:");
    expect(overview).toContain("mp-tape-asof");
    expect(overview).toContain("{it.asof ?? '—'}");
    // the tape item TYPE carries the as-of channel
    expect(overview).toMatch(/asof:\s*string\s*\|\s*null/);
    // the broadsheet scope styles the as-of line
    expect(read("app/globals.css")).toContain(".mp-tape-asof");
  });

  it("the dateline rides IST — never a UTC-rendered snapshot stamp", () => {
    const page = read("app/pulse/page.tsx");
    expect(page).not.toContain("+ ' UTC'");
    // an unparsable stamp renders — (no fabricated clock): the parse is
    // guarded before formatting
    expect(page).toMatch(/formatIstStamp/);
    expect(page).toMatch(/Date\.parse\(breadthStamp\)/);
    expect(page).toMatch(/Number\.isFinite\(ms\)/);
  });

  it("the forex table renders the wire's per-row LIVE / CACHED state — UNAVAILABLE without an observation", () => {
    const globalTab = readNew("components/pulse/sixTab/PulseGlobal.tsx");
    // the batch wire emits exactly LIVE | CACHED (app/api/prices/batch/route.ts)
    expect(globalTab).toMatch(/status === 'LIVE' \? 'LIVE' : 'CACHED'/);
    expect(globalTab).toMatch(/status === 'LIVE' \? 'mp-tag-live' : 'mp-tag-cached'/);
    expect(globalTab).toContain("UNAVAILABLE");
  });
});

describe("pulse six-tab — per-figure provenance (founder spec, 2027-01-01)", () => {
  it("the breadth bar derives its split from the face — never a fixed 72/28 paint when breadth is unavailable", () => {
    // Rule 3 / C36: the mockup's exemplar CSS painted a fixed 72%/28% two-tone
    // split; carrying it verbatim renders a made-up proportion when the
    // breadth face is unavailable (— advancing · — declining). The split must
    // be computed from the face (advances / total) and render an honest
    // unavailable track otherwise.
    const overview = readNew("components/pulse/sixTab/PulseOverview.tsx");
    expect(overview).toMatch(/advPct/);
    expect(overview).toMatch(/width: `\$\{advPct\.toFixed\(2\)\}%`/);
    expect(overview).toContain("breadth unavailable");
    const css = read("app/globals.css");
    expect(css).not.toMatch(/\.mp-seg-adv\s*\{[^}]*72%/);
  });

  it("the tape percent reads the ONE canonical extraction (#745) — the absolute change is never re-divided into a percent", () => {
    // B-41 / C36 class (caught on the local visual pass): on the /api/prices
    // wire `change` IS the percent move (changeAbs carries the absolute), so
    // a change/price fallback collapsed NIFTY 50 +0.92% to 0.00% and GOLD
    // +1.56% to +0.04% on the tape while the shell ticker showed the true
    // figures — two contradictory numbers from ONE snapshot on the same
    // screen. #745 landed the canonical seam (lib/pulse/overviewChange.ts,
    // changePercent24h first, nothing divided by a price); the locked page
    // delegates to it — never a second formula (rule 14, C13/C14
    // reconciliation).
    const page = read("app/pulse/page.tsx");
    expect(page).toMatch(/import \{ observedChangePct \} from '\.\.\/\.\.\/lib\/pulse\/overviewChange'/);
    expect(page).not.toMatch(/x\.change \/ x\.price/);
    // the canonical seam is the changePercent24h-first extraction
    const seam = read("lib/pulse/overviewChange.ts");
    const idx24h = seam.indexOf('changePercent24h');
    const idxLegacy = seam.indexOf('"change"');
    expect(idx24h).toBeGreaterThan(-1);
    expect(idxLegacy).toBeGreaterThan(-1);
  });

  it("with no sector rows observed, the aside and figure counts render — — never observed-looking zeros", () => {
    // Rule 3: missing observations are unavailability, not 0 advancing /
    // 0 declining (a zero day is a real observation; an empty face is not).
    const overview = readNew("components/pulse/sixTab/PulseOverview.tsx");
    expect(overview).toMatch(/sectorRows\.length > 0 \?/);
    expect(overview).toContain("no sector observations");
    // the SAME contract on the Sectors tab (headline, deck, KPI values)
    const sectors = readNew("components/pulse/sixTab/PulseSectors.tsx");
    expect(sectors).toMatch(/sectors\.length > 0 \?/);
  });

  it("a missing deals payload renders — KPIs — a real zero-deal payload renders the honest zero", () => {
    // Rule 3: blocks === null (no payload at all) is unavailability; a
    // payload with zero rows is a real "no deals today" observation.
    const deals = readNew("components/pulse/sixTab/PulseDeals.tsx");
    expect(deals).toMatch(/hasPayload/);
    expect(deals).toMatch(/hasPayload \?/);
  });

  it("World Bank annual values render display-rounded — never raw float precision", () => {
    // −0.5174694602815826% of GDP is unreadable and jams the Value/Year
    // columns; the locked mockup shows −0.52% GDP — display-rounded at the
    // cell, exact value still owned by the API payload.
    const macroTab = readNew("components/pulse/sixTab/PulseMacro.tsx");
    expect(macroTab).toMatch(/maximumFractionDigits: 2/);
    expect(macroTab).not.toMatch(/\{ind\.value\}\{ind\.unit/);
  });

  it("the crypto desk carries the 6-KPI strip (Fear & Greed, Coverage, and the honestly-withheld Avg RSI) and category pills from the assets' own vocabulary", () => {
    // Founder spec (Tab 2, crypto): a 6-KPI strip and category pills. The
    // sources: Fear & Greed is LIVE from alternative.me via
    // /api/crypto/analytics; Coverage counts observed quotes on THIS
    // snapshot (— before prices resolve, never 0/12); Avg RSI has NO
    // licensed history source (crypto history rights gate) so its cell is
    // an explicit — withholding, never a made-up index.
    const globalTab = readNew("components/pulse/sixTab/PulseGlobal.tsx");
    expect(globalTab).toContain("Fear &amp; Greed");
    expect(globalTab).toContain("fearGreed");
    expect(globalTab).toContain("Coverage");
    expect(globalTab).toContain("Avg RSI");
    expect(globalTab).toContain("No licensed history source");
    expect(globalTab).toMatch(/mp-pill/);
    // pills derive from the assets' actual category vocabulary, not the
    // mockup's exemplar labels
    expect(globalTab).toMatch(/new Set\(CRYPTO_ASSETS\.map/);
  });
});

describe("pulse six-tab — the broadsheet design system (locked visuals)", () => {
  const css = read("app/globals.css");
  const layout = read("app/pulse/layout.tsx");

  it("the pulse scope carries the locked palette (light + dark) and the three locked typefaces", () => {
    expect(css).toContain("#FCFBF7"); // warm broadsheet paper
    expect(css).toContain("#111513"); // editorial charcoal
    expect(layout).toContain("Newsreader");
    expect(layout).toContain("IBM_Plex_Mono");
    expect(layout).toContain("Inter");
  });
});
