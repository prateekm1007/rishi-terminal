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
  /** A generic, server-disclosed unavailable reason, when one was returned. */
  warning: string | null;
}

export interface PriceHistorySummary {
  /** The final observed value, or null when a change cannot be derived. */
  last: number | null;
  /** Null for fewer than two usable observations; a real 0% stays 0. */
  change: number | null;
}

/** Derive a chart change only from an actual multi-point history. */
export function summarizePriceHistory(points: readonly PricePoint[]): PriceHistorySummary {
  if (points.length < 2) return { last: null, change: null };
  const first = points[0]?.v;
  const last = points[points.length - 1]?.v;
  if (
    typeof first !== 'number' || !Number.isFinite(first) || first <= 0 ||
    typeof last !== 'number' || !Number.isFinite(last)
  ) return { last: null, change: null };
  return { last, change: ((last - first) / first) * 100 };
}

function warningFromPayload(payload: unknown): string | null {
  if (!payload || typeof payload !== 'object' || !('warning' in payload)) return null;
  const warning = (payload as { warning?: unknown }).warning;
  return typeof warning === 'string' && warning.length > 0 ? warning : null;
}

export function usePriceHistory(symbol: string, tf: Timeframe): PriceHistoryResult {
  const [points,  setPoints]  = useState<PricePoint[]>([]);
  const [loading, setLoading] = useState(true);
  const [error,   setError]   = useState<string | null>(null);
  const [source,  setSource]  = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!symbol) return;

    // cancel any in-flight request
    if (abortRef.current) abortRef.current.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;

    setLoading(true);
    setError(null);
    setWarning(null);

    fetch(`/api/history?symbol=${encodeURIComponent(symbol)}&tf=${tf}`, {
      signal: ctrl.signal,
    })
      .then(async r => {
        const payload: unknown = await r.json().catch(() => null);
        if (!r.ok) {
          // An explicit unavailable payload is data about availability, not a
          // transport failure. Preserve its generic warning for the chart.
          const warning = warningFromPayload(payload);
          if (warning) return { points: [], source: null, warning };
          throw new Error(`HTTP ${r.status}`);
        }
        return payload;
      })
      .then(d => {
        if (ctrl.signal.aborted) return;
        if (!d || typeof d !== 'object') throw new Error('Invalid history response');
        const payload = d as { points?: unknown; source?: unknown };
        setPoints(Array.isArray(payload.points) ? payload.points as PricePoint[] : []);
        setSource(typeof payload.source === 'string' ? payload.source : null);
        setWarning(warningFromPayload(payload));
        setLoading(false);
      })
      .catch(e => {
        if (e.name === 'AbortError') return;
        setError(String(e));
        setWarning(null);
        setPoints([]);
        setLoading(false);
      });

    return () => ctrl.abort();
  }, [symbol, tf]);

  return { points, loading, error, source, warning };
}
