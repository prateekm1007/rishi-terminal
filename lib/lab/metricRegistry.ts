/**
 * lib/lab/metricRegistry — v8.1 "restored 9-field Metric Registry contract"
 * (locked PDF p.1, p.4 "RData Truth Layer", p.5 "FORMAL 9-FIELD METRIC
 * REGISTRY SCHEMA"). Shared, pure, provider-independent: it fixes the shape
 * every derived metric must carry and the precedence/expiry + parity rules
 * that keep surfaces honest. No provider data lives here.
 *
 *   7 PRIMARY BADGES (the `status.state`) + the DERIVED qualifier, and the
 *   7 UNDERLYING METADATA DIMENSIONS (precedence & expiry) — PDF p.4.
 *
 *   Precedence rules (PDF p.4, verbatim):
 *     • "Cached past expiry downgrades to Stale/Unavailable — never silently
 *        Live"
 *     • "Simulated never replaces observed market prices"
 *
 *   9-field registry (PDF p.5): every derived metric implements ALL nine.
 *
 *   Parity (PDF p.11 "Quote/Mood/D/E parity"): a single shared computation
 *   feeds every surface, so two surfaces can never show the same metric
 *   differently. `assertParity` is the mechanical guard; `deParity` is the
 *   concrete worked example (the overview's "0.00 D/E. Zero leverage" is a
 *   REAL value — a missing equity is NOT one).
 */

/* ------------------------------------------------------------------ */
/* 7 provenance states + the DERIVED qualifier                        */
/* ------------------------------------------------------------------ */

/**
 * The 7-state badge (PDF p.4/p.11 "7-state provenance"). DERIVED is a
 * separate *qualifier* on top of a state ("7-state badge + DERIVED
 * qualifier", PDF p.5), not an eighth state.
 *
 * The cadence-dimension values the PDF also prints inline ("Annual · Cycle ·
 * OK") belong to the `cadence` dimension, not to this badge set.
 */
export type ProvenanceState =
  | "LIVE"
  | "DELAYED"
  | "CACHED"
  | "STALE"
  | "REFERENCE"
  | "SIMULATED"
  | "UNAVAILABLE";

export const PROVENANCE_STATES: readonly ProvenanceState[] = [
  "LIVE",
  "DELAYED",
  "CACHED",
  "STALE",
  "REFERENCE",
  "SIMULATED",
  "UNAVAILABLE",
] as const;

export const PROVENANCE_STATE_COUNT = 7;

/** Derivation dimension value: DIRECT (observed as-is) or DERIVED (computed). */
export type Derivation = "DIRECT" | "DERIVED";

/* ------------------------------------------------------------------ */
/* 7 metadata dimensions                                               */
/* ------------------------------------------------------------------ */

export interface MetricDimensions {
  /** 1. Provenance — the provider / attribution identifier. */
  provenance: string;
  /** 2. Freshness. */
  freshness: "live" | "delayed" | "cached";
  /** 3. Value type. */
  valueType: "observed" | "reference" | "simulated" | "unavailable";
  /** 4. Cadence (annual status). */
  cadence: "annual" | "cycle" | "ok";
  /** 5. Derivation — direct/derived, with lineage for the derived case. */
  derivation: { kind: Derivation; lineage: string | null };
  /** 6. Observation age — ISO-8601 UTC timestamp. */
  observationAge: string;
  /** 7. Expiry — max permitted age in ms (null = no expiry bound). */
  expiry: number | null;
}

export const METRIC_DIMENSION_KEYS = [
  "provenance",
  "freshness",
  "valueType",
  "cadence",
  "derivation",
  "observationAge",
  "expiry",
] as const;

export const METRIC_DIMENSION_COUNT = 7;

/* ------------------------------------------------------------------ */
/* 9-field registry schema                                            */
/* ------------------------------------------------------------------ */

export interface MetricRegistryEntry {
  /** Stable, unique key shared across API & UI. */
  metric_id: string;
  /** Exact, reproducible calculation string. */
  formula: string;
  /** Required source observations & keys. */
  inputs: string[];
  /** Provider & attribution identifier. */
  source: string;
  /** ISO-8601 UTC; the OLDEST input governs. */
  as_of: string;
  /** Semantic calculation version. */
  version: string;
  /** Completeness metrics stored explicitly (resilience: { count_pct, weight_cov_pct }). */
  confidence: Record<string, number>;
  /** The 7-state badge + the DERIVED qualifier. */
  status: { state: ProvenanceState; derived: boolean };
  /** Known model constraints, shown in the tooltip. */
  limitations: string;
}

export const METRIC_REGISTRY_FIELDS = [
  "metric_id",
  "formula",
  "inputs",
  "source",
  "as_of",
  "version",
  "confidence",
  "status",
  "limitations",
] as const;

export const METRIC_REGISTRY_FIELD_COUNT = 9;

/**
 * Enforce the "every derived metric implements all 9 registry fields" rule.
 * Throws naming the missing/ill-formed fields; asserts the entry when all
 * nine are present and well-formed.
 */
export function assertMetricRegistry(
  e: Partial<MetricRegistryEntry>,
): asserts e is MetricRegistryEntry {
  const missing: string[] = [];
  const needs = (f: string, ok: boolean): void => {
    if (!ok) missing.push(f);
  };
  needs("metric_id", typeof e.metric_id === "string" && e.metric_id.length > 0);
  needs("formula", typeof e.formula === "string" && e.formula.length > 0);
  needs("inputs", Array.isArray(e.inputs));
  needs("source", typeof e.source === "string" && e.source.length > 0);
  needs("as_of", typeof e.as_of === "string" && e.as_of.length > 0);
  needs("version", typeof e.version === "string" && e.version.length > 0);
  needs(
    "confidence",
    e.confidence !== null && typeof e.confidence === "object",
  );
  needs(
    "status",
    e.status !== undefined &&
      typeof e.status === "object" &&
      PROVENANCE_STATES.includes((e.status as { state: ProvenanceState }).state),
  );
  needs("limitations", typeof e.limitations === "string");
  if (missing.length > 0) {
    throw new Error(
      `metric registry incomplete — missing/invalid fields: ${missing.join(", ")}`,
    );
  }
}

/* ------------------------------------------------------------------ */
/* Precedence & expiry                                                 */
/* ------------------------------------------------------------------ */

/** The oldest input timestamp governs `as_of` (PDF p.5, as_of field). */
export function oldestAsOf(isoTimestamps: string[]): string {
  if (isoTimestamps.length === 0) {
    throw new Error("oldestAsOf: at least one input timestamp is required");
  }
  let oldest = isoTimestamps[0];
  for (const t of isoTimestamps) {
    if (new Date(t).getTime() < new Date(oldest).getTime()) oldest = t;
  }
  return oldest;
}

export interface ResolveInput {
  dims: MetricDimensions;
  /** epoch-ms "now" for expiry arithmetic. */
  nowMs: number;
  /**
   * The precedence rule "Simulated never replaces observed market prices":
   * when both a simulated value and an observed value are present, the
   * observed one governs. Pass true when an observed value is available.
   */
  observedAlsoPresent?: boolean;
}

/**
 * Resolve the honest badge from the dimensions + clock, applying both
 * precedence rules:
 *   1. A cached value whose observation is older than its expiry downgrades
 *      to STALE (or UNAVAILABLE when it has no expiry bound) — it is never
 *      reported as a live/delayed observation.
 *   2. A simulated value is only the badge when no observed value is also
 *      present.
 * A `valueType: "unavailable"` dimension is always UNAVAILABLE.
 */
export function resolveProvenanceState(input: ResolveInput): ProvenanceState {
  const { dims, nowMs, observedAlsoPresent = false } = input;
  if (dims.valueType === "unavailable") return "UNAVAILABLE";

  if (dims.valueType === "simulated") {
    // Simulated never replaces observed market prices.
    return observedAlsoPresent ? "REFERENCE" : "SIMULATED";
  }

  // Observed / reference values carry a freshness.
  const obsMs = new Date(dims.observationAge).getTime();
  if (dims.freshness === "cached") {
    // An unknown or unparseable observation time cannot claim freshness, with
    // or without an expiry bound (NaN comparisons are false, so the bounded
    // branch must check the stamp explicitly rather than fall through to CACHED).
    if (!Number.isFinite(obsMs)) return "UNAVAILABLE";
    if (dims.expiry !== null) {
      // Cached past expiry downgrades to STALE — never silently Live.
      return nowMs - obsMs > dims.expiry ? "STALE" : "CACHED";
    }
    // No expiry bound: an uncapped cached value is only ever CACHED.
    return "CACHED";
  }

  if (dims.freshness === "delayed") return "DELAYED";
  if (dims.freshness === "live") {
    // A "live" claim still degrades to STALE past a bounded expiry.
    if (dims.expiry !== null && Number.isFinite(obsMs)) {
      return nowMs - obsMs > dims.expiry ? "STALE" : "LIVE";
    }
    return "LIVE";
  }
  return "CACHED";
}

/* ------------------------------------------------------------------ */
/* Parity (PDF p.11 "Quote/Mood/D/E parity")                          */
/* ------------------------------------------------------------------ */

export interface ParityResult<T> {
  ok: boolean;
  label: string;
  canonical: T;
  candidate: T;
}

/**
 * The parity guard: every surface's value for a metric must equal the single
 * canonical value the shared layer computed. This is the mechanical
 * enforcement of "one computation, every surface" — a surface-local literal
 * that has drifted from the shared value fails.
 */
export function assertParity<T>(
  label: string,
  canonical: T,
  candidate: T,
  eq: (a: T, b: T) => boolean = (a, b) => Object.is(a, b),
): ParityResult<T> {
  const ok = eq(canonical, candidate);
  if (!ok) {
    throw new Error(
      `parity violation [${label}]: surface value differs from the canonical ` +
        `shared value (canonical ${String(canonical)} vs candidate ` +
        `${String(candidate)})`,
    );
  }
  return { ok: true, label, canonical, candidate };
}

/**
 * D/E (Debt/Equity) parity — the concrete worked example of a shared derived
 * metric. The overview's "0.00 D/E. Zero leverage" is a REAL value (debt 0,
 * equity > 0); a missing or non-positive equity is UNAVAILABLE ("—"), never a
 * fabricated 0.00.
 */
export function deParity(
  totalDebt: number | null,
  shareholdersEquity: number | null,
): { value: number | null; display: string } {
  if (
    totalDebt === null ||
    shareholdersEquity === null ||
    !Number.isFinite(totalDebt) ||
    !Number.isFinite(shareholdersEquity)
  ) {
    return { value: null, display: "—" };
  }
  if (shareholdersEquity <= 0) {
    return { value: null, display: "—" };
  }
  const value = totalDebt / shareholdersEquity;
  return { value, display: value.toFixed(2) };
}
