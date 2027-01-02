"use client";

// components/commodities/dossier/useDetailBundles.ts — Commodities unified
// v4. Fetches /api/commodity-detail/<id>?tf=<TF> bundles for the chart shell
// (one per horizon on demand; the 2×2 grid needs four) with a module-level
// 60 s cache so stepping horizons never re-fetches a fresh bundle. A failed
// or unavailable bundle is kept as null — the chart renders its honest
// UNAVAILABLE box, never a placeholder series.
import { useEffect, useState } from "react";
import type { CommodityDetailBundle } from "@/lib/commodityDetail/types";
import type { CommodityTimeframe } from "@/lib/commodityDetail/constants";

const CACHE_MS = 60_000;
const cache = new Map<string, { at: number; bundle: CommodityDetailBundle | null }>();

async function fetchBundle(symbol: string, tf: CommodityTimeframe): Promise<CommodityDetailBundle | null> {
  const key = `${symbol}:${tf}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.bundle;
  try {
    const res = await fetch(`/api/commodity-detail/${encodeURIComponent(symbol)}?tf=${tf}`, { cache: "no-store" });
    if (!res.ok) {
      cache.set(key, { at: Date.now(), bundle: null });
      return null;
    }
    const bundle = (await res.json()) as CommodityDetailBundle;
    cache.set(key, { at: Date.now(), bundle });
    return bundle;
  } catch {
    cache.set(key, { at: Date.now(), bundle: null });
    return null;
  }
}

export function useDetailBundle(symbol: string | null, tf: CommodityTimeframe): CommodityDetailBundle | null | undefined {
  const key = symbol ? `${symbol}:${tf}` : null;
  const [state, setState] = useState<{ key: string; bundle: CommodityDetailBundle | null | undefined } | null>(null);
  useEffect(() => {
    if (!key || !symbol) return;
    let cancelled = false;
    // Deferred off the effect body (no synchronous setState in an effect):
    // a cached bundle lands on the next tick, a fresh one when it arrives.
    const load = async () => {
      const cached = cache.get(key);
      if (cached && Date.now() - cached.at < CACHE_MS) {
        if (!cancelled) setState({ key, bundle: cached.bundle });
        return;
      }
      if (!cancelled) setState({ key, bundle: undefined });
      const bundle = await fetchBundle(symbol, tf);
      if (!cancelled) setState({ key, bundle });
    };
    const id = setTimeout(() => void load(), 0);
    return () => {
      cancelled = true;
      clearTimeout(id);
    };
  }, [key, symbol, tf]);
  return state && state.key === key ? state.bundle : undefined;
}
