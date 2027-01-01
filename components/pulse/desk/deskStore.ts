"use client";

/**
 * components/pulse/desk/deskStore.ts — the v7 desk's persisted reader state
 * (token: pulse-v7-desk-chrome).
 *
 * Three values persist in the browser under the mockup's keys (the My Brief
 * pins, the reading depth, the desk note). They are read through
 * useSyncExternalStore — the repo's sanctioned pattern (hooks/
 * useActivationEvents): the server snapshot is always the default, so SSR
 * output never depends on persisted state and hydration cannot mismatch; a
 * write notifies every subscriber. No setState-in-effect.
 *
 * Storage is untrusted (rule 9): every read goes through a parser in
 * lib/pulse/desk/storage.ts that fails closed on corrupt data. A session
 * overlay keeps the desk usable when storage is unavailable (private mode)
 * — the write still takes effect for this visit.
 */

import { useSyncExternalStore } from "react";
import { DEFAULT_DEPTH, type Depth } from "@/lib/pulse/desk/depth";
import { DESK_KEYS, MAX_NOTE_LENGTH, parseDepth, parseNote, parsePins } from "@/lib/pulse/desk/storage";

type Listener = () => void;

const listeners = new Set<Listener>();
/** This session's writes — consulted before storage so a failed write still holds for the visit. */
const overlay = new Map<string, string>();
/** Parsed-value cache keyed on the raw string: a re-parse happens only when the stored text changes. */
const cache = new Map<string, { raw: string | null; value: unknown }>();
const EMPTY_PINS: string[] = [];
let crossTabBound = false;

function storage(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function readRaw(key: string): string | null {
  if (overlay.has(key)) return overlay.get(key) ?? null;
  const store = storage();
  if (!store) return null;
  try {
    return store.getItem(key);
  } catch {
    return null;
  }
}

function snapshot<T>(key: string, parse: (raw: string | null) => T): T {
  const raw = readRaw(key);
  const hit = cache.get(key);
  if (hit && hit.raw === raw) return hit.value as T;
  const value = parse(raw);
  cache.set(key, { raw, value });
  return value;
}

function notify(): void {
  for (const listener of listeners) listener();
}

function onStorage(event: StorageEvent): void {
  // Another tab wrote the key: its value wins over this session's overlay.
  if (event.key && overlay.has(event.key)) overlay.delete(event.key);
  notify();
}

function subscribe(listener: Listener): () => void {
  listeners.add(listener);
  if (!crossTabBound && typeof window !== "undefined") {
    crossTabBound = true;
    window.addEventListener("storage", onStorage);
  }
  return () => {
    listeners.delete(listener);
  };
}

/** Persist a value (JSON) under a desk key and notify every subscriber. */
export function writeDeskState(key: string, value: unknown): void {
  const raw = JSON.stringify(value);
  overlay.set(key, raw);
  const store = storage();
  try {
    store?.setItem(key, raw);
  } catch {
    // storage unavailable: the value holds for this visit only
  }
  notify();
}

export function useDeskDepth(): Depth {
  return useSyncExternalStore(subscribe, () => snapshot(DESK_KEYS.depth, parseDepth), () => DEFAULT_DEPTH);
}

export function useDeskPins(): string[] {
  return useSyncExternalStore(subscribe, () => snapshot(DESK_KEYS.pins, parsePins), () => EMPTY_PINS);
}

export function useDeskNote(): string {
  return useSyncExternalStore(subscribe, () => snapshot(DESK_KEYS.note, parseNote), () => "");
}

export function setDeskDepth(depth: Depth): void {
  writeDeskState(DESK_KEYS.depth, depth);
}

export function setDeskPins(pins: readonly string[]): void {
  writeDeskState(DESK_KEYS.pins, pins);
}

export function setDeskNote(note: string): void {
  writeDeskState(DESK_KEYS.note, note.slice(0, MAX_NOTE_LENGTH));
}
