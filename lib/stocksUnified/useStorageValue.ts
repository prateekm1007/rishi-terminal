// lib/stocksUnified/useStorageValue.ts — a storage-backed value for client
// components (stocks-unified-v2 §1.4 keys). Reads happen through
// useSyncExternalStore (no setState-in-effect cascade); writes go through
// setStorageValue, which also notifies every subscriber on this page and
// listens for other tabs' `storage` events. Fail-closed: a blocked storage or
// an unparseable value yields the fallback — never a throw (sandbox-safe).
import { useSyncExternalStore } from "react";
import { safeGet, safeSet } from "./dossierTabStore";

const parsed = new Map<string, unknown>();
const LOCAL_EVENT = "rishi:storage";

function subscribe(callback: () => void): () => void {
  window.addEventListener("storage", callback);
  window.addEventListener(LOCAL_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(LOCAL_EVENT, callback);
  };
}

export function useStorageValue<T>(key: string, parse: (raw: string | null) => T, fallback: T): T {
  const getSnapshot = (): T => {
    const raw = safeGet(key);
    if (raw === null) return fallback;
    const hit = parsed.get(`${key}\u0000${raw}`);
    if (hit !== undefined) return hit as T;
    const value = parse(raw);
    parsed.set(`${key}\u0000${raw}`, value);
    return value;
  };
  return useSyncExternalStore(subscribe, getSnapshot, () => fallback);
}

export function setStorageValue(key: string, value: string): void {
  safeSet(key, value);
  window.dispatchEvent(new Event(LOCAL_EVENT));
}
