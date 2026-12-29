/**
 * P1-GLOBAL-COMMAND — pure-function tests for the Today page's new sections.
 * Fail-first: at the base commit b67a385e neither lib/today/heroHeadline.ts
 * nor lib/today/lensRead.ts exists, and lib/news/homeBento.ts exports no
 * five-things selector — every describe below fails on import.
 */
import { describe, expect, it } from "vitest";
import { buildHeroHeadline, HERO_NEUTRAL_LINE } from "@/lib/today/heroHeadline";
import { lensRead, type LensInput } from "@/lib/today/lensRead";
import { tickerRowFace } from "@/lib/markets/sourcedRow";
import { selectFiveThings } from "@/lib/news/homeBento";
import type { LiveNewsItem } from "@/lib/news/server";

const OBSERVED = {
  price: 24350.1,
  changePercent24h: 0.42,
  source: "yahoo",
  lastUpdated: "2026-10-12T09:45:00.000Z",
};

describe("P1 heroHeadline — clauses only from observed inputs", () => {
  const indices = [
    { label: "NIFTY 50", face: tickerRowFace(OBSERVED, { usd: false }) },
    { label: "SENSEX", face: tickerRowFace(null, { usd: false }) },
  ];

  it("renders an index clause only for an observed row and carries its attribution", () => {
    const h = buildHeroHeadline({ indices, usdInr: null, headline: null });
    expect(h.text).toBe("NIFTY 50 ▲ 0.42%");
    expect(h.clauses).toEqual([{ text: "NIFTY 50 ▲ 0.42%", attribution: "Yahoo Finance · Mon 12 Oct, 15:15 IST" }]);
    // An index level is points: no currency symbol anywhere.
    expect(h.text).not.toMatch(/[$₹]/);
  });

  it("a sourceless or change-less row contributes no clause (nothing fabricated)", () => {
    expect(buildHeroHeadline({ indices: [indices[1]], usdInr: null, headline: null }).text).toBe(HERO_NEUTRAL_LINE);
    const noPct = tickerRowFace({ ...OBSERVED, changePercent24h: null }, { usd: false });
    expect(buildHeroHeadline({ indices: [{ label: "SENSEX", face: noPct }] }).clauses).toEqual([]);
  });

  it("USD/INR and the top news headline join when present; the headline clause drops when blank", () => {
    const h = buildHeroHeadline({
      indices: [indices[0]],
      usdInr: tickerRowFace({ ...OBSERVED, price: 88.1, changePercent24h: 0.12 }, { usd: false }),
      headline: { headline: "  RBI holds rates  ", source: "Mint Markets" },
    });
    expect(h.text).toBe("NIFTY 50 ▲ 0.42% · USD/INR ₹88.1 ▲ 0.12% · Top story: “RBI holds rates” — Mint Markets");
    const blank = buildHeroHeadline({ indices: [indices[0]], usdInr: null, headline: { headline: "   ", source: "X" } });
    expect(blank.text).toBe("NIFTY 50 ▲ 0.42%");
  });

  it("nothing available → the neutral line, zero clauses, no numbers", () => {
    const h = buildHeroHeadline({ indices: [indices[1]], usdInr: tickerRowFace(undefined, { usd: false }), headline: null });
    expect(h.text).toBe(HERO_NEUTRAL_LINE);
    expect(h.clauses).toEqual([]);
    expect(h.text).not.toMatch(/\d/);
  });
});

describe("P1 lensRead — two sentences per lens, each naming the live values it uses", () => {
  const all: LensInput = { us2y: 3.91, us10y: 4.28, usdInr: 88.1 };
  const none: LensInput = { us2y: null, us10y: null, usdInr: null };

  it("every lens names 2Y, 10Y and USD/INR values in its sentences", () => {
    for (const lens of ["hayek", "friedman", "keynes"] as const) {
      const r = lensRead(lens, all);
      expect(r.sentences).toHaveLength(2);
      expect(r.sentences[0]).toContain("3.91%");
      expect(r.sentences[0]).toContain("4.28%");
      expect(r.sentences[1]).toContain("88.10");
      expect(r.sentences.join(" ")).not.toMatch(/not observed/);
    }
  });

  it("a missing input makes its sentence SAY not observed — never a number", () => {
    for (const lens of ["hayek", "friedman", "keynes"] as const) {
      const r = lensRead(lens, none);
      expect(r.sentences[0]).toMatch(/2Y[^.]*not observed/i);
      expect(r.sentences[1]).toMatch(/USD\/INR[^.]*not observed/i);
      expect(r.sentences.join(" ")).not.toMatch(/\d+\.\d+/); // no decimal value, only the tenor names
    }
    const partial = lensRead("hayek", { us2y: 3.91, us10y: null, usdInr: 88.1 });
    expect(partial.sentences[0]).toMatch(/not observed/);
    expect(partial.sentences[0]).not.toContain("4.28");
    expect(partial.sentences[1]).toContain("88.10");
  });

  it("the reads describe data and never give advice", () => {
    for (const lens of ["hayek", "friedman", "keynes"] as const) {
      for (const s of lensRead(lens, all).sentences) {
        expect(s).not.toMatch(/\b(buy|sell|should|avoid|recommend)\b/i);
      }
    }
  });
});

function item(headline: string, region: LiveNewsItem["region"], minutesAgo: number): LiveNewsItem {
  return { id: headline, headline, summary: "", source: "Wire", category: "Markets", subCategory: "", time: "", minutesAgo, impact: "NEUTRAL", tags: [], isBreaking: false, isTrending: false, region, url: "https://example.com/s", pubDate: "" };
}

describe("P1 five things — selected from the SAME live aggregation", () => {
  it("round-robins INDIA → GLOBAL → CRYPTO, freshest first per region, never SPORTS, caps at 5", () => {
    const picked = selectFiveThings(
      [item("I2", "INDIA", 9), item("I1", "INDIA", 2)],
      [item("G1", "GLOBAL", 5)],
      [item("C1", "CRYPTO", 4)],
    ); // SPORTS rows are not even a parameter of the selector
    expect(picked.map((r) => r.headline)).toEqual(["I1", "G1", "C1", "I2"]);
    expect(picked.map((r) => r.region)).toEqual(["INDIA", "GLOBAL", "CRYPTO", "INDIA"]);
    expect(picked[0].source).toBe("Wire");
    expect(picked[0].minutesAgo).toBe(2);
  });

  it("dedupes one headline across regions and drops blank headlines instead of inventing copy", () => {
    const picked = selectFiveThings([item("Same", "INDIA", 3)], [item("Same", "GLOBAL", 4)], [item("  ", "CRYPTO", 1)]);
    expect(picked.map((r) => r.headline)).toEqual(["Same"]);
  });

  it("no articles → an empty list (the component renders its honest empty state)", () => {
    expect(selectFiveThings([], [], [])).toEqual([]);
  });
});
