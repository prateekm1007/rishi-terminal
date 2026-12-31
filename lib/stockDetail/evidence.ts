// lib/stockDetail/evidence.ts — v88 stock-detail contract.
//
// The ONE evidence record every derived value in the stock-detail bundle
// carries (chart and rail reuse it, so two surfaces can never present the
// same metric differently). The shape is the shared 9-field Metric Registry
// contract (lib/lab/metricRegistry.ts): the seven metadata dimensions are
// the registry's own types and the badge is the registry's own resolver —
// nothing here redefines the 7 states.
//
//   - "DERIVED" is the registry's `derivation` dimension (kind + lineage),
//     not a value type: a computed value is an observed-derived number and
//     keeps `valueType: "observed"`.
//   - `observationAge` is the registry's ISO-8601 string; an EMPTY string
//     means "no upstream observation time" — the same sentinel
//     lib/pulse/yieldCurve.ts uses. It only ever appears on UNAVAILABLE
//     records, because a value without a verifiable observation time is
//     refused below (C35: a missing source timestamp is never replaced by
//     the current time).
//
// Freshness for the Yahoo chart transport (C35, calendar-aware through
// lib/marketHours — NSE session 09:15–15:30 IST, sourced holidays):
//   - Yahoo is a DELAYED transport: never LIVE.
//   - A delayed observation older than the open of the most recent NSE
//     session is handed to the registry as a cached observation past its
//     expiry, so the registry itself downgrades it to STALE. Weekends,
//     holidays and the closed session do not age an observation out: the
//     session the observation belongs to is still the latest one.
//   - No observation time → UNAVAILABLE (never a freshness claim).

import {
  resolveProvenanceState,
  type Derivation,
  type MetricDimensions,
  type ProvenanceState,
} from "@/lib/lab/metricRegistry";
import { IST_OFFSET_MIN, NSE_OPEN_MIN, holidaysForYear, marketState } from "@/lib/marketHours";

export type EvidenceValueType = MetricDimensions["valueType"];

/** The shared evidence record: the registry's 7 dimensions + the value it labels. */
export interface StockEvidenceRecord extends MetricDimensions {
  /** C34: the record is bound to ONE instrument; never cross-symbol. */
  symbol: string;
  /** Stable key shared across API and UI (e.g. "quote.absolute_change"). */
  metric_id: string;
  value: number | string | null;
  unit: string | null;
  /** Provider & attribution identifier (human-facing). */
  source: string;
  limitations: string[];
  /** The registry's badge resolved at `nowMs` — the one word every surface shows. */
  status: ProvenanceState;
}

const IST_MS = IST_OFFSET_MIN * 60_000;

/** IST calendar date of an epoch-ms instant — arithmetic, no locale (Rule 18). */
export function istDateParts(ms: number): { y: number; m: number; d: number } {
  const shifted = new Date(ms + IST_MS);
  return { y: shifted.getUTCFullYear(), m: shifted.getUTCMonth(), d: shifted.getUTCDate() };
}

/** The epoch-ms of a given IST calendar date at `minutesFromMidnight` IST. */
export function istInstantMs(y: number, m: number, d: number, minutesFromMidnight: number): number {
  return Date.UTC(y, m, d, 0, minutesFromMidnight) - IST_MS;
}

/** An NSE trading day: Mon–Fri and not in the sourced holiday calendar for its year. */
export function isTradingDay(y: number, m: number, d: number, weekday: number): boolean {
  const iso = `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  return weekday >= 1 && weekday <= 5 && !holidaysForYear(y).has(iso);
}

const known = (ms: number | null): ms is number => ms !== null && Number.isFinite(ms);

/** Open (09:15 IST) of the most recent NSE session as of `nowMs` — the session
 *  whose close is the last honest observation (lib/marketHours.sessionDate). */
export function latestSessionOpenMs(nowMs: number): number {
  const [y, m, d] = marketState(nowMs).sessionDate.split("-").map(Number);
  return istInstantMs(y, m - 1, d, NSE_OPEN_MIN);
}

/** The open (09:15 IST) of the NEXT NSE session after the observation —
 *  weekend- and holiday-aware — i.e. the moment the observation goes stale.
 *  null without a verifiable observation time. */
export function observationExpiry(observedAtMs: number | null): number | null {
  if (!known(observedAtMs)) return null;
  const p = istDateParts(observedAtMs);
  let { y, m, d } = p;
  // Walk forward from the next calendar day, at most 14 steps; no trading day
  // found within them → null (no bounded expiry can be stated).
  for (let i = 0; i < 14; i += 1) {
    const next = new Date(Date.UTC(y, m, d + 1));
    y = next.getUTCFullYear(); m = next.getUTCMonth(); d = next.getUTCDate();
    if (isTradingDay(y, m, d, next.getUTCDay())) return istInstantMs(y, m, d, NSE_OPEN_MIN);
  }
  return null;
}

const registryDims = (
  observedAtMs: number,
  valueType: EvidenceValueType,
  derivation: { kind: Derivation; lineage: string | null },
  cadence: MetricDimensions["cadence"],
  provenance: string,
): MetricDimensions => ({
  provenance,
  freshness: "delayed",
  valueType,
  cadence,
  derivation,
  observationAge: new Date(observedAtMs).toISOString(),
  expiry: null,
});

/**
 * The honest badge for a Yahoo-transport observation at `nowMs`:
 * DELAYED inside the latest session, STALE once a newer session has opened
 * without it, UNAVAILABLE without an observation time. Never LIVE.
 */
export function observationStatus(
  observedAtMs: number | null,
  nowMs: number,
  valueType: EvidenceValueType = "observed",
): ProvenanceState {
  if (!known(observedAtMs)) return "UNAVAILABLE";
  const dims = registryDims(observedAtMs, valueType, { kind: "DIRECT", lineage: null }, "ok", "yahoo");
  const delayed = resolveProvenanceState({ dims, nowMs });
  if (delayed !== "DELAYED") return delayed; // the registry already decided (unavailable / simulated)
  // Hand the registry the same observation as a cached value whose expiry is the
  // latest session's open: past it, the registry's rule is STALE — never silently DELAYED.
  const expiryAge = Math.max(0, nowMs - latestSessionOpenMs(nowMs));
  const aged = resolveProvenanceState({ dims: { ...dims, freshness: "cached", expiry: expiryAge }, nowMs });
  return aged === "STALE" ? "STALE" : "DELAYED";
}

export interface BuildEvidenceInput {
  symbol: string;
  metric_id: string;
  value: number | string | null;
  unit?: string | null;
  source?: string;
  /** Upstream observation time (epoch ms) — never the fetch or serve time. */
  observedAtMs: number | null;
  nowMs: number;
  derivation?: { kind: Derivation; lineage: string | null };
  limitations?: string[];
  /** Defaults to "unavailable" for a null value, "observed" otherwise. */
  valueType?: EvidenceValueType;
  /** The registry's annual-status dimension; a market observation carries no annual cycle ("ok"). */
  cadence?: MetricDimensions["cadence"];
  provenance?: string;
}

export const YAHOO_SOURCE_LABEL = "Yahoo Finance chart API";
export const YAHOO_PROVENANCE = "yahoo";

/**
 * Build the evidence record: `observationAge`, `expiry`, `freshness` and the
 * badge are all derived from the observation timestamp through the registry
 * resolver. A null value is UNAVAILABLE whatever the timestamps say, and its
 * dependent `valueType` is "unavailable" too (C36: missing input → null, never 0).
 */
export function buildEvidenceRecord(input: BuildEvidenceInput): StockEvidenceRecord {
  const value = typeof input.value === "number" && !Number.isFinite(input.value) ? null : input.value;
  const valueType: EvidenceValueType = input.valueType ?? (value === null ? "unavailable" : "observed");
  const derivation = input.derivation ?? { kind: "DIRECT" as const, lineage: null };
  const cadence = input.cadence ?? "ok";
  const provenance = input.provenance ?? YAHOO_PROVENANCE;
  const observed = known(input.observedAtMs) ? input.observedAtMs : null;
  const expiresAtMs = observationExpiry(observed);
  const expiry = observed !== null && expiresAtMs !== null ? Math.max(0, expiresAtMs - observed) : null;
  const dims: MetricDimensions = observed === null
    ? { provenance, freshness: "delayed", valueType, cadence, derivation, observationAge: "", expiry: null }
    : { ...registryDims(observed, valueType, derivation, cadence, provenance), expiry };
  const status = observationStatus(observed, input.nowMs, valueType);
  // Task evidence-drawer-state (2026-12-31): the record's freshness
  // dimension must AGREE with the resolved badge. The registry union is
  // live|delayed|cached; a STALE verdict is a CACHED observation past its
  // expiry (that is how observationStatus derives it), so the record says
  // "cached" — never "delayed" under a STALE heading (the founder audit's
  // contradiction on /stock/LUPIN's quote-range drawer).
  const freshness: MetricDimensions["freshness"] = status === "STALE" ? "cached" : dims.freshness;
  return {
    ...dims,
    freshness,
    symbol: input.symbol,
    metric_id: input.metric_id,
    value,
    unit: input.unit ?? null,
    source: input.source ?? YAHOO_SOURCE_LABEL,
    limitations: input.limitations ?? [],
    status,
  };
}
