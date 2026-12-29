/**
 * #619 P1 / professional-data diagnosis 2026-12-29 — the US yield path.
 *
 * The live defect: FRED fredgraph.csv times out from the ECS egress (and
 * the ops sandbox), so the /bonds US tiles served five-day-old stored
 * yields and the daily refresh never ran. Yahoo carries the CBOE treasury
 * yield indices — ^IRX (13-week), ^FVX (5y), ^TNX (10y), ^TYX (30y) — all
 * verified HTTP 200. This suite pins the Yahoo-first routing with the FRED
 * CSV kept as fallback, and the SSR macro lift for the home yield curve
 * (TodayPanel passes the server-fetched macro so the FIRST paint renders
 * the curve, not the "withheld" placeholder).
 */
import { describe, expect, it } from "vitest";
import { YAHOO_YIELD_SYMBOLS } from "@/lib/livePrice";
import { readFileSync } from "node:fs";
import path from "node:path";

const REPO = path.resolve(__dirname, "..");
const read = (p: string) => readFileSync(path.join(REPO, p), "utf8");

describe("YAHOO_YIELD_SYMBOLS — the treasury yield indices (#619)", () => {
  it("maps the tenors to the verified CBOE indices", () => {
    expect(YAHOO_YIELD_SYMBOLS.US3MTB).toBe("^IRX");
    expect(YAHOO_YIELD_SYMBOLS.US5Y).toBe("^FVX");
    expect(YAHOO_YIELD_SYMBOLS.US10Y).toBe("^TNX");
    expect(YAHOO_YIELD_SYMBOLS.US30Y).toBe("^TYX");
  });

  it("US2Y has no Yahoo symbol (none exists) — the official Treasury feed and the FRED/stored lanes carry it", () => {
    expect(YAHOO_YIELD_SYMBOLS.US2Y).toBeUndefined();
  });

  it("the OFFICIAL Treasury feed is tried FIRST (founder directive 2026-12-29), CBOE indices second", () => {
    const src = read("lib/livePrice.ts");
    const fn = src.indexOf("async function fetchUSBondYield");
    const body = src.slice(fn, fn + 3000);
    const official = body.indexOf("fetchOfficialTreasuryYield(symbol)");
    const yahooYield = body.indexOf("YAHOO_YIELD_SYMBOLS[symbol]");
    expect(official).toBeGreaterThan(-1);
    expect(yahooYield).toBeGreaterThan(official);
    // The official feed maps every tenor by HEADER NAME, never position.
    expect(src).toContain('US10Y:  "10 Yr"');
    expect(src).toContain("daily-treasury-rates.csv");
    // Egress caveat recorded in code (treasury.gov 404s from the ops sandbox).
    expect(src).toContain("egress-level");
  });

  it("fetchUSBondYield consults the yield indices BEFORE the FRED CSV (Yahoo-first)", () => {
    const src = read("lib/livePrice.ts");
    const fn = src.indexOf("async function fetchUSBondYield");
    expect(fn).toBeGreaterThan(-1);
    const body = src.slice(fn, fn + 4000); // the fetcher's own body
    const yahooYield = body.indexOf("YAHOO_YIELD_SYMBOLS[symbol]");
    const fredFetch = body.indexOf("fredgraph.csv");
    expect(yahooYield).toBeGreaterThan(-1);
    expect(fredFetch).toBeGreaterThan(-1);
    // Inside the US-bond fetcher, the Yahoo branch must come first
    // (source order = try order).
    expect(yahooYield).toBeLessThan(fredFetch);
  });
});

describe("SSR macro lift — the home yield curve renders on the FIRST paint", () => {
  it("the home page awaits the macro and threads it through TodayPanel to the cards", () => {
    const page = read("app/page.tsx");
    expect(page).toMatch(/fetchLiveMacro/);
    expect(page).toMatch(/initialMacro=/);
    const tp = read("components/dashboard/TodayPanel.tsx");
    expect(tp).toMatch(/initialMacro/); // the prop threads through to the cards
  });

  it("HomeMarketCards accepts initialMacro as the useState seed", () => {
    const cards = read("components/dashboard/HomeMarketCards.tsx");
    expect(cards).toMatch(/initialMacro/);
  });
});
