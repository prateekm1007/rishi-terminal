/**
 * PR-3 — index display aliases + /api/stock seed-price removal.
 *
 * data/indexes.ts speaks DISPLAY ids (SP500, NASDAQ, NIKKEI,
 * NIFTYBANK, NIFTYIT); the wire vocabulary (/api/prices, livePrice)
 * speaks SPX/IXIC/N225/BANK_NIFTY. Before this fix the display ids
 * either failed validation (HTTP 400 on /api/prices) or resolved to
 * nothing. NIFTYIT had no Yahoo wire symbol at all.
 *
 * /api/stock/[symbol] served the raw seed record — including the
 * placeholder seed price (RELIANCE: 2500) — presented as a current
 * price. It now serves price: null (no dated observation on this
 * cached seed-basis route); the dated price lives on /api/prices.
 */
import { describe, expect, it } from "vitest";
import {
  normalizeSymbolInput,
  parseSymbolsList,
  INDEX_DISPLAY_ALIASES,
} from "@/lib/registry/validateInput";
import { YAHOO_INDEX_SYMBOLS } from "@/lib/livePrice";
import { INDEX_FEED_SYMBOLS } from "@/lib/markets/indexDetail";
import { INDIAN_INDEXES, GLOBAL_INDEXES } from "@/data/indexes";
import { GET } from "@/app/api/stock/[symbol]/route";

describe("PR-3: display index ids normalize to wire symbols (no more 400)", () => {
  it("SP500/NASDAQ/NIKKEI/NIFTYBANK map to the wire vocabulary", () => {
    expect(normalizeSymbolInput("SP500")).toBe("SPX");
    expect(normalizeSymbolInput("NASDAQ")).toBe("IXIC");
    expect(normalizeSymbolInput("NIKKEI")).toBe("N225");
    expect(normalizeSymbolInput("NIFTYBANK")).toBe("BANK_NIFTY");
  });

  it("NIFTYIT is a wire symbol of its own", () => {
    expect(normalizeSymbolInput("NIFTYIT")).toBe("NIFTYIT");
    expect(YAHOO_INDEX_SYMBOLS["NIFTYIT"]).toBe("^CNXIT");
    expect(INDEX_FEED_SYMBOLS["NIFTYIT"]).toBe("NIFTYIT");
  });

  it("batch parsing accepts display ids mixed with stocks", () => {
    const r = parseSymbolsList("SP500,NASDAQ,TCS");
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.symbols).toEqual(["SPX", "IXIC", "TCS"]);
  });

  it("wire symbols pass through unchanged; garbage still refuses", () => {
    expect(normalizeSymbolInput("SPX")).toBe("SPX");
    expect(normalizeSymbolInput("BANK_NIFTY")).toBe("BANK_NIFTY");
    expect(normalizeSymbolInput("SP500X")).toBeNull();
  });

  it("every DISPLAY alias target exists in YAHOO_INDEX_SYMBOLS (single vocabulary)", () => {
    for (const [display, wire] of Object.entries(INDEX_DISPLAY_ALIASES)) {
      expect(YAHOO_INDEX_SYMBOLS[wire], `${display} -> ${wire}`).toBeTruthy();
    }
    for (const wire of Object.values(INDEX_FEED_SYMBOLS)) {
      expect(YAHOO_INDEX_SYMBOLS[wire], `feed ${wire}`).toBeTruthy();
    }
  });

  it("every symbol in data/indexes.ts normalizes (no 400); named five land on Yahoo keys", () => {
    const all = [...INDIAN_INDEXES, ...GLOBAL_INDEXES];
    expect(all.length).toBeGreaterThan(0);
    for (const row of all) {
      expect(normalizeSymbolInput(row.symbol), row.symbol).not.toBeNull();
    }
    // Already-wire ids + the PR-3 five resolve onto YAHOO_INDEX_SYMBOLS.
    // NIFTYMIDCAP/NIFTYSMALL have no verified Yahoo mapping — they stay
    // display-only (normalize non-null, honestly unavailable downstream)
    // until a mapping is probe-verified; not invented here.
    for (const sym of ["NIFTY50", "SENSEX", "DAX", "FTSE", "HSI", "SP500", "NASDAQ", "NIKKEI", "NIFTYBANK", "NIFTYIT"]) {
      const wire = normalizeSymbolInput(sym)!;
      expect(YAHOO_INDEX_SYMBOLS[wire], `${sym} -> ${wire}`).toBeTruthy();
    }
  });
});

describe("PR-3: /api/stock never presents the seed placeholder price as current", () => {
  it("RELIANCE: served stock.price is null, seed basis still declared", async () => {
    const res = await GET({} as never, { params: Promise.resolve({ symbol: "RELIANCE" }) });
    const body = await res.json();
    expect(body.stock.symbol).toBe("RELIANCE");
    expect(body.stock.price).toBeNull();
    expect(body.seedStatus).toBeTruthy();
    // additive resolved block unchanged (seed basis declared there):
    expect(body.resolved.pbPriceBasis).toBe("seed");
  });
});
