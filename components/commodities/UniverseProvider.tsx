'use client';

// components/commodities/UniverseProvider.tsx — Commodities unified v4.
// The ONE client store every Commodities surface reads (Ribbon, Screener,
// Snippet Drawer, Overview cards, Dossier hero): the canonical universe
// payload arrives as an RSC prop for the first paint (the ISR layout's
// quote-cache peek) and is refreshed from /api/commodities/universe on the
// quote cadence. A failed refresh keeps the last good rows (an honest stale
// set beats a blank board) and flags `error`; nothing is ever synthesized.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  readPins,
  writePins,
  type CommodityUniverseRow,
  type UniversePayload,
} from "@/lib/commodities/universeCore";

export const UNIVERSE_POLL_MS = 60_000;

export interface UniverseContextValue {
  rows: CommodityUniverseRow[];
  byId: ReadonlyMap<string, CommodityUniverseRow>;
  generatedAt: string | null;
  /** True until the first client refresh lands (the RSC snapshot is already rendered). */
  refreshing: boolean;
  /** The last refresh failed; rows are the last good set. */
  error: boolean;
  refresh: () => Promise<void>;
  drawerId: string | null;
  setDrawerId: (id: string | null) => void;
  pins: string[];
  togglePin: (id: string) => void;
}

const UniverseContext = createContext<UniverseContextValue | undefined>(undefined);
const EMPTY_ROWS: CommodityUniverseRow[] = [];

export function useCommodityUniverse(): UniverseContextValue {
  const ctx = useContext(UniverseContext);
  if (!ctx) throw new Error("useCommodityUniverse must be used within UniverseProvider");
  return ctx;
}

export function UniverseProvider({ initial, children }: { initial: UniversePayload | null; children: ReactNode }) {
  const [payload, setPayload] = useState<UniversePayload | null>(initial);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(false);
  const [drawerId, setDrawerId] = useState<string | null>(null);
  // Pins only affect the (client-only) drawer, so a lazy read is hydration-safe.
  const [pins, setPins] = useState<string[]>(() => readPins());
  const mounted = useRef(false);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      const res = await fetch("/api/commodities/universe", { cache: "no-store" });
      if (!res.ok) throw new Error(`universe ${res.status}`);
      const next = (await res.json()) as UniversePayload;
      if (!next || !Array.isArray(next.rows) || next.rows.length === 0) throw new Error("universe: empty payload");
      if (mounted.current) {
        setPayload(next);
        setError(false);
      }
    } catch {
      if (mounted.current) setError(true);
    } finally {
      if (mounted.current) setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    mounted.current = true;
    let timer: ReturnType<typeof setInterval> | undefined;
    const start = () => {
      if (timer === undefined) timer = setInterval(() => void refresh(), UNIVERSE_POLL_MS);
    };
    const stop = () => {
      if (timer !== undefined) clearInterval(timer);
      timer = undefined;
    };
    start();
    // The first refresh is deferred off the effect body (no synchronous
    // setState in an effect); the RSC snapshot is already on screen.
    const first = setTimeout(() => void refresh(), 0);
    const onVisibility = () => (document.visibilityState === "visible" ? start() : stop());
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      mounted.current = false;
      clearTimeout(first);
      stop();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [refresh]);

  const rows = useMemo(() => payload?.rows ?? EMPTY_ROWS, [payload]);
  const byId = useMemo(() => new Map(rows.map((r) => [r.id, r] as const)), [rows]);

  const togglePin = useCallback((id: string) => {
    setPins((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      writePins(next);
      return next;
    });
  }, []);

  const value = useMemo<UniverseContextValue>(
    () => ({ rows, byId, generatedAt: payload?.generated_at ?? null, refreshing, error, refresh, drawerId, setDrawerId, pins, togglePin }),
    [rows, byId, payload, refreshing, error, refresh, drawerId, pins, togglePin],
  );

  return <UniverseContext.Provider value={value}>{children}</UniverseContext.Provider>;
}
