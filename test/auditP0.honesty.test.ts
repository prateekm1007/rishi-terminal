/**
 * AUDIT P0 (24 Dec 2026 feature audit): no page may show a market price,
 * score or commentary as if current when its inputs are missing or static
 * reference values. Fail-first pins for the honesty sweep — each test
 * names the audit finding it closes.
 */
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { computePulseMood } from "@/lib/pulse/mood";
import { selectMarketMood } from "@/lib/pulse/marketMood";
import { GET as historyBreadth } from "@/app/api/history/breadth/route";

function text(path: string) {
  return readFileSync(path, "utf8");
}

describe("AUDIT P0 — pulse mood needs current inputs", () => {
  // P0-PARITY (founder order, 29 Dec 2026): the pulse mood is the ONE shared
  // selector (lib/pulse/marketMood.ts — NSE constituent advances/declines),
  // the same score the home Market Mood card prints. The honesty rule this
  // block has always pinned is unchanged: no observed inputs ⇒ no score.
  // What changed: a sector-index ratio or an index move ALONE is not
  // constituent A/D, so it no longer scores (the retired two-leg formula
  // printed 75 / 60 from those single legs).
  it("is unavailable (no score) when NSE constituent advances/declines are not observed", () => {
    const sectorRatioAndIndexMoveOnly = {
      breadth: { advances: 2, declines: 0, advanceDeclineRatio: 2 },
      nifty: { changePct: 1 },
    };
    const mood = computePulseMood(selectMarketMood(null));
    expect(mood.available).toBe(false);
    expect(mood.score).toBeNull();
    expect(mood.label).toBe("UNAVAILABLE");
    const fromSectorOnly = computePulseMood(selectMarketMood(sectorRatioAndIndexMoveOnly));
    expect(fromSectorOnly.available).toBe(false);
    expect(fromSectorOnly.score).toBeNull();
  });

  it("scores from current constituent advances/declines when observed", () => {
    const mood = computePulseMood(selectMarketMood({ equityBreadth: { advances: 28, declines: 12 } }));
    expect(mood.available).toBe(true);
    expect(mood.score).toBe(70);
    expect(mood.label).toBe("BULLISH");
  });
});

describe("AUDIT P0 — 30d breadth history never defaults to 50", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("returns 503 with a null average when every history fetch fails", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("upstream down"); }));
    const res = await historyBreadth(new Request("http://test/api/history/breadth"));
    const body = await res.json();
    expect(res.status).toBe(503);
    expect(body.breadth30dAvg).toBeNull();
    expect(body.daysSampled).toBe(0);
  });
});

describe("AUDIT P0 — wording, routing and menu honesty (source pins)", () => {
  it("the chat page no longer promises investment advice", () => {
    expect(text("components/chat/ChatClient.tsx")).not.toContain("Get investment advice");
  });

  it("bonds sub-pages show bonds, not the Forex Rishis page", () => {
    for (const p of ["app/bonds/rishis/page.tsx", "app/bonds/screener/page.tsx"]) {
      const page = text(p);
      expect(page).not.toContain("Forex Rishis");
      expect(page).toContain("navailable");
    }
  });

  it("the forex pairs route shows pairs, not the Forex Rishis page", () => {
    const page = text("app/forex/pairs/page.tsx");
    expect(page).not.toContain("Forex Rishis");
    expect(page).toContain("FOREX_PAIRS");
  });

  it("bonds and commodities stay reachable from the V3 primary nav with honest unavailable states", () => {
    const nav = text("lib/shell/nav.ts");
    expect(nav).toContain('href: "/bonds"');
    expect(nav).toContain('href: "/commodities"');
    const bonds = text("app/bonds/page.tsx");
    const commodities = text("app/commodities/page.tsx");
    expect(bonds).toMatch(/unavailable|Unavailable|—/);
    expect(commodities).toMatch(/unavailable|Unavailable|—/);
  });

  it("world markets carries no static neutral commentary fallback", () => {
    const grid = text("components/markets/WorldMarketsGrid.tsx");
    expect(grid).not.toContain("RBI has room to cut");
    expect(grid).not.toContain("liquidity trap territory");
    expect(grid).toContain("Unavailable");
  });

  it("the forex detail header withholds Macro Consensus when the verdict is withheld", () => {
    const detail = text("components/forex/ForexDetailClient.tsx");
    expect(detail).toContain("verdictsAllowedHere ? `Macro Consensus:");
    expect(detail).not.toContain("Macro Consensus: {avgScore}/100");
  });

  it("the evidence-fixtures test page is gated off by default", () => {
    expect(text("app/evidence-fixtures/page.tsx")).toContain("EVIDENCE_FIXTURES_ENABLED");
  });
});
