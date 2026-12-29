// Prototype gating for research-only provider feeds (2026-12-27 founder
// order): free/research tiers may be WIRED only behind DATA_MODE=prototype
// (or ALLOW_RESEARCH_ONLY_FEEDS=true), tagged research-only/PROTOTYPE,
// failing closed to unavailable on any upstream trouble. They must never
// present as licensed or LIVE (C1/C18/C35; FEED_LICENCE_REGISTER honesty).
import { describe, expect, it, vi, beforeEach } from "vitest";
import {
  clearResearchQuoteCache,
  fetchResearchQuote,
  probeResearchProvider,
  researchFeedsEnabled,
} from "@/lib/ingest/researchFeeds";
import { FEED_LICENCE_REGISTER, feedPublicEligible } from "@/lib/licensing";

const SENTINEL = "TESTKEY_SENTINEL_DO_NOT_LEAK";
const PROTO = { DATA_MODE: "prototype", FMP_API_KEY: SENTINEL };

function fakeFetch(handler: (url: string) => Response): typeof fetch {
  return vi.fn(async (input: unknown) => handler(String(input))) as unknown as typeof fetch;
}
function jsonRes(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

beforeEach(() => clearResearchQuoteCache());

describe("researchFeedsEnabled gate (default-on since the 2026-12-28 founder lift)", () => {
  it("serves by default — no env, production mode, typos and prototype mode all serve", () => {
    // Founder decision 2026-12-28 (docs/FOUNDER_DECISIONS.md "Live feed
    // gate lift"): the fail-closed barrier is lifted; only the exact
    // "false" disables.
    expect(researchFeedsEnabled({})).toBe(true);
    expect(researchFeedsEnabled({ DATA_MODE: "production" })).toBe(true);
    expect(researchFeedsEnabled({ DATA_MODE: "proto" })).toBe(true);
    expect(researchFeedsEnabled({ ALLOW_RESEARCH_ONLY_FEEDS: "yes" })).toBe(true);
    expect(researchFeedsEnabled({ DATA_MODE: "prototype" })).toBe(true);
    expect(researchFeedsEnabled({ DATA_MODE: " PROTOTYPE " })).toBe(true);
    expect(researchFeedsEnabled({ ALLOW_RESEARCH_ONLY_FEEDS: "true" })).toBe(true);
  });
  it("disables ONLY on the explicit kill switch ALLOW_RESEARCH_ONLY_FEEDS=false", () => {
    expect(researchFeedsEnabled({ ALLOW_RESEARCH_ONLY_FEEDS: "false" })).toBe(false);
    expect(researchFeedsEnabled({ ALLOW_RESEARCH_ONLY_FEEDS: " FALSE " })).toBe(false);
    expect(researchFeedsEnabled({ DATA_MODE: "prototype", ALLOW_RESEARCH_ONLY_FEEDS: "false" })).toBe(false);
  });
});

describe("fetchResearchQuote — gate and key handling", () => {
  it("returns unavailable WITHOUT calling upstream when research mode is off", async () => {
    const f = fakeFetch(() => jsonRes([{ symbol: "AAPL", price: 123 }]));
    const r = await fetchResearchQuote("fmp", "AAPL", { env: { FMP_API_KEY: SENTINEL, ALLOW_RESEARCH_ONLY_FEEDS: "false" }, fetchImpl: f });
    expect(f).not.toHaveBeenCalled();
    expect(r.status).toBe("unavailable");
    expect(r.dataStatus).toBe("UNAVAILABLE");
    expect(r.tier).toBe("research-only");
  });

  it("returns unavailable without upstream when the key is missing", async () => {
    const f = fakeFetch(() => jsonRes([{ symbol: "AAPL", price: 123 }]));
    const r = await fetchResearchQuote("fmp", "AAPL", { env: { DATA_MODE: "prototype" }, fetchImpl: f });
    expect(f).not.toHaveBeenCalled();
    expect(r.status).toBe("unavailable");
    expect(r.reason).toContain("not configured");
  });

  it("never leaks the key value into the result", async () => {
    const f = fakeFetch(() => jsonRes([{ symbol: "AAPL", price: 123 }]));
    const r = await fetchResearchQuote("fmp", "AAPL", { env: PROTO, fetchImpl: f });
    expect(JSON.stringify(r)).not.toContain(SENTINEL);
  });
});

describe("fetchResearchQuote — provider parsing (happy paths tagged PROTOTYPE)", () => {
  it("FMP: parses stable quote array, epoch timestamp -> observedAt", async () => {
    const ts = 1766707200;
    const f = fakeFetch(() => jsonRes([{ symbol: "AAPL", price: 271.5, timestamp: ts }]));
    const r = await fetchResearchQuote("fmp", "AAPL", { env: PROTO, fetchImpl: f });
    expect(r.status).toBe("ok");
    expect(r.dataStatus).toBe("PROTOTYPE");
    expect(r.data?.price).toBe(271.5);
    expect(r.observedAt).toBe(new Date(ts * 1000).toISOString());
  });

  it("Finnhub: parses c/t; c=0 fails closed", async () => {
    const env = { DATA_MODE: "prototype", FINNHUB_API_KEY: SENTINEL };
    const ok = await fetchResearchQuote("finnhub", "AAPL", {
      env,
      fetchImpl: fakeFetch(() => jsonRes({ c: 300.25, t: 1766707200 })),
    });
    expect(ok.status).toBe("ok");
    expect(ok.data?.price).toBe(300.25);
    clearResearchQuoteCache();
    const zero = await fetchResearchQuote("finnhub", "AAPL", {
      env,
      fetchImpl: fakeFetch(() => jsonRes({ c: 0, t: 0 })),
    });
    expect(zero.status).toBe("unavailable");
  });

  it("AlphaVantage: rate-limit Note body on HTTP 200 fails closed", async () => {
    const f = fakeFetch(() => jsonRes({ Note: "API call frequency limit reached" }));
    const r = await fetchResearchQuote("alphavantage", "AAPL", {
      env: { DATA_MODE: "prototype", ALPHA_VANTAGE_API_KEY: SENTINEL },
      fetchImpl: f,
    });
    expect(r.status).toBe("unavailable");
  });

  it("AlphaVantage: parses Global Quote price, date-only -> observedAt null", async () => {
    const f = fakeFetch(() =>
      jsonRes({ "Global Quote": { "01. symbol": "IBM", "05. price": "250.10", "07. latest trading day": "2026-12-26" } }),
    );
    const r = await fetchResearchQuote("alphavantage", "IBM", {
      env: { DATA_MODE: "prototype", ALPHA_VANTAGE_API_KEY: SENTINEL },
      fetchImpl: f,
    });
    expect(r.status).toBe("ok");
    expect(r.data?.price).toBe(250.1);
    expect(r.observedAt).toBeNull();
  });

  it("TwelveData: error body code!=200 on HTTP 200 fails closed", async () => {
    const f = fakeFetch(() => jsonRes({ code: 404, status: "error", message: "not found" }));
    const r = await fetchResearchQuote("twelvedata", "ZZZZ", {
      env: { DATA_MODE: "prototype", TWELVE_DATA_API_KEY: SENTINEL },
      fetchImpl: f,
    });
    expect(r.status).toBe("unavailable");
  });

  it("CoinGecko Demo: crypto only, header key, USD definitional", async () => {
    const f = fakeFetch(() => jsonRes({ bitcoin: { usd: 97400 } }));
    const r = await fetchResearchQuote("coingecko-demo", "BTC", {
      env: { DATA_MODE: "prototype", COINGECKO_DEMO_API_KEY: SENTINEL },
      fetchImpl: f,
    });
    expect(r.status).toBe("ok");
    expect(r.data?.currency).toBe("USD");
    const g = vi.fn() as unknown as typeof fetch;
    const bad = await fetchResearchQuote("coingecko-demo", "RELIANCE", {
      env: { DATA_MODE: "prototype", COINGECKO_DEMO_API_KEY: SENTINEL },
      fetchImpl: g,
    });
    expect(bad.status).toBe("unavailable");
  });
});

describe("fetchResearchQuote — upstream trouble fails closed, cache holds wins only", () => {
  it("429 -> unavailable, no throw", async () => {
    const f = fakeFetch(() => new Response("slow down", { status: 429 }));
    const r = await fetchResearchQuote("fmp", "AAPL", { env: PROTO, fetchImpl: f });
    expect(r.status).toBe("unavailable");
    expect(r.reason).toContain("429");
  });

  it("403 -> unavailable", async () => {
    const f = fakeFetch(() => new Response("forbidden", { status: 403 }));
    const r = await fetchResearchQuote("fmp", "AAPL", { env: PROTO, fetchImpl: f });
    expect(r.status).toBe("unavailable");
  });

  it("200 empty payload -> unavailable", async () => {
    const f = fakeFetch(() => jsonRes([]));
    const r = await fetchResearchQuote("fmp", "AAPL", { env: PROTO, fetchImpl: f });
    expect(r.status).toBe("unavailable");
  });

  it("network throw -> unavailable, no throw", async () => {
    const f = vi.fn(async () => {
      throw new Error("boom " + SENTINEL);
    }) as unknown as typeof fetch;
    const r = await fetchResearchQuote("fmp", "AAPL", { env: PROTO, fetchImpl: f });
    expect(r.status).toBe("unavailable");
    expect(JSON.stringify(r)).not.toContain(SENTINEL);
  });

  it("successful quote is cached: second call does not re-hit upstream", async () => {
    let calls = 0;
    const f = vi.fn(async () => {
      calls++;
      return jsonRes([{ symbol: "AAPL", price: 100 }]);
    }) as unknown as typeof fetch;
    const a = await fetchResearchQuote("fmp", "AAPL", { env: PROTO, fetchImpl: f });
    const b = await fetchResearchQuote("fmp", "AAPL", { env: PROTO, fetchImpl: f });
    expect(a.status).toBe("ok");
    expect(b.status).toBe("ok");
    expect(calls).toBe(1);
  });
});

describe("probeResearchProvider — operator diagnostics (statuses only)", () => {
  it("reports per-target 200 booleans incl. Indian variant, never the key", async () => {
    const f = fakeFetch((url) =>
      url.includes("RELIANCE") ? jsonRes([{ symbol: "RELIANCE.NS", price: 1350 }]) : jsonRes([{ symbol: "AAPL", price: 271 }]),
    );
    const report = await probeResearchProvider("fmp", { env: PROTO, fetchImpl: f });
    expect(report.configured).toBe(true);
    expect(report.targets.map((t) => t.ok200)).toEqual([true, true]);
    expect(JSON.stringify(report)).not.toContain(SENTINEL);
  });

  it("unconfigured provider probes report configured=false and no targets", async () => {
    const report = await probeResearchProvider("fmp", {
      env: { DATA_MODE: "prototype" },
      fetchImpl: fakeFetch(() => jsonRes([])),
    });
    expect(report.configured).toBe(false);
    expect(report.targets).toEqual([]);
  });
});

describe("FEED_LICENCE_REGISTER honesty for research-only tiers", () => {
  const ids = ["fmp-quotes", "finnhub-quotes", "alphavantage-quotes", "twelvedata-quotes", "coingecko-demo-crypto"];
  it("each research feed is founder-confirmed (letter pending), non-public, non-storage", () => {
    // RECONCILIATION (2026-12-29, owner order): the rows carry the
    // founder-confirmed status — agreeing with the recorded general
    // permission — while NOTHING is promoted to licensed (publicSurface
    // false, storage false, the public gate still excludes them).
    for (const id of ids) {
      const row = FEED_LICENCE_REGISTER.find((r) => r.id === id);
      expect(row, id).toBeDefined();
      expect(row?.display).toBe("founder-confirmed; letter pending archive");
      expect(row?.publicSurface).toBe(false);
      expect(row?.storage).toBe(false);
      // 2026-12-28 founder gate lift: notes now describe the research-tier
      // serve gate (default-on, explicit false kill switch) instead of the
      // old prototype-mode phrasing.
      expect(row?.note.toLowerCase()).toContain("research-tier");
      expect(row?.note).toContain("ALLOW_RESEARCH_ONLY_FEEDS=false");
      expect(feedPublicEligible(id, new Set(["FMP_API_KEY", "FINNHUB_API_KEY", "ALPHA_VANTAGE_API_KEY", "TWELVE_DATA_API_KEY", "COINGECKO_DEMO_API_KEY"]))).toBe(false);
    }
  });
});
