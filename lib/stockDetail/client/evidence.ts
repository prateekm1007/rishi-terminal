// lib/stockDetail/client/evidence.ts — v88 Stock Detail workspace (PURE, client-safe).
//
// The Evidence Drawer's record model: ONE shape for every metric group, carrying
// the registry's 7 metadata dimensions (provenance, freshness, value type,
// cadence, derivation, observation age, expiry — lib/lab/metricRegistry).
//
// Two producers, one consumer:
//   - `fromStockEvidence` / `evidenceForGroup`: the bundle's own
//     `StockEvidenceRecord[]` (quote, 52-week range, chart, technicals) — the
//     7 dimensions arrive computed server-side and are passed through untouched.
//   - `sourcedRecord`: the fundamentals group, whose values come from the
//     EXISTING resolution (`ResolvedStockMetrics.sourced`, the MetricsPanel data
//     path). The fundamentals source discloses fewer dimensions; every one it
//     does not disclose is stated as "not disclosed" — never guessed.
// `import type` only for the bundle contract — no server-only module is reached.
//
// LOADED LAZILY. Every record builder lives here and here only, and this module
// is reached from the lazy blocks (the Evidence drawer, the chart, the rail), so
// the page's FIRST LOAD ships descriptors only (`EvidenceRequest` — a type, plus
// the tiny `import type` of it) and the drawer builds the records when it opens.
// Budget context: /stock/[symbol] is ratcheted at 171.18 kB + 2 kB gzip
// (scripts/bundleBudget.ts); shipping these builders with the page cost ~1.3 kB.

import type { StockEvidenceRecord } from "@/lib/stockDetail/evidence";
import type { Derivation, MetricDimensions, ProvenanceState } from "@/lib/lab/metricRegistry";
import type { Sourced } from "@/lib/types/sourced";
import { sourceLabel } from "@/lib/types/sourced";
import type { WorkspaceSnapshot } from "./workspaceStore";
import { bundleVwap } from "./technicalPulse";
import type { VerdictSummary } from "./verdict";

export type EvidenceDimensionKey = keyof MetricDimensions;

/** The 7 dimensions as display values: a string, a number (expiry ms), or null when unknown. */
export type EvidenceDimensions = Record<EvidenceDimensionKey, string | number | null>;

export interface DrawerRecord {
  metricId: string;
  /** Human label (the rail/section word the user clicked). */
  label: string;
  value: number | string | null;
  unit: string | null;
  /** The registry's badge when the producer resolved one; null when the source
   *  has no registry state (the fundamentals path shows its panel chip instead). */
  status: ProvenanceState | null;
  /** The MetricsPanel chip word (LIVE / UNSTAMPED / SEED / MIXED) for fundamentals. */
  chip: string | null;
  derivation: { kind: Derivation; lineage: string | null };
  dimensions: EvidenceDimensions;
  source: string;
  limitations: string[];
}

// ── metric groups: one entry point → one group of bundle records ─────────────
//
// The ids are the bundle's own (lib/stockDetail/bundle.ts EVIDENCE_METRIC_IDS).

/** Zone A, the quote: the two change values as the bundle's two separate fields (C36). */
export const QUOTE_METRICS = ["quote.ltp", "quote.previous_close", "quote.absolute_change", "quote.percentage_change"] as const;
/** Zone A, the 52-week position — the bundle's `range.range_position_pct` once. */
export const RANGE_METRICS = ["range.position_pct", "range.low_52w", "range.high_52w"] as const;
/** Zone C, technical pulse. */
export const PULSE_METRICS = ["technicals.rsi14", "technicals.adx14", "technicals.macd_histogram"] as const;
/** Zone B, the chart's published numbers. */
export const CHART_METRICS = [
  "price_series.last_close",
  "technicals.sma20", "technicals.bollinger_upper", "technicals.bollinger_middle", "technicals.bollinger_lower",
  "technicals.rsi14", "technicals.macd", "technicals.macd_signal", "technicals.macd_histogram",
  "technicals.adx14", "technicals.plus_di14", "technicals.minus_di14",
] as const;

/**
 * What the drawer should show — a DESCRIPTOR, not the records. The first-load
 * components raise one of these on click; the lazy drawer resolves it
 * (`evidenceRecordsFor`) against the page's data. `chart` carries the chart's
 * OWN period-VWAP number so the drawer vouches for exactly what the chart shows.
 */
export type EvidenceRequest =
  | { kind: "quote"; title: string }
  | { kind: "range"; title: string }
  | { kind: "pulse"; title: string }
  | { kind: "chart"; title: string; vwap: number | null }
  | { kind: "valuation"; title: string }
  | { kind: "verdict"; title: string }
  | { kind: "all"; title: string }
  | { kind: "section"; title: string; metricId: string; note: string };

/** The page's data the resolver reads — the page root owns all three. */
export interface EvidenceContext {
  snapshot: WorkspaceSnapshot | null;
  valuation: ValuationFields | null;
  verdict: VerdictSummary;
}

const NOT_DISCLOSED = "not disclosed by the source";

const emptyDimensions = (): EvidenceDimensions => ({
  provenance: null, freshness: null, valueType: null, cadence: null, derivation: null, observationAge: null, expiry: null,
});

/** All 7 keys present for any record — the shape the drawer renders. */
export function hasAllDimensions(dims: EvidenceDimensions): boolean {
  return (Object.keys(emptyDimensions()) as EvidenceDimensionKey[]).every((k) => dims[k] !== undefined);
}

/** A bundle evidence record → the drawer record (7 dimensions passed through). */
export function fromStockEvidence(e: StockEvidenceRecord, label?: string): DrawerRecord {
  const lineage = e.derivation.lineage;
  return {
    metricId: e.metric_id,
    label: label ?? e.metric_id,
    value: e.value,
    unit: e.unit,
    status: e.status,
    chip: null,
    derivation: e.derivation,
    source: e.source,
    limitations: [...e.limitations],
    dimensions: {
      provenance: e.provenance,
      freshness: e.freshness,
      valueType: e.valueType,
      cadence: e.cadence,
      // the registry's ISO string; an EMPTY string is its "no observation time" sentinel
      observationAge: e.observationAge === "" ? null : e.observationAge,
      derivation: `${e.derivation.kind}${lineage ? ` — ${lineage}` : ""}`,
      expiry: e.expiry,
    },
  };
}

function unavailableRecord(metricId: string, label: string): DrawerRecord {
  return {
    metricId,
    label,
    value: null,
    unit: null,
    status: "UNAVAILABLE",
    chip: null,
    derivation: { kind: "DIRECT", lineage: null },
    source: "",
    limitations: ["no evidence record for this metric"],
    dimensions: emptyDimensions(),
  };
}

/** The records of one metric GROUP, in the requested order; an id the bundle
 *  does not carry is an explicit all-null UNAVAILABLE record (never skipped). */
export function evidenceForGroup(
  records: readonly StockEvidenceRecord[],
  metricIds: readonly string[],
  labels: Readonly<Record<string, string>> = {},
): DrawerRecord[] {
  const byId = new Map<string, StockEvidenceRecord>();
  for (const r of records) if (!byId.has(r.metric_id)) byId.set(r.metric_id, r);
  return metricIds.map((id) => {
    const e = byId.get(id);
    return e ? fromStockEvidence(e, labels[id]) : unavailableRecord(id, labels[id] ?? id);
  });
}

export interface SourcedRecordArgs {
  metricId: string;
  label: string;
  sourced: Sourced<number>;
  unit?: string | null;
  derivation?: { kind: Derivation; lineage: string | null };
  limitations?: string[];
  /** The registry state when the caller resolved one (seed → REFERENCE by default). */
  status?: ProvenanceState | null;
  /** The MetricsPanel chip word for the displayed set. */
  chip?: string | null;
}

/**
 * The fundamentals path: a `Sourced` value (the MetricsPanel data contract) →
 * the drawer record. Seed data is REFERENCE (illustrative) with no capture
 * date; a vendor value is observed with whatever as-of the vendor disclosed.
 */
export function sourcedRecord(args: SourcedRecordArgs): DrawerRecord {
  const { sourced } = args;
  const isVendor = sourced.source.startsWith("vendor:");
  const isSeed = sourced.source === "seed";
  const isDerived = sourced.source === "derived";
  const derivation = args.derivation ?? { kind: (isDerived ? "DERIVED" : "DIRECT") as Derivation, lineage: null };
  return {
    metricId: args.metricId,
    label: args.label,
    value: sourced.value,
    unit: args.unit ?? null,
    status: args.status === undefined ? (isSeed ? "REFERENCE" : null) : args.status,
    chip: args.chip ?? null,
    derivation,
    source: sourced.source,
    limitations: [...(args.limitations ?? [])],
    dimensions: {
      provenance: sourceLabel(sourced.source),
      freshness: isVendor ? (sourced.asOf ? "vendor observation, as-of disclosed" : "vendor payload without an observation time (unstamped)") : isSeed ? "static reference — no capture date" : "derived on this page from labelled inputs",
      valueType: isSeed ? "reference" : isDerived ? "derived" : "observed",
      cadence: NOT_DISCLOSED,
      derivation: `${derivation.kind}${derivation.lineage ? ` — ${derivation.lineage}` : ""}`,
      observationAge: sourced.asOf ?? null,
      expiry: null,
    },
  };
}

/**
 * The period VWAP is the one rail/chart value computed on the client (the
 * bundle carries no VWAP) — spec §06 defines it from the SAME visible bars. Its
 * evidence record is honest about that: DERIVED with the lineage stated, and
 * its observation dimensions COPIED from the bundle's own record of the same
 * series (technicals.sma20) so the 7 dimensions are the server's, not a guess.
 * A number without a ready snapshot is not vouched for: the record is null.
 */
export function vwapEvidenceRecord(snapshot: WorkspaceSnapshot | null, vwap: number | null): DrawerRecord {
  const none = unavailableRecord("technicals.vwap", "Period VWAP");
  none.limitations = ["no chart snapshot"];
  if (!snapshot || snapshot.phase !== "ready" || !snapshot.bundle) return none;
  const lineage = "Σ(typical price × volume) ÷ Σ(volume) from the first visible bar (session reset on 1D)";
  const sibling = snapshot.bundle.evidence.find((e) => e.metric_id === "technicals.sma20");
  const base: DrawerRecord = sibling ? fromStockEvidence(sibling, "Period VWAP") : none;
  return {
    ...base,
    metricId: "technicals.vwap",
    label: "Period VWAP",
    value: vwap,
    unit: snapshot.bundle.instrument?.currency ?? null,
    status: snapshot.bundle.price_series?.status ?? base.status,
    derivation: { kind: "DERIVED", lineage },
    dimensions: { ...base.dimensions, derivation: `DERIVED — ${lineage}` },
    limitations: [...(snapshot.bundle.price_series?.limitations ?? [])],
  };
}

/** A section whose data is fetched by its own component and carries no bundle record. */
export function notDisclosedRecord(metricId: string, label: string, note: string): DrawerRecord {
  const rec = unavailableRecord(metricId, label);
  rec.status = null;
  rec.limitations = [note];
  return rec;
}

/** The four quick-valuation fields, in display order. */
export interface ValuationFields {
  pe: Sourced<number>;
  pb: Sourced<number>;
  roe: Sourced<number>;
  de: Sourced<number>;
  /** The MetricsPanel chip for the displayed set (LIVE / UNSTAMPED / SEED / MIXED / null). */
  chip: string | null;
  /** WHICH price operand produced P/B (ResolvedStockMetrics.pbPriceBasis). */
  pbPriceBasis: "displayed" | "seed";
}

export interface ValuationLabels {
  pe: string;
  pb: string;
  roe: string;
  de: string;
  /** P/B lineage when P/B was computed on the displayed (quote) price. */
  pbLineageDisplayed: string;
  /** P/B lineage when no quote was observed and the registry price was the operand. */
  pbLineageSeed: string;
}

/** The Evidence drawer's records for the Quick valuation group — the rail and the
 *  Fundamentals section both open THIS (one builder, so they can never disagree). */
export function valuationRecords(v: ValuationFields | null, labels: ValuationLabels): DrawerRecord[] {
  if (!v) return ["fundamentals.pe", "fundamentals.pb", "fundamentals.roe", "fundamentals.de"].map((id) => notDisclosedRecord(id, id, "no fundamentals resolution on this page"));
  const direct = (metricId: string, label: string, sourced: Sourced<number>, unit: string): DrawerRecord =>
    sourcedRecord({ metricId, label, sourced, unit, chip: v.chip, derivation: { kind: "DIRECT", lineage: null } });
  const pbLineage = v.pbPriceBasis === "seed" ? labels.pbLineageSeed : labels.pbLineageDisplayed;
  return [
    direct("fundamentals.pe", labels.pe, v.pe, "x"),
    sourcedRecord({ metricId: "fundamentals.pb", label: labels.pb, sourced: v.pb, unit: "x", chip: v.chip, derivation: { kind: "DERIVED", lineage: pbLineage } }),
    direct("fundamentals.roe", labels.roe, v.roe, "%"),
    direct("fundamentals.de", labels.de, v.de, "x"),
  ];
}

export interface VerdictLabels {
  screening: string;
  screeningLineage: string;
  persona: string;
  personaLineage: string;
  noVerdict: string;
}

/** The Evidence drawer's records for the verdict card (7 dimensions; no registry
 *  badge is minted — the consensus' own dataQuality is the state shown). */
export function verdictRecords(summary: VerdictSummary, labels: VerdictLabels): DrawerRecord[] {
  const dims = (derivation: string, valueType: string) => ({
    provenance: `dataQuality: ${summary.dataQuality}`,
    freshness: summary.dataQuality,
    valueType,
    cadence: "ok",
    derivation,
    observationAge: null,
    expiry: null,
  });
  const withheld: string[] = summary.allowed ? [] : [labels.noVerdict];
  return [
    {
      metricId: "verdict.screening",
      label: labels.screening,
      value: summary.screening,
      unit: "/100",
      status: summary.allowed ? null : "UNAVAILABLE",
      chip: summary.dataQuality,
      derivation: { kind: "DERIVED", lineage: labels.screeningLineage },
      dimensions: dims(`DERIVED — ${labels.screeningLineage}`, summary.allowed ? "observed" : "unavailable"),
      source: "lib/scoring — the screener row value",
      limitations: withheld,
    },
    {
      metricId: "verdict.persona_mean",
      label: labels.persona,
      value: summary.personaMean,
      unit: "/100",
      status: summary.allowed ? null : "UNAVAILABLE",
      chip: summary.dataQuality,
      derivation: { kind: "DERIVED", lineage: labels.personaLineage },
      dimensions: dims(`DERIVED — ${labels.personaLineage} (${summary.scoresCount})`, summary.allowed ? "observed" : "unavailable"),
      source: "lib/lab/frameworkRows averageScore",
      limitations: withheld,
    },
  ];
}

// ── the resolver: descriptor → records ───────────────────────────────────────


/** A bundle group against a bundle that is not ready: every id an explicit null record. */
function groupOrEmpty(
  bundle: WorkspaceSnapshot["bundle"],
  ids: readonly string[],
  labels: Readonly<Record<string, string>>,
): DrawerRecord[] {
  return bundle ? evidenceForGroup(bundle.evidence, ids, labels) : ids.map((id) => unavailableRecord(id, labels[id] ?? id));
}

/**
 * Resolve an Evidence descriptor against the page's data. `t` is the page's
 * translator (labels are the page's own words); the labels resolve to keys in
 * the test, so the records' labels stay checkable.
 *
 * Fail-honest: without a READY snapshot no bundle-backed kind invents anything —
 * each id is an explicit UNAVAILABLE null record, and a chart VWAP handed in
 * without a snapshot is not vouched for (null).
 */
export function evidenceRecordsFor(request: EvidenceRequest, ctx: EvidenceContext, t: (key: string) => string): DrawerRecord[] {
  const snapshot = ctx.snapshot && ctx.snapshot.phase === "ready" ? ctx.snapshot : null;
  const bundle = snapshot?.bundle ?? null;
  switch (request.kind) {
    case "quote":
      return groupOrEmpty(bundle, QUOTE_METRICS, { "quote.ltp": t("stockWorkspace.ltp") });
    case "range":
      return groupOrEmpty(bundle, RANGE_METRICS, {});
    case "pulse": {
      const pulse = groupOrEmpty(bundle, PULSE_METRICS, {
        "technicals.rsi14": t("stockWorkspace.rail.rsi"),
        "technicals.adx14": t("stockWorkspace.rail.adx"),
        "technicals.macd_histogram": t("stockWorkspace.rail.macdHistogram"),
      });
      // the rail's own number: the same visible bars, the same pure function
      return [...pulse, vwapEvidenceRecord(snapshot, bundle ? bundleVwap(bundle.price_series) : null)];
    }
    case "chart":
      return [
        ...groupOrEmpty(bundle, CHART_METRICS, { "price_series.last_close": t("stockWorkspace.chart.lastClose") }),
        vwapEvidenceRecord(snapshot, bundle ? request.vwap : null),
      ];
    case "valuation":
      return valuationRecords(ctx.valuation, {
        pe: t("stockWorkspace.rail.pe"), pb: t("stockWorkspace.rail.pb"), roe: t("stockWorkspace.rail.roe"), de: t("stockWorkspace.rail.de"),
        pbLineageDisplayed: t("stockWorkspace.rail.pbLineageDisplayed"), pbLineageSeed: t("stockWorkspace.rail.pbLineageSeed"),
      });
    case "verdict":
      return verdictRecords(ctx.verdict, {
        screening: t("stockWorkspace.rail.screeningVerdict"), screeningLineage: t("stockWorkspace.rail.screeningLineage"),
        persona: t("stockWorkspace.rail.personaMean"), personaLineage: t("stockWorkspace.rail.personaLineage"), noVerdict: t("stockWorkspace.rail.noVerdict"),
      });
    case "all":
      return bundle
        ? bundle.evidence.map((e) => fromStockEvidence(e))
        : [notDisclosedRecord("bundle", request.title, t("stockWorkspace.evidenceDrawer.outsideBundle"))];
    case "section":
      return [notDisclosedRecord(request.metricId, request.title, request.note)];
    default:
      return []; // an unknown descriptor shows no record — never a guessed one
  }
}

