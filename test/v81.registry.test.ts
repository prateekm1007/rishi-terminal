/**
 * Phase 0 · slice v81-0.3 — 9-field Metric Registry + 7 dims + 7-state
 * badge + precedence/expiry + Quote/Mood/D/E parity (locked PDF p.4 "RData
 * Truth Layer", p.5 "FORMAL 9-FIELD METRIC REGISTRY SCHEMA", p.11
 * "Quote/Mood/D/E parity"). All fixtures are the PDF's own contract, not
 * prototype data.
 */
import { describe, expect, it } from "vitest";
import {
  assertMetricRegistry,
  assertParity,
  deParity,
  METRIC_DIMENSION_COUNT,
  METRIC_DIMENSION_KEYS,
  METRIC_REGISTRY_FIELDS,
  oldestAsOf,
  PROVENANCE_STATE_COUNT,
  PROVENANCE_STATES,
  resolveProvenanceState,
  type MetricDimensions,
  type MetricRegistryEntry,
} from "@/lib/lab/metricRegistry";

function fullDims(over: Partial<MetricDimensions> = {}): MetricDimensions {
  return {
    provenance: "tcs",
    freshness: "cached",
    valueType: "observed",
    cadence: "ok",
    derivation: { kind: "DIRECT", lineage: null },
    observationAge: "2026-12-29T10:00:00Z",
    expiry: 900_000, // 15 min
    ...over,
  };
}

function fullEntry(): MetricRegistryEntry {
  return {
    metric_id: "portfolio.resilience.v1",
    formula: "Σ w_renorm(i) × norm_i (clamped 0–100)",
    inputs: ["liquidity", "dd_2008", "sector_pct", "stock_pct", "hhi", "vol_1y"],
    source: "holding_positions + market_cache + stress_map_v1",
    as_of: "2026-12-29T10:00:00Z",
    version: "1.0.0",
    confidence: { count_pct: 83.33, weight_cov_pct: 85.0 },
    status: { state: "CACHED", derived: true },
    limitations: "Excludes 1Y vol (unavailable); sample stress map",
  };
}

describe("9-field registry — every derived metric carries all nine", () => {
  it("a complete entry passes the assertion", () => {
    expect(() => assertMetricRegistry(fullEntry())).not.toThrow();
  });

  it.each([
    "metric_id",
    "formula",
    "inputs",
    "source",
    "as_of",
    "version",
    "confidence",
    "status",
    "limitations",
  ] as const)("dropping %s is refused and named", (field) => {
    const e = fullEntry();
    delete (e as unknown as Record<string, unknown>)[field];
    expect(() => assertMetricRegistry(e as Partial<MetricRegistryEntry>)).toThrow(
      new RegExp(field),
    );
  });

  it("the nine field names and the seven dims are the PDF's, exactly", () => {
    expect(METRIC_REGISTRY_FIELDS).toHaveLength(9);
    expect(METRIC_REGISTRY_FIELDS[0]).toBe("metric_id");
    expect(METRIC_REGISTRY_FIELDS[8]).toBe("limitations");
    expect(METRIC_DIMENSION_KEYS).toHaveLength(METRIC_DIMENSION_COUNT);
    expect(METRIC_DIMENSION_COUNT).toBe(7);
    expect(METRIC_DIMENSION_KEYS[0]).toBe("provenance");
    expect(METRIC_DIMENSION_KEYS[6]).toBe("expiry");
  });

  it("the 7-state badge is the PDF's, in the PDF's order", () => {
    expect(PROVENANCE_STATES).toHaveLength(PROVENANCE_STATE_COUNT);
    expect(PROVENANCE_STATE_COUNT).toBe(7);
    expect(PROVENANCE_STATES).toEqual([
      "LIVE",
      "DELAYED",
      "CACHED",
      "STALE",
      "REFERENCE",
      "SIMULATED",
      "UNAVAILABLE",
    ]);
    // DERIVED is a qualifier, not an eighth state.
    expect(PROVENANCE_STATES).not.toContain("DERIVED" as never);
  });
});

describe("as_of precedence — the oldest input governs", () => {
  it("returns the earliest of many", () => {
    expect(
      oldestAsOf([
        "2026-12-29T10:00:00Z",
        "2026-12-29T09:00:00Z",
        "2026-12-29T11:00:00Z",
      ]),
    ).toBe("2026-12-29T09:00:00Z");
  });

  it("refuses an empty input set (no silent default)", () => {
    expect(() => oldestAsOf([])).toThrow();
  });
});

describe("precedence & expiry rules (PDF p.4, verbatim)", () => {
  it("a cached value past its expiry downgrades to STALE — never silently Live", () => {
    const nowMs = new Date("2026-12-29T10:00:00Z").getTime() + 3_600_000; // 1h later
    expect(resolveProvenanceState({ dims: fullDims(), nowMs })).toBe("STALE");
  });

  it("a cached value within its expiry stays CACHED", () => {
    const nowMs = new Date("2026-12-29T10:00:00Z").getTime() + 60_000; // 1min later
    expect(resolveProvenanceState({ dims: fullDims(), nowMs })).toBe("CACHED");
  });

  it("a cached value with no usable observation time cannot claim freshness — UNAVAILABLE even with an expiry bound", () => {
    const nowMs = new Date("2026-12-29T10:00:00Z").getTime() + 60_000;
    // missing stamp
    expect(resolveProvenanceState({ dims: fullDims({ observationAge: "" }), nowMs })).toBe("UNAVAILABLE");
    // unparseable stamp
    expect(resolveProvenanceState({ dims: fullDims({ observationAge: "not a date" }), nowMs })).toBe("UNAVAILABLE");
    // positive control: the unbounded branch already refuses to claim freshness
    expect(resolveProvenanceState({ dims: fullDims({ observationAge: "", expiry: null }), nowMs })).toBe("UNAVAILABLE");
  });

  it("a live value past a bounded expiry also degrades to STALE", () => {
    const dims = fullDims({ freshness: "live" });
    const past = new Date("2026-12-29T10:00:00Z").getTime() + 3_600_000;
    expect(resolveProvenanceState({ dims, nowMs: past })).toBe("STALE");
  });

  it("Simulated NEVER replaces observed market prices (observed wins)", () => {
    const sim = fullDims({ valueType: "simulated", freshness: "live" });
    expect(
      resolveProvenanceState({ dims: sim, nowMs: Date.now(), observedAlsoPresent: true }),
    ).toBe("REFERENCE");
    // with no observed value present, the simulated value is honest SIMULATED
    expect(
      resolveProvenanceState({ dims: sim, nowMs: Date.now(), observedAlsoPresent: false }),
    ).toBe("SIMULATED");
  });

  it("an unavailable value type is always UNAVAILABLE", () => {
    expect(
      resolveProvenanceState({
        dims: fullDims({ valueType: "unavailable" }),
        nowMs: Date.now(),
      }),
    ).toBe("UNAVAILABLE");
  });

  it("a delayed value stays DELAYED", () => {
    const dims = fullDims({ freshness: "delayed" });
    expect(resolveProvenanceState({ dims, nowMs: Date.now() })).toBe("DELAYED");
  });
});

describe("D/E parity — the concrete worked example (PDF p.6 overview)", () => {
  it("0.00 D/E for a genuine zero-leverage balance sheet is a REAL value", () => {
    const r = deParity(0, 500_000_000);
    expect(r.value).toBe(0);
    expect(r.display).toBe("0.00");
  });

  it("computes the ratio and renders it to 2 decimals", () => {
    expect(deParity(100, 50)).toEqual({ value: 2, display: "2.00" });
    expect(deParity(50, 200)).toEqual({ value: 0.25, display: "0.25" });
  });

  it("a missing or non-positive equity is UNAVAILABLE — never a fabricated 0.00", () => {
    for (const [d, e] of [
      [null, 500],
      [50, null],
      [50, 0],
      [50, -10],
    ] as const) {
      expect(deParity(d as number | null, e as number | null)).toEqual({
        value: null,
        display: "—",
      });
    }
  });
});

describe("parity guard — one computation, every surface", () => {
  it("accepts a surface value that equals the canonical shared value", () => {
    const canonical = deParity(100, 50).value; // the shared layer
    const surface = deParity(100, 50).value; // a surface calling the same fn
    expect(assertParity("D/E", canonical, surface).ok).toBe(true);
  });

  it("refuses a surface-local literal that drifted from the shared value", () => {
    const canonical = deParity(100, 50).value; // 2
    expect(() => assertParity("D/E", canonical, 2.000001)).toThrow(/parity violation/);
  });

  it("supports a caller-supplied equality (e.g. a numeric tolerance)", () => {
    const near = 2.0000001;
    expect(
      assertParity("D/E", 2, near, (a, b) => Math.abs(a - b) < 1e-6).ok,
    ).toBe(true);
  });

  // Pin that a hardcoded prototype-style mood literal is NOT silently equal to
  // a canonical shared value — the whole point of the parity gate.
  it("a hardcoded literal diverging from the shared value is a violation, not a default", () => {
    const sharedMood = 0.58; // e.g. computed by the shared layer from providers
    const hardcodedPrototypeMood = 0.28; // the banned prototype example (illustrative)
    expect(() => assertParity("Mood", sharedMood, hardcodedPrototypeMood)).toThrow(
      /parity violation \[Mood\]/,
    );
  });
});
