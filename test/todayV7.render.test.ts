/**
 * today-v7-unified-intelligence — the rendered edition and the exemplar absence.
 *
 * Two contracts:
 *   1. The home route renders the Rishi Today v7 reading sequence (the
 *      prototype's hooks: desks strip, My Brief drawer, computed hero, the
 *      reading route, the opening spread, the news stream, the six-frame lead
 *      story, the transmission explorer, the numbers rail, the scenario lab,
 *      the decision journal, how-to-read, the bottom workspace) — and renders
 *      it honestly when nothing is observed.
 *   2. The prototype's figures are a FROZEN EXEMPLAR. None of them may be
 *      typed into the page's source (C1: never state what you have not
 *      observed). A positive control proves the scan reads real content.
 *
 * Fail-first at origin/main 4fa4bc54: TodayPanel renders the v88 layout —
 * no #pulseDesks, no #todayBriefDrawer, no #market-rail, no #scenario-lab.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import React from "react";
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("@/lib/language", async () => {
  const { readFileSync: rf } = await import("node:fs");
  const en = JSON.parse(rf("messages/en.json", "utf8"));
  const lookup = (src: unknown, key: string): string | null => {
    let v: unknown = src;
    for (const p of key.split(".")) {
      if (v && typeof v === "object" && p in (v as Record<string, unknown>)) v = (v as Record<string, unknown>)[p];
      else return null;
    }
    return typeof v === "string" ? v : null;
  };
  return {
    useLanguage: () => ({ locale: "en", isLoading: false, setLocale: () => {}, messages: en, en, t: (key: string) => lookup(en, key) ?? key }),
  };
});

import { TodayPanel } from "@/components/dashboard/TodayPanel";
import { gateSnapshotToSession } from "@/lib/movers/sessionGate";
import type { MoversSnapshot } from "@/lib/movers/types";
import type { PriceData } from "@/hooks/useLivePrices";
import { EMPTY_HOME_NEWS_BUNDLE } from "@/lib/news/homeBento";

const NOW = Date.parse("2026-12-30T08:30:00.000Z");
const WITH_SOURCE = (price: number, pct: number): PriceData =>
  ({ price, changePercent24h: pct, source: "yahoo-bulk", lastUpdated: "2026-12-30T09:45:00.000Z" }) as PriceData;

const PRICES: Record<string, PriceData> = {
  NIFTY50: WITH_SOURCE(25280.4, -0.5),
  SENSEX: WITH_SOURCE(82918.6, -0.65),
  BANK_NIFTY: WITH_SOURCE(58012.1, -0.21),
  WTI: WITH_SOURCE(71.2, 3.1),
  GOLD: WITH_SOURCE(3400, 1.2),
  SILVER: WITH_SOURCE(40, 2.4),
  SPX: WITH_SOURCE(7400.5, -0.9),
  BTC: WITH_SOURCE(60000, -1.5),
  ETH: WITH_SOURCE(3000, -2.5),
};

const NEWS = {
  market: [
    { headline: "Nifty trims gains by afternoon trade", source: "Mint Markets", minutesAgo: 12, url: "https://example.com/nifty" },
    { headline: "Banks drag as bond yields tick higher", source: "Business Standard", minutesAgo: 40, url: "https://example.com/banks" },
  ],
  finance: [
    { headline: "Brent climbs on supply worry", source: "Marketcalls", minutesAgo: 25, url: "https://example.com/brent" },
    { headline: "Rupee steady against the dollar", source: "Mint Markets", minutesAgo: 70, url: "" },
  ],
  sports: [],
  fiveThings: [],
};

const CURRENT: MoversSnapshot = {
  gainers: [{ kind: "gainer", rank: 1, symbol: "RELIANCE", name: "Reliance Industries", price: 1218.5, changePct: 3.25, volume: 9_000_000, source: "nse", observedAt: "2026-12-30T07:40:00.000Z" }],
  losers: [{ kind: "loser", rank: 1, symbol: "HDFCBANK", name: "HDFC Bank", price: 816.6, changePct: -3.48, volume: 1000, source: "nse", observedAt: "2026-12-30T07:41:00.000Z" }],
  movers: [],
  moversDerivation: "computed",
  moversUniverseObserved: 812,
  derivation: "computed",
  nseUniverse: null,
  // the gate labels a snapshot current only when the pick is observed in the
  // expected session too — the same shape the v88 render fixture uses
  pick: {
    symbol: "RELIANCE", name: "Reliance Industries", price: 1218.5, changePct: 3.25,
    volume: 9_000_000, turnover: 1.1e10, source: "nse",
    observedAt: "2026-12-30T07:40:00.000Z", universeObserved: 812,
  },
  universeObserved: 812,
  writtenAt: "2026-12-30T07:45:00.000Z",
};

type Props = Parameters<typeof TodayPanel>[0];
function render(over: Partial<Props> = {}): string {
  return renderToStaticMarkup(
    React.createElement(TodayPanel, {
      movers: gateSnapshotToSession(CURRENT, NOW),
      verdicts: null,
      tracking: null,
      indices: null,
      initialPrices: PRICES,
      universeCount: 898,
      newsBento: NEWS,
      ...over,
    } as Props),
  );
}
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim();
const count = (html: string, needle: string) => html.split(needle).length - 1;
/** The full tag of the element with `id`, whatever order React emits its attributes in. */
const tag = (html: string, id: string): string => html.match(new RegExp(`<input[^>]*id="${id}"[^>]*>`))?.[0] ?? "";

describe("today-v7 — the rendered reading sequence", () => {
  const html = render();

  it("1 · the Market Pulse desks strip: six links with descriptors", () => {
    // today-v8-integrated-today: the identity block (with the command bar's
    // shortcut links) now sits between the strip and the My Brief drawer, so
    // the strip is sliced to its own closing tag.
    const stripStart = html.indexOf('id="pulseDesks"');
    const strip = html.slice(stripStart, html.indexOf("</nav>", stripStart));
    const tabs = [...strip.matchAll(/href="(\/pulse\?tab=[a-z]+)"/g)].map((m) => m[1]);
    expect(tabs).toEqual(["/pulse?tab=overview", "/pulse?tab=global", "/pulse?tab=sectors", "/pulse?tab=macro", "/pulse?tab=deals", "/pulse?tab=evidence"]);
    expect(count(strip, "<small")).toBe(6);
    expect(html).toContain('aria-label="Market Pulse desks"');
  });

  it("2 · the My Brief drawer shares the Pulse hooks and carries a status line", () => {
    for (const hook of ['id="todayBriefDrawer"', 'id="todayPinList"', 'id="todayDeskNote"', 'id="todayNoteStatus"', 'id="clearTodayPins"', 'id="copyTodayMemo"', 'id="toggleTodayBrief"', 'id="openSixtyBrief"', 'id="jumpDesks"']) {
      expect(html, hook).toContain(hook);
    }
    expect(html).toMatch(/<p[^>]*aria-live="polite"[^>]*class="drawer-status"[^>]*id="todayNoteStatus"/);
    expect(html).toContain("Saved locally in this browser.");
  });

  it("3 · ONE identity: one h1 reading Today, one as-of line, a computed lead + deck, the tape at a glance with four clocks", () => {
    expect(count(html, "<h1")).toBe(1);
    expect(text(html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/)![1]!)).toBe("Today");
    expect(count(html, "data-today-identity")).toBe(1);
    expect(count(html, "data-today-subtitle")).toBe(1);
    expect(html).toContain('data-badge-kind="DELAYED"');
    // the lead is computed from the observed snapshot
    const lead = text(html.match(/<h2[^>]*data-today-lead[^>]*>([\s\S]*?)<\/h2>/)?.[1] ?? "");
    expect(lead).toContain("RELIANCE");
    expect(lead).toContain("HDFCBANK");
    const deck = text(html.match(/<p[^>]*data-today-deck[^>]*>([\s\S]*?)<\/p>/)?.[1] ?? "");
    expect(deck).toContain("NIFTY 50");
    expect(deck).toContain("0.50%");
    expect(deck).toContain("3.25%");
    expect(deck).toContain("Each figure keeps its own timestamp.");
    // the glance: four figures, each with its own observation time
    const glance = html.slice(html.indexOf("data-today-glance"), html.indexOf("data-reading-route"));
    expect(count(glance, "data-hero-stat")).toBe(4);
    expect(text(glance)).toContain("THE TAPE, AT A GLANCE");
    expect(text(glance)).toContain("One screen, several clocks.");
    // four figures, four clocks: every figure carries an IST observation stamp of its own
    expect(count(text(glance), " IST")).toBeGreaterThanOrEqual(4);
    // ONE NIFTY 50 level per page: the index LEVEL renders once (the Benchmarks card), never in the glance
    expect(count(html, "25,280.4")).toBe(1);
    expect(count(html, "82,918.6")).toBe(1);
    expect(count(html, "58,012.1")).toBe(1);
    expect(glance).not.toContain("25,280.4");
  });

  it("4 · the reading route: four in-page anchors and the Skim / Deep control", () => {
    const route = html.slice(html.indexOf("data-reading-route"), html.indexOf('id="opening-spread"'));
    for (const href of ["#session-story", "#news-stream", "#market-rail", "#scenario-lab"]) expect(route, href).toContain(`href="${href}"`);
    expect(html).toMatch(/<button[^>]*aria-pressed="false"[^>]*data-depth-btn="skim"|<button[^>]*data-depth-btn="skim"[^>]*aria-pressed="false"/);
    expect(html).toMatch(/<button[^>]*aria-pressed="true"[^>]*data-depth-btn="deep"|<button[^>]*data-depth-btn="deep"[^>]*aria-pressed="true"/);
  });

  it("5 · the opening spread: three observations + the can-say / cannot-say footer, computed", () => {
    const spread = html.slice(html.indexOf('id="opening-spread"'), html.indexOf('id="news-stream"'));
    expect(count(spread, "data-opening-cell")).toBe(3);
    expect(text(spread)).toContain("THE SESSION IN THREE OBSERVATIONS");
    expect(text(spread)).toContain("What we can say");
    expect(text(spread)).toContain("What we cannot say");
    expect(text(spread)).toContain("6.73 pp");
    expect(text(spread)).toContain("selected-stock spread");
    expect(text(spread)).toContain("WTI");
  });

  it("6 · the front grid: news stream, lead story, transmission explorer, stories, rail", () => {
    for (const hook of ['id="news-stream"', 'id="session-story"', 'id="transmission-explorer"', 'id="story-library"', 'id="threads"', 'id="session-timeline"', 'id="market-rail"']) {
      expect(html, hook).toContain(hook);
    }
    // desk filter buttons with aria-pressed
    expect(html).toMatch(/<button[^>]*aria-pressed="true"[^>]*data-news-filter="all"|<button[^>]*data-news-filter="all"[^>]*aria-pressed="true"/);
    // the reading route's anchor order is the DOM order
    const order = ["data-reading-route", 'id="opening-spread"', 'id="news-stream"', 'id="market-rail"', 'id="scenario-lab"', 'id="decision-journal"'].map((h) => html.indexOf(h));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(order.every((i) => i >= 0)).toBe(true);
  });

  it("the lead story is a tablist with one tabpanel, and every frame states establishes / does not", () => {
    const story = html.slice(html.indexOf('id="session-story"'), html.indexOf('id="transmission-explorer"'));
    expect(story).toContain('role="tablist"');
    expect(count(story, 'role="tab"')).toBeGreaterThanOrEqual(2);
    expect(count(story, 'role="tab"')).toBeLessThanOrEqual(6);
    expect(count(story, 'aria-selected="true"')).toBe(1);
    expect(count(story, 'role="tabpanel"')).toBe(1);
    expect(text(story)).toContain("WHAT THIS FRAME ESTABLISHES");
    expect(text(story)).toContain("WHAT IT DOES NOT ESTABLISH");
  });

  it("the transmission explorer: three paths, pressed state, observed-or-not in step 01", () => {
    const ex = html.slice(html.indexOf('id="transmission-explorer"'), html.indexOf('id="story-library"'));
    for (const p of ["oil", "auto", "gst"]) expect(ex, p).toContain(`data-path="${p}"`);
    expect(ex).toMatch(/data-path="oil"[^>]*aria-pressed="true"|aria-pressed="true"[^>]*data-path="oil"/);
    expect(text(ex)).toContain("01 · OBSERVED");
    expect(text(ex)).toContain("NOT ESTABLISHED");
    expect(text(ex)).toContain("04 · NEXT CHECK");
    // the oil path's observed step quotes the page's own WTI print with its clock
    expect(text(ex)).toContain("3.10%");
    // no causal claim
    expect(text(ex)).toMatch(/not a measured causal effect|plausible mechanism is not/i);
  });

  it("the stories: 'Turn the page', a follow checkbox per story, and the followed-threads list", () => {
    const lib = html.slice(html.indexOf('id="story-library"'), html.indexOf('id="session-timeline"'));
    expect(count(lib, "Turn the page")).toBe(3);
    expect(count(lib, 'type="checkbox"')).toBe(3);
    expect(text(lib)).toContain("Why it matters");
    expect(text(lib)).toContain("The catch");
    expect(text(lib)).toContain("Watch next");
    expect(text(lib)).toContain("To be continued");
    expect(html).toContain("Stories worth your time");
    expect(html).toContain("Headlines, checked against the tape");
  });

  it("the numbers rail: legend, benchmarks, mover map, leaders & laggards with the stake calculator, stock activity, world & real assets, money prices, what remains unknown", () => {
    const rail = html.slice(html.indexOf('id="market-rail"'), html.indexOf('id="scenario-lab"'));
    expect(rail).toContain("data-rail-legend");
    for (const label of ["STOCK ACTIVITY", "Benchmarks", "The spread beneath the index", "not full-market breadth", "Leaders &amp; laggards", "World &amp; real assets", "Money prices", "What remains unknown", "What would change this page"]) {
      expect(rail, label).toContain(label);
    }
    expect(rail).toContain('id="amt"');
    expect(count(rail, "data-mover-row")).toBeGreaterThanOrEqual(2);
    // a derived ratio is labelled DERIVED and appears only from two observed prices (gold + silver are observed here)
    expect(text(rail)).toContain("DERIVED");
    expect(text(rail)).toContain("Gold / silver");
    // the stake column renders empty on the server — never a typed-in number
    expect(html).not.toContain("+₹3,250");
  });

  it("7 · the scenario lab: the slider's bounds, the arithmetic label — or withheld when no base print exists", () => {
    const lab = html.slice(html.indexOf('id="scenario-lab"'), html.indexOf('id="decision-journal"'));
    const oil = tag(html, "oilShock");
    for (const attr of ['type="range"', 'min="-10"', 'max="15"', 'step="1"']) expect(oil, attr).toContain(attr);
    expect(text(lab)).toContain("Arithmetic only");
    expect(text(lab)).toContain("not a price target, forecast");
    // the server-rendered scenario price is the base × (1 + default shock) — computed, not typed
    expect(text(lab)).toContain("$74.76");
    // no WTI print → the lab is withheld and says so
    const bare = render({ initialPrices: { NIFTY50: PRICES.NIFTY50! } });
    const bareLab = bare.slice(bare.indexOf('id="scenario-lab"'), bare.indexOf('id="decision-journal"'));
    expect(bareLab).toContain("data-scenario-withheld");
    expect(bareLab).not.toContain('type="range"');
  });

  it("8 · the decision journal: browser-local label, probability slider step 5, saved views list", () => {
    const dj = html.slice(html.indexOf('id="decision-journal"'), html.indexOf("HOW TO READ RISHI TODAY"));
    expect(text(dj)).toContain("SAVED IN THIS BROWSER");
    const prob = tag(html, "v6Probability");
    for (const attr of ['type="range"', 'min="0"', 'max="100"', 'step="5"']) expect(prob, attr).toContain(attr);
    for (const hook of ['id="v6Thesis"', 'id="v6Falsifier"', 'id="v6Probability"', 'id="v6Horizon"', 'id="saveView"', 'id="savedViewsList"', 'id="viewStatus"']) expect(dj, hook).toContain(hook);
  });

  it("9 · how to read (three layers) and the bottom workspace (Portfolio Lab link; the note is the shared desk note)", () => {
    expect(html).toContain("HOW TO READ RISHI TODAY");
    for (const layer of ["OBSERVATION", "INTERPRETATION", "SCENARIO"]) expect(html).toContain(layer);
    expect(html).toContain('href="/lab"');
    expect(html).toContain("Open Portfolio Lab");
    // today-v8-integrated-today (directive §5): the Today-only daily note is
    // retired — the ONE desk note (shared with Market Pulse) lives in My Brief.
    expect(html).toContain("data-today-desk-note");
    for (const hook of ['id="j"', 'id="save"', 'id="msg"', 'data-daily-save']) expect(html, hook).not.toContain(hook);
  });

  it("Skim mode: deep-only markers exist exactly where the prototype hides content, and the skim note is marked", () => {
    expect(count(html, "deep-only")).toBeGreaterThanOrEqual(3);
    expect(html).toContain("brief-mode-note");
    expect(html).toContain("data-today-panel");
  });

  it("heading discipline: no h4–h6, no NaN / undefined / [object Object] ever reaches the page", () => {
    expect(html).not.toMatch(/<h[4-6][\s>]/);
    expect(html).not.toMatch(/\bNaN\b|undefined|\[object Object\]/);
  });

  it("the existing honest modules stay mounted inside the v7 layout (movers, news bento, benchmarks cards, ask bar, SotD row)", () => {
    for (const hook of ["data-movers-panel", "data-home-news-bento", 'data-index-card="NIFTY50"', "data-today-ask-bar", "data-p1-five-things", "data-p1-lens", "data-today-lab-card"]) {
      expect(html, hook).toContain(hook);
    }
  });
});

describe("today-v7 — nothing observed renders an honest edition", () => {
  const html = render({ initialPrices: null, newsBento: EMPTY_HOME_NEWS_BUNDLE, movers: gateSnapshotToSession(null, NOW) });

  it("the generic lead, 'not observed' everywhere a figure would be, and no number pretending to be data", () => {
    const lead = text(html.match(/<h2[^>]*data-today-lead[^>]*>([\s\S]*?)<\/h2>/)?.[1] ?? "");
    expect(lead.length).toBeGreaterThan(10);
    expect(lead).not.toMatch(/\d/);
    expect(html).not.toContain("25,280.4");
    expect(text(html)).toContain("not observed");
    expect(html).not.toMatch(/\bNaN\b|undefined/);
    expect(html).toContain("data-scenario-withheld");
    expect(html).toContain("Headlines, checked against the tape");
  });

  it("the honest empty states of the existing modules survive the new layout", () => {
    expect(html).toContain("data-movers-notgenerated");
    expect(html).toContain("Nothing is estimated in the meantime.");
    expect(html).toContain("— UNAVAILABLE");
  });
});

describe("today-v7 — the frozen exemplar never reaches the source", () => {
  const EXEMPLAR = ["25,290.45", "−0.08", "8,797", "1,679.90", "80.64", "5.61", "49,141.8", "1,51,474", "2.16", "EICHER", "SBILIFE", "SWIGGY", "ZEPTO"];

  function walk(dir: string, out: string[] = []): string[] {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name);
      if (statSync(p).isDirectory()) walk(p, out);
      else if (/\.(tsx?|css)$/.test(name)) out.push(p);
    }
    return out;
  }

  it("zero hits across every file this token owns", () => {
    const files = [...walk("components/today"), ...walk("components/dashboard"), ...walk("lib/today"), "app/page.tsx", "app/today-v7.css"];
    // POSITIVE CONTROL (C10): the scan reads real, non-empty content — a missing
    // directory or an empty file set would pass any absence check.
    expect(files.length).toBeGreaterThan(10);
    const corpus = files.map((f) => readFileSync(f, "utf8")).join("\n");
    expect(corpus).toContain("Market Pulse desks");
    expect(corpus.length).toBeGreaterThan(50000);
    for (const token of EXEMPLAR) {
      const hits = files.filter((f) => readFileSync(f, "utf8").includes(token));
      expect(hits, `exemplar "${token}" typed into ${hits.join(", ")}`).toEqual([]);
    }
  });

  it("the page's render paths never read a clock or browser storage during render", () => {
    // comments may NAME the storage; only code is pinned
    const code = (src: string): string => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    for (const f of walk("components/today")) {
      const src = readFileSync(f, "utf8");
      if (/^['"]use client['"]/.test(src)) continue; // islands may read storage inside effects
      expect(code(src), f).not.toMatch(/localStorage|Date\.now\(|new Date\(\)/);
    }
    for (const f of walk("lib/today")) expect(code(readFileSync(f, "utf8")), f).not.toMatch(/localStorage|Date\.now\(|new Date\(\)|Math\.random\(/);
  });
});
