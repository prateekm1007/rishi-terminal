/**
 * Auditor deep-audit 2026-12-25, contradiction C3:
 *
 * "/index/NIFTY50 shows 'Current Value Unavailable' (all indices
 * Unavailable) vs homepage tile + /pulse/markets 25,280.4 LIVE. An
 * available feed shown unavailable on the detail page."
 *
 * Root cause: app/index/[symbol]/page.tsx rendered the STATIC seed rows
 * from data/indexes verbatim — every price field is null by design
 * ("static seed rows carry NO feed") — and never called the live price
 * path the tiles use (useLivePrices). The fix wires the SAME feed into
 * the detail page through a pure fail-closed overlay: a sourced,
 * positively-priced entry overlays value/change; anything else leaves
 * the honest nulls (→ "Unavailable") untouched. Symbols with no feed
 * mapping (NIFTYMIDCAP/NIFTYSMALL/NIFTYIT) stay unavailable — never
 * invented.
 *
 * Fail-first: pre-fix the overlay module/page wiring do not exist.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

import { getIndexBySymbol, INDIAN_INDEXES, GLOBAL_INDEXES } from "@/data/indexes";
import { YAHOO_INDEX_SYMBOLS } from "@/lib/livePrice";
import {
  INDEX_FEED_SYMBOLS,
  feedSymbolsForIndexes,
  overlayIndexLive,
} from "@/lib/markets/indexDetail";

const sourcedNifty = {
  price: 25280.4,
  change: 118.4,
  changePercent24h: 0.47,
  source: "yahoo-finance",
  lastUpdated: "2026-12-24T09:55:00.000Z",
};

describe("C3 — index detail page consumes the live feed", () => {
  it("every mapped wire symbol exists in the canonical Yahoo index table", () => {
    for (const [detailSym, wireSym] of Object.entries(INDEX_FEED_SYMBOLS)) {
      expect(YAHOO_INDEX_SYMBOLS[wireSym], `${detailSym} → ${wireSym}`).toBeTruthy();
    }
    // The renames the detail table needs vs the wire vocabulary.
    expect(INDEX_FEED_SYMBOLS.SP500).toBe("SPX");
    expect(INDEX_FEED_SYMBOLS.NASDAQ).toBe("IXIC");
    expect(INDEX_FEED_SYMBOLS.NIFTYBANK).toBe("BANK_NIFTY");
    expect(INDEX_FEED_SYMBOLS.NIKKEI).toBe("N225");
  });

  it("the feed-symbol set covers exactly the mapped detail symbols", () => {
    const all = [...INDIAN_INDEXES, ...GLOBAL_INDEXES];
    const syms = feedSymbolsForIndexes(all);
    expect(new Set(syms)).toEqual(new Set(Object.values(INDEX_FEED_SYMBOLS)));
    // PR-3: NIFTYIT gained a verified wire symbol (^CNXIT) and left
    // this list. No feed exists for the remaining two — they must stay
    // honestly unavailable until a mapping is probe-verified.
    for (const s of ["NIFTYMIDCAP", "NIFTYSMALL"]) {
      expect(INDEX_FEED_SYMBOLS[s]).toBeUndefined();
    }
  });

  it("a sourced entry overlays value + change and carries attribution", () => {
    const seed = getIndexBySymbol("NIFTY50")!;
    const row = overlayIndexLive(seed, sourcedNifty);
    expect(row.value).toBe(25280.4);
    expect(row.change).toBe(118.4);
    expect(row.changePct).toBe(0.47);
    expect(row.liveAttribution).toBeTruthy();
    expect(row.liveAttribution).not.toContain("no source yet");
  });

  it("missing / unsourced / unpriced entries leave the honest nulls untouched", () => {
    const seed = getIndexBySymbol("NIFTY50")!;
    expect(overlayIndexLive(seed, null).value).toBeNull();
    expect(overlayIndexLive(seed, undefined).value).toBeNull();
    expect(overlayIndexLive(seed, { ...sourcedNifty, source: null }).value).toBeNull();
    expect(overlayIndexLive(seed, { ...sourcedNifty, source: "" }).value).toBeNull();
    // STATIC-shaped entry: reference value only, price channel null (C35).
    expect(
      overlayIndexLive(seed, { price: null, change: null, changePercent24h: null, source: "static" }).value,
    ).toBeNull();
    expect(overlayIndexLive(seed, { ...sourcedNifty, price: 0 }).value).toBeNull();
  });

  it("change and pct derive from each other only when both operands are disclosed", () => {
    const seed = getIndexBySymbol("SENSEX")!;
    const fromPct = overlayIndexLive(seed, { price: 10100, change: null, changePercent24h: 1, source: "yahoo-finance" });
    expect(fromPct.change).toBeCloseTo(100, 6); // 10100 − 10100/1.01
    const fromChange = overlayIndexLive(seed, { price: 10100, change: 100, changePercent24h: null, source: "yahoo-finance" });
    expect(fromChange.changePct).toBeCloseTo(1, 6); // 100 / 10000 × 100
    const neither = overlayIndexLive(seed, { price: 10100, change: null, changePercent24h: null, source: "yahoo-finance" });
    expect(neither.value).toBe(10100);
    expect(neither.change).toBeNull();
    expect(neither.changePct).toBeNull();
  });

  it("the detail page wires the live hook + overlay (no longer static-only)", () => {
    const page = readFileSync("app/index/[symbol]/page.tsx", "utf8");
    expect(page).toContain("useLivePrices");
    expect(page).toContain("overlayIndexLive");
  });
});
