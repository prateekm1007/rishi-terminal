/**
 * v88 — Today page information hierarchy (founder order, 2026-12-30).
 *
 * Production (1440px) stacked TWO identities and then mixed modules with no
 * hierarchy: a "Rishi Terminal / Dashboard" crumb + "GLOBAL COMMAND BRIEFING"
 * eyebrow + dense indices line, THEN an H1 "Today — Market Overview" + a
 * duplicated "Observed:" source line; the Economist Lens sat mid-page under
 * the KPI cards. The v8.8 spec (§02, "Avoid isolated sub-apps and duplicate
 * global headers") lists Today's sections in ONE order with the Economist
 * Lens anchored lowest.
 *
 * This is a LAYOUT/HIERARCHY contract (C4): no fetch, formula, freshness or
 * scoring logic changes, every value keeps its own source + timestamp, and
 * the DELAYED/STALE/UNAVAILABLE/CACHED labels render verbatim.
 *
 * Fail-first at origin/main 6c1c7ca7: (a) the single H1 read "Today —
 * Market Overview", (b) the briefing strip rendered and the identity's
 * source disclosure repeated the same source, (c) the Lens preceded the
 * movers/news sections and the "Your book" / "Important moves" / "News
 * drivers" titles did not exist.
 */
import { readFileSync, readdirSync } from "node:fs";
import React from "react";
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

// The Today panel's headings read the `today` catalog through the language
// provider. The bare-mount render pins (movers / verdicts) use the same
// test double; here it resolves real English copy so the rendered text is
// asserted, not the key.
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
    useLanguage: () => ({
      locale: "en",
      isLoading: false,
      setLocale: () => {},
      messages: en,
      en,
      t: (key: string) => lookup(en, key) ?? key,
    }),
  };
});

import { TodayPanel } from "@/components/dashboard/TodayPanel";
import { gateSnapshotToSession } from "@/lib/movers/sessionGate";
import type { MoversSnapshot } from "@/lib/movers/types";
import type { PriceData } from "@/hooks/useLivePrices";

const read = (p: string) => readFileSync(p, "utf8");
const en = JSON.parse(read("messages/en.json")) as Record<string, unknown>;

/** A Wednesday 30 Dec 2026, 14:00 IST read — NSE open, nothing stale. */
const NOW = Date.parse("2026-12-30T08:30:00.000Z");

const WITH_SOURCE = (price: number, pct: number): PriceData =>
  ({ price, changePercent24h: pct, source: "yahoo-bulk", lastUpdated: "2026-12-30T09:45:00.000Z" }) as PriceData;

const PRICES: Record<string, PriceData> = {
  NIFTY50: WITH_SOURCE(25280.4, -0.5),
  SENSEX: WITH_SOURCE(82918.6, -0.65),
  BANK_NIFTY: WITH_SOURCE(58012.1, -0.21),
  "USD/INR": WITH_SOURCE(93.567, -0.09),
};

const NEWS = {
  market: [{ headline: "RBI holds rates, flags inflation risks", source: "Mint Markets", minutesAgo: 12, url: "https://example.com/rbi" }],
  finance: [],
  sports: [],
};

/** A snapshot whose pick was observed in the CURRENT session (30 Dec 2026,
 *  13:40 IST) — the gate labels it Today, not stale, so the chip is DELAYED. */
const CURRENT: MoversSnapshot = {
  gainers: [],
  losers: [],
  movers: [],
  moversDerivation: null,
  moversUniverseObserved: null,
  derivation: "computed",
  nseUniverse: null,
  pick: {
    symbol: "RELIANCE", name: "Reliance Industries", price: 1218.5, changePct: 3.25,
    volume: 9_000_000, turnover: 1.1e10, source: "nse",
    observedAt: "2026-12-30T07:40:00.000Z", universeObserved: 827,
  },
  universeObserved: 827,
  writtenAt: "2026-12-30T07:45:00.000Z",
};

function renderToday(over: Partial<Parameters<typeof TodayPanel>[0]> = {}): string {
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
    } as Parameters<typeof TodayPanel>[0]),
  );
}

/** Text content of a region of the static markup (tags stripped, entities decoded). */
const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ")
    .trim();
const count = (html: string, needle: string) => html.split(needle).length - 1;

describe("v88 — ONE identity block", () => {
  it("(a) exactly one <h1>, and it reads Today", () => {
    const html = renderToday();
    expect(count(html, "<h1")).toBe(1);
    const h1 = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/);
    expect(h1, "an h1 must render").not.toBeNull();
    expect(text(h1![1]!)).toBe("Today");
    expect(html).not.toContain("Market Overview");
  });

  it("(a) CONTROL — the tail and the conviction preview carry no second h1 (source level)", () => {
    for (const f of ["components/dashboard/DashboardClient.tsx", "components/dashboard/DashboardTail.tsx", "components/dashboard/p1/TodayCommand.tsx"]) {
      expect(read(f), f).not.toMatch(/<h1[\s>]/);
    }
    // the panel's mount is the ONE place the page renders its h1 component
    expect(read("app/page.tsx")).toContain("<TodayPanel");
    expect(read("components/dashboard/TodayPanel.tsx")).toMatch(/<TodayHeading[^>]*level=\{1\}/);
  });

  it("(a) one as-of line: the identity block renders once, with the state chip and ONE source disclosure", () => {
    // The as-of line formats the live clock's IST date, so the render is pinned to
    // a fixed instant (CI ran this after 18:30Z = midnight IST and the literal
    // 2026-12-30 rolled over); a frozen clock keeps the assertion date-independent.
    vi.useFakeTimers({ now: Date.parse("2026-12-30T10:00:00Z"), toFake: ["Date"] });
    let html = "";
    try {
      html = renderToday();
    } finally {
      vi.useRealTimers();
    }
    expect(count(html, "data-today-identity")).toBe(1);
    expect(count(html, "data-today-subtitle")).toBe(1);
    expect(html).toContain('data-badge-kind="DELAYED"');
    // the strip's date survives in the as-of line
    expect(html).toMatch(/2026-12-30 IST/);
    // the disclosure is deduplicated: one source name per source, one observation stamp
    // today-v7-unified-intelligence: the slice ends at the reading route (the identity block's end in the v7 edition)
    const identity = html.slice(html.indexOf("data-today-identity"), html.indexOf("data-reading-route"));
    expect(count(text(identity), "Yahoo Finance")).toBe(1);
    expect(text(identity)).toContain("Mint Markets (news headline)");
    expect(text(identity)).toContain("Wed 30 Dec, 15:15 IST");
    // the old duplicated disclosure line is gone
    expect(html).not.toContain("Observed:");
  });

  it("(b) the GLOBAL COMMAND BRIEFING strip is gone — with the benchmark values as positive control", () => {
    const html = renderToday();
    expect(html).not.toContain("GLOBAL COMMAND BRIEFING");
    expect(html).not.toContain("Rishi Terminal / Dashboard");
    expect(html).not.toContain("data-p1-hero-headline");
    // POSITIVE CONTROL (C10): the three benchmark values still render, in the card
    for (const v of ["25,280.4", "82,918.6", "58,012.1"]) expect(html, v).toContain(v);
    for (const sym of ["NIFTY50", "SENSEX", "BANK_NIFTY"]) expect(html, sym).toContain(`data-index-card="${sym}"`);
  });

  it("(c) every benchmark value carries its own source and observation time — or the honest sourceless state", () => {
    const html = renderToday();
    const cards = html.match(/<div data-index-card="[A-Z0-9_]+"[\s\S]*?<div style="text-align:right">/g) ?? [];
    expect(cards.length).toBe(3);
    for (const card of cards) {
      // each observed value is followed by its "Source · IST stamp" attribution
      expect(text(card)).toMatch(/Yahoo Finance · Wed 30 Dec, 15:15 IST/);
    }
    expect(count(html, "Yahoo Finance · Wed 30 Dec, 15:15 IST")).toBeGreaterThanOrEqual(3);
    // NEGATIVE CONTROL: a sourceless snapshot renders no number, and says so
    const bare = renderToday({ initialPrices: { NIFTY50: { price: 1, changePercent24h: 1, source: null } as PriceData } });
    const bareCard = bare.match(/<div data-index-card="NIFTY50"[\s\S]*?<div style="text-align:right">/)?.[0] ?? "";
    expect(text(bareCard)).toContain("no source yet");
    expect(text(bareCard)).not.toContain("1.00");
  });
});

describe("v88 — titled sections in spec order, the Economist Lens anchored lowest", () => {
  // today-v7-unified-intelligence (owner directive 2027-01-01, "implement the Today
  // page using the design specifications I am attaching"): the v7 edition's reading
  // sequence places the news stream BEFORE the numbers rail and "Your book" in the
  // bottom workspace. The order below is the v7 DOM order of the same seven titled
  // sections — each still renders exactly once, as an h2, in this order.
  // today-v8-integrated-today (directive §3.F): "Your book" opens the numbers
  // rail, so it now follows the news stream and precedes the benchmarks.
  const ORDER = ["News drivers", "Your book", "India Benchmarks", "Market Mood", "US Treasury Yield Curve", "Important moves", "Economist Lens"];

  it("every section heading renders as an h2 in the spec order", () => {
    const html = renderToday();
    // every titled section, in DOM order
    const heads = [...html.matchAll(/<h2 id="today-heading-[^"]+"[^>]*>([\s\S]*?)<\/h2>/g)].map((m) => text(m[1]!));
    for (const title of ORDER) expect(heads.filter((h) => h === title).length, `${title} renders exactly once`).toBe(1);
    // the spec's titled sections appear in order (the World Markets and
    // Multi-Asset Desk sections sit between the yield curve and the moves)
    const positions = ORDER.map((title) => heads.indexOf(title));
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
    // each h1 is the identity, every other heading is a section (h2/h3)
    expect(html).not.toMatch(/<h[4-6][\s>]/);
  });

  it("each titled section is a labelled region (aria-labelledby resolves to its h2)", () => {
    const html = renderToday();
    for (const [, id] of html.matchAll(/<section[^>]*aria-labelledby="([^"]+)"/g)) {
      expect(html, `${id} must resolve`).toContain(`id="${id}"`);
    }
    expect(html).toContain('aria-labelledby="today-heading-your-book"');
    expect(html).toContain('aria-labelledby="today-heading-economist-lens"');
  });

  it("the Lens sits after the movers and the news drivers in DOM order (anchored lowest of the numbers rail)", () => {
    const html = renderToday();
    const lens = html.indexOf('<section class="p1-lens"');
    const mood = html.indexOf("data-home-mood");
    const movers = html.indexOf("data-movers-panel");
    const five = html.indexOf("data-p1-five-things");
    expect(lens).toBeGreaterThan(mood);
    expect(lens).toBeGreaterThan(movers);
    expect(lens).toBeGreaterThan(five);
    // today-v7-unified-intelligence: the Lens is the numbers RAIL's last section (it
    // closes the rail); the working studio — scenario lab, decision journal, how to
    // read, the book — follows, as the v7 reading sequence orders it.
    const rail = html.indexOf('id="market-rail"');
    expect(rail).toBeGreaterThan(-1);
    expect(lens).toBeGreaterThan(rail);
    const studio = html.lastIndexOf("<section", html.indexOf('id="scenario-lab"')); // the studio's opening tag
    expect(html.slice(lens, studio).match(/<section/g)?.length ?? 0).toBe(1);
    // after the Lens only the rail's and the front grid's closing tags follow
    expect(html.slice(html.indexOf("</section>", lens) + 10, studio).replace(/<\/[a-z0-9]+>/g, "")).toBe("");
  });

  it("the Simulated persona disclosure is kept verbatim on the Lens", () => {
    const html = renderToday();
    expect(html).toContain("data-testid=\"simulated-persona-chip\"");
    expect(text(html)).toContain("Simulated Persona");
    expect(text(html)).toContain("Simulated illustrative persona read of live macro data — a description of observed values, not a real person’s view and not advice.");
  });

  it("PR #676 stays intact: the Ask bar with observed-value chips, the lazy Lab card placeholder, Compare / Screen links", () => {
    const html = renderToday();
    expect(html).toContain("data-today-ask-bar");
    expect(html).toContain('aria-label="Ask Rishi"');
    expect(html).toContain("data-today-ask-submit");
    // chips derived from what the page observed: the first index move, USD/INR, the stress test
    expect(html).toContain("Explain: NIFTY 50 ▼ 0.50%");
    expect(html).toContain("USD/INR ₹93.57");
    expect(html).toContain("Stress-test my book");
    // the Lab card loads on demand behind its same-height placeholder
    const placeholder = html.match(/<div class="card v81" data-today-lab-card="true" data-lab-state="loading"[^>]*>/);
    expect(placeholder).not.toBeNull();
    expect(placeholder![0]).toContain("min-height:96px");
    expect(html).toContain('href="/lab?tab=compare"');
    expect(html).toContain("Compare Stocks");
    expect(html).toContain('href="/stocks"');
    expect(html).toContain("Screen 898 Stocks");
  });

  it("the mood card keeps BOTH labels — Council Consensus and the observed advances vs declines", () => {
    const html = renderToday();
    const mood = html.slice(html.indexOf("data-home-mood"), html.indexOf("data-home-yield-curve"));
    expect(text(mood)).toContain("advances");
    expect(text(mood)).toContain("declines");
    expect(text(mood)).toContain("Council Consensus");
  });

  it("CONTROL — the retired headings are gone; nothing was renamed in the data layer", () => {
    const html = renderToday();
    for (const old of ["India Market Movers", "5 Things Moving Markets Today", "Today — Market Overview"]) {
      expect(html, old).not.toContain(old);
    }
    expect(read("components/dashboard/HomeMarketCards.tsx")).toContain("selectMarketMood(");
    expect(read("components/dashboard/HomeMarketCards.tsx")).toContain('fetch("/api/macro/live"');
    expect(read("components/dashboard/HomeMarketCards.tsx")).toContain('fetch("/api/pulse/breadth"');
  });
});

describe("v88 — i18n: the Today copy lives in every catalog", () => {
  const KEYS = [
    "title", "sessionLastCompleted", "sessionLive", "sourcesLabel", "observedLabel",
    "yourBook", "yourBookPurpose", "indiaBenchmarks", "indiaBenchmarksPurpose",
    "marketMood", "marketMoodPurpose", "yieldCurve", "yieldCurvePurpose",
    "worldMarkets", "worldMarketsPurpose", "desk", "deskPurpose",
    "importantMoves", "importantMovesPurpose", "newsDrivers", "newsDriversPurpose",
    "economistLens", "economistLensPurpose",
  ];

  it("the today namespace carries every key in ALL eight locales", () => {
    const files = readdirSync("messages").filter((f) => f.endsWith(".json"));
    expect(files.sort()).toEqual(["bn.json", "en.json", "gu.json", "hi.json", "mr.json", "pseudo.json", "ta.json", "te.json"]);
    for (const f of files) {
      const d = JSON.parse(read(`messages/${f}`)) as Record<string, Record<string, string>>;
      const today = d.today;
      expect(today, `${f}: today namespace`).toBeTypeOf("object");
      for (const k of KEYS) expect(today?.[k], `${f}: today.${k}`).toBeTypeOf("string");
      if (f !== "pseudo.json") expect(Object.keys(today ?? {})).toEqual(KEYS);
    }
    expect(en.today && (en.today as Record<string, string>).title).toBe("Today");
  });

  it("the home page provides the today namespace to its tree (no humanize fallback)", () => {
    const page = read("app/page.tsx");
    expect(page).toMatch(/import \{[^}]*\btoday\b[^}]*\} from ['"]@\/messages\/en\.json['"]/);
    expect(page).toMatch(/ns=\{\{[^}]*\btoday\b[^}]*\}\}/);
  });

  it("no hard-coded copy in the new heading components — every string is a catalog key", () => {
    for (const f of ["components/dashboard/p1/TodayHeading.tsx", "components/dashboard/p1/TodayAsOf.tsx"]) {
      const src = read(f);
      expect(src, f).toContain("useLanguage()");
      expect(src).toMatch(/t\((title|sessionKey)\)/);
      // no multi-word literal reaches the screen: not as a JSX attribute, not as a text node
      expect(src).not.toMatch(/="([A-Z][a-z]+){1,}( [a-z]+)+"/);
      expect(src).not.toMatch(/<[a-z0-9]+[^>]*>[A-Za-z][^<>{}]*<\/[a-z0-9]+>/);
    }
  });
});
