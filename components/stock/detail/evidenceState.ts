/**
 * Evidence honesty (owner order 2026-12-31, token `evidence-honesty`): the state
 * and value type of every page-level evidence row on /stock/[symbol] come from
 * the ACTUAL record, the resolved field provenance and the feed status — seed
 * shows as seed, a failed feed as unavailable. Pure: the registry's vocabulary,
 * the scoring engine's field provenance and the shared fundamentals liveness
 * classifier are the only inputs, so ResearchEvidence, the Evidence & Filings
 * index and the peer table can never disagree (Rule 14).
 */
import type { ProvenanceState } from "@/lib/lab/metricRegistry";
import { fundamentalsLiveness, type FundamentalsProvenance } from "@/lib/liveFundamentals";
import type { ResolvedField, ResolvedStockMetrics } from "@/lib/scoring";

export type RegistryValueType = "observed" | "reference" | "simulated" | "unavailable";

export interface EvidenceFace {
  state: ProvenanceState;
  valueType: RegistryValueType;
  provenance: string;
  limitations: string;
}

export const SEED_PROVENANCE = "seed record (illustrative — not an observation)";
const LIVE_CAPTURE = "live capture (vendor fundamentals)";
const VENDOR_UNDATED = "vendor fundamentals (no publication timestamp disclosed)";

const face = (state: ProvenanceState, valueType: RegistryValueType, provenance: string, limitations = ""): EvidenceFace => ({ state, valueType, provenance, limitations });

/** What a derived field needs to be classified: its operands' provenance and,
 *  for P/B, which price the page used (`pbPriceBasis`). */
export type FieldContext = Pick<ResolvedStockMetrics, "fields"> & Partial<Pick<ResolvedStockMetrics, "pbPriceBasis">>;

/** One resolved field, under the project's own data-quality rule (lib/dataQuality):
 *  a live field WITH a provable date may be live (dated, within budget) or
 *  delayed; a live field WITHOUT one is DELAYED — an undated observation is
 *  never "live" and never unavailable (the record carries real observations;
 *  the delay is disclosed, never hidden). Seed (or anything that is not a live
 *  capture) is seed; a derived field follows its operands — a P/B computed
 *  from the seed price or the seed book value is seed, never "delayed". */
export function fieldEvidence(field: ResolvedField | null | undefined, context?: FieldContext): EvidenceFace {
  if (!field) return face("UNAVAILABLE", "unavailable", "—", "Field not resolved for this record.");
  if (field.source === "live") {
    return field.asOf
      ? face("DELAYED", "observed", LIVE_CAPTURE, "Vendor fundamentals; delayed by publication.")
      : face("DELAYED", "observed", VENDOR_UNDATED, "The vendor publishes no observation timestamp, so no freshness is claimed; the record is classed delayed (R1: no provable date, no freshness claim).");
  }
  if (field.source === "derived") {
    if (field.value === null) return face("UNAVAILABLE", "unavailable", "—", "Not derivable: a required input is missing. Never a fabricated zero.");
    if (!context) return face("UNAVAILABLE", "unavailable", "—", "A derived field's provenance follows its inputs; none were given, so nothing is claimed.");
    // P/B = price operand / book value per share. The price operand is the displayed
    // quote only when the page attested its freshness; otherwise it is the seed price.
    const operands = [
      context.pbPriceBasis === "displayed"
        ? face("DELAYED", "observed", "the displayed price")
        : face("SIMULATED", "simulated", SEED_PROVENANCE),
      fieldEvidence(context.fields.bvps),
    ];
    if (operands.some((o) => o.state === "SIMULATED")) return face("SIMULATED", "simulated", SEED_PROVENANCE, "Derived from the seed price and/or the seed book value — illustrative, not an observation.");
    if (operands.some((o) => o.state === "UNAVAILABLE")) return face("UNAVAILABLE", "unavailable", "—", "A required input of this ratio could not be resolved. Never a fabricated zero.");
    return face("DELAYED", "observed", "derived on the page from the displayed price and the observed book value", "A ratio computed from the record's resolved inputs; see the group's other fields for their provenance.");
  }
  return face("SIMULATED", "simulated", SEED_PROVENANCE, "Illustrative placeholder — not an observation.");
}

/** The fundamentals group the Evidence drawer covers, by engine field key. */
const FUNDAMENTAL_KEYS = ["pe", "pb", "roe", "de"] as const;
const FUNDAMENTAL_LABEL: Record<(typeof FUNDAMENTAL_KEYS)[number], string> = { pe: "P/E", pb: "P/B", roe: "ROE", de: "D/E" };
const EMPTY_FIELDS = {} as ResolvedStockMetrics["fields"];

interface Member {
  key: (typeof FUNDAMENTAL_KEYS)[number];
  derived: boolean;
  face: EvidenceFace;
}

const membersOf = (resolved: FieldContext | null | undefined): Member[] => {
  const fields = resolved?.fields ?? EMPTY_FIELDS;
  const ctx = { ...resolved, fields };
  return FUNDAMENTAL_KEYS.map((key) => ({ key, derived: fields[key]?.source === "derived", face: fieldEvidence(fields[key], ctx) }));
};

/** The fundamentals group. An OBSERVED input that is the seed makes the group
 *  the seed (disclosed, never averaged away); a page-derived ratio that falls
 *  back to a seed operand (P/B over the seed price) cannot demote the group on
 *  its own but is named in the limitations; otherwise the group follows its
 *  observed inputs. */
export function metricGroupEvidence(resolved: FieldContext | null | undefined): EvidenceFace {
  const members = membersOf(resolved);
  const observed = members.filter((m) => !m.derived);
  if (observed.some((m) => m.face.state === "SIMULATED")) return face("SIMULATED", "simulated", SEED_PROVENANCE, "At least one reported input is a seed value, so the group is not an observation. Per-field provenance is shown in the Fundamentals section.");
  if (observed.some((m) => m.face.state === "UNAVAILABLE")) return face("UNAVAILABLE", "unavailable", "—", "At least one input could not be resolved. Missing values render as — and never as zero.");
  const seedDerived = members.filter((m) => m.derived && m.face.state === "SIMULATED").map((m) => FUNDAMENTAL_LABEL[m.key]);
  const caveat = seedDerived.length
    ? `${seedDerived.join(", ")} on this page is derived from the seed registry price — illustrative, not an observation; the reported inputs are observed. `
    : "";
  return face("DELAYED", "observed", LIVE_CAPTURE, `${caveat}Vendor fundamentals and ratios derived from them; delayed by publication.`);
}

/** Per-field state words for the drawer's calculation cell, in group order. */
export function fieldSummary(resolved: FieldContext | null | undefined): string {
  return membersOf(resolved)
    .map((m) => `${FUNDAMENTAL_LABEL[m.key]} ${m.face.state === "SIMULATED" ? (m.derived ? "seed-derived" : "seed") : m.face.state === "DELAYED" || m.face.state === "LIVE" ? "observed" : "unavailable"}`)
    .join(" · ");
}

/** The latest capture time among the group's live fields, or null when none has one. */
export function latestCapture(resolved: FieldContext | null | undefined): string | null {
  const fields = resolved?.fields ?? EMPTY_FIELDS;
  const stamps = FUNDAMENTAL_KEYS.map((k) => fields[k]?.asOf).filter((s): s is string => typeof s === "string" && s.length > 0);
  return stamps.length ? stamps.sort().at(-1)! : null;
}

/** The fundamentals group as the server knows it from the record's data quality
 *  (the page's `dataQuality` is the overlay verdict for this symbol): seed
 *  quality means the vendor overlay is absent, so the group is the seed. */
export function metricFaceFromQuality(dataQuality: string): EvidenceFace {
  if (dataQuality === "seed") return face("SIMULATED", "simulated", SEED_PROVENANCE, "The live fundamentals overlay is absent for this record, so every ratio is the typed seed — illustrative, not an observation.");
  if (dataQuality === "live") return face("LIVE", "observed", LIVE_CAPTURE, "Vendor fundamentals and ratios derived from them.");
  if (dataQuality === "delayed") return face("DELAYED", "observed", LIVE_CAPTURE, "Vendor fundamentals and ratios derived from them; delayed by publication.");
  return face("UNAVAILABLE", "unavailable", "—", `No fundamentals are claimed for a record of data quality "${dataQuality}".`);
}

/** The Rishi assessment rows. A verdict exists only when the record's data quality
 *  allows one; on seed inputs nothing is produced and the reason is the seed. */
export function verdictEvidence(dataQuality: string, allowed: boolean): EvidenceFace {
  if (!allowed) {
    return dataQuality === "seed"
      ? face("UNAVAILABLE", "simulated", SEED_PROVENANCE, "No verdict is produced on seed inputs — illustrative placeholders, not observations.")
      : face("UNAVAILABLE", "unavailable", "—", `No verdict is produced for a record of data quality "${dataQuality}".`);
  }
  return face(dataQuality === "live" ? "LIVE" : "DELAYED", "observed", "framework scores over this record", "Simulated framework interpretations — not the investors' views, not advice.");
}

/** What the page knows about a fundamentals feed at a given moment. */
export type FeedStatus = "live" | "unavailable" | "unknown";

export function feedEvidence(status: FeedStatus, reason?: string | null): EvidenceFace {
  if (status === "live") return face("DELAYED", "observed", "Screener.in (live feed)", "Periodic company filings as served by the live feed; delayed by publication.");
  if (status === "unavailable") return face("UNAVAILABLE", "unavailable", "—", `Feed unavailable: ${reason ?? "live source unreachable"}. Nothing is shown in its place.`);
  return face("UNAVAILABLE", "unavailable", "—", "Feed status not yet reported — nothing is claimed before the feed answers.");
}

/** The part of a bulk-fundamentals entry the peer table needs (structural, so the
 *  API route's and the client hook's entry types both fit). */
export interface PeerBulk extends FundamentalsProvenance {
  pe?: number | null;
  roe?: number | null;
}

/** Where a peer-table ratio comes from: a live bulk value wins, otherwise the
 *  record's value is seed, otherwise there is nothing to show. */
export function peerRatioProvenance(bulk: PeerBulk | null | undefined, recordValue: unknown, key: "pe" | "roe" = "pe"): "live" | "seed" | "missing" {
  if (bulk && fundamentalsLiveness(bulk) === "live" && Number.isFinite(bulk[key])) return "live";
  return typeof recordValue === "number" && Number.isFinite(recordValue) ? "seed" : "missing";
}

/** The peers group from the provenance the table itself rendered on its P/E and
 *  ROE cells: seed if any cell is the seed (disclosed), otherwise live when any
 *  cell is, otherwise unavailable. */
export function peerFace(tally: { live: number; seed: number; missing: number }): EvidenceFace {
  const total = tally.live + tally.seed + tally.missing;
  if (total === 0) return face("UNAVAILABLE", "unavailable", "—", "The peer table has not loaded, so nothing is claimed for it yet.");
  if (tally.seed > 0) return face("SIMULATED", "simulated", SEED_PROVENANCE, `${tally.seed} P/E and ROE cell(s) in the table fall back to the seed record and are labelled seed there; ${tally.live} come from the live fundamentals feed. Prices and market caps are live only.`);
  if (tally.live > 0) return face("DELAYED", "observed", "live fundamentals feed + live batch prices", "Peer set from the stock record; every P/E and ROE comes from the live fundamentals feed and is delayed by publication. Missing values render as —.");
  return face("UNAVAILABLE", "unavailable", "—", "No P/E or ROE could be resolved for any peer; nothing is shown in their place.");
}

/** The state words the Evidence & Filings index shows for a face (the drawer shows
 *  the registry badge itself). */
export function evidenceStateText(f: EvidenceFace): string {
  switch (f.state) {
    case "SIMULATED": return "Seed — illustrative, not an observation";
    case "DELAYED": return "Delayed · observed";
    case "LIVE": return "Live · observed";
    default: return "Unavailable — nothing shown in its place";
  }
}

export const VALUE_TYPE_LABEL: Record<RegistryValueType, string> = { observed: "Observed", reference: "Reference", simulated: "Simulated", unavailable: "unavailable" };
