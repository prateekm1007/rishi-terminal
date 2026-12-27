/**
 * KEYED-PROVIDERS — the contract for the founder-keyed provider lane.
 *
 * The 2026-12-27 audit found production carrying ONE live quote transport
 * (NSE) plus one unofficial one (Yahoo), and the quote warmer's workflow not
 * even parsing, so every price on `/` was whatever the cache last held. The
 * founder supplied commercial keys (Twelve Data, Finnhub, Alpha Vantage, FMP,
 * CoinGecko Demo, CMC) and confirmed the product may use them.
 *
 * This file pins the contract those adapters must satisfy BEFORE any of them
 * is allowed near a public surface. Each rule below exists because breaking it
 * would put a fabricated number on screen:
 *
 *   1. no key          → NOT_CONFIGURED, env var named, zero rows
 *   2. provider error  → UNAVAILABLE (even on HTTP 200 — Alpha Vantage's
 *                        `Note`/`Information` and FMP's `Error Message` arrive
 *                        as 200s)
 *   3. observation time comes from the payload or is `null` — never the fetch
 *                        time (C35)
 *   4. a non-positive/non-finite price is dropped, never coerced to 0 (C4)
 *   5. the key never appears in a reason string
 *   6. the census in KEYED_PROVIDERS matches the register and the env var the
 *      adapter actually reads
 *
 * No test here touches the network: `fetchImpl` is injected.
 */
import { describe, expect, it, vi } from "vitest";

import {
  KEYED_PROVIDERS,
  configuredKeyVars,
  fetchAlphaVantageFxRate,
  fetchCoingeckoSimplePrice,
  fetchFinnhubNews,
  fetchFmpQuotes,
  fetchTwelveDataQuotes,
  isoFromEpochSeconds,
  parseAlphaVantageFxRate,
  parseCoingeckoSimplePrice,
  parseFinnhubNews,
  parseFmpQuotes,
  parseTwelveDataQuote,
  applyKeyedGapFills,
  keyedQuoteFills,
  registryKeyFromProviderSymbol,
} from "../lib/ingest/keyedFeeds";
import { feedLicenceRow } from "../lib/licensing";

const NOW = new Date("2026-12-27T08:00:00.000Z");
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

function stub(body: unknown, status = 200) {
  return vi.fn(async () => json(body, status)) as unknown as typeof fetch;
}

// ── shape helpers ─────────────────────────────────────────────────────

describe("isoFromEpochSeconds", () => {
  it("converts epoch seconds and milliseconds, and refuses anything else", () => {
    expect(isoFromEpochSeconds(1798000000)).toBe(new Date(1798000000 * 1000).toISOString());
    expect(isoFromEpochSeconds("1798000000")).toBe(new Date(1798000000 * 1000).toISOString());
    expect(isoFromEpochSeconds(1798000000000)).toBe(new Date(1798000000000).toISOString());
    for (const bad of [null, undefined, "", "abc", 0, -5, NaN, Infinity, {}]) {
      expect(isoFromEpochSeconds(bad)).toBeNull();
    }
  });
});

// ── Twelve Data ───────────────────────────────────────────────────────

describe("twelvedata-quotes", () => {
  it("is NOT_CONFIGURED without a key, and names the env var", async () => {
    const res = await fetchTwelveDataQuotes(stub({}), { apiKey: "", now: NOW });
    expect(res.status).toBe("NOT_CONFIGURED");
    expect(res.status === "NOT_CONFIGURED" && res.reason).toContain("TWELVE_DATA_API_KEY");
    expect(res.rows).toEqual([]);
  });

  it("parses a multi-symbol quote with the payload's own timestamp", async () => {
    const body = {
      RELIANCE: {
        symbol: "RELIANCE",
        name: "Reliance Industries",
        exchange: "NSE",
        currency: "INR",
        datetime: "2026-12-24",
        timestamp: 1797944400,
        close: "1351.80",
        change: "-25.70",
        percent_change: "-1.87",
        is_market_open: false,
      },
      INFY: { symbol: "INFY", exchange: "NSE", currency: "INR", timestamp: 1797944400, close: "1107.00", percent_change: "0.82" },
    };
    const res = await fetchTwelveDataQuotes(stub(body), { apiKey: "k", symbols: [{ symbol: "RELIANCE", exchange: "NSE" }, { symbol: "INFY", exchange: "NSE" }], now: NOW });
    expect(res.status).toBe("LIVE");
    const [rel] = res.rows;
    expect(rel.symbol).toBe("RELIANCE:NSE");
    expect(rel.value).toBeCloseTo(1351.8);
    expect(rel.observedAt).toBe(new Date(1797944400 * 1000).toISOString());
    expect(rel.attributes.percentChange24h).toBeCloseTo(-1.87);
    expect(res.rows.map((r) => r.symbol)).toEqual(["RELIANCE:NSE", "INFY:NSE"]);
  });

  it("treats the provider error envelope as UNAVAILABLE and never leaks the key", async () => {
    const res = await fetchTwelveDataQuotes(stub({ code: 429, status: "error", message: "API limit reached key=SECRET123" }), {
      apiKey: "SECRET123",
      now: NOW,
    });
    expect(res.status).toBe("UNAVAILABLE");
    const reason = res.status === "UNAVAILABLE" ? res.reason : "";
    expect(reason).toContain("API limit reached");
    expect(reason).not.toContain("SECRET123");
  });

  it("drops a zero/negative close instead of publishing it", () => {
    const parsed = parseTwelveDataQuote({ symbol: "X", exchange: "NSE", close: "0", timestamp: 1797944400 });
    expect(parsed.rows).toEqual([]);
    expect(parsed.warnings.join(" ")).toContain("no usable close");
  });

  it("keeps a dated row but flags a missing timestamp rather than inventing one", () => {
    const parsed = parseTwelveDataQuote({ symbol: "X", exchange: "NSE", close: "10.5", datetime: "2026-12-24" });
    expect(parsed.rows).toHaveLength(1);
    expect(parsed.rows[0].observedAt).toBeNull();
    expect(parsed.warnings.join(" ")).toContain("as-of undisclosed");
  });

  it("surfaces an HTTP failure as UNAVAILABLE with zero rows", async () => {
    const res = await fetchTwelveDataQuotes(stub({}, 503), { apiKey: "k", now: NOW });
    expect(res.status).toBe("UNAVAILABLE");
    expect(res.rows).toEqual([]);
  });
});

// ── Finnhub news ──────────────────────────────────────────────────────

describe("finnhub-news", () => {
  it("is NOT_CONFIGURED without a key", async () => {
    const res = await fetchFinnhubNews(stub([]), { apiKey: null, now: NOW });
    expect(res.status).toBe("NOT_CONFIGURED");
    expect(res.status === "NOT_CONFIGURED" && res.reason).toContain("FINNHUB_API_KEY");
  });

  it("parses items with their publication instants and related symbols", async () => {
    const res = await fetchFinnhubNews(
      stub([
        { id: 1, headline: "RBI holds rates", summary: "Policy unchanged.", source: "Reuters", url: "https://example.com/a", category: "general", datetime: 1798000000, related: "HDFCBANK,SBIN" },
        { id: 2, headline: "  ", datetime: 1798000001 },
        { id: 3, headline: "No stamp item", datetime: null },
      ]),
      { apiKey: "k", now: NOW },
    );
    expect(res.status).toBe("LIVE");
    const items = res.status === "LIVE" ? res.items : [];
    expect(items).toHaveLength(2);
    expect(items[0].observedAt).toBe(new Date(1798000000 * 1000).toISOString());
    expect(items[0].related).toEqual(["HDFCBANK", "SBIN"]);
    expect(items[1].headline).toBe("No stamp item");
    expect(items[1].observedAt).toBeNull();
    expect(res.status === "LIVE" && res.warnings.join(" ")).toContain("no publication time");
  });

  it("treats the error envelope as UNAVAILABLE", () => {
    const parsed = parseFinnhubNews({ error: "Invalid API key" });
    expect(parsed.items).toEqual([]);
    expect(parsed.warnings[0]).toContain("Invalid API key");
  });

  it("sends the key as a header, never in the URL", async () => {
    const impl = vi.fn(async () => json([{ id: 1, headline: "h", datetime: 1798000000 }]));
    await fetchFinnhubNews(impl as unknown as typeof fetch, { apiKey: "SECRET456", now: NOW });
    const [url, init] = impl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).not.toContain("SECRET456");
    expect((init.headers as Record<string, string>)["X-Finnhub-Token"]).toBe("SECRET456");
  });
});

// ── Alpha Vantage FX ──────────────────────────────────────────────────

describe("alphavantage-fx", () => {
  it("is NOT_CONFIGURED without a key", async () => {
    const res = await fetchAlphaVantageFxRate(stub({}), { apiKey: "  ", now: NOW });
    expect(res.status).toBe("NOT_CONFIGURED");
    expect(res.status === "NOT_CONFIGURED" && res.reason).toContain("ALPHA_VANTAGE_API_KEY");
  });

  it("parses a UTC-stamped realtime rate into a dated observation", async () => {
    const res = await fetchAlphaVantageFxRate(
      stub({
        "Realtime Currency Exchange Rate": {
          "1. From_Currency Code": "USD",
          "3. To_Currency Code": "INR",
          "5. Exchange Rate": "89.42",
          "6. Last Refreshed": "2026-12-27 08:00:00",
          "7. Time Zone": "UTC",
        },
      }),
      { apiKey: "k", from: "usd", to: "inr", now: NOW },
    );
    expect(res.status).toBe("LIVE");
    expect(res.rows[0].symbol).toBe("USDINR");
    expect(res.rows[0].value).toBeCloseTo(89.42);
    expect(res.rows[0].observedAt).toBe("2026-12-27T08:00:00.000Z");
  });

  it("treats the rate-limit envelope (HTTP 200) as UNAVAILABLE, not an empty success", () => {
    const parsed = parseAlphaVantageFxRate({ Note: "Thank you for using Alpha Vantage! Our standard API rate limit is 25 requests per day." });
    expect(parsed.rows).toEqual([]);
    expect(parsed.warnings[0]).toContain("rate limit");
  });

  it("refuses to convert a non-UTC stamp into a fabricated instant", () => {
    const parsed = parseAlphaVantageFxRate({
      "Realtime Currency Exchange Rate": {
        "1. From_Currency Code": "USD",
        "3. To_Currency Code": "INR",
        "5. Exchange Rate": "89.42",
        "6. Last Refreshed": "2026-12-27 13:30:00",
        "7. Time Zone": "Asia/Kolkata",
      },
    });
    expect(parsed.rows).toHaveLength(1);
    expect(parsed.rows[0].observedAt).toBeNull();
    expect(parsed.warnings.join(" ")).toContain("zone Asia/Kolkata");
  });
});

// ── FMP ───────────────────────────────────────────────────────────────

describe("fmp-quotes", () => {
  it("is NOT_CONFIGURED without a key", async () => {
    const res = await fetchFmpQuotes(stub([]), { apiKey: "", now: NOW });
    expect(res.status).toBe("NOT_CONFIGURED");
    expect(res.status === "NOT_CONFIGURED" && res.reason).toContain("FMP_API_KEY");
  });

  it("parses .NS quotes and marks the currency INR", async () => {
    const res = await fetchFmpQuotes(
      stub([{ symbol: "RELIANCE.NS", price: 1351.8, changesPercentage: -1.87, timestamp: 1797944400, exchange: "NSE" }]),
      { apiKey: "k", symbols: ["RELIANCE.NS"], now: NOW },
    );
    expect(res.status).toBe("LIVE");
    expect(res.rows[0].symbol).toBe("RELIANCE.NS");
    expect(res.rows[0].currency).toBe("INR");
    expect(res.rows[0].observedAt).toBe(new Date(1797944400 * 1000).toISOString());
  });

  it("treats FMP's HTTP-200 error object as UNAVAILABLE", () => {
    const parsed = parseFmpQuotes({ "Error Message": "Invalid API KEY. Please retry or visit our documentation." });
    expect(parsed.rows).toEqual([]);
    expect(parsed.warnings[0]).toContain("Invalid API KEY");
  });

  it("drops rows with no usable price", () => {
    const parsed = parseFmpQuotes([{ symbol: "X.NS", price: 0 }, { symbol: "Y.NS", price: 10 }]);
    expect(parsed.rows.map((r) => r.symbol)).toEqual(["Y.NS"]);
  });
});

// ── CoinGecko Demo ────────────────────────────────────────────────────

describe("coingecko-demo", () => {
  it("is NOT_CONFIGURED without a key", async () => {
    const res = await fetchCoingeckoSimplePrice(stub({}), { apiKey: undefined, now: NOW });
    expect(res.status).toBe("NOT_CONFIGURED");
    expect(res.status === "NOT_CONFIGURED" && res.reason).toContain("COINGECKO_API_KEY");
  });

  it("parses prices with last_updated_at and percentage change", async () => {
    const res = await fetchCoingeckoSimplePrice(
      stub({ bitcoin: { usd: 49538, usd_24h_change: 0.7, last_updated_at: 1798000000 } }),
      { apiKey: "k", ids: ["bitcoin"], now: NOW },
    );
    expect(res.status).toBe("LIVE");
    expect(res.rows[0].symbol).toBe("BITCOIN");
    expect(res.rows[0].value).toBe(49538);
    expect(res.rows[0].observedAt).toBe(new Date(1798000000 * 1000).toISOString());
    expect(res.rows[0].attributes.percentChange24h).toBeCloseTo(0.7);
  });

  it("sends the Demo key as a header, never in the URL", async () => {
    const impl = vi.fn(async () => json({ bitcoin: { usd: 1, last_updated_at: 1798000000 } }));
    await fetchCoingeckoSimplePrice(impl as unknown as typeof fetch, { apiKey: "CG-SECRET", now: NOW });
    const [url, init] = impl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).not.toContain("CG-SECRET");
    expect((init.headers as Record<string, string>)["x-cg-demo-api-key"]).toBe("CG-SECRET");
  });

  it("flags a value without a stamp instead of stamping it with fetch time", () => {
    const parsed = parseCoingeckoSimplePrice({ bitcoin: { usd: 49538 } });
    expect(parsed.rows[0].observedAt).toBeNull();
    expect(parsed.warnings.join(" ")).toContain("no last_updated_at");
  });
});

// ── census ↔ register ↔ code ──────────────────────────────────────────

describe("key census", () => {
  it("every keyed provider points at a register row that requires that exact env var", () => {
    for (const provider of KEYED_PROVIDERS) {
      const row = feedLicenceRow(provider.feedId);
      expect(row, `${provider.feedId} missing from FEED_LICENCE_REGISTER`).toBeTruthy();
      expect(row?.requiresKey).toBe(provider.envVar);
      // A NEW keyed feed is never public-surface eligible by accident. CMC is
      // the exception on purpose: it is the one row a founder decision already
      // cleared for public use (Basic plan, commercial-use terms recorded).
      if (provider.feedId !== "cmc-crypto") expect(row?.publicSurface).toBe(false);
      expect(provider.enables.length).toBeGreaterThan(40);
    }
  });

  it("configuredKeyVars reports presence without ever reading values out", () => {
    expect(configuredKeyVars({})).toEqual([]);
    expect(configuredKeyVars({ FINNHUB_API_KEY: "  ", CMC_API_KEY: "x" })).toEqual(["CMC_API_KEY"]);
    expect(configuredKeyVars({ TWELVE_DATA_API_KEY: "a", FMP_API_KEY: "b" })).toEqual(["TWELVE_DATA_API_KEY", "FMP_API_KEY"]);
  });

  it("the adapters read exactly the env vars the census names", async () => {
    // No key present in this process → every adapter refuses with its own var.
    const results = await Promise.all([
      fetchTwelveDataQuotes(stub({}), { now: NOW }),
      fetchFinnhubNews(stub([]), { now: NOW }),
      fetchAlphaVantageFxRate(stub({}), { now: NOW }),
      fetchFmpQuotes(stub([]), { now: NOW }),
      fetchCoingeckoSimplePrice(stub({}), { now: NOW }),
    ]);
    const reasons = results.map((r) => (r.status === "NOT_CONFIGURED" ? r.reason : ""));
    expect(reasons.every((r) => r.length > 0)).toBe(true);
    for (const provider of KEYED_PROVIDERS) {
      if (provider.feedId === "cmc-crypto") continue; // lives in the keyless-first lane
      expect(reasons.join("\n")).toContain(provider.envVar);
    }
  });
});

// ── gap filling: redundancy never outranks an existing price ───────────

describe("keyed gap fills", () => {
  it("strips a known exchange suffix and never invents a mapping", () => {
    expect(registryKeyFromProviderSymbol("RELIANCE:NSE")).toBe("RELIANCE");
    expect(registryKeyFromProviderSymbol("reliance.ns")).toBe("RELIANCE");
    expect(registryKeyFromProviderSymbol("bitcoin")).toBe("BITCOIN");
    expect(registryKeyFromProviderSymbol("  ")).toBeNull();
  });

  const row = (over: Partial<import("../lib/ingest/licenceSafeSources").LicenceSafeObservation>) => ({
    feedId: "twelvedata-quotes",
    symbol: "RELIANCE:NSE",
    period: "2026-12-24",
    value: 1351.8,
    unit: "INR",
    currency: "INR",
    observedAt: "2026-12-24T09:00:00.000Z",
    source: "twelvedata",
    attribution: "Twelve Data",
    attributes: {},
    ...over,
  });

  it("maps provider symbols onto registry keys and only for requested symbols", () => {
    const fills = keyedQuoteFills(
      [row({}), row({ symbol: "INFY:NSE", value: 1107 }), row({ symbol: "TCS.NS", value: 2453.7 }), row({ symbol: "WIPRO:NSE", value: 300 })],
      ["RELIANCE", "INFY", "TCS"],
    );
    expect(Object.keys(fills).sort()).toEqual(["INFY", "RELIANCE", "TCS"]);
    expect(fills.RELIANCE.value).toBeCloseTo(1351.8);
    expect(fills.TCS.source).toBe("twelvedata");
    expect(fills.RELIANCE.asOf).toBe("2026-12-24T09:00:00.000Z");
  });

  it("takes the NEWEST observation when a provider returns two for one symbol", () => {
    const fills = keyedQuoteFills(
      [row({ observedAt: "2026-12-20T09:00:00.000Z", value: 100 }), row({ observedAt: "2026-12-24T09:00:00.000Z", value: 200 })],
      ["RELIANCE"],
    );
    expect(fills.RELIANCE.value).toBe(200);
  });

  it("never overwrites a symbol that already has a usable price", () => {
    const { prices, filled } = applyKeyedGapFills(
      { RELIANCE: { price: 2286.8, source: "nse-movers" }, INFY: { price: 0 } },
      { RELIANCE: { value: 1351.8, asOf: "2026-12-24T09:00:00.000Z", source: "twelvedata" }, INFY: { value: 1107, asOf: null, source: "twelvedata" } },
    );
    expect(prices.RELIANCE.price).toBe(2286.8);
    expect(prices.RELIANCE.source).toBe("nse-movers");
    expect(filled).toEqual(["INFY"]);
    expect(prices.INFY.price).toBe(1107);
    // A fill with no upstream stamp stays unlabelled rather than stamped "now".
    expect((prices.INFY as { observedAt?: string | null }).observedAt).toBeNull();
  });

  it("treats a null/zero/negative existing price as a hole, not as a price", () => {
    const { filled } = applyKeyedGapFills(
      { A: { price: null }, B: { price: -1 }, C: { price: Number.NaN }, D: {} },
      {
        A: { value: 1, asOf: null, source: "s" },
        B: { value: 2, asOf: null, source: "s" },
        C: { value: 3, asOf: null, source: "s" },
        D: { value: 4, asOf: null, source: "s" },
      },
    );
    expect(filled.sort()).toEqual(["A", "B", "C", "D"]);
  });

  it("ignores provider rows with no usable value", () => {
    const fills = keyedQuoteFills([row({ value: 0 }), row({ value: null })], ["RELIANCE"]);
    expect(fills).toEqual({});
  });
});
