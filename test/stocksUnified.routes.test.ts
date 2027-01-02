// stocks-unified-v2 — the six /api/v1/stocks route handlers (spec §3):
// input gates BEFORE any upstream work, cache headers per state, and the
// mandatory server-side chat history gate.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/rateLimit", () => ({ checkRateLimit: vi.fn(async () => ({ allowed: true, count: 0 })) }));
vi.mock("@/lib/stocksUnified/server", () => ({
  resolveInstrument: vi.fn(),
  buildScreenerList: vi.fn(),
  buildSnippet: vi.fn(),
  buildDossierBundle: vi.fn(),
  buildBars: vi.fn(),
  buildReplay: vi.fn(),
  historyGate: vi.fn(),
  SU_DOSSIER_CACHE_SUCCESS: "s-maxage=60, stale-while-revalidate=300",
  SU_DOSSIER_CACHE_INCOMPLETE: "no-store",
  SU_SCREENER_MAX_LIMIT: 100,
}));

import { checkRateLimit } from "@/lib/rateLimit";
import * as server from "@/lib/stocksUnified/server";
import { GET as screenerGET } from "@/app/api/v1/stocks/screener/route";
import { GET as snippetGET } from "@/app/api/v1/stocks/[instrumentId]/snippet/route";
import { GET as bundleGET } from "@/app/api/v1/stocks/[instrumentId]/bundle/route";
import { GET as barsGET } from "@/app/api/v1/stocks/[instrumentId]/bars/route";
import { GET as replayGET } from "@/app/api/v1/stocks/[instrumentId]/replay/route";
import { POST as chatPOST } from "@/app/api/v1/stocks/[instrumentId]/chat/route";

const LUPIN = { instrument_id: "NSE:LUPIN:INE326A01037", symbol: "LUPIN", name: "Lupin Limited", exchange: "NSE", isin: "INE326A01037", sector: "Pharma", identity_status: "OFFICIAL", identity_source: "nse:equity_l:2026-10-01", listed_on: "2001-09-10" };
const P = { instrumentId: "NSE:LUPIN:INE326A01037" };
const id = (raw: string) => ({ params: Promise.resolve({ instrumentId: raw }) });

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(checkRateLimit).mockResolvedValue({ allowed: true, count: 0 });
  vi.mocked(server.resolveInstrument).mockReturnValue({ ok: true, instrument: LUPIN });
});

describe("gates fire BEFORE any upstream work", () => {
  it("screener: limit above the cap and an unknown sort are 400 no-store, builder never called", async () => {
    for (const url of ["/api/v1/stocks/screener?limit=500", "/api/v1/stocks/screener?sort=bogus", "/api/v1/stocks/screener?page=0"]) {
      const res = await screenerGET(new NextRequest(`https://x.test${url}`));
      expect(res.status, url).toBe(400);
      expect(res.headers.get("cache-control")).toBe("no-store");
    }
    expect(server.buildScreenerList).not.toHaveBeenCalled();
  });

  it("screener: a rate-limited client gets 429 and no work", async () => {
    vi.mocked(checkRateLimit).mockResolvedValueOnce({ allowed: false, count: 121 });
    const res = await screenerGET(new NextRequest("https://x.test/api/v1/stocks/screener"));
    expect(res.status).toBe(429);
    expect(server.buildScreenerList).not.toHaveBeenCalled();
    expect(checkRateLimit).toHaveBeenCalledWith("stocks-screener:ip:unknown", 120, 60);
  });

  it("screener: a throwing builder is a generic 503, no internals leaked", async () => {
    vi.mocked(server.buildScreenerList).mockRejectedValueOnce(new Error("supabase password hunter2"));
    const res = await screenerGET(new NextRequest("https://x.test/api/v1/stocks/screener"));
    expect(res.status).toBe(503);
    expect(await res.text()).not.toMatch(/hunter2/);
  });

  it("a bare ticker is 400 and an unknown id 404 — on every per-instrument route, builder never called", async () => {
    vi.mocked(server.resolveInstrument).mockImplementation((raw: unknown) =>
      raw === "LUPIN" ? { ok: false, status: 400, error: "Canonical instrument_id required (EXCHANGE:SYMBOL:ISIN)" } : { ok: false, status: 404, error: "Unknown instrument" });
    for (const [call, raw] of [
      [snippetGET, "LUPIN"], [bundleGET, "LUPIN"], [barsGET, "LUPIN"], [replayGET, "LUPIN"],
      [snippetGET, "NSE:LUPIN:INE326A01099"], [bundleGET, "NSE:LUPIN:INE326A01099"],
    ] as const) {
      const req = new NextRequest(`https://x.test/api/v1/stocks/${encodeURIComponent(raw)}/x?tf=1Y`);
      const res = await call(req as never, id(raw));
      expect(res.status, `${raw}`).toBe(raw === "LUPIN" ? 400 : 404);
      expect(res.headers.get("cache-control")).toBe("no-store");
    }
    expect(server.buildSnippet).not.toHaveBeenCalled();
    expect(server.buildDossierBundle).not.toHaveBeenCalled();
    expect(server.buildBars).not.toHaveBeenCalled();
    expect(server.buildReplay).not.toHaveBeenCalled();
  });

  it("bars: a timeframe outside 1M/3M/1Y/5Y is 400", async () => {
    const res = await barsGET(new NextRequest("https://x.test/api/v1/stocks/x/bars?tf=1D"), id(P.instrumentId));
    expect(res.status).toBe(400);
    expect(server.buildBars).not.toHaveBeenCalled();
  });

  it("replay: only interval=10m&date=latest is served", async () => {
    for (const q of ["interval=5m", "date=2026-12-31", "interval=1H"]) {
      const res = await replayGET(new NextRequest(`https://x.test/api/v1/stocks/x/replay?${q}`), id(P.instrumentId));
      expect(res.status, q).toBe(400);
    }
    expect(server.buildReplay).not.toHaveBeenCalled();
  });
});

describe("success and state headers (§5.6)", () => {
  it("screener 200 carries the short public horizon", async () => {
    vi.mocked(server.buildScreenerList).mockResolvedValueOnce({ total: 0, page: 1, limit: 50, sectors: [], rows: [], filtered_medians: { rows: 0, price: null, pe: null, roe: null, pos52: null, observed: { price: 0, pe: 0, roe: 0, pos52: 0 } }, generated_at: "" });
    const res = await screenerGET(new NextRequest("https://x.test/api/v1/stocks/screener?sector=Pharma&q=lup&sort=pe&order=asc&page=2&limit=25"));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("public, max-age=0, s-maxage=60, stale-while-revalidate=300");
    expect(server.buildScreenerList).toHaveBeenCalledWith({ sector: "Pharma", q: "lup", sort: "pe", order: "asc", page: 2, limit: 25, maxPe: null, minRoe: null, max52: null });
  });

  it("screener accepts the v9 sliders and `dir`, and refuses a non-positive bound before any work", async () => {
    await screenerGET(new NextRequest("https://x.test/api/v1/stocks/screener?dir=asc&maxPe=25&minRoe=15&max52=80"));
    expect(server.buildScreenerList).toHaveBeenCalledWith(expect.objectContaining({ order: "asc", maxPe: 25, minRoe: 15, max52: 80 }));
    vi.mocked(server.buildScreenerList).mockClear();
    const bad = await screenerGET(new NextRequest("https://x.test/api/v1/stocks/screener?maxPe=0"));
    expect(bad.status).toBe(400);
    expect(server.buildScreenerList).not.toHaveBeenCalled();
  });

  it("snippet 200 is cacheable and resolves the canonical instrument", async () => {
    vi.mocked(server.buildSnippet).mockResolvedValueOnce({} as never);
    const res = await snippetGET(new NextRequest("https://x.test/api/v1/stocks/x/snippet"), id(P.instrumentId));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("public, max-age=0, s-maxage=60, stale-while-revalidate=300");
    expect(server.buildSnippet).toHaveBeenCalledWith(LUPIN);
  });

  it("bundle: complete → s-maxage=60; incomplete → no-store so a retry can succeed", async () => {
    vi.mocked(server.buildDossierBundle).mockResolvedValueOnce({ bundle: { ok: 1 } as never, complete: true });
    const a = await bundleGET(new NextRequest("https://x.test/api/v1/stocks/x/bundle"), id(P.instrumentId));
    expect(a.status).toBe(200);
    expect(a.headers.get("cache-control")).toBe("s-maxage=60, stale-while-revalidate=300");
    vi.mocked(server.buildDossierBundle).mockResolvedValueOnce({ bundle: { ok: 1 } as never, complete: false });
    const b = await bundleGET(new NextRequest("https://x.test/api/v1/stocks/x/bundle"), id(P.instrumentId));
    expect(b.status).toBe(200);
    expect(b.headers.get("cache-control")).toBe("no-store");
  });

  it("bars: unavailable is never cached; 5Y gets the long horizon, 1Y the short one", async () => {
    vi.mocked(server.buildBars).mockResolvedValueOnce({ status: "UNAVAILABLE", bars: [] } as never);
    const u = await barsGET(new NextRequest("https://x.test/api/v1/stocks/x/bars?tf=1Y"), id(P.instrumentId));
    expect(u.headers.get("cache-control")).toBe("no-store");
    vi.mocked(server.buildBars).mockResolvedValueOnce({ status: "DELAYED", bars: [] } as never);
    const five = await barsGET(new NextRequest("https://x.test/api/v1/stocks/x/bars?tf=5Y"), id(P.instrumentId));
    expect(five.headers.get("cache-control")).toBe("public, max-age=0, s-maxage=3600, stale-while-revalidate=86400");
    vi.mocked(server.buildBars).mockResolvedValueOnce({ status: "DELAYED", bars: [] } as never);
    const one = await barsGET(new NextRequest("https://x.test/api/v1/stocks/x/bars?tf=1Y"), id(P.instrumentId));
    expect(one.headers.get("cache-control")).toBe("public, max-age=0, s-maxage=60, stale-while-revalidate=300");
  });

  it("replay: unavailable is no-store, delayed is 60 s", async () => {
    vi.mocked(server.buildReplay).mockResolvedValueOnce({ source: "unavailable", rows: [] } as never);
    const u = await replayGET(new NextRequest("https://x.test/api/v1/stocks/x/replay?interval=10m&date=latest"), id(P.instrumentId));
    expect(u.headers.get("cache-control")).toBe("no-store");
    vi.mocked(server.buildReplay).mockResolvedValueOnce({ source: "delayed", rows: [] } as never);
    const d = await replayGET(new NextRequest("https://x.test/api/v1/stocks/x/replay"), id(P.instrumentId));
    expect(d.headers.get("cache-control")).toBe("public, max-age=0, s-maxage=60, stale-while-revalidate=60");
  });
});

describe("§3F chat — the history gate is server-side and mandatory", () => {
  const body = (b: unknown) => ({ method: "POST", body: JSON.stringify(b), headers: { "content-type": "application/json" } });

  it("422 INSUFFICIENT_HISTORY and NO generation when no timeframe carries verified history", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    vi.mocked(server.historyGate).mockResolvedValueOnce({ allowed: false, status: 422, body: { error: "INSUFFICIENT_HISTORY", message: "Chat is disabled until verified market history is available." } });
    const res = await chatPOST(new NextRequest("https://x.test/api/v1/stocks/x/chat", body({ personaId: "jhunjhunwala", message: "What should I look at?" })), id(P.instrumentId));
    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({ error: "INSUFFICIENT_HISTORY", message: "Chat is disabled until verified market history is available." });
    expect(fetchSpy).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it("an invalid body is 400 before the gate runs", async () => {
    const res = await chatPOST(new NextRequest("https://x.test/api/v1/stocks/x/chat", body({ personaId: "", message: "" })), id(P.instrumentId));
    expect(res.status).toBe(400);
    expect(server.historyGate).not.toHaveBeenCalled();
    const notJson = await chatPOST(new NextRequest("https://x.test/api/v1/stocks/x/chat", { method: "POST", body: "{nope" }), id(P.instrumentId));
    expect(notJson.status).toBe(400);
  });

  it("an allowed request is forwarded to /api/chat with the symbol bound from the PATH, never from the body", async () => {
    const fetchSpy = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(async () => new Response(JSON.stringify({ ok: true, text: "grounded" }), { status: 200, headers: { "content-type": "application/json" } }));
    vi.stubGlobal("fetch", fetchSpy);
    vi.mocked(server.historyGate).mockResolvedValueOnce({ allowed: true });
    const res = await chatPOST(
      new NextRequest("https://x.test/api/v1/stocks/x/chat", { ...body({ personaId: "damani", message: "Thesis?", history: [{ role: "user", content: "hi" }] }), headers: { "content-type": "application/json", "x-forwarded-for": "203.0.113.9" } }),
      id(P.instrumentId),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, text: "grounded" });
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url, init] = fetchSpy.mock.calls[0];
    expect(String(url)).toBe("https://x.test/api/chat");
    const sent = init as RequestInit;
    expect(JSON.parse(String(sent.body))).toEqual({ personaId: "damani", message: "Thesis?", history: [{ role: "user", content: "hi" }], symbol: "LUPIN" });
    expect((sent.headers as Record<string, string>)["x-forwarded-for"]).toBe("203.0.113.9");
    vi.unstubAllGlobals();
  });

  it("an upstream refusal passes its status through unchanged", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: "Unknown persona" }), { status: 400 })));
    vi.mocked(server.historyGate).mockResolvedValueOnce({ allowed: true });
    const res = await chatPOST(new NextRequest("https://x.test/api/v1/stocks/x/chat", body({ personaId: "nobody", message: "hi" })), id(P.instrumentId));
    expect(res.status).toBe(400);
    vi.unstubAllGlobals();
  });
});
