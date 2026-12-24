import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/rateLimit", () => ({
  checkRateLimit: vi.fn(async () => ({ allowed: true, count: 0 })),
}));

const REAL_FETCH = globalThis.fetch;
const MARKER = "secret-upstream-host-history-test.internal.example";

function req(url: string): never {
  return { url, headers: { get: () => null } } as never;
}

beforeEach(() => {
  globalThis.fetch = vi.fn(async () => {
    throw new Error(`connection refused by ${MARKER}`);
  }) as unknown as typeof fetch;
});

afterEach(() => {
  globalThis.fetch = REAL_FETCH;
  vi.clearAllMocks();
});

describe("history upstream availability", () => {
  it("returns a non-cacheable 503 without leaking upstream diagnostics", async () => {
    const { GET } = await import("@/app/api/history/route");
    const res = await GET(req("https://t.test/api/history?symbol=RELIANCE&tf=1d"));

    expect(res.status).toBe(503);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    const body = await res.json();
    expect(body.points).toEqual([]);
    expect(body.warning).toBe("upstream unavailable — no data returned");
    expect(JSON.stringify(body)).not.toContain(MARKER);
  });

  it("keeps a valid upstream series on the normal cached success path", async () => {
    globalThis.fetch = vi.fn(async () => new Response(JSON.stringify({
      chart: {
        result: [{
          timestamp: [1_700_000_000],
          indicators: { quote: [{ close: [123.45] }] },
        }],
      },
    }), { status: 200, headers: { "Content-Type": "application/json" } })) as unknown as typeof fetch;

    const { GET } = await import("@/app/api/history/route");
    const res = await GET(req("https://t.test/api/history?symbol=RELIANCE&tf=1d"));

    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toContain("s-maxage=300");
    expect(await res.json()).toMatchObject({
      symbol: "RELIANCE",
      tf: "1D",
      points: [{ t: 1_700_000_000_000, v: 123.45 }],
    });
  });
});
