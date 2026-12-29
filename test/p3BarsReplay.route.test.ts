/**
 * P3-BARS-REPLAY — the /api/v1/bars contract, every ugly path first (C18:
 * every data surface is tested with its upstream down).
 *
 *   { symbol, tf, source: "live"|"delayed"|"unavailable", sourceLabel,
 *     bars: [{ ts, label, o, h, l, c, v, event? }] }
 *
 * Yahoo is unreachable from this sandbox, so the transport is exercised
 * through a mocked `fetch` — the bars themselves are hand-typed tuples.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { readFileSync } from "node:fs";

vi.mock("@/lib/rateLimit", () => ({ checkRateLimit: vi.fn(async () => ({ allowed: true, count: 0 })) }));

import { GET } from "@/app/api/v1/bars/route";
import { checkRateLimit } from "@/lib/rateLimit";
import { resetBarsCacheForTests, barsCacheSize } from "@/lib/bars/yahooBars";

/** Tue 2026-12-29 11:00 IST = 05:30Z — an open NSE session (09:15 IST = 03:45Z). */
const NOW = Date.UTC(2026, 11, 29, 5, 30);
const S0915 = Date.UTC(2026, 11, 29, 3, 45);
const M = 60_000;
const sec = (ms: number) => Math.floor(ms / 1000);
type Tuple = [number, number, number, number, number, number];
/** equity fixture bar k: 5m from 09:15 IST, o=99+k h=101+k l=98+k c=100+k v=10k */
const eq = (k: number): Tuple => [S0915 + (k - 1) * 5 * M, 99 + k, 101 + k, 98 + k, 100 + k, 10 * k];
const EQUITY: Tuple[] = Array.from({ length: 22 }, (_, i) => eq(i + 1)); // 09:15 … 11:00 (the last is in progress)
const z = (d: number, h: number, m: number) => Date.UTC(2026, 11, d, h, m);
/** 24/7 fixture (crypto / fx share the clock): 22:20Z (window edge), 22:30–22:45Z, 05:20–05:25Z */
const BTC: Tuple[] = [
  [z(28, 22, 20), 88900, 88950, 88800, 88900, 99],
  [z(28, 22, 30), 89000, 89100, 88900, 89050, 7], [z(28, 22, 35), 89050, 89080, 88950, 89060, 9],
  [z(28, 22, 40), 89060, 89070, 88940, 89050, 5], [z(28, 22, 45), 89050, 89090, 89010, 89080, 15],
  [z(29, 5, 20), 90000, 90100, 89900, 90050, 11], [z(29, 5, 25), 90050, 90120, 90040, 90100, 13],
];
const EURUSD: Tuple[] = [
  [z(28, 22, 20), 1.09, 1.095, 1.088, 1.09, 99],
  [z(28, 22, 30), 1.1, 1.101, 1.099, 1.1005, 7], [z(28, 22, 35), 1.1005, 1.1008, 1.0995, 1.1006, 9],
  [z(28, 22, 40), 1.1006, 1.1007, 1.0994, 1.1005, 5], [z(28, 22, 45), 1.1005, 1.1009, 1.1001, 1.1008, 15],
  [z(29, 5, 20), 1.12, 1.121, 1.119, 1.1205, 11], [z(29, 5, 25), 1.1205, 1.1212, 1.1204, 1.121, 13],
];

/** A Yahoo v8 chart payload for the tuples (the shape lib/validation/schemas.ts parses). */
function chart(tuples: Tuple[]) {
  return {
    chart: {
      result: [{
        meta: { regularMarketPrice: tuples[tuples.length - 1]?.[4], currency: "INR", regularMarketTime: sec(NOW) },
        timestamp: tuples.map((t) => sec(t[0])),
        indicators: { quote: [{ open: tuples.map((t) => t[1]), high: tuples.map((t) => t[2]), low: tuples.map((t) => t[3]), close: tuples.map((t) => t[4]), volume: tuples.map((t) => t[5]) }] },
      }],
      error: null,
    },
  };
}

const req = (url: string) => ({ url, nextUrl: new URL(url), headers: { get: () => null } }) as never;
const call = (q: string) => GET(req(`https://t.test/api/v1/bars?${q}`));
const MARKER = "secret-upstream-host-9f3a.internal.example";
let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  resetBarsCacheForTests();
  vi.mocked(checkRateLimit).mockResolvedValue({ allowed: true, count: 0 });
  fetchMock = vi.fn(async () => ({ ok: true, status: 200, json: async () => chart(EQUITY) }));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  resetBarsCacheForTests();
});

const ascending = (bars: Array<{ ts: number }>) => bars.every((b, i) => i === 0 || b.ts > bars[i - 1]!.ts);

describe("P3 — the JSON contract for the brief's three instruments (mocked transport)", () => {
  it("3MINDIA (stocks): closed ascending 10m bars from the 5m base, delayed, labelled honestly", async () => {
    const res = await call("asset=stocks&symbol=3MINDIA&tf=10m");
    expect(res.status).toBe(200);
    const body = await res.json();
    console.log("[P3-JSON] 3MINDIA 10m:", JSON.stringify(body));
    expect(body.symbol).toBe("3MINDIA");
    expect(body.tf).toBe("10m");
    expect(body.source).toBe("delayed");
    expect(body.sourceLabel).toBe("Yahoo Finance · delayed · 5m bars rolled to 10m");
    expect(body.bars).toHaveLength(10);
    expect(ascending(body.bars)).toBe(true);
    expect(body.bars.every((b: { ts: number }) => (b.ts - S0915) % (10 * M) === 0 && b.ts + 10 * M <= NOW)).toBe(true);
    expect(body.bars[0]).toEqual({ ts: S0915, label: "09:15", o: 100, h: 103, l: 99, c: 102, v: 30 });
    expect(body.bars[9]).toEqual({ ts: S0915 + 90 * M, label: "10:45", o: 118, h: 121, l: 117, c: 120, v: 390 });
    expect(body.bars.some((b: { label: string }) => b.label === "10:55" || b.label === "11:00")).toBe(false);
    expect(res.headers.get("cache-control")).toContain("s-maxage=60");
    const url = String(fetchMock.mock.calls[0]![0]);
    expect(url).toContain("3MINDIA.NS");
    expect(url).toContain("interval=5m");
    expect(url).toContain(`period1=${sec(S0915)}`);        // 09:15 IST — full session depth
    expect(url).toContain(`period2=${sec(S0915 + 375 * M)}`); // 15:30 IST
  });

  it("BTC (crypto): a rolling 6h+ window, UTC-anchored, the window-edge bucket dropped", async () => {
    fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => chart(BTC) });
    const res = await call("asset=crypto&symbol=BTC&tf=10m");
    const body = await res.json();
    console.log("[P3-JSON] BTC 10m:", JSON.stringify(body));
    expect(body.source).toBe("delayed");
    expect(body.bars).toEqual([
      { ts: z(28, 22, 30), label: "04:00", o: 89000, h: 89100, l: 88900, c: 89060, v: 16 },
      { ts: z(28, 22, 40), label: "04:10", o: 89060, h: 89090, l: 88940, c: 89080, v: 20 },
      { ts: z(29, 5, 20), label: "10:50", o: 90000, h: 90120, l: 89900, c: 90100, v: 24 },
    ]);
    const url = String(fetchMock.mock.calls[0]![0]);
    expect(url).toContain("BTC-USD"); // never BTC.NS — a different instrument (C34)
    expect(url).toContain(`period1=${sec(z(28, 22, 30))}`);
    expect(url).toContain(`period2=${sec(NOW)}`);
  });

  it("EUR/USD (forex): both accepted spellings map to the Yahoo FX pair", async () => {
    fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => chart(EURUSD) });
    const res = await call("asset=forex&symbol=EUR%2FUSD&tf=10m");
    const body = await res.json();
    console.log("[P3-JSON] EUR/USD 10m:", JSON.stringify(body));
    expect(body.symbol).toBe("EUR/USD");
    expect(body.source).toBe("delayed");
    expect(body.bars.map((b: { label: string }) => b.label)).toEqual(["04:00", "04:10", "10:50"]);
    expect(body.bars[2]).toMatchObject({ o: 1.12, h: 1.1212, l: 1.119, c: 1.121, v: 24 });
    expect(String(fetchMock.mock.calls[0]![0])).toContain("EURUSD%3DX");
    const compact = await call("asset=forex&symbol=EURUSD&tf=10m");
    expect((await compact.json()).symbol).toBe("EUR/USD");
  });

  it("15m / 30m / 1H / 4H roll the SAME base strictly closed: 7 / 3 / 1 / 0 bars at 11:00 IST", async () => {
    const counts: Record<string, number> = {};
    for (const tf of ["15m", "30m", "1H", "4H"]) {
      const body = await (await call(`asset=stocks&symbol=3MINDIA&tf=${tf}`)).json();
      counts[tf] = body.bars.length;
      expect(body.source, tf).toBe("delayed");
      expect(ascending(body.bars), tf).toBe(true);
      expect(body.sourceLabel, tf).toBe(`Yahoo Finance · delayed · 5m bars rolled to ${tf}`);
      for (const b of body.bars) expect(b.ts + ({ "15m": 15, "30m": 30, "1H": 60, "4H": 240 } as Record<string, number>)[tf]! * M <= NOW + 0, `${tf} ${b.label}`).toBe(true);
    }
    expect(counts).toEqual({ "15m": 7, "30m": 3, "1H": 1, "4H": 0 });
    const oneH = await (await call("asset=stocks&symbol=3MINDIA&tf=1H")).json();
    expect(oneH.bars[0]).toEqual({ ts: S0915, label: "09:15", o: 100, h: 113, l: 99, c: 112, v: 780 });
  });

  it("from/to bound the already-closed bars (exclusive on the bar start); nothing future leaks", async () => {
    const body = await (await call("asset=stocks&symbol=3MINDIA&tf=10m&from=2026-12-29T04:15:00Z&to=2026-12-29T05:00:00Z")).json();
    expect(body.bars.map((b: { label: string }) => b.label)).toEqual(["09:45", "09:55", "10:05", "10:15", "10:25"]);
    expect(barsCacheSize()).toBe(0); // explicit windows bypass the default-window cache (never a stale slice)
  });

  it("Yahoo is DELAYED — never live — and no bar carries an invented event", async () => {
    const body = await (await call("asset=stocks&symbol=3MINDIA&tf=10m")).json();
    expect(body.source).not.toBe("live");
    expect(body.bars.every((b: Record<string, unknown>) => !("event" in b))).toBe(true);
  });
});

describe("P3 — ugly paths: invalid params → 4xx generic, no upstream call", () => {
  const bad = [
    "symbol=RELIANCE",                                  // missing asset
    "asset=stocks",                                     // missing symbol
    "asset=stocks&symbol=RELIANCE&tf=7m",                // tf not in the closed set
    "asset=stocks&symbol=RELIANCE&tf=10m&from=yesterday", // unparsable ISO
    "asset=stocks&symbol=RELIANCE&tf=10m&from=2026-12-29T05:00:00Z&to=2026-12-29T04:00:00Z", // from after to
    "asset=stocks&symbol=NOT_A_TICKER&tf=10m",          // not in the registry
    "asset=stocks&symbol=%3Cscript%3E&tf=10m",          // injection vector
    `asset=stocks&symbol=${"A".repeat(21)}&tf=10m`,     // over the 20-char cap
    "asset=crypto&symbol=RELIANCE&tf=10m",              // symbol not in the asset's class (C34)
    "asset=stocks&symbol=BTC&tf=10m",
    "asset=forex&symbol=GOLD&tf=10m",
    "asset=bonds&symbol=US10Y&tf=10m&to=2026-13-40T99:99:99Z",
  ];
  for (const q of bad) {
    it(q, async () => {
      const res = await call(q);
      expect(res.status).toBe(400);
      const text = JSON.stringify(await res.json());
      expect(text).toBe('{"error":"Invalid parameters"}');
      expect(text).not.toContain("<script>");
      expect(text).not.toContain("NOT_A_TICKER");
      expect(fetchMock).not.toHaveBeenCalled();
    });
  }

  it("rate limited → 429 generic, limiter keyed per IP at 60/min, no upstream call", async () => {
    vi.mocked(checkRateLimit).mockResolvedValueOnce({ allowed: false, count: 61 });
    const res = await call("asset=stocks&symbol=3MINDIA&tf=10m");
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ error: "Too many requests" });
    expect(checkRateLimit).toHaveBeenCalledWith("bars:ip:unknown", 60, 60);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("P3 — ugly paths: upstream failure → source unavailable, no numbers, no caching (C18)", () => {
  const expectUnavailable = (res: Response, body: { source: string; bars: unknown[]; sourceLabel: string }) => {
    expect(res.status).toBe(200);
    expect(body.source).toBe("unavailable");
    expect(body.bars).toEqual([]);
    expect(JSON.stringify(body)).not.toContain(MARKER);
    expect(JSON.stringify(body)).not.toContain("ECONNREFUSED");
    expect(body.sourceLabel.length).toBeGreaterThan(8);
    expect(res.headers.get("cache-control")).toBe("no-store");
  };

  it("fetch throws (network)", async () => {
    fetchMock.mockRejectedValue(new Error(`ECONNREFUSED by ${MARKER}`));
    const res = await call("asset=stocks&symbol=RELIANCE&tf=10m");
    expectUnavailable(res, await res.json());
    expect(barsCacheSize()).toBe(0);
  });

  it("Yahoo answers HTTP 429 (this sandbox's reality) and HTTP 500", async () => {
    for (const status of [429, 500]) {
      fetchMock.mockResolvedValueOnce({ ok: false, status, json: async () => ({ chart: { error: { description: MARKER } } }) });
      const res = await call("asset=stocks&symbol=RELIANCE&tf=10m");
      expectUnavailable(res, await res.json());
    }
    expect(barsCacheSize()).toBe(0);
  });

  it("schema-parse failure (zod): string timestamps, string closes, missing meta", async () => {
    const shapes = [
      { chart: { result: [{ meta: { regularMarketPrice: 1 }, timestamp: ["x"], indicators: { quote: [{ close: [1] }] } }] } },
      { chart: { result: [{ meta: { regularMarketPrice: 1 }, timestamp: [sec(S0915)], indicators: { quote: [{ open: ["1"], high: ["2"], low: ["0"], close: ["1.5"], volume: ["10"] }] } }] } },
      { chart: { result: [{ timestamp: [sec(S0915)], indicators: { quote: [{ open: [1], high: [2], low: [0], close: [1.5], volume: [10] }] } }] } },
      { foo: "bar" },
    ];
    for (const shape of shapes) {
      fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => shape });
      const res = await call("asset=stocks&symbol=RELIANCE&tf=10m");
      expectUnavailable(res, await res.json());
    }
    expect(barsCacheSize()).toBe(0);
  });

  it("garbage JSON (HTML error page) and an upstream error object", async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => { throw new SyntaxError(`Unexpected token < (${MARKER})`); } });
    const res = await call("asset=stocks&symbol=RELIANCE&tf=10m");
    expectUnavailable(res, await res.json());
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ chart: { result: null, error: { code: "Not Found", description: MARKER } } }) });
    const res2 = await call("asset=crypto&symbol=ETH&tf=10m");
    expectUnavailable(res2, await res2.json());
  });

  it("empty payload → unavailable, never a delayed empty series; one bad member fails the WHOLE payload closed", async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => chart([]) });
    const res = await call("asset=stocks&symbol=RELIANCE&tf=10m");
    expectUnavailable(res, await res.json());
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => chart([eq(1), [eq(2)[0], 100, NaN, 100, 100, 10] as Tuple]) });
    const poisoned = await call("asset=stocks&symbol=RELIANCE&tf=10m");
    expectUnavailable(poisoned, await poisoned.json()); // never a partial bar, never a partial series
  });
});

describe("P3 — bonds: no mapped intraday instrument → unavailable, never the issuer's equity", () => {
  it("IN10YS (an India 10Y) and RELIANCE_CORP answer unavailable with empty bars and NO upstream call", async () => {
    for (const symbol of ["IN10YS", "RELIANCE_CORP", "US10Y"]) {
      const res = await call(`asset=bonds&symbol=${symbol}&tf=10m`);
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body).toMatchObject({ symbol, tf: "10m", source: "unavailable", bars: [] });
      expect(body.sourceLabel).toMatch(/no mapped intraday instrument/i);
      expect(res.headers.get("cache-control")).toBe("no-store");
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("P3 — the ~60 s in-process cache per (asset, symbol)", () => {
  it("two requests in the same minute → ONE upstream call, identical bodies", async () => {
    const a = await (await call("asset=stocks&symbol=3MINDIA&tf=10m")).json();
    const b = await (await call("asset=stocks&symbol=3MINDIA&tf=10m")).json();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(b).toEqual(a);
    expect(barsCacheSize()).toBe(1);
    // a different symbol in the same minute is its own key
    await call("asset=stocks&symbol=RELIANCE&tf=10m");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("a failure is NEVER cached: the next request retries upstream and can succeed", async () => {
    fetchMock.mockRejectedValueOnce(new Error("ECONNREFUSED"));
    const first = await (await call("asset=stocks&symbol=RELIANCE&tf=10m")).json();
    expect(first.source).toBe("unavailable");
    expect(barsCacheSize()).toBe(0);
    const second = await (await call("asset=stocks&symbol=RELIANCE&tf=10m")).json();
    expect(second.source).toBe("delayed");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe("P3 — the panel lives in the Storybook shell (both modes) and hands off to the dock", () => {
  const read = (p: string) => readFileSync(p, "utf8");
  it("Story Mode and Pro Mode mount the panel; the 10m pill jumps to it", () => {
    const story = read("components/storybook/StoryMode.tsx");
    const pro = read("components/storybook/ProMode.tsx");
    expect(story.length).toBeGreaterThan(500); // positive control: the files were read
    for (const f of [story, pro]) expect(f).toContain("<BarReplayPanel asset={asset} symbol={symbol} name={name} />");
    expect(story).toMatch(/data-tf="10m" data-replay-jump="true"/);
    expect(story).toContain("querySelector('.p3-replay')");
  });

  it("the panel dispatches rishi:ask with its VERBATIM context and the shell routes it to the dock", () => {
    const panel = read("components/replay/BarReplayPanel.tsx");
    const shell = read("components/storybook/StorybookShell.tsx");
    expect(panel).toContain("export const RISHI_ASK_EVENT = 'rishi:ask'");
    expect(panel).toContain("window.dispatchEvent(new CustomEvent(RISHI_ASK_EVENT, { detail: { context: askContext } }))");
    expect(panel).toMatch(/data-ask-context=\{askContext \?\? undefined\}/);
    expect(shell).toContain("window.addEventListener(RISHI_ASK_EVENT, onAsk)");
    expect(shell).toContain("if (typeof context === 'string' && context) askRishiWithContext(context);");
  });

  it("the five detail pages carry the replay namespace to the shell", () => {
    for (const f of ["app/stock/[symbol]/page.tsx", "app/crypto/[symbol]/page.tsx", "app/forex/[pair]/page.tsx", "app/commodities/[symbol]/page.tsx", "app/bonds/[symbol]/page.tsx"]) {
      const src = read(f);
      expect(src.length, f).toBeGreaterThan(500);
      expect(src, f).toMatch(/storybook, replay \} from/);
      expect(src, f).toMatch(/ns=\{\{[^}]*replay \}\}/);
    }
  });
});

describe("P3 — one mapping, two routes (the symbol→Yahoo mapping is shared, never duplicated)", () => {
  const read = (p: string) => readFileSync(p, "utf8");
  it("the history route imports lib/registry/yahooTicker and no longer carries a private copy", () => {
    const history = read("app/api/history/route.ts");
    expect(history.length).toBeGreaterThan(500); // positive control: the file was read
    expect(history).toContain('from "@/lib/registry/yahooTicker"');
    expect(history).not.toMatch(/function yahooTickerFromSymbol/);
    expect(history).not.toMatch(/const BOND_SYMBOLS/);
    const shared = read("lib/registry/yahooTicker.ts");
    expect(shared).toContain("export function yahooTickerFromSymbol");
    expect(shared).toContain("export function yahooIntradayTicker");
  });

  it("the bars route goes through the single symbol gate and the persistent limiter", () => {
    const route = read("app/api/v1/bars/route.ts");
    expect(route.length).toBeGreaterThan(500);
    expect(route).toContain("validateInput");
    expect(route).toContain("checkRateLimit");
    expect(route).toContain("yahooIntradayTicker");
    expect(route).not.toMatch(/"live"/); // the route never produces a live source
  });
});
