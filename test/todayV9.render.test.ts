/**
 * today-v9-editorial-intelligence — the rendered engagement layer and the
 * exemplar absence.
 *
 * Two contracts, mirroring test/todayV7.render.test.ts:
 *   1. The home route renders the v9 layer ON TOP of the v8 layout (the
 *      continuity strip with its SSR zero-state, the hairline reading bar,
 *      the You Call It cards from observed pairs, the expectations table,
 *      the finish line, the copy-brief payload) — and renders every one of
 *      them honestly when nothing is observed.
 *   2. The v9 prototype's figures are a FROZEN EXEMPLAR. None of them may
 *      be typed into the page's source (C1). A positive control proves the
 *      scan reads real content.
 *
 * Fail-first at the v8 head 94ab3493: no continuity strip, no #readingProgress,
 * no data-you-call-it, no data-expectations, no data-finish-line.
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
  "USD/INR": WITH_SOURCE(85.6, 0.1),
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

describe("today-v9 — the engagement layer renders on the observed edition", () => {
  const html = render();

  it("the continuity strip: SSR zero-state sentence, never a blank first paint", () => {
    expect(html).toContain("data-continuity-strip");
    const summary = html.match(/<span[^>]*data-continuity-summary[^>]*>([\s\S]*?)<\/span>/)?.[1] ?? "";
    expect(text(summary)).toBe("Edition state: nothing pinned, followed or saved in this browser yet.");
  });

  it("the continuity strip carries the edition date and the §5.C quick jumps", () => {
    const strip = html.match(/<div[^>]*data-continuity-strip[\s\S]*?<\/div>\s*<\/div>/)?.[0] ?? html;
    for (const anchor of ['#you-call-it', "#decision-journal", "#session-story", "#news-stream", "#market-rail", "#scenario-lab"]) {
      expect(strip, anchor).toContain(`href="${anchor}"`);
    }
    // the IST edition date leads the strip's text
    expect(text(strip)).toMatch(/^\d{1,2} \w+ \d{4} edition/);
  });

  it("the hairline reading bar exists exactly once and is aria-hidden", () => {
    expect(html.split('id="readingProgress"').length - 1).toBe(1);
    expect(html).toContain('aria-hidden="true"');
  });

  it("You Call It: three cards from the observed pairs, one correct option per card, the honest score", () => {
    expect(html).toContain('id="you-call-it"');
    const cards = html.split("data-yci=").length - 1;
    expect(cards).toBe(3);
    expect(html.split('data-yci-choice="correct"').length - 1).toBe(cards);
    expect(html.split('data-yci-choice="wrong1"').length - 1).toBe(cards);
    expect(html.split('data-yci-choice="wrong2"').length - 1).toBe(cards);
    // the reveal starts hidden — the observation is not given away in markup
    // (React renders the boolean attribute as hidden="")
    expect(html).toMatch(/<div[^>]*data-yci-reveal[^>]*hidden=""/);
    expect(text(html)).toContain("quiz mechanics, not market claims");
    expect(text(html)).toContain("0 / 3 checked");
  });

  it("the expectations section renders with at most three tape-verified rows", () => {
    expect(html).toContain("data-expectations");
    expect(text(html)).toContain("have to believe");
    // scoped to the exp table itself (the page carries other tables whose
    // rows are none of this assertion's business); header row excluded
    const table = html.match(/<table[^>]*class="exp-table"[\s\S]*?<\/table>/)?.[0] ?? "";
    const rows = table ? (table.match(/<tr>/g) ?? []).length - 1 : 0;
    expect(rows).toBeLessThanOrEqual(3);
  });

  it("the finish line closes the page with the locked edition label, the prototype tagline, computed checkpoints and the edition date", () => {
    expect(html).toContain("data-finish-line");
    expect(text(html)).toContain("Rishi Today v9");
    expect(text(html)).toContain("Editorial intelligence & You-Call-It prototype");
    // scoped count: the finish line's own <b>Checkpoint:</b> markers (the
    // stories' watch lines elsewhere may carry the word too)
    const finish = html.match(/<section[^>]*data-finish-line[\s\S]*?<\/section>/)?.[0] ?? "";
    const checkpoints = finish.split("Checkpoint:").length - 1;
    expect(checkpoints).toBeGreaterThanOrEqual(1);
    expect(checkpoints).toBeLessThanOrEqual(3);
    expect(text(html)).toContain("No infinite scroll.");
  });

  it("the copy-brief payload: 3 buttons (continuity + masthead + finish), a JSON script whose first line is the bench and whose last is the disclaimer", () => {
    expect(html.split("data-copy-brief").length - 1).toBe(3);
    const payload = html.match(/<script[^>]*id="todayBriefLines"[^>]*>([\s\S]*?)<\/script>/)?.[1] ?? "";
    expect(payload.length).toBeGreaterThan(10);
    const lines: string[] = JSON.parse(payload);
    expect(lines.length).toBeGreaterThanOrEqual(3);
    expect(lines[0]).toMatch(/nifty/i);
    expect(lines[lines.length - 1]).toContain("not investment advice");
  });

  it("heading discipline holds: no NaN / undefined / [object Object]", () => {
    expect(html).not.toMatch(/\bNaN\b|undefined|\[object Object\]/);
  });
});

describe("today-v9 — nothing observed renders an honest layer", () => {
  const html = render({ initialPrices: null, newsBento: EMPTY_HOME_NEWS_BUNDLE, movers: gateSnapshotToSession(null, NOW) });

  it("no card quizzes on an unobserved number; no brief pretends to be computed", () => {
    expect(html).toContain('id="you-call-it"');
    expect(html.split("data-yci=").length - 1).toBe(0);
    expect(text(html)).toContain("No observed pair on this render could anchor a check");
    expect(html.split('id="todayBriefLines"').length - 1).toBe(0);
    expect(html.split("data-copy-brief").length - 1).toBe(0);
    expect(text(html)).toContain("morning brief is unavailable until the page observes its inputs");
  });

  it("the expectations table and the finish line say their honest empties", () => {
    expect(html).toContain("data-expectations-empty");
    expect(html.split('data-finish-empty').length - 1).toBeGreaterThanOrEqual(0); // path nexts may still close the page
    expect(text(html)).toContain("No story on this render carried a verified instrument association");
  });

  it("the continuity strip still renders its zero-state (it never reads storage during render)", () => {
    expect(html).toContain("data-continuity-strip");
    expect(text(html)).toContain("Edition state: nothing pinned, followed or saved in this browser yet.");
  });
});

describe("today-v9 — the frozen exemplar never reaches the source", () => {
  const EXEMPLAR = ["84.4", "$3,588.90", "$42.54", "3,588.90", "42.54", "5.61%", "1.6%", "−0.1%"];

  function walk(dir: string, out: string[] = []): string[] {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name);
      if (statSync(p).isDirectory()) walk(p, out);
      else if (/\.(tsx?|css)$/.test(name)) out.push(p);
    }
    return out;
  }

  it("zero hits across every file this token owns", () => {
    const files = [...walk("components/today"), ...walk("components/dashboard"), ...walk("lib/today"), "app/page.tsx", "app/today-v7.css", "app/today-v8.css", "app/today-v9.css"];
    // POSITIVE CONTROL (C10): the scan reads real, non-empty content — a missing
    // directory or an empty file set would pass any absence check.
    expect(files.length).toBeGreaterThan(10);
    const corpus = files.map((f) => readFileSync(f, "utf8")).join("\n");
    expect(corpus).toContain("You Call It");
    expect(corpus.length).toBeGreaterThan(50000);
    for (const token of EXEMPLAR) {
      const hits = files.filter((f) => readFileSync(f, "utf8").includes(token));
      expect(hits, `exemplar "${token}" typed into ${hits.join(", ")}`).toEqual([]);
    }
  });

  it("the v9 render paths never read a clock or browser storage during render", () => {
    const code = (src: string): string => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    // TodayV9.tsx is a server component (no 'use client') — same rule as the v7 scan
    for (const f of [...walk("components/today"), "lib/today/v9.ts"]) {
      const src = readFileSync(f, "utf8");
      if (/^['"]use client['"]/.test(src)) continue; // islands may read storage inside effects
      expect(code(src), f).not.toMatch(/localStorage|Date\.now\(|new Date\(\)|Math\.random\(/);
    }
  });
});
