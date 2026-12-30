// lib/stockDetail/client/quote.ts — v88 Stock Detail workspace (PURE, client-safe).
//
// Zone A's view models. Both read the bundle's fields ONE TO ONE and never
// re-derive anything (C36):
//   - absolute and percentage change are the bundle's two separate fields
//     (`quote.absolute_change`, `quote.percentage_change`), computed server-side
//     from ltp and previous close; a null stays null — it is never produced
//     from the other field, never 0.
//   - the 52-week label and the range pin read ONE value: `range.range_position_pct`,
//     the server's `rangePosition(ltp, low, high)` (RAW, never re-computed here).
//     Clamping is for the PIN only (spec §07: "Clamp only for rendering if LTP
//     lies outside the range; retain raw calculation and explain the discrepancy").
// `import type` only — the server-only bundle module is never reached at runtime.

import type { QuoteBlock, RangeBlock, StockDetailBundle } from "@/lib/stockDetail/bundle";
import type { ProvenanceState } from "@/lib/lab/metricRegistry";
import type { WorkspaceSnapshot } from "./workspaceStore";

const finite = (v: number | null | undefined): v is number => typeof v === "number" && Number.isFinite(v);

/** FOR RENDERING ONLY — the same bound as the server's clampForRender (parity pinned). */
export function clampPct(position: number | null | undefined): number | null {
  return finite(position) ? Math.min(100, Math.max(0, position)) : null;
}

export interface QuoteView {
  /** True only for a ready snapshot with a numeric ltp. */
  available: boolean;
  ltp: number | null;
  previousClose: number | null;
  absoluteChange: number | null;
  percentageChange: number | null;
  /** The upstream observation time (epoch ms) — never the fetch or serve time. */
  observedAtMs: number | null;
  status: ProvenanceState | null;
  source: string | null;
  unit: string | null;
  limitations: string[];
  /** Why there is no quote (unavailable / error); null while loading or ready. */
  reason: string | null;
}

/** Zone A's quote: the bundle's two change fields and nothing derived. */
export function quoteView(snapshot: WorkspaceSnapshot | null): QuoteView {
  const empty: QuoteView = {
    available: false, ltp: null, previousClose: null, absoluteChange: null, percentageChange: null,
    observedAtMs: null, status: null, source: null, unit: null, limitations: [], reason: snapshot?.reason ?? null,
  };
  if (!snapshot || snapshot.phase !== "ready" || !snapshot.bundle) return empty;
  const bundle: StockDetailBundle = snapshot.bundle;
  const quote: QuoteBlock = bundle.quote;
  const ltp = finite(quote.ltp) ? quote.ltp : null;
  return {
    available: ltp !== null,
    ltp,
    previousClose: finite(quote.previous_close) ? quote.previous_close : null,
    absoluteChange: finite(quote.absolute_change) ? quote.absolute_change : null,
    percentageChange: finite(quote.percentage_change) ? quote.percentage_change : null,
    observedAtMs: finite(quote.observed_at) ? quote.observed_at : null,
    status: quote.status ?? null,
    // The provider as the quote's own evidence record names it (never a guess).
    source: bundle.evidence?.find((e) => e.metric_id === "quote.ltp")?.source ?? null,
    unit: bundle.instrument?.currency ?? null,
    limitations: Array.isArray(quote.limitations) ? quote.limitations : [],
    reason: null,
  };
}

export interface RangeGauge {
  /** The stored raw range_position_pct (the server's rangePosition). */
  rawPct: number | null;
  /** The pin: the SAME number, bounded 0..100 only for rendering. */
  pinPct: number | null;
  /** The label text — the raw number (so a reader outside the range sees the true figure). */
  label: string | null;
  /** True when the raw position lay outside 0..100 and the pin was clamped. */
  clamped: boolean | null;
  low: number | null;
  high: number | null;
  asOfMs: number | null;
  barsUsed: number | null;
}

function fmtPct(v: number): string {
  return `${Number(v.toFixed(1))}%`;
}

/** Zone A's 52-week gauge: ONE shared value feeds the label and the pin. */
export function rangeGauge(snapshot: WorkspaceSnapshot | null): RangeGauge {
  const none: RangeGauge = { rawPct: null, pinPct: null, label: null, clamped: null, low: null, high: null, asOfMs: null, barsUsed: null };
  if (!snapshot || snapshot.phase !== "ready" || !snapshot.bundle) return none;
  const range: RangeBlock = snapshot.bundle.range;
  const raw = finite(range.range_position_pct) ? range.range_position_pct : null;
  const pin = clampPct(raw);
  return {
    rawPct: raw,
    pinPct: pin,
    label: raw === null ? null : fmtPct(raw),
    clamped: raw === null ? null : pin !== raw,
    low: finite(range.low_52w) ? range.low_52w : null,
    high: finite(range.high_52w) ? range.high_52w : null,
    asOfMs: finite(range.as_of) ? range.as_of : null,
    barsUsed: typeof range.bars_used === "number" && Number.isFinite(range.bars_used) ? range.bars_used : null,
  };
}
