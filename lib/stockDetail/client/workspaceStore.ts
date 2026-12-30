// lib/stockDetail/client/workspaceStore.ts — v88 Stock Detail workspace (PURE, client-safe).
//
// The keyed snapshot store behind the chart, the rail and the quote header.
//
// Symbol isolation (spec §05 "Change symbol … never retain another stock's
// sample content"; C34): a snapshot belongs to exactly ONE key
// (`symbol:timeframe`). A REQUEST for a new key drops the previous snapshot
// at once, and `currentSnapshot` refuses anything but the EXACT current key —
// the `fetched.key === key` guard pattern of components/replay/BarReplayPanel.
// A response for an abandoned key can never overwrite the current slot.
//
// Fail closed (C2/C18): a 503 body becomes an explicit `unavailable` state
// carrying only its REASON — the bundle is NOT kept, so no number can ever be
// rendered from it; a bundle bound to another symbol is refused as an error.
// `import type` only — the server-only bundle module is never reached at runtime.

import type { StockDetailBundle } from "@/lib/stockDetail/bundle";

export type WorkspacePhase = "loading" | "ready" | "unavailable" | "error";

export interface WorkspaceSnapshot {
  /** `${symbol}:${timeframe}` — the one key this snapshot belongs to. */
  key: string;
  phase: WorkspacePhase;
  /** Present ONLY in the `ready` phase (a verified, symbol-matching 200 bundle). */
  bundle: StockDetailBundle | null;
  /** Why there is no data (unavailable / error); null otherwise. */
  reason: string | null;
}

/** The store: the single current snapshot, or null before the first request. */
export type WorkspaceStore = WorkspaceSnapshot | null;

export type WorkspaceAction =
  | { type: "REQUEST"; key: string }
  /** A 2xx body. Refused unless its symbol matches the requested one. */
  | { type: "LOADED"; key: string; bundle: StockDetailBundle }
  /** A 503 body (every value null, a reason on each block). Only the reason is kept. */
  | { type: "UNAVAILABLE"; key: string; bundle: StockDetailBundle; httpStatus: number }
  /** Transport failure (non-JSON, network, abort) — no bundle at all. */
  | { type: "FAILED"; key: string; reason: string };

/** The symbol half of a key (`TCS:1Y` → `TCS`); null for a malformed key. */
export function symbolOfKey(key: string): string | null {
  const i = key.indexOf(":");
  return i > 0 ? key.slice(0, i) : null;
}

const reasonOf = (bundle: StockDetailBundle | null | undefined): string =>
  bundle?.quote?.unavailable_reason ?? bundle?.price_series?.unavailable_reason ?? "no usable OHLCV bars";

/** Reduce the store. Pure: returns a new object on every real change, the same
 *  object when the action does not apply (a late response for another key). */
export function workspaceReducer(store: WorkspaceStore, action: WorkspaceAction): WorkspaceStore {
  switch (action.type) {
    case "REQUEST":
      // The previous snapshot is dropped at once — nothing of the old key is readable.
      return { key: action.key, phase: "loading", bundle: null, reason: null };
    case "LOADED": {
      if (store?.key !== action.key) return store; // late response for an abandoned key
      const requested = symbolOfKey(action.key);
      // The server asserts isolation (C34); the client re-checks the wire it received.
      if (!requested || action.bundle?.symbol !== requested) {
        return { key: action.key, phase: "error", bundle: null, reason: "upstream returned a different instrument" };
      }
      return { key: action.key, phase: "ready", bundle: action.bundle, reason: null };
    }
    case "UNAVAILABLE": {
      if (store?.key !== action.key) return store;
      // An explicit not-populated state: the reason only, never a number.
      return { key: action.key, phase: "unavailable", bundle: null, reason: reasonOf(action.bundle) };
    }
    case "FAILED":
      if (store?.key !== action.key) return store;
      return { key: action.key, phase: "error", bundle: null, reason: action.reason };
    default:
      return store;
  }
}

/** The `fetched.key === key` guard: the current snapshot, or null while another key
 *  (another symbol or timeframe) is current — the ONLY way the UI reads data. */
export function currentSnapshot(store: WorkspaceStore, key: string): WorkspaceSnapshot | null {
  return store !== null && store.key === key ? store : null;
}
