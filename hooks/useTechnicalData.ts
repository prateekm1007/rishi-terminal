// hooks/useTechnicalData.ts
import { useCallback, useEffect, useRef, useState } from "react";
import type { TechnicalIndicators } from "@/lib/technical";

// W5.3: the payload's AS-OF day travels with the indicators — the panel
// labels the series' own last bar instead of badging the fetch "LIVE".
export interface TechnicalSnapshot {
  data: TechnicalIndicators;
  asOf: string | null;
}

const cache = new Map<string, { data: TechnicalSnapshot; ts: number }>();
const CACHE_TTL = 60_000;

export function useTechnicalData(symbol: string) {
  const [indicators, setIndicators] = useState<TechnicalIndicators | null>(null);
  const [asOf, setAsOf] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const fetchData = useCallback(async () => {
    const sym = (symbol ?? "").trim();
    if (!sym) {
      setIndicators(null);
      setLoading(false);
      setError("Missing symbol");
      return;
    }

    const cached = cache.get(sym);
    if (cached && Date.now() - cached.ts < CACHE_TTL) {
      setIndicators(cached.data.data);
      setAsOf(cached.data.asOf);
      setLoading(false);
      setError(null);
      return;
    }

    try {
      setLoading(true);
      const res = await fetch(`/api/technical?symbol=${encodeURIComponent(sym)}`, { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();

      const data: TechnicalIndicators | undefined = json?.indicators;
      if (!data) throw new Error("No indicators returned");

      const snapshot: TechnicalSnapshot = {
        data,
        asOf: typeof json?.asOf === "string" ? json.asOf : null,
      };
      cache.set(sym, { data: snapshot, ts: Date.now() });
      setIndicators(data);
      setAsOf(snapshot.asOf);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed");
    } finally {
      setLoading(false);
    }
  }, [symbol]);

  useEffect(() => {
    fetchData();
    if (intervalRef.current) clearInterval(intervalRef.current);
    intervalRef.current = setInterval(fetchData, 60_000);
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
      intervalRef.current = null;
    };
  }, [fetchData]);

  return { indicators, asOf, loading, error, refetch: fetchData };
}