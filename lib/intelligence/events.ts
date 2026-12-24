// lib/intelligence/events.ts (INT-A3, roadmap item A3) — THE EVENT MODEL:
// the deterministic event projection.
//
// Roadmap binding (docs/INTELLIGENCE_ROADMAP.md, founder-ratified
// 2026-10-08): one roadmap item, one PR. A3 is the CLOSED event
// vocabulary + the PURE projection of PA2's observation_state_log rows
// into typed events. The deterministic materiality ENGINE is A4
// (lib/intelligence/materiality.ts, its own PR): A3's event carries the
// transition verbatim; A4 classifies its magnitude. Events are derived
// views — never a second history system (founder direction 15):
// observation_state_log is the single temporal memory; nothing here is
// persisted, and the insight cache/change-key layer (later Phase-A items)
// derives its keys FROM these events.
//
// What this module is:
//   - the ONE event vocabulary + projection (rule 14): StateLogRow in,
//     IntelligenceEvent out; nothing else invents event categories;
//   - pure functions only — no I/O, no clocks, no randomness, no model
//     calls. `projectEvents(rows)` is a deterministic function of its
//     input;
//   - the event's observation confidence is DETERMINISTIC, derived from
//     the closed source-state vocabulary (the server decides, never the
//     model).
//
// What this module is NOT:
//   - a materiality engine (A4; an A3 event carries no magnitude
//     opinion — pinned by test);
//   - an AI path: no provider, no prompt, no synthesis. Events feed the
//     bounded loop as already-classified inputs;
//   - a persistence layer: no table, no writer, no reader.

import type { StateLogRow, StateSourceState } from "./stateLog";
import type { FilingRecord, QuoteVerification } from "@/lib/filings/types";
import { isValidSha256Hex } from "@/lib/filings/verifier";
import { filingEventField, filingEventId } from "@/lib/filings/evidence";

// ── the closed event vocabulary (founder direction 19 — exact) ──────────────

export const EVENT_CATEGORIES = [
  "PRICE",
  "VOLUME",
  "EARNINGS",
  "GUIDANCE",
  "FILING",
  "MANAGEMENT",
  "OWNERSHIP",
  "CORPORATE_ACTION",
  "VALUATION",
  "FUNDAMENTAL",
  "TECHNICAL",
  "MACRO",
  "SECTOR",
  "PORTFOLIO",
] as const;
export type EventCategory = (typeof EVENT_CATEGORIES)[number];

/**
 * The field → category projection table. CLOSED: a state-log field with
 * no mapping projects to NO event (fail-closed to silence — never a
 * mis-categorized event). A3 ships the mappings for the fields PA2's
 * quote writer actually logs; fundamentals/earnings/… mappings are added
 * by the PRs that add those writers (a mapping without a producer is a
 * lie about coverage).
 */
const FIELD_CATEGORY: Readonly<Record<string, EventCategory>> = {
  price: "PRICE",
  change: "PRICE", // the intraday change datum of the price observation
  volume24h: "VOLUME",
};

// ── event confidence (deterministic, from the closed source-state
//    vocabulary — the server decides, never the model) ──────────────────────

export type EventConfidence = "high" | "moderate" | "low";

/**
 * PA2's source state → the event's observation confidence. Closed map:
 *   live → high; live-undated → moderate (real, but the upstream
 *   disclosed no observation time); derived → moderate; seed → low
 *   (reference data, may be stale); unavailable → low.
 * Total over the closed vocabulary on purpose: `projectEvent` refuses
 * seed rows before confidence is ever assigned (see
 * NON_OBSERVATION_STATES), so the `seed → low` branch is unreachable
 * from the projection — it exists so this exported map stays total and
 * deterministic for every consumer of the shared source-state
 * vocabulary (evidence/UI layers, A4), never improvised at a call site.
 */
export function eventConfidenceOf(sourceState: StateSourceState): EventConfidence {
  switch (sourceState) {
    case "live":
      return "high";
    case "live-undated":
    case "derived":
      return "moderate";
    case "seed":
    case "unavailable":
      return "low";
  }
}

// ── the event ──────────────────────────────────────────────────────────────

export interface IntelligenceEvent {
  /** Deterministic identity: `evt:<CATEGORY>:<changeId>` — collision-free
   *  by construction (changeId is UNIQUE in observation_state_log). */
  id: string;
  category: EventCategory;
  entity: string;
  field: string;
  unit: string;
  /** The upstream's own observation clock, carried verbatim from the
   *  state log — null when the upstream disclosed none (never
   *  fabricated, G4B). */
  observedAt: string | null;
  /** When THIS platform recorded the transition (our clock). */
  recordedAt: string;
  source: string;
  sourceState: StateSourceState;
  oldValue: unknown;
  newValue: unknown;
  confidence: EventConfidence;
  /** Evidence references: the state-log changeIds backing this event
   *  (one per projected row in A3's 1:1 projection). */
  evidenceRefs: string[];
}

/**
 * Source states that NEVER project to events (founder round-28
 * directions 6–7: "seed-derived state → no event"). The state LOG is
 * temporal MEMORY — future reference writers (fundamentals, master
 * data) may legitimately append seed-sourced transitions there for
 * traceability. The EVENT stream is the OBSERVATION stream: it is what
 * A4 materiality classifies and what AI-synthesis eligibility feeds on.
 * A seed row is reference data, not an observation — projecting it
 * would launder placeholder data into the intelligence stream (the
 * B-04 sin at the substrate level). Refused here, fail-closed.
 */
const NON_OBSERVATION_STATES: ReadonlySet<StateSourceState> = new Set(["seed"]);

/**
 * Project ONE state-log row into an event, or null when the row's field
 * has no category mapping (no event — never a mis-categorized one) or
 * the row is not an observation (seed-derived state). Pure: no I/O, no
 * clocks, no randomness.
 */
export function projectEvent(row: StateLogRow): IntelligenceEvent | null {
  const category = FIELD_CATEGORY[row.field];
  if (!category) return null;
  if (NON_OBSERVATION_STATES.has(row.sourceState)) return null;
  return {
    id: `evt:${category}:${row.changeId}`,
    category,
    entity: row.entity,
    field: row.field,
    unit: row.unit,
    observedAt: row.observedAt,
    recordedAt: row.recordedAt,
    source: row.source,
    sourceState: row.sourceState,
    oldValue: row.oldValue,
    newValue: row.newValue,
    confidence: eventConfidenceOf(row.sourceState),
    evidenceRefs: [row.changeId],
  };
}

/** Project many rows (order preserved, unmapped fields dropped). Pure. */
export function projectEvents(rows: readonly StateLogRow[]): IntelligenceEvent[] {
  const out: IntelligenceEvent[] = [];
  for (const row of rows) {
    const evt = projectEvent(row);
    if (evt) out.push(evt);
  }
  return out;
}

// ── D4B: the FILING event producer (B-32 — FILING existed in the closed
//    vocabulary with no code emitting it; this is that producer) ────────────
//
// Scope discipline (one item, one PR): this projection covers exactly ONE
// transition — a filing's ARRIVAL as evidenced by a VERIFIED quote
// (lib/filings/verifier). It is PURE and deterministic like the rest of
// this module: no I/O, no clocks, no randomness; the caller supplies the
// filing record and the verifier's result, both already computed.
//
// Mapping decisions (each derived, none invented):
//   - entity: `stock:<symbol>` — the same entity vocabulary the quote
//     writer uses (stateLog.buildQuoteTransitions), so filing events and
//     price events aggregate under one entity key.
//   - field: `filing:<sha256-prefix-16>` (lib/filings/evidence
//     filingEventField) — closed, collision-free over distinct filings.
//   - observedAt: null — a filing record carries a PUBLICATION date, not
//     an upstream observation clock; the honest null, never fabricated
//     (G4B). The publication date rides recordedAt, verbatim.
//   - source: the filing's url (its provenance, carried verbatim);
//     sourceState "live" — the quote was verified against the raw bytes
//     by code (the strongest observation state this platform has).
//   - oldValue null -> newValue sha256: the transition is the filing's
//     arrival in the temporal memory vocabulary (first sighting; a
//     second verified sighting of the same sha256 is the SAME event id,
//     idempotent by construction — rule 11).
//   - evidenceRefs: [sha256] — the filing's own identity is the evidence
//     reference (the verifier's verified result names it verbatim).
//
// GUIDANCE stays UNWIRED (the module's own rule: a mapping without a
// producer is a lie about coverage). Whether a verified quote is
// guidance vocabulary is a CLASSIFICATION judgment no D4B producer is
// entitled to make — emit FILING only; a GUIDANCE producer requires a
// pre-registered vocabulary mapping in its own PR.

/**
 * Project ONE verified filing quote into a FILING event, or null
 * fail-closed: a not_found verification (hash_mismatch / empty_filing /
 * page_out_of_range / quote_not_verbatim — "Not found in filings", a
 * VALID outcome) NEVER projects, and an invalid record sha256 never
 * projects. Pure: no I/O, no clocks, no randomness.
 */
export function projectFilingEvent(
  record: FilingRecord,
  verification: QuoteVerification,
): IntelligenceEvent | null {
  if (verification.status !== "verified") return null;
  if (!isValidSha256Hex(record.sha256)) return null;
  if (verification.sha256 !== record.sha256) return null;
  if (verification.symbol !== record.symbol) return null;
  return {
    id: filingEventId(record),
    category: "FILING",
    entity: `stock:${record.symbol}`,
    field: filingEventField(record),
    unit: "quote",
    observedAt: null,
    recordedAt: record.publishedAt,
    source: record.url,
    sourceState: "live",
    oldValue: null,
    newValue: record.sha256,
    confidence: "high",
    evidenceRefs: [record.sha256],
  };
}

/** Project many (record, verification) pairs (order preserved, not_found
 *  and invalid pairs dropped). Pure. */
export function projectFilingEvents(
  pairs: ReadonlyArray<{ record: FilingRecord; verification: QuoteVerification }>,
): IntelligenceEvent[] {
  const out: IntelligenceEvent[] = [];
  for (const { record, verification } of pairs) {
    const evt = projectFilingEvent(record, verification);
    if (evt) out.push(evt);
  }
  return out;
}
