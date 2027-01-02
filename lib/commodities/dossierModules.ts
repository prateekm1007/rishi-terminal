// lib/commodities/dossierModules.ts — Commodities unified v8, sprint 3.
// The pure logic behind the dossier's new modules, kept out of the
// components so it is unit-testable and client-safe (no React, no I/O):
//   - contractUnavailableReason — the Spot / Futures Curve gating (the ROW's
//     own reason, never a hardcoded one);
//   - technicalsRows — the technicals matrix, READ from the bundle's own last
//     valid values (one backend calculation; nothing is recomputed here);
//   - storyboardSteps — the four-step asset-driver sequence for the row's
//     group, each step paired with this instrument's live numbers or null;
//   - buildSixtySecBrief — the deterministic text of the 60-Sec Brief.
import type { CommodityDetailBundle } from "@/lib/commodityDetail/types";
import {
  formatAxisPrice,
  formatPct,
  formatPrice,
  statusLabel,
  type CommodityGroup,
  type CommodityUniverseRow,
} from "@/lib/commodities/universeCore";

/** The repo's `{placeholder}` convention (no interpolation inside `t()`). */
export function fillTemplate(template: string, params: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => (Object.prototype.hasOwnProperty.call(params, key) ? String(params[key]) : match));
}

// ── Contract structure ────────────────────────────────────────────────────

export type ContractMode = "front" | "spot" | "curve";

/** Why a contract view cannot be shown for this row, or null when it can.
 *  `Front Month` is the series the transport serves (a continuous front-month
 *  future) and is gated only by the row having a history instrument; `Spot`
 *  and `Futures Curve` are gated on the row's own flags and quote the row's
 *  own reason. A value that needs observations the repo does not hold is
 *  Unavailable with that reason — never derived from a proxy. */
export function contractUnavailableReason(row: CommodityUniverseRow, mode: ContractMode): string | null {
  if (mode === "front") return row.has_full_pro_charts ? null : row.unavailable_reason;
  if (mode === "spot") return row.has_spot_series ? null : row.spot_unavailable_reason;
  return row.has_curve_series ? null : row.curve_unavailable_reason;
}

// ── Technicals matrix ─────────────────────────────────────────────────────

export type TechnicalsRowId = "sma20" | "rsi14" | "macd" | "macd_signal" | "macd_histogram" | "volume_vs_avg";

/** Bars an indicator needs before its first value exists (the bundle's own parameters). */
const WARMUP_BARS: Record<TechnicalsRowId, number> = {
  sma20: 20,
  rsi14: 15,
  macd: 35,
  macd_signal: 35,
  macd_histogram: 35,
  volume_vs_avg: 20,
};

export interface TechnicalsRow {
  id: TechnicalsRowId;
  warmupBars: number;
  /** Bars the bundle's technicals were computed on; null without a bundle. */
  bars: number | null;
  /** True when the bundle had fewer bars than this indicator's warm-up. */
  warming: boolean;
  /** The bundle's own reason when its block is UNAVAILABLE; else null. */
  reason: string | null;
  /** Indicator rows: the bundle's last valid value (null = — ). */
  value: number | null;
  /** The volume row: latest volume, the 20-day mean and their ratio (null = — ). */
  latest: number | null;
  avg: number | null;
  ratio: number | null;
}

const fin = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** Every indicator and the volume pair exactly as the bundle serves them. A
 *  null last value is never recomputed from the series arrays. */
export function technicalsRows(bundle: CommodityDetailBundle | null | undefined): TechnicalsRow[] {
  const tech = bundle?.technicals;
  const vol = bundle?.volume;
  // Fail closed: an UNAVAILABLE block serves no numbers, whatever else it carries.
  const techOff = tech?.status === "UNAVAILABLE";
  const volOff = vol?.status === "UNAVAILABLE";
  const last = techOff ? null : tech?.last_valid_value ?? null;
  const bars = fin(tech?.bars) ? tech.bars : null;
  const techReason = techOff ? tech.unavailable_reason ?? tech.limitations[0] ?? null : null;
  const volReason = volOff ? vol.unavailable_reason ?? vol.limitations[0] ?? null : null;
  const indicator = (id: Exclude<TechnicalsRowId, "volume_vs_avg">): TechnicalsRow => {
    const served = last ? last[id] : null;
    return {
      id,
      warmupBars: WARMUP_BARS[id],
      bars,
      warming: bars !== null && bars < WARMUP_BARS[id],
      reason: techReason,
      value: fin(served) ? served : null,
      latest: null,
      avg: null,
      ratio: null,
    };
  };
  const latest = volOff || !fin(vol?.latest) ? null : vol.latest;
  const avg = volOff || !fin(vol?.avg_20d) ? null : vol.avg_20d;
  return [
    indicator("sma20"),
    indicator("rsi14"),
    indicator("macd"),
    indicator("macd_signal"),
    indicator("macd_histogram"),
    {
      id: "volume_vs_avg",
      warmupBars: WARMUP_BARS.volume_vs_avg,
      bars,
      warming: bars !== null && bars < WARMUP_BARS.volume_vs_avg,
      reason: volReason,
      value: null,
      latest,
      avg,
      ratio: latest !== null && avg !== null && avg > 0 ? latest / avg : null,
    },
  ];
}

// ── Asset-driver storyboard ───────────────────────────────────────────────

/** The brief's four driver sequences, keyed by asset group (narrative keys into the dictionary). */
export const STORYBOARD_SEQUENCES: Record<CommodityGroup, readonly string[]> = {
  "Precious Metals": ["debasement", "realYields", "centralBankBuying", "indiaLandedPrice"],
  Energy: ["chokepoints", "opecSupply", "sprBuffer", "indiaCadCpi"],
  "Base Metals": ["electrification", "oreGrades", "smeltingEnergy", "inventory"],
  Agriculture: ["acreageCycle", "weather", "storageCarry", "calorieDemand"],
};

export type StoryboardSlot = "return_1y" | "return_3m" | "return_1m" | "rsi14" | "sma20" | "spread_anchor" | "range_position";

export interface StoryboardMetric {
  slot: StoryboardSlot;
  /** This instrument's live value, already formatted; null = an explicit — . */
  value: string | null;
}

export interface StoryboardStep {
  n: number;
  group: CommodityGroup;
  /** The narrative sentence's dictionary key (the sentences are i18n strings, not data). */
  narrativeKey: string;
  metrics: StoryboardMetric[];
}

/** Which live numbers sit beside each step. They are this instrument's OWN
 *  served values (returns, technicals, spread anchor, range position) — they
 *  do not measure the driver the step names. */
const STEP_SLOTS: readonly (readonly StoryboardSlot[])[] = [
  ["return_1y", "return_3m"],
  ["return_1m"],
  ["rsi14", "sma20"],
  ["spread_anchor", "range_position"],
];

function slotValue(row: CommodityUniverseRow, slot: StoryboardSlot): string | null {
  switch (slot) {
    case "return_1y":
      return row.returns["1Y"] === null ? null : formatPct(row.returns["1Y"]);
    case "return_3m":
      return row.returns["3M"] === null ? null : formatPct(row.returns["3M"]);
    case "return_1m":
      return row.returns["1M"] === null ? null : formatPct(row.returns["1M"]);
    case "rsi14":
      return row.technicals.rsi14 === null ? null : row.technicals.rsi14.toFixed(2);
    case "sma20":
      return row.technicals.sma20 === null ? null : formatAxisPrice(row, row.technicals.sma20);
    case "spread_anchor":
      return row.spread_anchor.value === null ? null : row.spread_anchor.display;
    case "range_position":
      return row.range_position_pct === null ? null : `${row.range_position_pct}%`;
  }
}

export function storyboardSteps(row: CommodityUniverseRow): StoryboardStep[] {
  return STORYBOARD_SEQUENCES[row.group].map((narrativeKey, i) => ({
    n: i + 1,
    group: row.group,
    narrativeKey,
    metrics: STEP_SLOTS[i]!.map((slot) => ({ slot, value: slotValue(row, slot) })),
  }));
}

// ── 60-Sec Brief ──────────────────────────────────────────────────────────

export type UnavailableId = "quote" | "spot" | "futures_curve" | "price_series" | "technicals" | "volume" | "range_52w";

export interface SixtySecBrief {
  instrumentId: string;
  /** formatPrice / formatPct of the canonical row ("—" when withheld). */
  price: string;
  change1d: string;
  stamp: string | null;
  status: string;
  rangePosition: string | null;
  rangeBand: string | null;
  return1m: string | null;
  return1y: string | null;
  /** The bundle's own last valid values — null when the bundle does not serve them. */
  technicals: { sma20: number | null; rsi14: number | null; macdHistogram: number | null; timeframe: string | null };
  /** Every part of the dossier that is unavailable for this row at this bundle. */
  unavailable: UnavailableId[];
  /** The row's own reason when its quote is withheld. */
  reason: string | null;
}

/** Deterministic: the same row and bundle always assemble the same brief. */
export function buildSixtySecBrief(row: CommodityUniverseRow, bundle: CommodityDetailBundle | null | undefined): SixtySecBrief {
  const quoted = row.status !== "UNAVAILABLE" && row.price !== null;
  const unavailable: UnavailableId[] = [];
  if (!quoted) unavailable.push("quote");
  if (!row.has_spot_series) unavailable.push("spot");
  if (!row.has_curve_series) unavailable.push("futures_curve");
  if (!bundle) unavailable.push("price_series");
  else {
    if (bundle.price_series?.status === "UNAVAILABLE") unavailable.push("price_series");
    if (bundle.technicals?.status === "UNAVAILABLE") unavailable.push("technicals");
    if (bundle.volume?.status === "UNAVAILABLE") unavailable.push("volume");
    if (bundle.range_52w?.status === "UNAVAILABLE") unavailable.push("range_52w");
  }
  // Fail closed: an UNAVAILABLE technicals block lends the brief no numbers.
  const last = bundle?.technicals?.status === "UNAVAILABLE" ? null : bundle?.technicals?.last_valid_value ?? null;
  const pick = (key: "sma20" | "rsi14" | "macd_histogram"): number | null => {
    const v = last?.[key];
    return fin(v) ? v : null;
  };
  const rangeLow = row.range_52w_low;
  const rangeHigh = row.range_52w_high;
  return {
    instrumentId: row.instrument_id,
    price: formatPrice(row),
    change1d: formatPct(row.change_pct_1d),
    stamp: row.as_of_label,
    status: statusLabel(row.status, row.source),
    rangePosition: row.range_position_pct === null ? null : `${row.range_position_pct}%`,
    rangeBand: rangeLow !== null && rangeHigh !== null ? `${formatAxisPrice(row, rangeLow)} – ${formatAxisPrice(row, rangeHigh)}` : null,
    return1m: row.returns["1M"] === null ? null : formatPct(row.returns["1M"]),
    return1y: row.returns["1Y"] === null ? null : formatPct(row.returns["1Y"]),
    technicals: {
      sma20: pick("sma20"),
      rsi14: pick("rsi14"),
      macdHistogram: pick("macd_histogram"),
      timeframe: bundle?.technicals?.timeframe ?? null,
    },
    unavailable,
    reason: quoted ? null : row.unavailable_reason,
  };
}
