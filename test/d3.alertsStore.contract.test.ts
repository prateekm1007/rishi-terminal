/**
 * D3 (Founder Order 2026-12-23) — the REAL alerts store against PostgREST
 * wire semantics.
 *
 * test/x3-08.alerts.test.ts proves the evaluator with an in-memory fake
 * whose insertEventIfAbsent returns false on a duplicate. The shipped store
 * did not: it sent a plain INSERT, so the second run of any still-true
 * condition got 409/23505, threw, and aborted the run for every remaining
 * trigger. This suite drives the shipped store over a fake transport that
 * answers the way PostgREST does, so the fake cannot be kinder than the
 * database again.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { alertsStore } from "@/lib/alerts/store";
import { evaluateAlerts } from "@/lib/alerts/evaluate";

const NOW = new Date("2026-12-23T05:00:00.000Z"); // Wed 10:30 IST

interface FakeTrigger {
  id: string;
  user_id: string;
  symbol: string;
  kind: string;
  threshold: number;
}

/** PostgREST for the four alert tables: UNIQUE (trigger_id, event_key),
 *  Prefer: resolution=ignore-duplicates, and the 1000-row response cap. */
function fakePostgrest(triggers: FakeTrigger[]) {
  const events = new Map<string, Record<string, unknown>>();
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

  const handler = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = new URL(String(input instanceof Request ? input.url : input));
    const method = init?.method ?? "GET";
    const headers = new Headers(init?.headers);
    const table = url.pathname.split("/").pop();

    if (table === "alerts_triggers" && method === "GET") {
      const offset = Number(url.searchParams.get("offset") ?? 0);
      const limit = Math.min(1000, Number(url.searchParams.get("limit") ?? 1000));
      return json(triggers.slice(offset, offset + limit));
    }
    if (table === "alerts_events" && method === "POST") {
      const body = JSON.parse(String(init?.body));
      const row = Array.isArray(body) ? body[0] : body;
      const key = `${row.trigger_id}|${row.event_key}`;
      if (events.has(key)) {
        if ((headers.get("prefer") ?? "").includes("resolution=ignore-duplicates")) return json([], 201);
        return json({ code: "23505", message: "duplicate key value violates unique constraint" }, 409);
      }
      events.set(key, row);
      const wantsObject = (headers.get("accept") ?? "").includes("pgrst.object");
      return json(wantsObject ? { id: key } : [{ id: key }], 201);
    }
    if (table === "alerts_events" && method === "PATCH") {
      const key = `${url.searchParams.get("trigger_id")?.slice(3)}|${url.searchParams.get("event_key")?.slice(3)}`;
      events.set(key, { ...events.get(key), ...JSON.parse(String(init?.body)) });
      return new Response(null, { status: 204 });
    }
    if (table === "alerts_preferences") return json([]);
    if (table === "alerts_consume_rate_limit") return json(true);
    return json({ message: `unexpected ${method} ${url.pathname}` }, 500);
  };
  return { events, handler };
}

function run() {
  return evaluateAlerts({
    store: alertsStore(),
    price: async () => ({ value: 2600, observedAt: NOW.toISOString(), source: "nse" }),
    score: async () => ({ value: null, dataQuality: "seed" as const }),
    now: NOW,
    rateCapPerHour: 10,
    appOrigin: "https://example.test",
    provider: null,
  });
}

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://db.example.test");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "service-role-test-key");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("D3 — the shipped store against PostgREST semantics", () => {
  it("a second run with the condition still true does not throw and does not re-fire", async () => {
    const db = fakePostgrest([
      { id: "t1", user_id: "u1", symbol: "RELIANCE", kind: "price_above", threshold: 2500 },
    ]);
    vi.stubGlobal("fetch", db.handler);

    const first = await run();
    const second = await run();

    expect(first.eventsCreated).toBe(1);
    expect(second.eventsCreated).toBe(0);
    expect(db.events.size).toBe(1);
  });

  it("a trigger that already fired today never blocks the triggers after it", async () => {
    const triggers: FakeTrigger[] = [
      { id: "t1", user_id: "u1", symbol: "RELIANCE", kind: "price_above", threshold: 2500 },
    ];
    const db = fakePostgrest(triggers);
    vi.stubGlobal("fetch", db.handler);
    await run();

    triggers.push({ id: "t2", user_id: "u2", symbol: "TCS", kind: "price_above", threshold: 2000 });
    const second = await run();

    expect(second.eventsCreated).toBe(1);
    expect([...db.events.keys()].some((k) => k.startsWith("t2|"))).toBe(true);
  });

  it("reads past PostgREST's 1000-row cap: trigger 1001 is evaluated too", async () => {
    const db = fakePostgrest(
      Array.from({ length: 1001 }, (_, i) => ({
        id: `t${i}`, user_id: `u${i}`, symbol: "RELIANCE", kind: "price_above", threshold: 2500,
      })),
    );
    vi.stubGlobal("fetch", db.handler);

    const res = await run();

    expect(res.triggersConsidered).toBe(1001);
    expect(db.events.size).toBe(1001);
  });

  it("a failed opt-out read is an error, never 'not opted out'", async () => {
    vi.stubGlobal("fetch", async () =>
      new Response(JSON.stringify({ code: "XX000", message: "db down" }), {
        status: 400, headers: { "content-type": "application/json" },
      }),
    );
    await expect(alertsStore().isOptedOut("u1")).rejects.toThrow("db down");
  });
});
