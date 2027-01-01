/**
 * DETAIL NAV ISOLATION — founder fix queue (v8.8.4 live audit 2026-01-01,
 * P0-4): "Clear stale symbol state on route transition (/stock/LUPIN →
 * /stock/RELIANCE); preserve ?q= filters and scroll position on
 * ← Back to Screener."
 *
 * Two root causes, both fail-first (RED on main d01acbc6):
 *
 *   1. STALE SYMBOL STATE — every asset page mounts <StorybookIsland>
 *      WITHOUT a key, so on a soft symbol transition the island's client
 *      state (reading mode, timeframe, dock tab, persona, question, poll
 *      vote) survives from the OLD instrument — the v8.8.4 §3
 *      instrument-isolation class (the Rishi rows must come from the
 *      SELECTED bundle; the chart-first workspace above already carries
 *      key={symbol}, the island was the omission). Each mount now carries
 *      key=, forcing a clean remount per instrument.
 *
 *   2. BACK TO SCREENER — the link was a static href="/stocks", so the
 *      user's ?q= filter and scroll position were lost. The screener now
 *      saves its last view (lib/screener/backContext) on unmount; the back
 *      link reads it on click and pushes the same filtered href; the
 *      screener restores the scroll position best-effort on mount (only
 *      when the current search matches the saved one).
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import {
  buildScreenerHref,
  parseScreenerBack,
  SCREENER_BACK_KEY,
} from "@/lib/screener/backContext";

const read = (p: string) => readFileSync(p, "utf8");

describe("buildScreenerHref — the back href carries only a real query string", () => {
  it("a saved ?q= view returns the filtered screener", () => {
    expect(buildScreenerHref("?q=TCS")).toBe("/stocks?q=TCS");
    expect(buildScreenerHref("?q=RELIANCE&sector=Energy")).toBe("/stocks?q=RELIANCE&sector=Energy");
  });

  it("an empty view returns the plain screener", () => {
    expect(buildScreenerHref("")).toBe("/stocks");
    expect(buildScreenerHref("   ")).toBe("/stocks");
  });

  it("bites: a non-query string can never be spliced into the href", () => {
    expect(buildScreenerHref("TCS")).toBe("/stocks");
    expect(buildScreenerHref("javascript:alert(1)")).toBe("/stocks");
    expect(buildScreenerHref(null)).toBe("/stocks");
    expect(buildScreenerHref(42)).toBe("/stocks");
  });
});

describe("parseScreenerBack — a corrupt entry restores nothing (fail closed)", () => {
  it("round-trips a valid entry", () => {
    const ctx = parseScreenerBack(JSON.stringify({ search: "?q=TCS", scrollY: 1200 }));
    expect(ctx).toEqual({ search: "?q=TCS", scrollY: 1200 });
  });

  it("bites: malformed / misshaped / absent entries return null", () => {
    expect(parseScreenerBack("not json")).toBeNull();
    expect(parseScreenerBack('{"search":"?q=TCS"}')).toBeNull(); // no scrollY
    expect(parseScreenerBack('{"search":"?q=TCS","scrollY":-5}')).toBeNull();
    expect(parseScreenerBack('{"search":123,"scrollY":5}')).toBeNull();
    expect(parseScreenerBack("")).toBeNull();
    expect(parseScreenerBack(null)).toBeNull();
  });

  it("the storage key is one fixed, namespaced constant", () => {
    expect(SCREENER_BACK_KEY).toBe("rishi:screener:back");
  });
});

describe("island mounts are keyed per instrument (v8.8.4 §3 isolation)", () => {
  // asset= leads each mount (the p2 dock pin's literal contract) and key=
  // follows — the pins are per-prop so prop order can never break either
  // gate again (the 2027-01-01 reorder broke the first, order-specific
  // version of this table).
  const mounts: Array<[string, string, string]> = [
    ["app/stock/[symbol]/page.tsx", 'asset="stocks"', "key={key}"],
    ["app/commodities/[symbol]/page.tsx", 'asset="commodities"', "key={commodity.symbol}"],
    ["app/bonds/[symbol]/page.tsx", 'asset="bonds"', "key={bond.symbol}"],
    ["app/forex/[pair]/page.tsx", 'asset="forex"', "key={forexPair.pair}"],
    ["app/crypto/[symbol]/page.tsx", 'asset="crypto"', "key={asset.symbol}"],
  ];

  it.each(mounts)("%s keys the island by its instrument", (file, assetPin, keyPin) => {
    const src = read(file);
    expect(src, `${file} must contain ${assetPin}`).toContain(`<StorybookIsland ${assetPin}`);
    expect(src, `${file} must contain ${keyPin}`).toContain(keyPin);
  });
});

describe("back-to-screener state preservation (source pins)", () => {
  it("the screener saves its last view on unmount and restores scroll on return", () => {
    const src = read("components/screener/ScreenerClient.tsx");
    expect(src).toContain("saveScreenerBack");
    expect(src).toContain("readScreenerBack");
  });

  it("the detail page's back link reads the saved context on click (static href stays the fallback)", () => {
    const src = read("components/stockDetail/StockDetailWorkspaceView.tsx");
    expect(src).toContain("readScreenerBack");
    expect(src).toContain("buildScreenerHref");
    expect(src).toContain('href="/stocks"');
  });
});
