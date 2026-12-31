import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  FEED_LICENCE_REGISTER,
  feedLicenceRow,
  feedPublicEligible,
  feedStorageEligible,
  FILINGS_DATA_PERMISSION,
  SCREENER_PERMISSION,
} from "@/lib/licensing";
import {
  fetchCmcCryptoQuotes,
  fetchEcbDirectReference,
  fetchFrankfurterWithReconciliation,
  fetchFredYields,
  fetchGleifLeis,
  fetchWorldBankMacro,
  parseFredCsv,
  parseGleifPayload,
  type LicenceSafeObservation,
} from "@/lib/ingest/licenceSafeSources";
import { runLicenceSafeIngest, type ObservationStore } from "@/lib/ingest/writeObservations";
import { evaluateFreshness, buildFreshnessReport } from "@/lib/ingest/freshness";

// c3aa9bc6 — licence-safe ingestion lane (Actions -> Supabase, decoupled
// from the Vercel 402). Fail-first contract: the register mechanically
// gates public/storage eligibility, every fetcher fails closed, the
// orchestrator quarantines a failing source without touching good rows,
// and freshness verdicts measure the pipeline instead of claiming it.

type FetchLike = typeof fetch;
const fakeRes = (body: { json?: unknown; text?: string; status?: number }) =>
  ({
    ok: (body.status ?? 200) < 300,
    status: body.status ?? 200,
    json: async () => body.json,
    text: async () => body.text ?? JSON.stringify(body.json ?? {}),
  }) as unknown as Response;

const injectedFetch = (impl: (url: string, init?: RequestInit) => Response) =>
  ((url: string, init?: RequestInit) => Promise.resolve(impl(String(url), init))) as unknown as FetchLike;

const NO_ENV = new Set<string>();
const CMC_ENV = new Set<string>(["CMC_API_KEY"]);

describe("licence register (C26 single live decisions file)", () => {
  it("has one row per feed, each with attribution, rights and a freshness budget", () => {
    const ids = FEED_LICENCE_REGISTER.map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const row of FEED_LICENCE_REGISTER) {
      expect(row.attribution.length, row.id).toBeGreaterThan(0);
      expect(row.freshnessBudgetMs, row.id).toBeGreaterThan(0);
      expect(["licensed", "unlicensed", "founder-confirmed; letter pending archive"]).toContain(row.display);
    }
  });

  it("keyless licence-safe feeds are public + storage eligible", () => {
    for (const id of ["frankfurter-ecb-fx", "fred-csv-yields", "world-bank-macro", "gleif-lei"]) {
      expect(feedPublicEligible(id, NO_ENV), id).toBe(true);
      expect(feedStorageEligible(id, NO_ENV), id).toBe(true);
    }
  });

  it("CMC is eligible only with a key present (fail closed without)", () => {
    expect(feedPublicEligible("cmc-crypto", NO_ENV)).toBe(false);
    expect(feedStorageEligible("cmc-crypto", NO_ENV)).toBe(false);
    expect(feedPublicEligible("cmc-crypto", CMC_ENV)).toBe(true);
    expect(feedStorageEligible("cmc-crypto", CMC_ENV)).toBe(true);
  });

  it("unlicensed / unverified feeds never become public (unknown feed refuses too)", () => {
    for (const id of ["coingecko-crypto-public", "rbi-dbie-macro"]) {
      expect(feedPublicEligible(id, CMC_ENV), id).toBe(false);
      expect(feedStorageEligible(id, CMC_ENV), id).toBe(false);
    }
    expect(feedPublicEligible("no-such-feed", CMC_ENV)).toBe(false);
    expect(feedStorageEligible("no-such-feed", CMC_ENV)).toBe(false);
    expect(feedLicenceRow("no-such-feed")).toBeUndefined();
  });

  it("filings row mirrors the founder-confirmed record verbatim (no invented terms)", () => {
    const row = feedLicenceRow("nse-bse-filings");
    expect(row?.display).toBe(FILINGS_DATA_PERMISSION.record);
    expect(row?.publicSurface).toBe(false); // migration 040: NOT WIRED reader yet
  });

  it("Screener row mirrors the founder-confirmed record: letter pending, no invented terms, not licensed (PR follow-up to #691)", () => {
    const row = feedLicenceRow("screener-fundamentals");
    expect(row?.display).toBe(SCREENER_PERMISSION.record);
    expect(row?.derived).toBe(SCREENER_PERMISSION.record);
    expect(row?.display).not.toBe("licensed");
    expect(SCREENER_PERMISSION.letterRef).toBeNull();
    expect(SCREENER_PERMISSION.asOf).toBe("2026-12-31");
    // no storage / redistribution / public claim may rest on an unarchived letter
    expect(row?.storage).toBe(false);
    expect(row?.redistribution).toBe(false);
    expect(row?.publicSurface).toBe(false);
    expect(feedPublicEligible("screener-fundamentals", CMC_ENV)).toBe(false);
    expect(feedStorageEligible("screener-fundamentals", CMC_ENV)).toBe(false);
  });

  it("the Screener record mirrors docs/FOUNDER_DECISIONS.md (one decisions file, C26)", () => {
    const decisions = readFileSync(path.resolve(__dirname, "../docs/FOUNDER_DECISIONS.md"), "utf8");
    const line = decisions.split("\n").find((l) => l.startsWith("| Screener.in"));
    expect(line).toBeDefined();
    expect(line).toContain(SCREENER_PERMISSION.record);
    expect(line).toContain("| `null` |");
  });

  it("NSE quote row carries the letter attribution and 0847 provenance", () => {
    const row = feedLicenceRow("nse-quote-api");
    expect(row?.attribution).toBe("Source: NSE");
    expect(row?.note).toContain("NSE/MD/DATA/PERM/2026/0847");
  });
});

describe("Frankfurter ECB reference + independent ECB reconciliation (PRR-2.5)", () => {
  const frankfurt = injectedFetch((url) => {
    if (url.includes("frankfurter")) {
      return fakeRes({ json: { amount: 1, base: "USD", date: "2026-12-24", rates: { EUR: 0.93502, INR: 92.89, GBP: 0.78278, JPY: 161.95 } } });
    }
    return fakeRes({
      text: `<?xml version="1.0"?><gesmes:Envelope><Cube><Cube time="2026-12-24"><Cube currency='USD' rate='1.0693'/><Cube currency='INR' rate='99.32'/><Cube currency='GBP' rate='0.8372'/><Cube currency='JPY' rate='173.18'/></Cube></Cube></gesmes:Envelope>`,
    });
  });

  it("parses rows preserving the ECB publication date; no bid/ask/spread is invented", async () => {
    const r = await fetchFrankfurterWithReconciliation(frankfurt, { symbols: ["INR", "EUR"] });
    expect(r.status).toBe("LIVE");
    if (r.status !== "LIVE") return;
    const inr = r.rows.find((x) => x.symbol === "USDINR");
    expect(inr?.value).toBe(92.89);
    expect(inr?.observedAt).toBe("2026-12-24T00:00:00.000Z");
    expect(inr?.unit).toBe("INR_per_USD");
    expect((inr as unknown as Record<string, unknown>).bid).toBeUndefined();
    expect((inr as unknown as Record<string, unknown>).spread).toBeUndefined();
  });

  it("reconciles Frankfurter against the ECB direct XML (independent fetch, same publisher)", async () => {
    const r = await fetchFrankfurterWithReconciliation(frankfurt, { symbols: ["INR", "GBP"] });
    expect(r.status).toBe("LIVE");
    if (r.status !== "LIVE") return;
    expect(r.reconciliation?.verdict).toBe("MATCH");
    expect(r.reconciliation?.compared).toContain("INR");
  });

  it("direct ECB parser reads per-EUR rates and the Cube time", async () => {
    const d = await fetchEcbDirectReference(frankfurt);
    expect(d.status).toBe("LIVE");
    if (d.status !== "LIVE") return;
    expect(d.date).toBe("2026-12-24");
    expect(d.ratesPerEur.INR).toBe(99.32);
  });

  it("fails closed on HTTP 500 and on schema drift (no fabricated rows)", async () => {
    const bad = injectedFetch(() => fakeRes({ status: 500, json: {} }));
    const r1 = await fetchFrankfurterWithReconciliation(bad);
    expect(r1.status).toBe("UNAVAILABLE");
    expect(r1.rows).toEqual([]);
    const drift = injectedFetch(() => fakeRes({ json: { base: "USD" } }));
    const r2 = await fetchFrankfurterWithReconciliation(drift);
    expect(r2.status).toBe("UNAVAILABLE");
  });
});

describe("FRED CSV yields (keyless)", () => {
  it("parses DATE,value rows, skips missing ('.' and empty), keeps the latest points", () => {
    const csv = "observation_date,DGS10\n2026-12-22,4.15\n2026-12-23,.\n2026-12-24,4.18\n2026-12-25,\n";
    expect(parseFredCsv(csv, "DGS10")).toEqual([
      { date: "2026-12-22", value: 4.15 },
      { date: "2026-12-24", value: 4.18 },
    ]);
    expect(parseFredCsv("observation_date,DGS10\n", "DGS10")).toEqual([]);
    expect(parseFredCsv("garbage", "DGS10")).toEqual([]);
  });

  it("fetches per-series and labels attribution + percent unit", async () => {
    const f = injectedFetch((url) => {
      const series = /id=(DGS\d+)/.exec(url)?.[1] ?? "DGS10";
      return fakeRes({ text: `observation_date,${series}\n2026-12-24,4.18\n` });
    });
    const r = await fetchFredYields(f, { series: ["DGS10"], now: new Date("2026-12-25T00:00:00Z") });
    expect(r.status).toBe("LIVE");
    if (r.status !== "LIVE") return;
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0].symbol).toBe("DGS10");
    expect(r.rows[0].unit).toBe("percent_per_annum");
    expect(r.rows[0].attribution).toContain("Federal Reserve Bank of St. Louis");
    expect(r.rows[0].observedAt).toBe("2026-12-24T00:00:00.000Z");
  });

  it("all-series failure is UNAVAILABLE with no rows", async () => {
    const f = injectedFetch(() => fakeRes({ status: 503, text: "down" }));
    const r = await fetchFredYields(f, { series: ["DGS10"] });
    expect(r.status).toBe("UNAVAILABLE");
    expect(r.rows).toEqual([]);
  });
});

describe("World Bank macro (keyless)", () => {
  it("parses the [meta, rows] envelope, skips null values, preserves the period", async () => {
    const f = injectedFetch((url) => {
      expect(url).toContain("api.worldbank.org");
      return fakeRes({
        json: [
          { page: 1, pages: 1, per_page: 3, total: 3 },
          [
            { indicator: { id: "NY.GDP.MKTP.KD.ZG", value: "GDP growth (annual %)" }, countryiso3code: "IND", date: "2025", value: 7.8188 },
            { indicator: { id: "NY.GDP.MKTP.KD.ZG", value: "GDP growth (annual %)" }, countryiso3code: "IND", date: "2024", value: null },
          ],
        ],
      });
    });
    const r = await fetchWorldBankMacro(f, { country: "IN", indicators: ["NY.GDP.MKTP.KD.ZG"] });
    expect(r.status).toBe("LIVE");
    if (r.status !== "LIVE") return;
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0].period).toBe("2025");
    expect(r.rows[0].value).toBeCloseTo(7.8188);
    expect(r.rows[0].symbol).toBe("IN.NY.GDP.MKTP.KD.ZG");
  });

  it("an error-envelope indicator fails that indicator honestly, others still serve", async () => {
    const okBody = [
      {},
      [
        {
          indicator: { id: "FP.CPI.TOTL.ZG", value: "Inflation" },
          countryiso3code: "IND",
          date: "2025",
          value: 4.6,
        },
      ],
    ];
    const f = injectedFetch((url) =>
      url.includes("BAD.CODE")
        ? fakeRes({ json: [{ message: "Indicator BAD.CODE not found" }] })
        : fakeRes({ json: okBody }),
    );
    const r = await fetchWorldBankMacro(f, { indicators: ["BAD.CODE", "FP.CPI.TOTL.ZG"] });
    expect(r.status).toBe("LIVE");
    if (r.status !== "LIVE") return;
    expect(r.rows.map((x) => x.symbol)).toEqual(["IN.FP.CPI.TOTL.ZG"]);
    expect(r.warnings.join(" ")).toContain("BAD.CODE");
  });
});

describe("CoinMarketCap crypto (key-gated, fail closed)", () => {
  it("without a key: NOT_CONFIGURED and the network is never touched", async () => {
    const spy = vi.fn(async () => fakeRes({ json: {} }));
    const r = await fetchCmcCryptoQuotes(spy as unknown as FetchLike, { apiKey: "" });
    expect(r.status).toBe("NOT_CONFIGURED");
    expect(r.rows).toEqual([]);
    expect(spy).not.toHaveBeenCalled();
  });

  it("with a key: key travels in the header only, never the URL", async () => {
    let seenUrl = "";
    let seenKey = "";
    const f = injectedFetch((url, init) => {
      seenUrl = url;
      seenKey = new Headers(init?.headers).get("X-CMC_PRO_API_KEY") ?? "";
      return fakeRes({
        json: {
          status: { error_code: 0 },
          data: { BTC: [{ symbol: "BTC", name: "Bitcoin", quote: { USD: { price: 97000.5, percent_change_24h: 1.25, last_updated: "2026-12-25T10:00:00.000Z" } } }] },
        },
      });
    });
    const r = await fetchCmcCryptoQuotes(f, { apiKey: "test-key-123", symbols: ["BTC"] });
    expect(seenKey).toBe("test-key-123");
    expect(seenUrl).not.toContain("test-key-123");
    expect(r.status).toBe("LIVE");
    if (r.status !== "LIVE") return;
    expect(r.rows[0].value).toBe(97000.5);
    expect(r.rows[0].observedAt).toBe("2026-12-25T10:00:00.000Z");
  });

  it("HTTP 401 is UNAVAILABLE and the reason never leaks the key", async () => {
    const f = injectedFetch(() => fakeRes({ status: 401, json: { status: { error_code: 1002, error_message: "API key missing" } } }));
    const r = await fetchCmcCryptoQuotes(f, { apiKey: "super-secret-key" });
    expect(r.status).toBe("UNAVAILABLE");
    if (r.status === "LIVE") return;
    expect(r.reason).not.toContain("super-secret-key");
  });
});

describe("GLEIF LEI identity (security-master enrichment)", () => {
  const payload = {
    data: [
      {
        id: "5493003UOETFYRONLG31",
        attributes: {
          lei: "5493003UOETFYRONLG31",
          entity: { legalName: { name: "RELIANCE INDUSTRIES LIMITED" }, status: "ACTIVE" },
          registration: { status: "ISSUED", lastUpdateDate: "2026-11-02T14:52:35Z" },
        },
      },
    ],
  };

  it("extracts LEI + legal name as an identity observation (no invented price)", () => {
    const rows = parseGleifPayload(payload, "Reliance Industries Limited");
    expect(rows).toHaveLength(1);
    expect(rows[0].symbol).toBe("5493003UOETFYRONLG31");
    expect(rows[0].value).toBeNull();
    expect(rows[0].attributes.legalName).toBe("RELIANCE INDUSTRIES LIMITED");
  });

  it("no matches is an honest UNAVAILABLE, malformed LEIs are dropped", async () => {
    const f = injectedFetch(() => fakeRes({ json: { data: [] } }));
    const r = await fetchGleifLeis(f, { names: ["No Such Company XYZ"] });
    expect(r.status).toBe("UNAVAILABLE");
    expect(parseGleifPayload({ data: [{ attributes: { lei: "SHORT", entity: { legalName: { name: "X" } } } }] }, "X")).toEqual([]);
  });
});

describe("orchestrator: licence gate, quarantine, idempotent counts (PRR-2.4)", () => {
  const obs = (feedId: string, symbol: string): LicenceSafeObservation => ({
    feedId, symbol, period: "2026-12-24", value: 1.5, unit: "u", currency: "USD",
    observedAt: "2026-12-24T00:00:00.000Z", source: feedId, attribution: "attr", attributes: {},
  });

  function fakeStore(duplicatesOnSecondRun = false) {
    const seen = new Set<string>();
    const runs: unknown[] = [];
    const store: ObservationStore = {
      insertObservations: async (rows) => {
        let stored = 0;
        let skipped = 0;
        for (const r of rows) {
          const k = `${r.feedId}|${r.symbol}|${r.period}`;
          if (duplicatesOnSecondRun && seen.has(k)) skipped++;
          else { seen.add(k); stored++; }
        }
        return { stored, skipped };
      },
      logRun: async (run) => { runs.push(run); },
    };
    return { store, runs, seen };
  }

  it("stores entitled rows, isolates a throwing source, quarantines its rows", async () => {
    const { store, runs } = fakeStore();
    const summary = await runLicenceSafeIngest({
      store,
      presentEnv: NO_ENV,
      feeds: [
        { feedId: "fred-csv-yields", run: async () => ({ status: "LIVE", feedId: "fred-csv-yields", fetchedAt: "2026-12-25T00:00:00Z", rows: [obs("fred-csv-yields", "DGS10")], warnings: [] }) },
        { feedId: "world-bank-macro", run: async () => { throw new Error("boom"); } },
      ],
    });
    const byId = Object.fromEntries(summary.feeds.map((f) => [f.feedId, f]));
    expect(byId["fred-csv-yields"].status).toBe("success");
    expect(byId["fred-csv-yields"].stored).toBe(1);
    expect(byId["world-bank-macro"].status).toBe("failed");
    expect(byId["world-bank-macro"].stored).toBe(0);
    expect(runs).toHaveLength(2); // both runs logged, failure included
  });

  it("an unlicensed feed injected with rows writes NOTHING (mechanical gate bites)", async () => {
    const { store, runs, seen } = fakeStore();
    const summary = await runLicenceSafeIngest({
      store,
      presentEnv: CMC_ENV,
      feeds: [
        { feedId: "coingecko-crypto-public", run: async () => ({ status: "LIVE", feedId: "coingecko-crypto-public", fetchedAt: "2026-12-25T00:00:00Z", rows: [obs("coingecko-crypto-public", "BTC")], warnings: [] }) },
        { feedId: "cmc-crypto", run: async () => ({ status: "LIVE", feedId: "cmc-crypto", fetchedAt: "2026-12-25T00:00:00Z", rows: [obs("cmc-crypto", "BTC")], warnings: [] }) },
      ],
    });
    expect(seen.has("coingecko-crypto-public|BTC|2026-12-24")).toBe(false);
    expect(seen.has("cmc-crypto|BTC|2026-12-24")).toBe(true);
    const cg = summary.feeds.find((f) => f.feedId === "coingecko-crypto-public");
    expect(cg?.status).toBe("failed");
    expect(cg?.reason).toMatch(/licence gate/i);
    expect(runs).toHaveLength(2);
  });

  it("CMC without a key is not_configured and its runner is never invoked", async () => {
    const { store } = fakeStore();
    const runner = vi.fn(async () => ({ status: "LIVE" as const, feedId: "cmc-crypto", fetchedAt: "2026-12-25T00:00:00Z", rows: [obs("cmc-crypto", "BTC")], warnings: [] }));
    const summary = await runLicenceSafeIngest({ store, presentEnv: NO_ENV, feeds: [{ feedId: "cmc-crypto", run: runner }] });
    expect(runner).not.toHaveBeenCalled();
    expect(summary.feeds[0].status).toBe("not_configured");
  });

  it("a second identical run stores 0 and skips all (idempotent, retry-safe)", async () => {
    const { store } = fakeStore(true);
    const feeds = [{ feedId: "fred-csv-yields", run: async () => ({ status: "LIVE" as const, feedId: "fred-csv-yields", fetchedAt: "2026-12-25T00:00:00Z", rows: [obs("fred-csv-yields", "DGS10")], warnings: [] }) }];
    const first = await runLicenceSafeIngest({ store, presentEnv: NO_ENV, feeds });
    const second = await runLicenceSafeIngest({ store, presentEnv: NO_ENV, feeds });
    expect(first.feeds[0].stored).toBe(1);
    expect(second.feeds[0].stored).toBe(0);
    expect(second.feeds[0].skipped).toBe(1);
  });
});

describe("freshness verdicts (measured, never claimed)", () => {
  const now = new Date("2026-12-25T12:00:00Z");

  it("FRESH when the last successful fetch is inside the feed budget", () => {
    const v = evaluateFreshness("frankfurter-ecb-fx", { lastObservedAt: "2026-12-24T00:00:00Z", lastFetchedAt: "2026-12-24T16:00:00Z" }, now, NO_ENV);
    expect(v.verdict).toBe("FRESH");
    expect(v.attribution).toContain("European Central Bank");
  });

  it("STALE when the pipeline last succeeded beyond budget; MISSING when never", () => {
    expect(evaluateFreshness("frankfurter-ecb-fx", { lastObservedAt: "2026-12-01T00:00:00Z", lastFetchedAt: "2026-12-01T00:00:00Z" }, now, NO_ENV).verdict).toBe("STALE");
    expect(evaluateFreshness("frankfurter-ecb-fx", { lastObservedAt: null, lastFetchedAt: null }, now, NO_ENV).verdict).toBe("MISSING");
  });

  it("World Bank: an old period fetched recently is pipeline-FRESH with dataAge reported", () => {
    const v = evaluateFreshness("world-bank-macro", { lastObservedAt: "2024-12-31T00:00:00Z", lastFetchedAt: "2026-12-20T00:00:00Z" }, now, NO_ENV);
    expect(v.verdict).toBe("FRESH");
    expect(v.dataAgeMs).toBeGreaterThan(365 * 24 * 3600 * 1000);
  });

  it("unlicensed and keyless feeds report UNLICENSED / NOT_CONFIGURED, never FRESH", () => {
    const ok = { lastObservedAt: "2026-12-25T00:00:00Z", lastFetchedAt: "2026-12-25T00:00:00Z" };
    expect(evaluateFreshness("coingecko-crypto-public", ok, now, CMC_ENV).verdict).toBe("UNLICENSED");
    expect(evaluateFreshness("cmc-crypto", ok, now, NO_ENV).verdict).toBe("NOT_CONFIGURED");
    // CMC budget is 2h — a 12h-old fetch is correctly STALE even keyed; 1h-old is FRESH.
    const recent = { lastObservedAt: "2026-12-25T11:00:00Z", lastFetchedAt: "2026-12-25T11:00:00Z" };
    expect(evaluateFreshness("cmc-crypto", ok, now, CMC_ENV).verdict).toBe("STALE");
    expect(evaluateFreshness("cmc-crypto", recent, now, CMC_ENV).verdict).toBe("FRESH");
    expect(evaluateFreshness("no-such-feed", ok, now, NO_ENV).verdict).toBe("UNKNOWN_FEED");
  });

  it("report covers every registered feed exactly once", () => {
    const report = buildFreshnessReport([], now, NO_ENV);
    expect(report.map((r) => r.feedId).sort()).toEqual(FEED_LICENCE_REGISTER.map((r) => r.id).sort());
  });
});
