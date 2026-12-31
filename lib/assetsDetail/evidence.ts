// lib/assetsDetail/evidence.ts — metric-level evidence records for the
// non-stock asset detail pages (task cross-asset-evidence-and-copy,
// 2027-01-01).
//
// The stock detail exposes per-metric evidence through `[data-evidence]`
// chips that open the shared drawer (components/ui/EvidenceDrawer) on the
// 9-field Metric Registry record (lib/stockDetail/evidence.ts — the 7
// dimensions + the value it labels). The bond and forex detail pages had no
// such triggers: this module builds the SAME record shape for those pages
// from what their wires ACTUALLY observed — the live-price entry the page
// already renders (hooks/useLivePrices → /api/prices → lib/livePrice), the
// pair registry's static legs, nothing else.
//
// Honesty rules this module keeps (C34/C35/C36):
//   - Every record is bound to the requested instrument (the builders take
//     the symbol and stamp it on every record).
//   - `observationAge` is the wire's OWN disclosed observation time
//     (PriceData.lastUpdated), never a fetch or serve time; a missing time
//     is the registry's empty-string sentinel and only ever appears on
//     UNAVAILABLE records.
//   - Fields with no upstream data are UNAVAILABLE records with their value
//     null and the reason in `limitations` — never 0, never a seed number,
//     never an invented observation.
//   - The bond status word is DERIVED BY the page's own presentation owner
//     (lib/bonds/quotePresentation — STALE past the monthly release cycle),
//     so the drawer and the page chips can never disagree; the forex status
//     maps the wire's presentation state through the same contract
//     (lib/pricePresentation), failing closed to UNAVAILABLE on any state
//     these wires do not carry.
//
// Pure — no React, no I/O, no clock reads (the display clock is an input).

import type { MetricDimensions, ProvenanceState } from "@/lib/lab/metricRegistry";
import type { StockEvidenceRecord } from "@/lib/stockDetail/evidence";
import {
  bondQuotePresentation,
  type BondQuotePresentation,
} from "@/lib/bonds/quotePresentation";
import { observedPrice, presentationState, sourceDisplayName, type PresentationState } from "@/lib/pricePresentation";
import { RELEASE_CYCLES } from "@/lib/macro/freshness";

/** The wire entry the pages observe — a structural subset of the client
 *  hook's PriceData (price/change/changePercent24h nullable by contract,
 *  lastUpdated = the server's ORIGINAL observation time, source/status
 *  verbatim from the wire). */
export interface ObservedQuoteEntry {
  price?: number | null;
  change?: number | null;
  changePercent24h?: number | null;
  lastUpdated?: string | null;
  source?: string | null;
  status?: string | null;
}

const DAY_MS = 86_400_000;

/** The wire's presentation state mapped onto the registry's badge word.
 *  research/derived/static never ride the bond/forex wires — an
 *  unrepresentable state fails closed to UNAVAILABLE (C2). */
function registryStateFromPresentation(state: PresentationState): ProvenanceState {
  switch (state) {
    case "live":
      return "LIVE";
    case "cached":
      return "CACHED";
    case "delayed":
      return "DELAYED";
    default:
      return "UNAVAILABLE";
  }
}

/** The 7 dimensions for an observed record (the stock contract's shape). */
function observedDimensions(input: {
  provenance: string;
  freshness: "live" | "cached" | "delayed";
  observedAtIso: string;
  expiry: number | null;
  derived?: { lineage: string };
}): MetricDimensions {
  return {
    provenance: input.provenance,
    freshness: input.freshness,
    valueType: "observed",
    cadence: "ok",
    derivation: input.derived ? { kind: "DERIVED", lineage: input.derived.lineage } : { kind: "DIRECT", lineage: null },
    observationAge: input.observedAtIso,
    expiry: input.expiry,
  };
}

/** The unavailable-record shape (the stock contract's sentinel: no
 *  observation time, no expiry bound, valueType unavailable). */
function unavailableDimensions(provenance: string, derived?: { lineage: string }): MetricDimensions {
  return {
    provenance,
    freshness: "delayed",
    valueType: "unavailable",
    cadence: "ok",
    derivation: derived ? { kind: "DERIVED", lineage: derived.lineage } : { kind: "DIRECT", lineage: null },
    observationAge: "",
    expiry: null,
  };
}

/** The reference-record shape: a static registry value (a pair's registry
 *  legs, if ever populated) is a REFERENCE, not an observation — it carries
 *  NO observation time (C35: never the wire's spot clock) and no expiry. */
function referenceDimensions(provenance: string, derived?: { lineage: string }): MetricDimensions {
  return {
    provenance,
    freshness: "cached",
    valueType: "reference",
    cadence: "ok",
    derivation: derived ? { kind: "DERIVED", lineage: derived.lineage } : { kind: "DIRECT", lineage: null },
    observationAge: "",
    expiry: null,
  };
}

/** The wire's disclosed observation time as a validated ISO string, or null. */
function observedIso(entry: ObservedQuoteEntry | null): string | null {
  const iso = entry?.lastUpdated;
  if (typeof iso !== "string" || !iso) return null;
  return Number.isFinite(Date.parse(iso)) ? iso : null;
}

/** The human-facing source label — the presentation owner's display name,
 *  or an explicit "not disclosed" when the wire carried none. */
function sourceLabel(entry: ObservedQuoteEntry | null): string {
  return entry?.source ? sourceDisplayName(entry.source) : "not disclosed";
}

export interface BondEvidenceInput {
  /** Registry symbol (IN10YS) — C34: every record is bound to ONE instrument. */
  symbol: string;
  /** The live-price entry the page observes (the yield rides `price`). */
  entry: ObservedQuoteEntry | null;
  /** Display clock — the same clock the page's staleness words use. */
  nowMs: number;
}

/**
 * The bond page's evidence records: the observed yield (the wire stores the
 * provider yield in the entry's price field — task bond-yield-label), the
 * YTM block (the SAME single observation), the day's change, and the
 * analytics no ingest observes (each an explicit UNAVAILABLE with its why).
 */
export function bondQuoteEvidenceRecords(input: BondEvidenceInput): StockEvidenceRecord[] {
  const { symbol, entry, nowMs } = input;
  const state = presentationState(entry);
  const yieldValue = observedPrice(entry);
  // ONE status owner: the page's own presentation helper decides the word
  // (LIVE / CACHED / STALE past the monthly release cycle / UNAVAILABLE).
  const quote: BondQuotePresentation = bondQuotePresentation(
    state,
    yieldValue,
    observedIso(entry),
    nowMs,
  );
  const status: ProvenanceState = quote.ytmState;
  const observed = yieldValue !== null;
  const provenance = entry?.source ?? "unknown";
  const iso = observedIso(entry);
  // The sanctioned staleness budget (lib/macro/freshness — the same cycle
  // the page's STALE rule and the macro card are judged by; not invented here).
  const expiry = RELEASE_CYCLES.monthlySeries * DAY_MS;
  const source = sourceLabel(entry);

  const yieldDims = observed
    ? observedDimensions({ provenance, freshness: state === "live" ? "live" : "cached", observedAtIso: iso ?? "", expiry })
    : unavailableDimensions(provenance);
  const stalenessNote =
    status === "STALE"
      ? "older than its release cycle — this is the last stored print, not a current quote"
      : status === "CACHED"
        ? "cached replay — the last stored print, not a fresh quote"
        : null;
  const yieldLimitations = [
    "the wire stores the provider's published yield in the quote price field — a single yield observation, not a two-sided quote",
    "no clean price, duration, coupon or spread rides this observation — those render Unavailable",
    ...(stalenessNote !== null ? [stalenessNote] : []),
  ];

  const changeValue = typeof entry?.change === "number" && Number.isFinite(entry.change) ? entry.change : null;

  return [
    {
      ...yieldDims,
      symbol,
      metric_id: "bond.yield",
      value: yieldValue,
      unit: "% per annum",
      source,
      limitations: yieldLimitations,
      status,
    },
    {
      ...yieldDims,
      symbol,
      metric_id: "bond.ytm",
      value: yieldValue,
      unit: "% per annum",
      source,
      limitations: [
        "the same single yield observation as the headline yield — the wire discloses no separately-computed YTM",
        ...(stalenessNote !== null ? [stalenessNote] : []),
      ],
      status,
    },
    {
      ...(changeValue !== null
        ? observedDimensions({ provenance, freshness: state === "live" ? "live" : "cached", observedAtIso: iso ?? "", expiry })
        : unavailableDimensions(provenance)),
      symbol,
      metric_id: "bond.change_1d",
      value: changeValue,
      unit: "pp",
      source,
      limitations:
        changeValue !== null
          ? ["yields move in percentage points — the day's move is the provider's own change field"]
          : ["no observed day change — a missing change is unavailability, never 0 pp"],
      status: changeValue !== null ? status : "UNAVAILABLE",
    },
    ...(
      [
        ["bond.clean_price", "no observed clean price — the static registry row carries none and no ingest observes one"],
        ["bond.modified_duration", "no observed modified duration — no ingest observes one"],
        ["bond.coupon", "no observed coupon — no ingest observes one"],
        ["bond.spread", "no observed spread — no ingest observes one"],
      ] as const
    ).map(([metric_id, why]) => ({
      ...unavailableDimensions(provenance),
      symbol,
      metric_id,
      value: null,
      unit: null,
      source,
      limitations: [why],
      status: "UNAVAILABLE" as const,
    })),
  ];
}

export interface ForexEvidenceInput {
  /** The wire symbol ('EUR/INR'). */
  symbol: string;
  baseCurrency: string;
  quoteCurrency: string;
  /** The pair registry's static legs (null since S0G-2 — no ingest observes them). */
  bid: number | null;
  ask: number | null;
  spread: number | null;
  /** The live-price entry the page observes (the spot rate rides `price`). */
  entry: ObservedQuoteEntry | null;
}

/**
 * The forex page's evidence records: the observed spot (a single rate — the
 * wire carries no legs), the 24h change, and the quote legs (bid/ask/spread
 * and the mid derived from them — each honestly UNAVAILABLE while no leg is
 * observed; C36: missing inputs propagate to the derived result as null).
 */
export function forexQuoteEvidenceRecords(input: ForexEvidenceInput): StockEvidenceRecord[] {
  const { symbol, baseCurrency, quoteCurrency, bid, ask, spread, entry } = input;
  const state = presentationState(entry);
  const spotValue = observedPrice(entry);
  const provenance = entry?.source ?? "unknown";
  const iso = observedIso(entry);
  const source = sourceLabel(entry);
  const status = registryStateFromPresentation(state);
  const unit = `${quoteCurrency} per 1 ${baseCurrency}`;
  // No forex freshness budget is asserted here: the wire's own LIVE/CACHED
  // word (decided against the transport's freshness window in lib/livePrice)
  // governs, and the record shows the observation's own time (C35/C38 — no
  // invented expiry).
  const spotDims =
    spotValue !== null
      ? observedDimensions({ provenance, freshness: state === "live" ? "live" : "cached", observedAtIso: iso ?? "", expiry: null })
      : unavailableDimensions(provenance);
  const changeValue = typeof entry?.changePercent24h === "number" && Number.isFinite(entry.changePercent24h)
    ? entry.changePercent24h
    : null;
  const legsObserved = bid !== null && ask !== null;
  const midStatus: ProvenanceState = legsObserved ? "REFERENCE" : "UNAVAILABLE";

  return [
    {
      ...spotDims,
      symbol,
      metric_id: "forex.spot_rate",
      value: spotValue,
      unit,
      source,
      limitations: [
        "the wire carries a single rate — no bid or ask legs ride this observation",
        ...(status === "CACHED" ? ["cached replay — the last stored rate, not a fresh quote"] : []),
      ],
      status,
    },
    {
      ...(changeValue !== null
        ? observedDimensions({ provenance, freshness: state === "live" ? "live" : "cached", observedAtIso: iso ?? "", expiry: null })
        : unavailableDimensions(provenance)),
      symbol,
      metric_id: "forex.change_24h",
      value: changeValue,
      unit: "%",
      source,
      limitations:
        changeValue !== null
          ? ["the provider's own 24h percent change on the same observation"]
          : ["no 24h change disclosed — a missing change is unavailability, never 0%"],
      status: changeValue !== null ? status : "UNAVAILABLE",
    },
    ...(
      [
        ["forex.bid", bid, "no observed quote leg — the pair registry carries none and the wire carries a single rate"],
        ["forex.ask", ask, "no observed quote leg — the pair registry carries none and the wire carries a single rate"],
        ["forex.spread", spread, "no observed spread — bid and ask are not observed"],
      ] as const
    ).map(([metric_id, value, why]): StockEvidenceRecord => {
      const legStatus: ProvenanceState = value !== null ? "REFERENCE" : "UNAVAILABLE";
      return {
        ...(value !== null ? referenceDimensions(provenance) : unavailableDimensions(provenance)),
        symbol,
        metric_id,
        value,
        unit,
        source,
        limitations: [why],
        status: legStatus,
      };
    }),
    {
      ...(legsObserved
        ? referenceDimensions(provenance, { lineage: "mid = (bid + ask) / 2 — from the pair registry's legs when both are observed" })
        : unavailableDimensions(provenance, { lineage: "mid = (bid + ask) / 2 — from the pair registry's legs when both are observed" })),
      symbol,
      metric_id: "forex.mid",
      value: legsObserved ? (bid! + ask!) / 2 : null,
      unit,
      source,
      limitations: legsObserved
        ? ["derived from the registry's bid and ask legs — not a wire observation"]
        : ["mid derives from bid and ask — neither is observed, so no mid is computed (C36: missing inputs propagate as null)"],
      status: midStatus,
    },
  ];
}

/** A [data-evidence] trigger: the drawer title and the record ids it opens. */
export interface EvidenceTrigger {
  title: string;
  records: readonly string[];
}

/** The bond page's trigger keys — every headline metric the page exposes. */
export const BOND_EVIDENCE_TRIGGERS: Readonly<Record<string, EvidenceTrigger>> = {
  "bond.yield": { title: "Observed bond yield evidence", records: ["bond.yield", "bond.change_1d"] },
  "bond.ytm": { title: "Yield to maturity (same observation)", records: ["bond.ytm"] },
  "bond.clean_price": { title: "Clean price evidence", records: ["bond.clean_price"] },
  "bond.modified_duration": { title: "Modified duration evidence", records: ["bond.modified_duration"] },
  "bond.coupon": { title: "Coupon evidence", records: ["bond.coupon"] },
  "bond.spread": { title: "Spread evidence", records: ["bond.spread"] },
};

/** The forex page's trigger keys — the observed rate and the quote legs. */
export const FOREX_EVIDENCE_TRIGGERS: Readonly<Record<string, EvidenceTrigger>> = {
  "forex.spot_rate": { title: "Observed FX rate evidence", records: ["forex.spot_rate", "forex.change_24h"] },
  "forex.quote_legs": { title: "Quote legs evidence", records: ["forex.bid", "forex.ask", "forex.spread", "forex.mid"] },
};

const TRIGGER_TABLES: ReadonlyArray<Readonly<Record<string, EvidenceTrigger>>> = [
  BOND_EVIDENCE_TRIGGERS,
  FOREX_EVIDENCE_TRIGGERS,
];

/**
 * Resolve a [data-evidence] key against the trigger tables and filter the
 * page's records to it. Unknown keys return null — the drawer never opens
 * on a key nothing registered (fail closed).
 */
export function evidenceRecordsForTrigger(
  records: readonly StockEvidenceRecord[],
  key: string,
): { title: string; records: StockEvidenceRecord[] } | null {
  for (const table of TRIGGER_TABLES) {
    const trigger = table[key];
    if (trigger === undefined) continue;
    return { title: trigger.title, records: records.filter((r) => trigger.records.includes(r.metric_id)) };
  }
  return null;
}
