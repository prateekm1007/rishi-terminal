/**
 * lib/pulse/registry.ts — the nine-field registry entries (locked PDF p.5)
 * for every derived metric Economy Plus renders, so the shell's "9-Field
 * Metric Registry" drawer shows exactly what the page computes.
 *
 * Pure. Built from the SAME plotted points and payloads the page shows, so
 * the drawer and the page cannot disagree (rule 14 / parity). Every entry is
 * asserted against the registry contract before it leaves this module; a
 * metric whose inputs were not observed is published as UNAVAILABLE (the
 * metric exists, its value does not right now) rather than omitted.
 */
import { assertMetricRegistry, oldestAsOf, type MetricRegistryEntry, type ProvenanceState } from "@/lib/lab/metricRegistry";
import { RRG_LIMITATION } from "./rrg";
import type { YieldCurve, YieldPoint } from "./yieldCurve";

export const PULSE_METRIC_VERSION = "1.0.0";

const NOT_OBSERVED = "not observed";
const NOT_SOURCED = "not sourced";

/** Weakest input governs the badge: a spread of a fresh and a stale point is stale. */
const STATE_RANK: Record<ProvenanceState, number> = {
  LIVE: 0,
  DELAYED: 1,
  CACHED: 2,
  STALE: 3,
  REFERENCE: 4,
  SIMULATED: 5,
  UNAVAILABLE: 6,
};

export function weakestState(states: readonly ProvenanceState[]): ProvenanceState {
  return states.reduce<ProvenanceState>((weakest, s) => (STATE_RANK[s] > STATE_RANK[weakest] ? s : weakest), "LIVE");
}

/** as_of: the OLDEST observed input governs; with no stamp at all, say so. */
function oldestOrNotObserved(stamps: ReadonlyArray<string | null | undefined>): string {
  const present = stamps.filter((s): s is string => typeof s === "string" && s.length > 0 && Number.isFinite(Date.parse(s)));
  return present.length > 0 ? oldestAsOf(present) : NOT_OBSERVED;
}

function spreadEntry(
  metricId: string,
  formula: string,
  a: YieldPoint | null | undefined,
  b: YieldPoint | null | undefined,
  inputIds: readonly [string, string],
  limitations: string,
): MetricRegistryEntry {
  const observed = [a, b].filter((p): p is YieldPoint => p !== null && p !== undefined);
  const state: ProvenanceState = observed.length === 2 ? weakestState(observed.map((p) => p.state)) : "UNAVAILABLE";
  const source = Array.from(new Set(observed.map((p) => p.source).filter((s): s is string => typeof s === "string" && s.length > 0)));
  const entry: MetricRegistryEntry = {
    metric_id: metricId,
    formula,
    inputs: [...inputIds],
    source: source.length > 0 ? source.join(" / ") : "quote surface /api/prices",
    as_of: oldestOrNotObserved(observed.map((p) => p.observedAt)),
    version: PULSE_METRIC_VERSION,
    confidence: { inputs_observed_pct: Math.round((observed.length / 2) * 100) },
    status: { state, derived: true },
    limitations,
  };
  assertMetricRegistry(entry);
  return entry;
}

export interface PulseRegistryInput {
  /** The plotted curve (points the page draws — an UNAVAILABLE verdict is already excluded). */
  curve: YieldCurve;
  /** The four-quadrant board: how many sectors were placed, over which benchmark, observed when. */
  rotation: { placed: number; benchmark: string | null; observedAt: string | null };
  /** Observation stamps of the inputs the lens reads were anchored to. */
  lensStamps: ReadonlyArray<string | null | undefined>;
}

export function pulseRegistryEntries(input: PulseRegistryInput): MetricRegistryEntry[] {
  const { curve } = input;
  const ten = (t: YieldPoint["tenor"]) => curve.us.find((p) => p.tenor === t) ?? null;
  const us10 = ten("10Y");
  const us2 = ten("2Y");

  const rotation: MetricRegistryEntry = {
    metric_id: "pulse.rotation.board",
    formula:
      "x = sector day change − NIFTY 50 day change; y = sector open→last move − NIFTY 50 open→last move (both in percentage points); quadrant by the signs of x and y",
    inputs: ["NSE sector indices (/api/pulse/breadth)", "NIFTY 50"],
    source: "NSE allIndices via /api/pulse/breadth",
    as_of: oldestOrNotObserved([input.rotation.observedAt]),
    version: PULSE_METRIC_VERSION,
    confidence: { sectors_placed: input.rotation.placed },
    status: { state: input.rotation.placed > 0 ? "SIMULATED" : "UNAVAILABLE", derived: true },
    limitations: RRG_LIMITATION,
  };
  assertMetricRegistry(rotation);

  const lens: MetricRegistryEntry = {
    metric_id: "pulse.lens.reads",
    formula:
      "Templated read over the observed US 10Y, US 2Y, USD/INR (level and day change), Market Mood score and the leading / lagging sector; any missing input reads 'not observed right now'",
    inputs: ["US10Y", "US2Y", "USD/INR", "Market Mood", "NSE sector indices"],
    source: "Observed values published on this page (each carries its own entry and stamp)",
    as_of: oldestOrNotObserved(input.lensStamps),
    version: PULSE_METRIC_VERSION,
    confidence: { lenses: 3 },
    status: { state: "SIMULATED", derived: true },
    limitations:
      "Illustrative persona read of observed values — a description of what the data shows, not a real person's view and not advice. No forecast is produced.",
  };
  assertMetricRegistry(lens);

  const fxMatrix: MetricRegistryEntry = {
    metric_id: "pulse.fx.sensitivity",
    formula:
      "Editorial estimate of the change in sector earnings for a 1% move in USD/INR (one column for a weaker INR, one for a stronger INR); the shock slider scales the column linearly with the slider position",
    inputs: ["Currency Sensitivity Matrix (published editorial table)"],
    source: "Published matrix on this page (editorial)",
    as_of: NOT_SOURCED,
    version: PULSE_METRIC_VERSION,
    confidence: { sectors: 5 },
    status: { state: "REFERENCE", derived: false },
    limitations:
      "Heuristic, not a measured elasticity and not a forecast. The matrix records no publication date, so its as_of is 'not sourced'.",
  };
  assertMetricRegistry(fxMatrix);

  return [
    spreadEntry(
      "pulse.yield.2s10s",
      "US 10Y yield − US 2Y yield (percentage points)",
      us10,
      us2,
      ["US10Y", "US2Y"],
      "Yields are daily series, so a weekend or holiday gap is normal; a point older than 4 days is STALE. Not a forecast.",
    ),
    spreadEntry(
      "pulse.yield.inUs10y",
      "India 10Y yield − US 10Y yield (percentage points)",
      curve.in10y,
      us10,
      ["IN10YS", "US10Y"],
      "The India 10Y is an ETF-proxy yield on the provider's DERIVED path; the spread is only as current as its oldest input. Not a forecast.",
    ),
    rotation,
    lens,
    fxMatrix,
  ];
}
