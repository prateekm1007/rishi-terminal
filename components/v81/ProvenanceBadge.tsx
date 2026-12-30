import type { ReactNode } from "react";
import type { Derivation, ProvenanceState } from "@/lib/lab/metricRegistry";
import { PROVENANCE_STATES } from "@/lib/lab/metricRegistry";
import type { PresentationState } from "@/lib/pricePresentation";

/**
 * <ProvenanceBadge> — the ONE v8.1 seven-state provenance badge (locked PDF
 * p.4: Live · Delayed · Cached · Stale · Reference · Simulated · Unavailable)
 * with the DERIVED qualifier kept as a qualifier, never an eighth state.
 *
 * The state set is the Phase 0 registry's (`lib/lab/metricRegistry.ts`), so
 * the badge, the Metric Registry drawer and every calculation surface agree
 * by construction (rule 14 — one owner of the vocabulary). Legacy
 * `PresentationState` values map in through `provenanceStateFromPresentation`
 * so the older ProvenanceChip / StatusBadge families never disagree with it.
 */

const BADGE_CLASS: Record<ProvenanceState, string> = {
  LIVE: "b-em",
  DELAYED: "b-sky",
  CACHED: "b-sky",
  STALE: "b-am",
  REFERENCE: "b-nt",
  SIMULATED: "b-pu",
  UNAVAILABLE: "b-nt",
};

export function provenanceBadgeClass(state: ProvenanceState): string {
  return BADGE_CLASS[state];
}

/**
 * Map the shared price-presentation state (lib/pricePresentation — the
 * owner of LIVE/CACHED/DERIVED/STATIC/UNAVAILABLE on market surfaces) onto
 * the registry's seven states. "research" is a delayed, vendor-labelled
 * observation and renders DELAYED like its source; "static" is reference
 * data; "derived" is a qualifier, so its base state is the observation it
 * was computed from — callers that know the base pass it explicitly.
 */
export function provenanceStateFromPresentation(
  state: PresentationState,
  derivedBase: ProvenanceState = "CACHED",
): ProvenanceState {
  switch (state) {
    case "live":
      return "LIVE";
    case "delayed":
    case "research":
      return "DELAYED";
    case "cached":
      return "CACHED";
    case "derived":
      return derivedBase;
    case "static":
      return "REFERENCE";
    default:
      return "UNAVAILABLE";
  }
}

export function ProvenanceBadge({
  state,
  derivation,
  label,
  title,
  className = "",
}: {
  state: ProvenanceState;
  /** DERIVED is rendered as a separate qualifier chip next to the state. */
  derivation?: Derivation;
  /** Optional override of the visible state word (defaults to the state). */
  label?: string;
  /** Tooltip text — the expiry / age rule the state encodes. */
  title?: string;
  className?: string;
}) {
  if (process.env.NODE_ENV !== "production" && !PROVENANCE_STATES.includes(state)) {
    throw new Error(`ProvenanceBadge: unknown state '${String(state)}'`);
  }
  return (
    <span className={`v81-badge-pair ${className}`.trim()} style={{ display: "inline-flex", gap: 4, flexWrap: "wrap" }}>
      <span className={`badge ${BADGE_CLASS[state]}`} data-provenance-state={state} title={title}>
        {label ?? state}
      </span>
      {derivation === "DERIVED" ? (
        <span className="badge b-nt" data-provenance-derived="true" title="Computed here from labelled inputs — not an observed value">
          DERIVED
        </span>
      ) : null}
    </span>
  );
}

/** A value with its provenance rendered together — the common KPI pattern. */
export function ProvenancedValue({
  state,
  derivation,
  children,
}: {
  state: ProvenanceState;
  derivation?: Derivation;
  children: ReactNode;
}) {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
      {children}
      <ProvenanceBadge state={state} derivation={derivation} />
    </span>
  );
}
