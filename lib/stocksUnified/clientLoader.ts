// lib/stocksUnified/clientLoader.ts — client-safe resource loader for the
// stocks-unified-v2 surfaces (spec §2 "async API loader keyed by canonical
// instrument_id with AbortController cancellation, loading skeletons, and
// short-TTL LRU caching"; §5.3 stale-response guard).
//
// Why it exists (production audit 2027-01-02): one load of /stock/LUPIN issued
// 17 API requests, five of them duplicates of another request in the same
// load, because each island fetched on its own. Every request through this
// loader is keyed; concurrent loads of one key share ONE fetch; results live
// in a bounded LRU for a short TTL; failures are never cached (C18).
//
// Pure orchestration — no React, no server imports — so the API shape is unit
// tested without a browser.

export class LoaderHttpError extends Error {
  readonly status: number;
  constructor(status: number, message = `Request failed with HTTP ${status}`) {
    super(message);
    this.name = "LoaderHttpError";
    this.status = status;
  }
}

export function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === "AbortError";
}

export interface LoadOptions {
  /** Cancels THIS caller only; a shared in-flight request continues for others. */
  signal?: AbortSignal;
}

export interface ResourceLoader<T> {
  load(key: string, opts?: LoadOptions): Promise<T>;
  /** The cached value if present and inside its TTL, else undefined. Never fetches. */
  peek(key: string): T | undefined;
  isInflight(key: string): boolean;
  evict(key: string): void;
  clear(): void;
  readonly size: number;
}

export interface LoaderOptions {
  ttlMs: number;
  maxEntries: number;
}

interface Entry<T> {
  value: T;
  /** Monotonic recency stamp — a cache hit refreshes it, which is what makes the bound LRU. */
  usedAt: number;
  tick: number;
}

export function createResourceLoader<T>(
  fetcher: (key: string, signal: AbortSignal) => Promise<T>,
  opts: LoaderOptions,
  now: () => number = () => Date.now(),
): ResourceLoader<T> {
  const cache = new Map<string, Entry<T>>();
  const inflight = new Map<string, Promise<T>>();
  let tick = 0;

  const fresh = (key: string): Entry<T> | undefined => {
    const e = cache.get(key);
    if (!e) return undefined;
    if (now() - e.usedAt > opts.ttlMs) {
      cache.delete(key);
      return undefined;
    }
    return e;
  };

  const shared = (key: string): Promise<T> => {
    const running = inflight.get(key);
    if (running) return running;
    // The shared request owns its own controller; no single caller can cancel it.
    const p = fetcher(key, new AbortController().signal)
      .then((value) => {
        cache.set(key, { value, usedAt: now(), tick: ++tick });
        return value;
      })
      .finally(() => {
        // Evict the least-recently-used entries beyond the bound.
        if (cache.size > opts.maxEntries) {
          const ordered = [...cache.entries()].sort((a, b) => a[1].tick - b[1].tick);
          for (const [k] of ordered.slice(0, cache.size - opts.maxEntries)) cache.delete(k);
        }
        inflight.delete(key);
      });
    inflight.set(key, p);
    return p;
  };

  return {
    load(key, o = {}) {
      const hit = fresh(key);
      if (hit) {
        hit.usedAt = now();
        hit.tick = ++tick;
        return Promise.resolve(hit.value);
      }
      const { signal } = o;
      if (signal?.aborted) return Promise.reject(new DOMException("The operation was aborted.", "AbortError"));
      const request = shared(key);
      if (!signal) return request;
      // Race the caller's signal against the shared request. The listener is
      // removed on settle so a long-lived loader never accumulates them.
      return new Promise<T>((resolve, reject) => {
        const onAbort = () => reject(new DOMException("The operation was aborted.", "AbortError"));
        signal.addEventListener("abort", onAbort, { once: true });
        request.then(
          (v) => { signal.removeEventListener("abort", onAbort); resolve(v); },
          (e) => { signal.removeEventListener("abort", onAbort); reject(e); },
        );
      });
    },
    peek(key) {
      return fresh(key)?.value;
    },
    isInflight(key) {
      return inflight.has(key);
    },
    evict(key) {
      cache.delete(key);
    },
    clear() {
      cache.clear();
    },
    get size() {
      return cache.size;
    },
  };
}

/**
 * Stale-response guard (§5.3). `begin(key)` issues a ticket; when an async
 * answer arrives, `isLatest(key, ticket)` is true only if no newer request for
 * that key has begun — so a slow LUPIN answer can never paint inside a TCS
 * screen. Keys are independent (a snippet request never invalidates a dossier).
 */
export interface LatestGate {
  begin(key: string): number;
  isLatest(key: string, ticket: number): boolean;
}

export function createLatestGate(): LatestGate {
  const latest = new Map<string, number>();
  let seq = 0;
  return {
    begin(key) {
      const ticket = ++seq;
      latest.set(key, ticket);
      return ticket;
    },
    isLatest(key, ticket) {
      return latest.get(key) === ticket;
    },
  };
}

/** Hover-intent delay before a snippet prefetch (§3B: ~120 ms). */
export const SU_PREFETCH_INTENT_MS = 120;
/** Search debounce (§5.2). */
export const SU_SEARCH_DEBOUNCE_MS = 180;

export interface FetchJsonOptions extends LoadOptions {
  fetcher?: typeof fetch;
  timeoutMs?: number;
}

/**
 * GET a JSON resource. A non-2xx status is an error carrying its status — it
 * is never parsed and returned as if it were data (C2: the server's refusal is
 * the answer). `timeoutMs` bounds the wait so a stalled request can never hold
 * a panel in its skeleton state.
 */
export async function fetchJson<T>(url: string, opts: FetchJsonOptions = {}): Promise<T> {
  const { fetcher = fetch, timeoutMs = 12_000 } = opts;
  const controller = new AbortController();
  let timedOut = false;
  const timer = timeoutMs > 0 ? setTimeout(() => { timedOut = true; controller.abort(); }, timeoutMs) : null;
  const onOuterAbort = () => controller.abort();
  opts.signal?.addEventListener("abort", onOuterAbort, { once: true });
  try {
    const res = await fetcher(url, { signal: controller.signal, headers: { Accept: "application/json" } });
    if (!res.ok) throw new LoaderHttpError(res.status);
    return (await res.json()) as T;
  } catch (error) {
    if (timedOut) throw new LoaderHttpError(0, `Request timed out after ${timeoutMs} ms`);
    throw error;
  } finally {
    if (timer) clearTimeout(timer);
    opts.signal?.removeEventListener("abort", onOuterAbort);
  }
}
