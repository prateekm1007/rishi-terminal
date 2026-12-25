import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  coinGeckoEntryFromPayload,
  yahooChangeFromMeta,
} from "@/lib/livePrice";

/**
 * C36 (audit 2026-12-25, auditor direction 3): absolute change and percent
 * change are DIFFERENT FIELDS and must never alias. Fail-first pins:
 *  - a percent-disclosing upstream populates BOTH channels with the percent;
 *  - an upstream that discloses no change populates NEITHER (never 0);
 *  - a source whose `change` is an ABSOLUTE (BSE Change, FRED yield delta)
 *    keeps the percent channel null — a % display reading
 *    changePercent24h can never render the absolute by mistake.
 */
describe("C36 — change vs changePercent24h are never interchangeable", () => {
  it("CoinGecko: usd_24h_change (a percent) populates both channels", () => {
    const e = coinGeckoEntryFromPayload({
      usd: 42000.5,
      usd_24h_change: 2.35,
      usd_24h_vol: 123456,
      last_updated_at: 1735000000,
    });
    expect(e.change).toBe(2.35);
    expect(e.changePercent24h).toBe(2.35);
  });

  it("CoinGecko: no disclosed change → BOTH channels null, never 0", () => {
    const e = coinGeckoEntryFromPayload({ usd: 42000.5 });
    expect(e.change).toBeNull();
    expect(e.changePercent24h).toBeNull();
  });

  it("Yahoo meta: regularMarketChangePercent rides both channels", () => {
    const r = yahooChangeFromMeta({
      regularMarketPrice: 1167.7,
      regularMarketChangePercent: -1.9,
    });
    expect(r!.change).toBe(-1.9);
    expect(r!.changePercent24h).toBe(-1.9);
  });

  it("Yahoo meta: only a previous close → percent is derived onto both channels", () => {
    const r = yahooChangeFromMeta({
      regularMarketPrice: 110,
      chartPreviousClose: 100,
    });
    // 110 vs 100 = +10% — stated on both channels.
    expect(r!.changePercent24h).toBeCloseTo(10, 5);
    expect(r!.change).toBeCloseTo(10, 5);
  });

  it("Yahoo meta: nothing disclosed → both null", () => {
    const r = yahooChangeFromMeta({ regularMarketPrice: 110 });
    expect(r!.change).toBeNull();
    expect(r!.changePercent24h).toBeNull();
  });

  it("PAGES: no %-display reads the raw `change` field (source scan)", () => {
    // The %-rendering surfaces in the audited pages must read
    // changePercent24h. A read of `liveData.change`/`liveEntry.change`
    // rendered next to '%' is the alias this audit rejected.
    const pages = [
      "app/crypto/page.tsx",
      "app/commodities/page.tsx",
      "app/forex/page.tsx",
      "app/news/page.tsx",
    ];
    for (const p of pages) {
      const src = readFileSync(p, "utf8");
      const aliasReads = src.match(/\.(?:liveData|liveEntry|livePrice)\.change\b/g) ?? [];
      expect(aliasReads, `${p}: raw .change reads by liveData/liveEntry/livePrice`).toEqual([]);
    }
  });

  it("FOREX PAGE: no bid/ask derivation from spot (source scan)", () => {
    const src = readFileSync("app/forex/page.tsx", "utf8");
    // no bid/ask DERIVED FROM THE SPOT, and no zero-spread fallback:
    expect(src).not.toMatch(/bid:\s*liveSpot\s*-/);
    expect(src).not.toMatch(/ask:\s*liveSpot\s*\+/);
    expect(src).not.toMatch(/,\s*0\s*\}\s*;/);
    // the displayed spread is computed only from a disclosed bid/ask pair
    const spreadCells = src.match(/pair\.ask !== null && pair\.bid !== null[^?]*\?[^:]*:[^;]*/g) ?? [];
    for (const cell of spreadCells) {
      expect(cell).toContain("'—'");
    }
  });
});
