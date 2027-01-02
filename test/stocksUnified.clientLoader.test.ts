// stocks-unified-v2 — the client resource loader (spec §5.2–§5.3): in-flight
// de-duplication, short-TTL LRU caching, per-caller cancellation, and the
// stale-response guard that stops a slow LUPIN answer from painting inside a
// TCS screen. Production audit 2027-01-02: one load of /stock/LUPIN issued
// 17 API requests with 5 duplicated pairs/triples — this loader is the fix.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createResourceLoader, createLatestGate, LoaderHttpError, fetchJson, isAbortError } from "@/lib/stocksUnified/clientLoader";

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date("2027-01-02T10:00:00Z")); });
afterEach(() => { vi.useRealTimers(); });

describe("in-flight de-duplication (§5: one request per key while one is pending)", () => {
  it("calls the fetcher once for three concurrent loads of the same key", async () => {
    const d = deferred<{ v: number }>();
    const fetcher = vi.fn(() => d.promise);
    const loader = createResourceLoader(fetcher, { ttlMs: 60_000, maxEntries: 10 });
    const a = loader.load("k"), b = loader.load("k"), c = loader.load("k");
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(loader.isInflight("k")).toBe(true);
    d.resolve({ v: 1 });
    expect(await Promise.all([a, b, c])).toEqual([{ v: 1 }, { v: 1 }, { v: 1 }]);
    expect(loader.isInflight("k")).toBe(false);
  });

  it("different keys do not share a request", async () => {
    const fetcher = vi.fn(async (k: string) => ({ k }));
    const loader = createResourceLoader(fetcher, { ttlMs: 60_000, maxEntries: 10 });
    await Promise.all([loader.load("LUPIN"), loader.load("TCS")]);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
});

describe("short-TTL cache (§5.6 cache headers mirrored client-side)", () => {
  it("serves a cached value within the TTL without refetching", async () => {
    const fetcher = vi.fn(async () => ({ v: Math.random() }));
    const loader = createResourceLoader(fetcher, { ttlMs: 60_000, maxEntries: 10 });
    const first = await loader.load("k");
    vi.advanceTimersByTime(59_999);
    expect(await loader.load("k")).toBe(first);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("refetches after the TTL expires", async () => {
    const fetcher = vi.fn(async () => ({ v: 1 }));
    const loader = createResourceLoader(fetcher, { ttlMs: 60_000, maxEntries: 10 });
    await loader.load("k");
    vi.advanceTimersByTime(60_001);
    await loader.load("k");
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("does NOT cache a failed fetch — the next load retries (C18: an unavailable state is never cached)", async () => {
    const fetcher = vi.fn().mockRejectedValueOnce(new Error("503")).mockResolvedValueOnce({ v: 2 });
    const loader = createResourceLoader(fetcher, { ttlMs: 60_000, maxEntries: 10 });
    await expect(loader.load("k")).rejects.toThrow("503");
    expect(loader.peek("k")).toBeUndefined();
    expect(await loader.load("k")).toEqual({ v: 2 });
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
});

describe("LRU bound (§2: short-TTL LRU caching)", () => {
  it("evicts the least-recently-used key beyond maxEntries", async () => {
    const fetcher = vi.fn(async (k: string) => ({ k }));
    const loader = createResourceLoader(fetcher, { ttlMs: 60_000, maxEntries: 2 });
    await loader.load("a"); await loader.load("b");
    await loader.load("a"); // refresh a's recency
    await loader.load("c");
    expect(loader.peek("b")).toBeUndefined();
    expect(loader.peek("a")).toBeDefined();
    expect(loader.peek("c")).toBeDefined();
    expect(loader.size).toBe(2);
  });

  it("evict() drops one key; clear() drops all", async () => {
    const fetcher = vi.fn(async (k: string) => ({ k }));
    const loader = createResourceLoader(fetcher, { ttlMs: 60_000, maxEntries: 5 });
    await loader.load("a"); await loader.load("b");
    loader.evict("a");
    expect(loader.peek("a")).toBeUndefined();
    loader.clear();
    expect(loader.size).toBe(0);
  });
});

describe("per-caller cancellation (§2: AbortController on rapid row clicks)", () => {
  it("rejects only the aborted caller; the shared request completes for the others", async () => {
    const d = deferred<{ v: number }>();
    const fetcher = vi.fn(() => d.promise);
    const loader = createResourceLoader(fetcher, { ttlMs: 60_000, maxEntries: 10 });
    const ac = new AbortController();
    const aborted = loader.load("k", { signal: ac.signal });
    const survivor = loader.load("k");
    ac.abort();
    await expect(aborted).rejects.toSatisfy(isAbortError);
    d.resolve({ v: 7 });
    expect(await survivor).toEqual({ v: 7 });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("an already-aborted signal rejects before any fetch starts", async () => {
    const fetcher = vi.fn(async () => ({ v: 1 }));
    const loader = createResourceLoader(fetcher, { ttlMs: 60_000, maxEntries: 10 });
    const ac = new AbortController(); ac.abort();
    await expect(loader.load("k", { signal: ac.signal })).rejects.toSatisfy(isAbortError);
    expect(fetcher).not.toHaveBeenCalled();
  });
});

describe("stale-response guard (§5.3: requestId !== latestRequestId → return)", () => {
  it("only the latest begun request for a key is current", () => {
    const gate = createLatestGate();
    const t1 = gate.begin("dossier");
    const t2 = gate.begin("dossier");
    expect(gate.isLatest("dossier", t1)).toBe(false);
    expect(gate.isLatest("dossier", t2)).toBe(true);
    expect(gate.isLatest("snippet", t2)).toBe(false);
  });

  it("keys are independent", () => {
    const gate = createLatestGate();
    const s = gate.begin("snippet");
    gate.begin("dossier");
    expect(gate.isLatest("snippet", s)).toBe(true);
  });
});

describe("fetchJson", () => {
  it("returns the parsed body on 2xx", async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify({ ok: 1 }), { status: 200 }));
    expect(await fetchJson<{ ok: number }>("/x", { fetcher: fetcher as unknown as typeof fetch })).toEqual({ ok: 1 });
  });
  it("throws LoaderHttpError with the status on a non-2xx (never a parsed 'success')", async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify({ error: "Stock detail unavailable" }), { status: 503 }));
    await expect(fetchJson("/x", { fetcher: fetcher as unknown as typeof fetch })).rejects.toMatchObject({ status: 503 });
    await expect(fetchJson("/x", { fetcher: fetcher as unknown as typeof fetch })).rejects.toBeInstanceOf(LoaderHttpError);
  });
  it("an abort propagates as an AbortError", async () => {
    const ac = new AbortController();
    const fetcher = vi.fn((_u: string, init?: RequestInit) => new Promise<Response>((_, rej) => {
      init?.signal?.addEventListener("abort", () => rej(new DOMException("aborted", "AbortError")));
    }));
    const p = fetchJson("/x", { signal: ac.signal, fetcher: fetcher as unknown as typeof fetch });
    ac.abort();
    await expect(p).rejects.toSatisfy(isAbortError);
  });
});
