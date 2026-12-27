/**
 * test/india10y.oneValue.test.ts — one value for India 10Y, everywhere.
 *
 * THE DEFECT this pins (found on `995696bb`): India 10Y prints two numbers on
 * one product.
 *
 *   - the Economy Plus / Pulse card is LIVE from the stored FRED monthly
 *     series (`INDIRLTLT01STM` → 7.28, "Nov 2026 · monthly", PR-2), and
 *     renders "—" when the store has nothing;
 *   - the BOND TILE for `IN10YS` is a DERIVED figure whose BASE is a
 *     hardcoded `BOND_YIELDS_STATIC.IN10YS = 7.20` plus an invented
 *     "inverse ETF delta" (`etfData.change * 0.05`), and when the ETF
 *     discloses no change it silently serves the raw `STATIC 7.20`.
 *
 * So the same instrument shows 7.28 on the macro card and 7.20-ish on the
 * tile, and the tile's number is a stale table entry dressed as a
 * derivation (Rules 1/3/16). The founder's PR-2 direction for the 10Y leg is
 * explicit: FRED `INDIRLTLT01STM`, monthly, labelled — never the hardcoded
 * 7.08/7.20.
 *
 * THE RULE pinned here:
 *   1. `IN10YS` is served from the STORED FRED observation (source
 *      `fred-csv`, status CACHED, observedAt = the series' own period), so
 *      the tile and the card read one number;
 *   2. with no stored observation it is UNAVAILABLE (null) — the ETF-proxy
 *      derivation and the static table are NOT a substitute for the 10Y;
 *   3. the derivation base is never fabricated: `derivationBaseYield` returns
 *      null when a tenor has no static base (the old `?? 7.0` invented one),
 *      so a missing base can never become a served yield;
 *   4. the other Indian tenors keep their existing ETF-proxy derivation.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";

vi.mock("@/lib/macro/liveMacroServer", () => ({
  fetchStoredFredYield: vi.fn(async () => null),
  fetchLiveMacro: vi.fn(async () => null),
}));

import { fetchLivePrice, derivationBaseYield, resetBondYieldCacheForTests } from "@/lib/livePrice";
import { resetProviderHealth } from "@/lib/registry/providerHealth";
import { fetchStoredFredYield } from "@/lib/macro/liveMacroServer";

const stored = fetchStoredFredYield as unknown as ReturnType<typeof vi.fn>;
const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

const REAL_FETCH = globalThis.fetch;

/** Yahoo's chart envelope with a usable price + change (the ETF proxy). */
function yahooChart(price: number, change: number): Response {
  return new Response(
    JSON.stringify({
      chart: {
        result: [
          {
            meta: {
              regularMarketPrice: price,
              chartPreviousClose: price - change,
              regularMarketChangePercent: (change / price) * 100,
            },
            timestamp: [1798000000],
            indicators: { quote: [{ close: [price] }] },
          },
        ],
      },
    }),
    { status: 200, headers: { "Content-Type": "application/json" } },
  );
}

beforeEach(() => {
  resetProviderHealth();
  resetBondYieldCacheForTests();
  stored.mockReset();
  stored.mockResolvedValue(null);
});
afterEach(() => {
  (globalThis as { fetch: unknown }).fetch = REAL_FETCH;
  vi.restoreAllMocks();
});

describe("India 10Y — the tile reads the stored FRED monthly observation", () => {
  it("serves the stored INDIRLTLT01STM value as fred-csv/CACHED with the series' own period", async () => {
    stored.mockResolvedValue({ value: 7.28, observedAt: "2026-11-01" });
    (globalThis as { fetch: unknown }).fetch = vi.fn(() => {
      throw new TypeError("no network in this test — the store must answer");
    }) as unknown as typeof fetch;

    const r = await fetchLivePrice("IN10YS");
    expect(r).not.toBeNull();
    expect(r!.price).toBe(7.28);
    expect(r!.source).toBe("fred-csv");
    // A replayed monthly observation is CACHED, never LIVE/STATIC/DERIVED.
    expect(r!.status).toBe("CACHED");
    expect(r!.observedAt).toBe("2026-11-01");
    expect(r!.change).toBeNull();
    // The read must ask for the India 10Y series by name.
    expect(stored).toHaveBeenCalled();
    expect(String(stored.mock.calls[0][0])).toBe("INDIRLTLT01STM");
  });

  it("does not fabricate a 10Y when the store is empty — no 7.20 static, no derived base", async () => {
    stored.mockResolvedValue(null);
    (globalThis as { fetch: unknown }).fetch = vi.fn(async () => yahooChart(101, 0.4)) as unknown as typeof fetch;

    const r = await fetchLivePrice("IN10YS");
    expect(r).toBeNull();
  });

  it("still serves the other Indian tenors from the ETF proxy derivation", async () => {
    stored.mockResolvedValue(null);
    (globalThis as { fetch: unknown }).fetch = vi.fn(async () => yahooChart(101, 0.4)) as unknown as typeof fetch;

    // IN6YS has a static base AND an ETF proxy → the surviving derived path.
    const r = await fetchLivePrice("IN6YS");
    expect(r).not.toBeNull();
    expect(r!.status).toBe("DERIVED");
    expect(r!.source).toBe("yahoo-etf-proxy");
  });
});

describe("derivationBaseYield — a missing base is never fabricated", () => {
  it("returns null for the 10Y (its base left the static table)", () => {
    expect(derivationBaseYield("IN10YS")).toBeNull();
  });

  it("returns the declared static base for a tenor that still has one", () => {
    expect(derivationBaseYield("IN5YS")).toBe(7.10);
  });
});

describe("mechanical gates — the old 10Y plumbing is gone", () => {
  it("IN10YS is no longer a static-table entry", () => {
    const src = read("lib/livePrice.ts");
    const table = src.slice(src.indexOf("const BOND_YIELDS_STATIC"), src.indexOf("// Bond yield cache"));
    expect(table).not.toMatch(/IN10YS\s*:/);
    // ...and the replacement is the stored FRED monthly series.
    expect(src).toContain('const INDIA_10Y_SERIES = "INDIRLTLT01STM"');
  });

  it("invents no 7.0 fallback base", () => {
    const code = read("lib/livePrice.ts")
      .split("\n")
      .filter((l) => {
        const t = l.trim();
        return !t.startsWith("//") && !t.startsWith("*") && !t.startsWith("/*");
      })
      .join("\n");
    expect(code).not.toContain("?? 7.0");
    expect(code).toContain("const staticYield = derivationBaseYield(symbol)");
  });

  it("keeps IN10YS a recognised bond symbol (routing must not fall through to equity)", () => {
    const src = read("lib/livePrice.ts");
    const etf = src.slice(src.indexOf("const INDIA_GSEC_ETF"), src.indexOf("const BOND_YIELDS_STATIC"));
    expect(etf).toMatch(/IN10YS\s*:/);
  });
});
