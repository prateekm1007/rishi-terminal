/**
 * D3 (Founder Order 2026-12-23) — server-side tripwires.
 *
 *   - score alerts are skipped on seed data; filing alerts wait for D4;
 *   - one failing trigger never stops the rest of the run;
 *   - alerts fire only on a price the upstream dated today (C18: with the
 *     upstream down there is no number and no event);
 *   - every run is logged, and a run that cannot be logged evaluates nothing;
 *   - the evaluator refuses unauthenticated callers;
 *   - the user API refuses unknown symbols and kinds that are never checked;
 *   - the evaluator has a scheduler and the page has a link (C21).
 */
import { readFileSync } from "node:fs";
import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import vercel from "../vercel.json";
import { STOCKS } from "../data/stocks";
import { getStockScore } from "../lib/scoring";
import { evaluateAlerts, type AlertObservation, type AlertsStore, type AlertTriggerRow, type NewAlertEvent } from "../lib/alerts/evaluate";
import { isTodaysObservation, loadAlertPrices, type AlertPriceDeps } from "../lib/alerts/prices";
import { runAlertEvaluation, type RunLog } from "../lib/alerts/run";
import { splitLegacyAlerts } from "../lib/alerts/legacyBrowserAlerts";
import { sourceDisplayName } from "../lib/pricePresentation";
import type { CachedQuote } from "../lib/quoteCache";

const getSessionUser = vi.hoisted(() => vi.fn());
const insert = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auth/session", () => ({ getSessionUser }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: () => ({
      insert: (row: unknown) => {
        insert(row);
        return { select: () => ({ maybeSingle: async () => ({ data: { id: "new", ...(row as object) }, error: null }) }) };
      },
    }),
  }),
}));

const OPEN = Date.parse("2026-12-23T05:00:00.000Z"); // Wed 10:30 IST, market open
const CLOSED = Date.parse("2026-12-23T11:10:00.000Z"); // Wed 16:40 IST, after the close

afterEach(() => {
  vi.unstubAllEnvs();
  insert.mockClear();
});

function memoryStore(triggers: AlertTriggerRow[], over: Partial<AlertsStore> = {}) {
  const events: NewAlertEvent[] = [];
  const store: AlertsStore = {
    listActiveTriggers: async () => triggers,
    insertEventIfAbsent: async (e) => {
      if (events.some((x) => x.trigger_id === e.trigger_id && x.event_key === e.event_key)) return false;
      events.push(e);
      return true;
    },
    markDeliveryStatus: async () => {},
    isOptedOut: async () => false,
    consumeRateLimit: async () => true,
    getUserEmailAndToken: async () => null,
    ...over,
  };
  return { store, events };
}

const trigger = (id: string, symbol: string, kind: AlertTriggerRow["kind"], threshold: number): AlertTriggerRow => ({
  id, user_id: "u1", symbol, kind, threshold,
});

const base = {
  now: new Date(OPEN),
  rateCapPerHour: 10,
  appOrigin: "https://example.test",
  provider: null,
  price: async () => null as AlertObservation | null,
  score: async () => ({ value: null as number | null, dataQuality: "seed" as const }),
};

const seen = (value: number): AlertObservation => ({
  value, observedAt: "2026-12-23T04:55:00.000Z", source: "nse",
});

const quote = (symbol: string, price: number, observedAt: string | null): CachedQuote => ({
  symbol, price, observedAt, change: null, currency: "INR", source: "test", refreshedAt: observedAt ?? "", volume24h: null,
});

describe("D3 — the evaluator's gates", () => {
  it("skips a score alert on seed data even when a number is supplied", async () => {
    const { store, events } = memoryStore([trigger("t1", "TCS", "score_above", 50)]);
    const res = await evaluateAlerts({ ...base, store, score: async () => ({ value: 90, dataQuality: "seed" }) });
    expect(events).toEqual([]);
    expect(res.skippedSeedScore).toBe(1);
  });

  it("positive control: the same score alert fires on live data", async () => {
    const { store, events } = memoryStore([trigger("t1", "TCS", "score_above", 50)]);
    await evaluateAlerts({ ...base, store, score: async () => ({ value: 90, dataQuality: "live" }) });
    expect(events).toHaveLength(1);
  });

  it("no registry stock has a score an alert could fire on today (whole dataset, C20)", () => {
    const scored = Object.values(STOCKS).filter((s) => getStockScore(s).consensus !== null);
    expect(Object.keys(STOCKS).length).toBeGreaterThan(800);
    expect(scored.map((s) => s.name)).toEqual([]);
  });

  it("counts filing alerts as skipped and never fires them", async () => {
    const { store, events } = memoryStore([trigger("t1", "TCS", "filing_new", 0)]);
    const res = await evaluateAlerts({ ...base, store });
    expect(events).toEqual([]);
    expect(res.skippedNoFilingSource).toBe(1);
  });

  it("one trigger that throws does not stop the ones after it", async () => {
    const { store, events } = memoryStore([
      trigger("bad", "TCS", "price_above", 1),
      trigger("good", "INFY", "price_above", 1),
    ]);
    const inner = store.insertEventIfAbsent;
    store.insertEventIfAbsent = async (e) => {
      if (e.trigger_id === "bad") throw new Error("db blip");
      return inner(e);
    };
    const res = await evaluateAlerts({ ...base, store, price: async () => seen(100) });
    expect(events.map((e) => e.trigger_id)).toEqual(["good"]);
    expect(res.errors).toBe(1);
  });

  it("an event keeps the price's own time and source, not the time of the check", async () => {
    const { store, events } = memoryStore([trigger("t1", "TCS", "price_above", 1)]);
    await evaluateAlerts({ ...base, store, price: async () => seen(100) });
    expect(events[0]).toMatchObject({
      observed_value: 100, observed_at: "2026-12-23T04:55:00.000Z", observed_source: "nse",
    });
  });

  it("loads all prices in one pass, one entry per symbol", async () => {
    const loadPrices = vi.fn(async () => {});
    const { store } = memoryStore([
      trigger("a", "TCS", "price_above", 1),
      trigger("b", "TCS", "price_below", 1),
      trigger("c", "INFY", "price_above", 1),
      trigger("d", "SBIN", "score_above", 1),
    ]);
    await evaluateAlerts({ ...base, store, loadPrices });
    expect(loadPrices).toHaveBeenCalledTimes(1);
    expect(loadPrices).toHaveBeenCalledWith(["TCS", "INFY"]);
  });
});

describe("D3 — the price an alert may fire on", () => {
  it.each([
    ["ten minutes old, market open", "2026-12-23T04:50:00Z", OPEN, true],
    ["45 minutes old, market open", "2026-12-23T04:15:00Z", OPEN, false],
    ["yesterday's close, market open", "2026-12-22T10:00:00Z", OPEN, false],
    ["today's close, after the close", "2026-12-23T10:00:00Z", CLOSED, true],
    ["yesterday's close, after the close", "2026-12-22T10:00:00Z", CLOSED, false],
    ["undated", null, OPEN, false],
    ["unparseable", "not a date", OPEN, false],
    ["dated in the future", "2026-12-23T06:00:00Z", OPEN, false],
    ["Friday's close read on Saturday", "2026-12-18T10:00:00Z", Date.parse("2026-12-19T11:10:00Z"), false],
  ])("%s", (_name, observedAt, now, expected) => {
    expect(isTodaysObservation(observedAt, now)).toBe(expected);
  });

  const deps = (cached: CachedQuote[], upstream: AlertPriceDeps["fetchUpstream"]) => ({
    peek: async () => Object.fromEntries(cached.map((q) => [q.symbol, { quote: q }])),
    fetchUpstream: vi.fn(upstream),
  });

  it("after the close, a cached morning price is refetched, not used", async () => {
    const d = deps([quote("TCS", 3000, "2026-12-23T05:00:00Z")], async () => ({
      TCS: quote("TCS", 3100, "2026-12-23T10:00:00Z"),
    }));
    expect(await loadAlertPrices(["TCS"], CLOSED, d)).toEqual(
      new Map([["TCS", { value: 3100, observedAt: "2026-12-23T10:00:00Z", source: "test" }]]),
    );
  });

  it("a cached close is used without an upstream call", async () => {
    const d = deps([quote("TCS", 3100, "2026-12-23T10:00:00Z")], async () => ({}));
    expect(await loadAlertPrices(["TCS"], CLOSED, d)).toEqual(
      new Map([["TCS", { value: 3100, observedAt: "2026-12-23T10:00:00Z", source: "test" }]]),
    );
    expect(d.fetchUpstream).not.toHaveBeenCalled();
  });

  it("upstream down: no prices, no events, and the run is partial (C18)", async () => {
    const d = deps([quote("TCS", 3000, "2026-12-22T10:00:00Z")], async () => {
      throw new Error("upstream 500");
    });
    const prices = await loadAlertPrices(["TCS"], OPEN, d);
    expect(prices.size).toBe(0);

    const { store, events } = memoryStore([trigger("t1", "TCS", "price_above", 1)]);
    const log = memoryLog();
    const res = await runAlertEvaluation({
      log, source: "manual",
      evaluate: () => evaluateAlerts({ ...base, store, price: async (s) => prices.get(s) ?? null }),
    });
    expect(events).toEqual([]);
    expect(res.summary.noObservation).toBe(1);
    expect(res.status).toBe("partial");
  });
});

function memoryLog(over: Partial<RunLog> = {}) {
  const rows: Record<string, unknown>[] = [];
  const log: RunLog & { rows: typeof rows } = {
    rows,
    start: async (source, startedAt) => {
      rows.push({ source, startedAt, status: "running" });
      return String(rows.length - 1);
    },
    finish: async (id, result) => {
      Object.assign(rows[Number(id)], result);
    },
    ...over,
  };
  return log;
}

describe("D3 — every run is logged", () => {
  it("logs a completed run with its counts", async () => {
    const { store } = memoryStore([trigger("t1", "TCS", "price_above", 1)]);
    const log = memoryLog();
    await runAlertEvaluation({
      log, source: "vercel_cron",
      evaluate: () => evaluateAlerts({ ...base, store, price: async () => seen(5) }),
    });
    expect(log.rows).toHaveLength(1);
    expect(log.rows[0]).toMatchObject({ source: "vercel_cron", status: "ok", summary: { eventsCreated: 1 } });
  });

  it("logs a run that threw as failed, and still reports the failure", async () => {
    const log = memoryLog();
    await expect(
      runAlertEvaluation({ log, source: "manual", evaluate: async () => { throw new Error("secret detail"); } }),
    ).rejects.toThrow();
    expect(log.rows[0]).toMatchObject({ status: "failed", errorCode: "evaluation_threw" });
    expect(JSON.stringify(log.rows[0])).not.toContain("secret detail");
  });

  it("evaluates nothing when the log row cannot be written", async () => {
    const evaluate = vi.fn();
    const log = memoryLog({ start: async () => { throw new Error("log down"); } });
    await expect(runAlertEvaluation({ log, source: "manual", evaluate })).rejects.toThrow("log down");
    expect(evaluate).not.toHaveBeenCalled();
  });
});

describe("D3 — the evaluator route refuses callers without the secret", () => {
  const call = async (method: "GET" | "POST", auth?: string) => {
    const route = await import("../app/api/alerts/evaluate/route");
    const headers: Record<string, string> = auth ? { authorization: auth } : {};
    return route[method](new NextRequest("https://example.test/api/alerts/evaluate", { method, headers }));
  };

  it("refuses when CRON_SECRET is not configured", async () => {
    vi.stubEnv("CRON_SECRET", "");
    expect((await call("GET", "Bearer ")).status).toBe(500);
  });
  it.each(["GET", "POST"] as const)("%s refuses a missing or wrong secret", async (method) => {
    vi.stubEnv("CRON_SECRET", "right");
    expect((await call(method)).status).toBe(401);
    expect((await call(method, "Bearer wrong")).status).toBe(401);
  });
});

describe("D3 — creating an alert", () => {
  const post = async (body: unknown) => {
    const { POST } = await import("../app/api/alerts/route");
    return POST(new NextRequest("https://example.test/api/alerts", { method: "POST", body: JSON.stringify(body) }));
  };

  it("requires a signed-in user", async () => {
    getSessionUser.mockResolvedValue(null);
    expect((await post({ symbol: "TCS", kind: "price_above", threshold: 1 })).status).toBe(401);
  });

  it.each([
    ["an unknown symbol", { symbol: "NOSUCHSTOCK", kind: "price_above", threshold: 1 }],
    ["a non-stock symbol", { symbol: "BTC", kind: "price_above", threshold: 1 }],
    ["a score alert", { symbol: "TCS", kind: "score_above", threshold: 50 }],
    ["a filing alert", { symbol: "TCS", kind: "filing_new", threshold: 0 }],
    ["a zero price", { symbol: "TCS", kind: "price_above", threshold: 0 }],
  ])("refuses %s and writes nothing", async (_name, body) => {
    getSessionUser.mockResolvedValue({ id: "u1" });
    expect((await post(body)).status).toBe(400);
    expect(insert).not.toHaveBeenCalled();
  });

  it("creates a price alert, owned by the session user, under the canonical symbol", async () => {
    getSessionUser.mockResolvedValue({ id: "u1" });
    expect((await post({ symbol: " tcs ", kind: "price_above", threshold: 3000, user_id: "someone-else" })).status).toBe(201);
    expect(insert).toHaveBeenCalledWith({ user_id: "u1", symbol: "TCS", kind: "price_above", threshold: 3000 });
  });
});

describe("D3 — alerts left in the browser by the old page", () => {
  it("keeps price alerts for moving and separates the kinds the server does not check", () => {
    const raw = JSON.stringify([
      { id: "1", symbol: "TCS", type: "price_above", targetValue: 3000 },
      { id: "2", symbol: "INFY", type: "percent_change_up", targetValue: 5 },
      { id: "3", symbol: "SBIN", type: "price_below", targetValue: "bad" },
    ]);
    const { movable, unsupported } = splitLegacyAlerts(raw);
    expect(movable).toEqual([{ symbol: "TCS", kind: "price_above", threshold: 3000 }]);
    expect(unsupported).toBe(2);
  });
  it.each([null, "", "{", "{}", "[null]"])("survives %j", (raw) => {
    expect(splitLegacyAlerts(raw).movable).toEqual([]);
  });
});

describe("D3 — reachable and scheduled (C21)", () => {
  it("vercel.json schedules the evaluator once per weekday, after the NSE close", () => {
    const cron = vercel.crons.find((c) => c.path === "/api/alerts/evaluate");
    expect(cron).toBeDefined();
    const [minute, hour, dom, month, dow] = (cron?.schedule ?? "").split(" ");
    // A Hobby deploy fails on any expression that runs more than once a day.
    expect(minute).toMatch(/^\d+$/);
    expect(hour).toMatch(/^\d+$/);
    expect([dom, month, dow]).toEqual(["*", "*", "1-5"]);
    // Hobby fires anywhere inside the hour, so the whole hour must be after 15:30 IST (10:00 UTC).
    expect(Number(hour)).toBeGreaterThan(10);
  });

  it("the scheduled evaluator also scores matured verdict outcomes (B-36, ported from #481)", () => {
    const route = readFileSync("app/api/alerts/evaluate/route.ts", "utf8");
    expect(route).toContain("recordDueOutcomes");
    // The outcomes step runs only after a committed evaluation, and its
    // disclosure rides in the success response without failing the run.
    expect(route.indexOf("recordDueOutcomes({ nowMs: now.getTime() })")).toBeGreaterThan(route.indexOf("runAlertEvaluation"));
    expect(route).toContain("...result, outcomes");
    expect(route).toContain("alerts result unaffected");
  });

  it("the page calls the server API and the browser-only engine is gone", () => {
    const page = readFileSync("app/alerts/AlertsClient.tsx", "utf8");
    expect(page).toContain("/api/alerts");
    expect(page).not.toContain("alertEngine");
    expect(() => readFileSync("lib/alerts/alertEngine.ts")).toThrow();
  });

  it("the page names the price's source in the wording the NSE letter prescribes (section 4)", () => {
    const page = readFileSync("app/alerts/AlertsClient.tsx", "utf8");
    expect(page).toContain("sourceDisplayName(event.observed_source)");
    expect(sourceDisplayName("nse")).toBe("Source: NSE");
  });

  it("the navigation links to /alerts", () => {
    expect(readFileSync("lib/shell/nav.ts", "utf8")).toContain('href: "/alerts"');
  });
});
