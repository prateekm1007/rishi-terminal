// lib/commodityDetail/canonicalQuote.ts — Commodities unified v4 (founder
// brief 2027-01-02). Dependency-free (types only) so the SERVER route and
// the CLIENT mapper share the one overlay.
//
import type { CommodityDetailBundle } from "./types";

// The server bundle quotes the latest DAILY BAR close ("last daily close
// basis") while the quote path (/api/prices/batch — the screener, ribbon,
// drawer and dossier hero) serves the chart meta's regular-market
// observation. On the live site that printed GOLD $3,596.70 (+1.79%) inside
// the v8.8.4 workspace under a $3,588.90 (+1.56%) card — the dual-print
// defect. The workspace therefore overlays the CANONICAL quote-path row onto
// the bundle's quote block (value, move, observation time, status, lineage)
// before anything renders; bars, indicators and the 52-week range stay the
// bundle's own (they ARE bar-derived). A row without a price leaves the
// bundle untouched — never a one-sided overlay.

export interface CanonicalQuoteLike {
  price: number | null;
  change_abs_1d: number | null;
  change_pct_1d: number | null;
  as_of_ist: string | null;
  status: "LIVE" | "CACHED" | "DELAYED" | "DERIVED" | "UNAVAILABLE";
  source: string | null;
  parity: { formula: string } | null;
}

const CANONICAL_NOTE = "quote overlaid with the canonical quote-path observation (commodities unified v4) — identical to the screener, ribbon and dossier hero";

export function applyCanonicalQuote(bundle: CommodityDetailBundle, row: CanonicalQuoteLike | null | undefined): CommodityDetailBundle {
  if (!row || row.price === null || row.status === "UNAVAILABLE" || !bundle.quote) return bundle;
  const observedAt = row.as_of_ist ? Date.parse(row.as_of_ist) : NaN;
  const q = bundle.quote;
  const derived = row.status === "DERIVED";
  const freshness = (st: CanonicalQuoteLike["status"]): "LIVE" | "CACHED" | "DELAYED" | "UNAVAILABLE" =>
    st === "DERIVED" ? "DELAYED" : st === "UNAVAILABLE" ? "UNAVAILABLE" : st;
  const status = freshness(row.status);
  const quote: CommodityDetailBundle["quote"] = {
    ...q,
    ltp: row.price,
    absolute_change: row.change_abs_1d,
    percentage_change: row.change_pct_1d,
    observed_at: Number.isFinite(observedAt) ? observedAt : q.observed_at,
    // The evidence vocabulary has no DERIVED freshness state: a derived row
    // keeps its freshness word (DELAYED — a Yahoo-leg observation) and
    // carries "derived" on value_type, exactly as the server bundle does.
    status,
    value_type: derived ? "derived" : "observed",
    derivation: derived ? (row.parity?.formula ?? q.derivation) : q.derivation,
    limitations: [...q.limitations, CANONICAL_NOTE],
  };
  const evidence = bundle.evidence.map((e) => {
    if (e.metric_id === "quote.ltp") {
      return { ...e, value: row.price, observationAge: Number.isFinite(observedAt) ? new Date(observedAt).toISOString() : e.observationAge, status, limitations: [...(e.limitations ?? []), CANONICAL_NOTE] };
    }
    if (e.metric_id === "quote.absolute_change") return { ...e, value: row.change_abs_1d, limitations: [...(e.limitations ?? []), CANONICAL_NOTE] };
    if (e.metric_id === "quote.percentage_change") return { ...e, value: row.change_pct_1d, limitations: [...(e.limitations ?? []), CANONICAL_NOTE] };
    return e;
  });
  return { ...bundle, quote, evidence };
}
