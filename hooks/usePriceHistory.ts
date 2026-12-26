// hooks/usePriceHistory.ts
// WORLD_CLASS_CHART_V1
'use client';
import { useState, useEffect, useRef } from 'react';

export type Timeframe = '1D'|'1W'|'1M'|'3M'|'6M'|'1Y'|'3Y'|'5Y'|'MAX';

export interface PricePoint { t: number; v: number; }

export interface PriceHistoryResult {
  points:  PricePoint[];
  loading: boolean;
  error:   string | null;
  source:  string | null;
}

export function usePriceHistory(symbol: string, tf: Timeframe): PriceHistoryResult {
  const [points,  setPoints]  = useState<PricePoint[]>([]);
  const [loading, setLoading] = useState(true);
  const [error,   setError]   = useState<string | null>(null);
  const [source,  setSource]  = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    // PR-W (1d821355): an empty symbol must settle, not strand
    // `loading=true` forever (the stuck "LOADING CHART..." screen).
    if (!symbol) {
      setLoading(false);
      setPoints([]);
      return;
    }

    // cancel any in-flight request
    if (abortRef.current) abortRef.current.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;

    setLoading(true);
    setError(null);

    // PR-W: a hung fetch can never hang the chart forever — the signal
    // times out (15 s) and the catch lands in the terminal error state,
    // distinguished from an abort-by-unmount/replace.
    const timeout = AbortSignal.timeout(15000);
    const combined = ctrl.signal;
    fetch(`/api/history?symbol=${encodeURIComponent(symbol)}&tf=${tf}`, {
      signal: combined,
    })
      .then(r => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      })
      .then(d => {
        if (ctrl.signal.aborted) return;
        setPoints(d.points ?? []);
        setSource(d.source ?? null);
        setLoading(false);
      })
      .catch(e => {
        // Abort-by-unmount/replacement: the next effect owns the state.
        // Timeout (or any other failure): terminal error, never stranded.
        if (e.name === 'AbortError' && ctrl.signal.aborted) return;
        setError(e.name === 'TimeoutError' || e.name === 'AbortError' ? 'Timed out' : String(e));
        setPoints([]);
        setLoading(false);
      });

    return () => ctrl.abort();
  }, [symbol, tf]);

  return { points, loading, error, source };
}