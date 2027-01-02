// lib/commodities/universeCore.ts — Commodities unified v4 (founder brief
// 2027-01-02): the ONE canonical data contract every Commodities surface
// reads — Screener row, Top Ribbon chip, Snippet Drawer, Overview card and
// Full Dossier — keyed by `instrument_id`, so a card-vs-detail price
// mismatch (the live GOLD $3,588.90 vs $3,596.70 dual print) becomes
// structurally impossible: there is one row per instrument and one price
// channel (the quote path) behind every print.
//
// PURE and dependency-free (no I/O, no clock, no server-only imports): the
// server builds rows through ./universeServer (quote path + bars) and the
// client imports the SAME types and helpers for filtering, sorting, CSV
// export and formatting. Presentation rules (state → label, IST stamps)
// are owned by lib/pricePresentation and lib/marketHours (Rule 14) and are
// only CALLED here, never re-declared.
//
// Honesty invariants (C1/C34/C35/C36):
//   - any metric the upstream did not disclose is `null` and renders "—"
//     or UNAVAILABLE — never a synthesized candle, sparkline or price;
//   - a DERIVED figure (the MCX landed parity) carries status DERIVED with
//     its lineage and is never presented as an observation;
//   - one `status` enum per row, decided here, rendered identically by
//     every surface (never two badges for one instrument);
//   - every timestamp is served as an IST wall-clock string and an ISO
//     stamp with the +05:30 offset.

import { istParts } from "@/lib/marketHours";
import type { PriceData } from "@/hooks/useLivePrices";
import { formatIstStamp, isDelayedSource, type PresentationEntry } from "@/lib/pricePresentation";

// ── Vocabulary ────────────────────────────────────────────────────────────

export type CommodityScope = "global" | "mcx";
export type CommodityGroup = "Precious Metals" | "Energy" | "Base Metals" | "Agriculture";
export const COMMODITY_GROUPS: readonly CommodityGroup[] = ["Precious Metals", "Energy", "Base Metals", "Agriculture"];

/** The single status enum. `DERIVED` is kept distinct from observations
 *  (C35): the landed-parity MCX rows are computed from two legs and are
 *  never labelled LIVE/CACHED.
 *
 *  Commodities unified v8 (blueprint §4) — vocabulary note. The repo's
 *  frozen provenance union is the SEVEN states LIVE | DELAYED | CACHED |
 *  STALE | REFERENCE | SIMULATED | UNAVAILABLE. `DERIVED` is NOT one of
 *  them: it is a QUALIFIER on top of a state, and from v8 the row carries
 *  that qualifier as its own boolean (`CommodityUniverseRow.derived`).
 *  The `"DERIVED"` member below is the v4 wire label for a derived quote-path
 *  entry; every v4 surface still prints it ("DERIVED · Landed parity"), so it
 *  is kept unchanged this sprint and new consumers should read `derived`. */
export type CommodityStatus = "LIVE" | "CACHED" | "DELAYED" | "DERIVED" | "UNAVAILABLE";

/** The two currencies the universe quotes in; decided from the unit a spec
 *  declares (`currencyForUnit`), never typed per row a second time. */
export type CommodityCurrency = "USD" | "INR";

/** The currency a quoting unit is denominated in. The unit string is the one
 *  declaration ("USD / troy oz", "INR / 10g"); a unit that names neither
 *  currency is a spec error and fails loudly rather than silently printing
 *  the wrong symbol. */
export function currencyForUnit(unit: string): CommodityCurrency {
  if (unit.startsWith("USD ")) return "USD";
  if (unit.startsWith("INR ")) return "INR";
  throw new Error(`currencyForUnit: the unit "${unit}" names no currency (expected a "USD …" or "INR …" unit)`);
}

export const HORIZONS = ["1W", "1M", "3M", "6M", "1Y", "2Y", "5Y", "MAX"] as const;
export type Horizon = (typeof HORIZONS)[number];
export type HorizonReturns = Record<Horizon, number | null>;

/** The chart horizons that have no intraday feed for continuous futures
 *  (Yahoo validRanges start at one month) — replay buttons stay hidden. */
export const INTRADAY_REPLAY_DISABLED_REASON =
  "Intraday bar replay (10m–4H) is withheld — the chart transport declares no range shorter than one month for continuous futures contracts.";

// ── Static universe descriptor (one row per registry instrument) ──────────

export interface McxParitySpec {
  /** The registry id of the international benchmark leg (GOLDMCX → GOLD). */
  benchmarkId: string;
  /** Disclosed unit conversion from the benchmark's quote to the MCX unit. */
  unitConversion: string;
  /** Modelled customs duty in percent; null = ex-duty (not modelled). */
  dutyPct: number | null;
}

/** The row's key cross-spread / anchor. `none` renders "—". */
export type SpreadAnchorSpec =
  | { kind: "ratio"; a: string; b: string; unit: string; label: string }
  | { kind: "difference"; a: string; b: string; unit: string; label: string }
  | { kind: "mcx_twin"; twinId: string }
  | { kind: "parity" }
  | { kind: "none" };

export interface UniverseSpec {
  /** Registry symbol — the canonical id (data/markets.ts COMMODITIES). */
  id: string;
  /** Stable exchange:contract:tenor identity shown on every surface. */
  instrument_id: string;
  /** Compact display form for tight chips and palette rows where the registry
   *  name is long ("Crude Oil WTI" → "WTI", "Mentha Oil MCX" → "Mentha MCX").
   *  null = the registry name is already the short form and is used as is —
   *  the registry stays the single declaration of every name. */
  shortName: string | null;
  scope: CommodityScope;
  group: CommodityGroup;
  venue: string;
  /** Human quoting unit ("USD / troy oz", "INR / 10g"). */
  unit: string;
  /** Derived from `unit` through `currencyForUnit` — never typed here. */
  currency: CommodityCurrency;
  /** The Yahoo continuous contract behind the row (global scope), else null. */
  yahoo: string | null;
  /** Landed-parity definition for MCX rows that derive from a benchmark. */
  parity: McxParitySpec | null;
  /** MCX rows with no benchmark on the wired transport — honest UNAVAILABLE. */
  noBenchmarkReason: string | null;
  spread: SpreadAnchorSpec;
}

const G = (id: string, instrument_id: string, group: CommodityGroup, venue: string, yahoo: string, unit: string, spread: SpreadAnchorSpec, shortName: string | null = null): UniverseSpec => ({
  id, instrument_id, shortName, scope: "global", group, venue, unit, currency: currencyForUnit(unit), yahoo, parity: null, noBenchmarkReason: null, spread,
});
const M = (id: string, code: string, group: CommodityGroup, unit: string, parity: McxParitySpec | null, noBenchmarkReason: string | null, shortName: string | null = null): UniverseSpec => ({
  id, instrument_id: `MCX:${code}:FRONT`, shortName, scope: "mcx", group, venue: "MCX India", unit, currency: currencyForUnit(unit), yahoo: null, parity, noBenchmarkReason,
  spread: parity ? { kind: "parity" } : { kind: "none" },
});

const OZ = "USD / troy oz";
const AU_AG: SpreadAnchorSpec = { kind: "ratio", a: "GOLD", b: "SILVER", unit: "oz", label: "Gold/Silver" };
const BZ_CL: SpreadAnchorSpec = { kind: "difference", a: "BRENT", b: "WTI", unit: "USD / bbl", label: "Brent−WTI" };
const CU_AU: SpreadAnchorSpec = { kind: "ratio", a: "COPPER", b: "GOLD", unit: "lb/oz", label: "Copper/Gold" };

/** The 23-instrument universe in display order: 14 Global USD, 9 MCX INR. */
export const COMMODITY_UNIVERSE: readonly UniverseSpec[] = [
  G("GOLD", "COMEX:GC:FRONT", "Precious Metals", "COMEX / Global", "GC=F", OZ, AU_AG),
  G("SILVER", "COMEX:SI:FRONT", "Precious Metals", "COMEX / Global", "SI=F", OZ, AU_AG),
  G("PLATINUM", "NYMEX:PL:FRONT", "Precious Metals", "NYMEX / Global", "PL=F", OZ, { kind: "none" }),
  G("PALLADIUM", "NYMEX:PA:FRONT", "Precious Metals", "NYMEX / Global", "PA=F", OZ, { kind: "none" }),
  G("WTI", "NYMEX:CL:FRONT", "Energy", "NYMEX / Global", "CL=F", "USD / bbl", BZ_CL, "WTI"),
  G("BRENT", "ICE:BZ:FRONT", "Energy", "ICE / Global", "BZ=F", "USD / bbl", BZ_CL, "Brent"),
  G("NATGAS", "NYMEX:NG:FRONT", "Energy", "NYMEX / Global", "NG=F", "USD / MMBtu", { kind: "none" }, "NatGas"),
  G("COPPER", "COMEX:HG:FRONT", "Base Metals", "COMEX / Global", "HG=F", "USD / lb", CU_AU),
  G("ALUMINUM", "COMEX:ALI:FRONT", "Base Metals", "COMEX / Global", "ALI=F", "USD / ton", { kind: "mcx_twin", twinId: "ALUMCX" }),
  G("ZINC", "COMEX:ZNC:FRONT", "Base Metals", "COMEX / Global", "ZNC=F", "USD / ton", { kind: "mcx_twin", twinId: "ZINCMCX" }),
  G("WHEAT", "CBOT:ZW:FRONT", "Agriculture", "CBOT / Global", "ZW=F", "USD / bu", { kind: "none" }),
  G("CORN", "CBOT:ZC:FRONT", "Agriculture", "CBOT / Global", "ZC=F", "USD / bu", { kind: "none" }),
  G("SOYBEAN", "CBOT:ZS:FRONT", "Agriculture", "CBOT / Global", "ZS=F", "USD / bu", { kind: "none" }),
  G("COTTON", "ICE:CT:FRONT", "Agriculture", "ICE / Global", "CT=F", "USD / lb", { kind: "none" }),
  M("GOLDMCX", "GOLD", "Precious Metals", "INR / 10g", { benchmarkId: "GOLD", unitConversion: "USD/oz ÷ 31.1034768 g × 10 g", dutyPct: 15 }, null),
  M("SILVERMCX", "SILVER", "Precious Metals", "INR / kg", { benchmarkId: "SILVER", unitConversion: "USD/oz ÷ 31.1034768 g × 1000 g", dutyPct: 15 }, null),
  M("CRUDEOILMCX", "CRUDEOIL", "Energy", "INR / bbl", { benchmarkId: "WTI", unitConversion: "USD/bbl × 1 (flat)", dutyPct: null }, null, "Crude MCX"),
  M("NATGASMCX", "NATURALGAS", "Energy", "INR / MMBtu", { benchmarkId: "NATGAS", unitConversion: "USD/MMBtu × 1 (flat)", dutyPct: null }, null, "NatGas MCX"),
  M("COPPERMCX", "COPPER", "Base Metals", "INR / kg", { benchmarkId: "COPPER", unitConversion: "USD/lb × 2.2046226218 kg⁻¹·lb", dutyPct: null }, null),
  M("ALUMCX", "ALUMINIUM", "Base Metals", "INR / kg", { benchmarkId: "ALUMINUM", unitConversion: "USD/ton × 0.001", dutyPct: null }, null, "Alum MCX"),
  M("ZINCMCX", "ZINC", "Base Metals", "INR / kg", { benchmarkId: "ZINC", unitConversion: "USD/ton × 0.001", dutyPct: null }, null),
  M("LEADMCX", "LEAD", "Base Metals", "INR / kg", null, "No lead future is available on the configured transport — nothing is derived from a proxy."),
  M("MENTHAOIL", "MENTHAOIL", "Agriculture", "INR / kg", null, "Mentha oil is a uniquely Indian contract with no international benchmark leg.", "Mentha MCX"),
];

const SPEC_BY_ID = new Map<string, UniverseSpec>(COMMODITY_UNIVERSE.map((s) => [s.id, s] as const));

export function universeSpec(id: string): UniverseSpec | null {
  return SPEC_BY_ID.get(id.trim().toUpperCase()) ?? null;
}

/** Registry metadata the spec joins to (served by the caller from data/markets). */
export interface RegistryMeta {
  name: string;
  emoji: string;
  category: string;
}

// ── Canonical row (the wire contract) ─────────────────────────────────────

export interface QuoteInput {
  price?: number | null;
  changePercent24h?: number | null;
  changeAbs?: number | null;
  lastUpdated?: string | null;
  status?: string | null;
  source?: string | null;
}

export interface TechnicalSnapshot {
  sma20: number | null;
  rsi14: number | null;
  macd_hist: number | null;
  volume: number | null;
  avg_vol_20d: number | null;
}

export interface SpreadAnchor {
  label: string;
  value: number | null;
  unit: string | null;
  /** Human rendering, e.g. "84.4 oz" or "+$9.51 / bbl" or the parity formula. */
  display: string;
}

export interface LandedParity {
  kind: "landed_parity";
  benchmark_id: string;
  benchmark_instrument_id: string;
  benchmark_usd: number | null;
  unit_conversion: string;
  duty_pct: number | null;
  /** USD/INR implied by the two served legs (labelled implied, not observed here). */
  usd_inr_implied: number | null;
  formula: string;
}

export interface CommodityUniverseRow {
  id: string;
  instrument_id: string;
  name: string;
  emoji: string;
  scope: CommodityScope;
  group: CommodityGroup;
  venue: string;
  unit: string;
  currency: CommodityCurrency;
  price: number | null;
  change_pct_1d: number | null;
  change_abs_1d: number | null;
  status: CommodityStatus;
  source: string | null;
  /** ISO stamp with the IST offset, e.g. "2027-01-01T03:29:55+05:30". */
  as_of_ist: string | null;
  /** Deterministic IST wall clock, e.g. "Fri 1 Jan, 03:29 IST". */
  as_of_label: string | null;
  day_low: number | null;
  day_high: number | null;
  range_52w_low: number | null;
  range_52w_high: number | null;
  range_position_pct: number | null;
  returns: HorizonReturns;
  technicals: TechnicalSnapshot;
  spread_anchor: SpreadAnchor;
  parity: LandedParity | null;
  unavailable_reason: string | null;
  missing_bar_warning: Partial<Record<"5Y" | "MAX", number>>;
  /** True when the row has a history instrument (bars) for the full chart shell. */
  has_full_pro_charts: boolean;
  yahoo: string | null;
  // ── Commodities unified v8 (blueprint §4) — additive; no key above changed ──
  /** Compact display form: the spec's short name where the registry name is
   *  long, else the registry name. */
  short_name: string;
  /** A QUALIFIER on top of `status`, never a status of its own: true exactly
   *  for the MCX landed-parity scope (no MCX observation feed is wired — the
   *  seven benchmark rows carry their `parity` lineage, the two no-benchmark
   *  rows are withheld), false for every observed global row. */
  derived: boolean;
  /** One sentence assembled from THIS row's own fields (status, derivation /
   *  benchmark, spread anchor or the reason it is withheld) — templated by
   *  scope and status, never a hand-written market claim. */
  summary_note: string;
  /** False until a dated-contract curve transport is wired; the reason says why. */
  has_curve_series: boolean;
  curve_unavailable_reason: string;
  /** False until a separate spot observation is wired; the reason says why. */
  has_spot_series: boolean;
  spot_unavailable_reason: string;
  /** Low / high of the LATEST DAILY BAR the depth pass loaded — the quote path
   *  exposes no day low/high, so this is never a "today's range". `day_low` /
   *  `day_high` are the v4 names for the same bar. Null without a series, for
   *  MCX rows (no history instrument) and on an UNAVAILABLE row. */
  last_bar_low: number | null;
  last_bar_high: number | null;
  /** Calendar date (UTC) of that bar, "YYYY-MM-DD"; null when the range is. */
  last_bar_date: string | null;
}

export interface UniversePayload {
  generated_at: string;
  now_ms: number;
  rows: CommodityUniverseRow[];
}

const NULL_TECHNICALS: TechnicalSnapshot = { sma20: null, rsi14: null, macd_hist: null, volume: null, avg_vol_20d: null };
export const NULL_RETURNS: HorizonReturns = { "1W": null, "1M": null, "3M": null, "6M": null, "1Y": null, "2Y": null, "5Y": null, "MAX": null };

// ── Formatting (deterministic; server render === hydrated client) ─────────

const SIGN_MINUS = "\u2212";
export const EM_DASH = "\u2014";

/** Yahoo quotes sub-10 contracts (natgas, copper) to four decimals. */
export function priceDecimals(price: number | null): number {
  return price !== null && price < 10 ? 4 : 2;
}

function groupNumber(value: number, locale: "en-US" | "en-IN", decimals: number): string {
  return value.toLocaleString(locale, { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}

/** "$3,588.90" / "₹1,24,590.00" / "—" — the symbol follows the row's currency, never a hardcoded $. */
export function formatPrice(row: Pick<CommodityUniverseRow, "currency" | "price">, decimalsOverride?: number): string {
  if (row.price === null) return EM_DASH;
  const decimals = decimalsOverride ?? priceDecimals(row.price);
  const body = groupNumber(row.price, row.currency === "INR" ? "en-IN" : "en-US", decimals);
  return `${row.currency === "INR" ? "₹" : "$"}${body}`;
}

/** Axis label: whole units ("$3,588" / "₹1,24,590"). */
export function formatAxisPrice(row: Pick<CommodityUniverseRow, "currency">, value: number): string {
  return `${row.currency === "INR" ? "₹" : "$"}${Math.round(value).toLocaleString(row.currency === "INR" ? "en-IN" : "en-US")}`;
}

/** "+1.56%" / "−1.86%" / "0.00%" / "—" — U+2212 for negatives, a genuine zero renders. */
export function formatPct(value: number | null | undefined, decimals = 2): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return EM_DASH;
  if (value === 0) return `0.${"0".repeat(decimals)}%`;
  const sign = value > 0 ? "+" : SIGN_MINUS;
  return `${sign}${Math.abs(value).toFixed(decimals)}%`;
}

export function pctClass(value: number | null | undefined): "up" | "down" | "mute" {
  if (value === null || value === undefined) return "mute";
  return value > 0 ? "up" : value < 0 ? "down" : "mute";
}

/** "84.4 oz" / "0.001679 lb/oz" — ratios pick their own precision. */
export function formatRatio(value: number | null, unit: string): string {
  if (value === null || !Number.isFinite(value)) return EM_DASH;
  const digits = value >= 1 ? 1 : value >= 0.01 ? 3 : 6;
  return `${value.toFixed(digits)} ${unit}`;
}

/** IST wall clock "03:29 IST" and the full repo stamp "Fri 1 Jan, 03:29 IST". */
export function istClock(ms: number): string {
  const p = istParts(ms);
  const hh = String(Math.floor(p.minutesFromMidnight / 60)).padStart(2, "0");
  const mm = String(p.minutesFromMidnight % 60).padStart(2, "0");
  return `${hh}:${mm} IST`;
}

/** The ISO stamp with an explicit +05:30 offset, computed arithmetically. */
export function istIso(ms: number): string {
  const shifted = new Date(ms + 5.5 * 3_600_000);
  return `${shifted.toISOString().slice(0, 19)}+05:30`;
}

// ── Status decision (ONE enum, decided here) ──────────────────────────────

/** The wire status for a quote entry: delayed transports are DELAYED, never
 *  LIVE (docs/DATA_PROVIDER_MATRIX.md); a derived figure is DERIVED; a
 *  missing/unknown/unusable entry is UNAVAILABLE. */
export function canonicalStatus(entry: PresentationEntry | null | undefined): CommodityStatus {
  if (!entry) return "UNAVAILABLE";
  const usable = typeof entry.price === "number" && Number.isFinite(entry.price) && entry.price > 0;
  if (!usable) return "UNAVAILABLE";
  switch (entry.status) {
    case "LIVE":
      return isDelayedSource(entry.source) ? "DELAYED" : "LIVE";
    case "CACHED":
      return "CACHED";
    case "DELAYED":
    case "RESEARCH":
      return "DELAYED";
    case "DERIVED":
      return "DERIVED";
    default:
      return "UNAVAILABLE";
  }
}

/** The user-facing badge word — identical on every surface. */
export function statusLabel(status: CommodityStatus, source: string | null): string {
  switch (status) {
    case "LIVE":
      return "LIVE";
    case "CACHED":
      return "CACHED";
    case "DELAYED":
      return source ? `DELAYED · ${source === "yahoo" ? "Yahoo Finance" : source}` : "DELAYED";
    case "DERIVED":
      return "DERIVED · Landed parity";
    default:
      return "UNAVAILABLE";
  }
}

// ── Row builder ───────────────────────────────────────────────────────────

export interface BuildUniverseArgs {
  registry: Readonly<Record<string, RegistryMeta>>;
  quotes: Readonly<Record<string, QuoteInput>>;
  /** Depth (bars-derived) metrics per id, when the caller has them. */
  depth?: Readonly<Record<string, DepthMetrics>>;
  nowMs: number;
}

/** Bars-derived metrics for one instrument (all null when unavailable). */
export interface DepthMetrics {
  day_low: number | null;
  day_high: number | null;
  range_52w_low: number | null;
  range_52w_high: number | null;
  returns: HorizonReturns;
  technicals: TechnicalSnapshot;
  missing_bar_warning: Partial<Record<"5Y" | "MAX", number>>;
  /** Open time (ms) of the latest daily bar the day range was read from —
   *  the row's `last_bar_date`; null without a daily series. */
  last_bar_ts: number | null;
}

export function emptyDepth(): DepthMetrics {
  return { day_low: null, day_high: null, range_52w_low: null, range_52w_high: null, returns: { ...NULL_RETURNS }, technicals: { ...NULL_TECHNICALS }, missing_bar_warning: {}, last_bar_ts: null };
}

// ── Series availability (v8): unavailable, WITH the reason ────────────────
// The chart transport serves one continuous front-month contract per global
// row and nothing at all for MCX rows. No curve (dated contracts) and no
// separate spot observation exists on it, so both flags are false and each
// carries the reason a UI must print next to the gap.

export const SPOT_UNAVAILABLE_REASON_GLOBAL =
  "Spot unavailable — no separate spot observation is connected; the served series is the front-month continuous contract.";
export const CURVE_UNAVAILABLE_REASON_GLOBAL =
  "Futures curve unavailable — no dated contract-level observations (curve, roll yield and expiry are never estimated).";
export const SPOT_UNAVAILABLE_REASON_MCX =
  "Spot unavailable — no chart transport is wired for an MCX contract; the MCX scope is a landed-parity derivation, not a served series.";
export const CURVE_UNAVAILABLE_REASON_MCX =
  "Futures curve unavailable — no MCX contract-level observations are connected (curve, roll yield and expiry are never estimated).";

export function spotUnavailableReason(scope: CommodityScope): string {
  return scope === "mcx" ? SPOT_UNAVAILABLE_REASON_MCX : SPOT_UNAVAILABLE_REASON_GLOBAL;
}

export function curveUnavailableReason(scope: CommodityScope): string {
  return scope === "mcx" ? CURVE_UNAVAILABLE_REASON_MCX : CURVE_UNAVAILABLE_REASON_GLOBAL;
}

/** The "YYYY-MM-DD" calendar date (UTC) of a bar's open time. */
export function barDate(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

function finitePositive(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) && v > 0 ? v : null;
}
function finite(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

/** Build every canonical row. Pure: same inputs → same rows. */
export function buildUniverseRows(args: BuildUniverseArgs): CommodityUniverseRow[] {
  const { registry, quotes, depth, nowMs } = args;
  const rows: CommodityUniverseRow[] = COMMODITY_UNIVERSE.map((spec) => {
    const meta = registry[spec.id];
    const entry = quotes[spec.id] ?? null;
    const status = canonicalStatus(entry);
    const observedMsRaw = typeof entry?.lastUpdated === "string" ? Date.parse(entry.lastUpdated) : NaN;
    const observedMs = Number.isFinite(observedMsRaw) ? observedMsRaw : null;
    const d = depth?.[spec.id] ?? emptyDepth();
    const price = status === "UNAVAILABLE" ? null : finitePositive(entry?.price);
    const rangeLow = finitePositive(d.range_52w_low);
    const rangeHigh = finitePositive(d.range_52w_high);
    return {
      id: spec.id,
      instrument_id: spec.instrument_id,
      name: meta?.name ?? spec.id,
      emoji: meta?.emoji ?? "",
      scope: spec.scope,
      group: spec.group,
      venue: spec.venue,
      unit: spec.unit,
      currency: spec.currency,
      price,
      change_pct_1d: price === null ? null : finite(entry?.changePercent24h),
      change_abs_1d: price === null ? null : finite(entry?.changeAbs),
      status,
      source: price === null ? null : entry?.source ?? null,
      as_of_ist: price !== null && observedMs !== null ? istIso(observedMs) : null,
      as_of_label: price !== null && observedMs !== null ? formatIstStamp(new Date(observedMs)) : null,
      day_low: price === null ? null : finitePositive(d.day_low),
      day_high: price === null ? null : finitePositive(d.day_high),
      range_52w_low: price === null ? null : rangeLow,
      range_52w_high: price === null ? null : rangeHigh,
      /** Position of the canonical price inside the served 52-week band,
       *  clamped to 0–100 for display (a quote outside the bars' extremes —
       *  a quote-vs-bars timing gap — pins to the nearer edge, never a
       *  negative or >100 bar). */
      range_position_pct:
        price !== null && rangeLow !== null && rangeHigh !== null && rangeHigh > rangeLow
          ? Math.min(100, Math.max(0, Number((((price - rangeLow) / (rangeHigh - rangeLow)) * 100).toFixed(1))))
          : null,
      returns: price === null ? { ...NULL_RETURNS } : { ...d.returns },
      technicals: price === null ? { ...NULL_TECHNICALS } : { ...d.technicals },
      spread_anchor: { label: "", value: null, unit: null, display: EM_DASH },
      parity: null,
      unavailable_reason:
        price !== null
          ? null
          : spec.noBenchmarkReason ??
            (spec.scope === "mcx"
              ? "A derivation leg (international benchmark or USD/INR) did not answer — nothing is served one-legged."
              : "The quote transport returned no observation for this contract."),
      missing_bar_warning: price === null ? {} : { ...d.missing_bar_warning },
      has_full_pro_charts: spec.yahoo !== null,
      yahoo: spec.yahoo,
      short_name: spec.shortName ?? meta?.name ?? spec.id,
      // The MCX scope is the landed-parity scope: a benchmark row carries its
      // parity lineage, a no-benchmark row is withheld — neither is observed.
      derived: spec.parity !== null || spec.noBenchmarkReason !== null,
      summary_note: "",
      has_curve_series: false,
      curve_unavailable_reason: curveUnavailableReason(spec.scope),
      has_spot_series: false,
      spot_unavailable_reason: spotUnavailableReason(spec.scope),
      // Same gating as day_low / day_high, plus the history-instrument check:
      // an UNAVAILABLE row carries no number anywhere, and an MCX row has no
      // history instrument — a stray depth entry for one is never read.
      last_bar_low: spec.yahoo === null || price === null ? null : finitePositive(d.day_low),
      last_bar_high: spec.yahoo === null || price === null ? null : finitePositive(d.day_high),
      last_bar_date: spec.yahoo === null || price === null || d.last_bar_ts === null || !Number.isFinite(d.last_bar_ts) ? null : barDate(d.last_bar_ts),
    };
  });

  const byId = new Map(rows.map((r) => [r.id, r] as const));
  for (const row of rows) {
    const spec = SPEC_BY_ID.get(row.id)!;
    row.spread_anchor = resolveSpreadAnchor(spec, byId);
    if (spec.parity) row.parity = resolveParity(spec, row, byId);
    // The note is assembled last so it can quote the resolved anchor.
    row.summary_note = summaryNoteFor(row);
  }
  void nowMs;
  return rows;
}

/** One data-grounded sentence from the row's own fields, templated by scope
 *  and status: a withheld row states its reason, a derived row names its
 *  benchmark lineage, a quoted row carries its spread anchor. Nothing is
 *  typed here — the only figures a note can hold are the row's own
 *  spread-anchor display (which may quote its MCX twin) and its parity duty
 *  parameter; the row's price is never repeated. */
export function summaryNoteFor(row: CommodityUniverseRow): string {
  const subject = `${row.group} on ${row.venue}`;
  if (row.status === "UNAVAILABLE") {
    return `${subject} is withheld — ${row.unavailable_reason ?? "the quote transport returned no observation."}`;
  }
  const state = statusLabel(row.status, row.source);
  if (row.derived) {
    const lineage = row.parity
      ? `${row.parity.benchmark_id} (${row.parity.unit_conversion}${row.parity.duty_pct === null ? ", duty not modelled" : `, ${row.parity.duty_pct}% duty`})`
      : "its benchmark";
    return `${subject} is a landed-parity derivation from ${lineage} — not an MCX observation; no spread anchor is quoted.`;
  }
  const anchor = row.spread_anchor;
  if (anchor.value !== null) return `${subject} is quoted ${state}; anchor ${anchor.display}.`;
  if (anchor.label === "—") return `${subject} is quoted ${state}; no cross-spread anchor is defined for this contract.`;
  return `${subject} is quoted ${state}; anchor ${anchor.label} unavailable — a leg of the anchor is not quoted at this snapshot.`;
}

function resolveSpreadAnchor(spec: UniverseSpec, byId: Map<string, CommodityUniverseRow>): SpreadAnchor {
  const s = spec.spread;
  switch (s.kind) {
    case "ratio": {
      const a = byId.get(s.a)?.price ?? null;
      const b = byId.get(s.b)?.price ?? null;
      if (a === null || b === null || b <= 0) return { label: s.label, value: null, unit: s.unit, display: EM_DASH };
      const value = a / b;
      return { label: s.label, value, unit: s.unit, display: `${s.label} ${formatRatio(value, s.unit)}` };
    }
    case "difference": {
      const a = byId.get(s.a)?.price ?? null;
      const b = byId.get(s.b)?.price ?? null;
      if (a === null || b === null) return { label: s.label, value: null, unit: s.unit, display: EM_DASH };
      const value = a - b;
      const sign = value > 0 ? "+" : value < 0 ? SIGN_MINUS : "";
      return { label: s.label, value, unit: s.unit, display: `${s.label} ${sign}$${Math.abs(value).toFixed(2)} / ${s.unit.replace("USD / ", "")}` };
    }
    case "mcx_twin": {
      const twin = byId.get(s.twinId);
      const display = twin?.price != null ? `INR twin: ${twin.name} ${formatPrice(twin)}/${twin.unit.replace("INR / ", "")}` : `INR twin: ${twin?.name ?? s.twinId} — UNAVAILABLE`;
      return { label: "MCX twin", value: twin?.price ?? null, unit: twin?.unit ?? null, display };
    }
    case "parity":
      return { label: "Landed parity", value: null, unit: null, display: EM_DASH };
    default:
      return { label: "—", value: null, unit: null, display: EM_DASH };
  }
}

function resolveParity(spec: UniverseSpec, row: CommodityUniverseRow, byId: Map<string, CommodityUniverseRow>): LandedParity | null {
  const p = spec.parity!;
  const bench = byId.get(p.benchmarkId) ?? null;
  const benchmarkUsd = bench?.price ?? null;
  const duty = p.dutyPct;
  // Implied USD/INR: parity ÷ (benchmark × unit conversion × (1 + duty)). The
  // unit factor is read off the served parity and benchmark, so it is only
  // computable when both legs are present.
  let usdInrImplied: number | null = null;
  if (row.price !== null && benchmarkUsd !== null && benchmarkUsd > 0) {
    const perUnit = benchmarkUnitFactor(spec.id);
    if (perUnit !== null) {
      const gross = row.price / (benchmarkUsd * perUnit * (1 + (duty ?? 0) / 100));
      usdInrImplied = Number.isFinite(gross) && gross > 0 ? Number(gross.toFixed(2)) : null;
    }
  }
  const dutyText = duty === null ? "duty not modelled (ex-duty)" : `× (1 + ${duty}% duty)`;
  return {
    kind: "landed_parity",
    benchmark_id: p.benchmarkId,
    benchmark_instrument_id: bench?.instrument_id ?? p.benchmarkId,
    benchmark_usd: benchmarkUsd,
    unit_conversion: p.unitConversion,
    duty_pct: duty,
    usd_inr_implied: usdInrImplied,
    formula: `${p.benchmarkId} (USD) ${p.unitConversion} × USD/INR ${dutyText}`,
  };
}

/** The multiplier from the benchmark's USD quote to the MCX unit — the
 *  same factors lib/livePrice's derivation applies (one declaration each,
 *  cross-checked by test/commoditiesUniverse.test.ts against the spec). */
function benchmarkUnitFactor(mcxId: string): number | null {
  switch (mcxId) {
    case "GOLDMCX":
      return 10 / 31.1034768;
    case "SILVERMCX":
      return 1000 / 31.1034768;
    case "CRUDEOILMCX":
    case "NATGASMCX":
      return 1;
    case "COPPERMCX":
      return 2.2046226218;
    case "ALUMCX":
    case "ZINCMCX":
      return 0.001;
    default:
      return null;
  }
}

// ── Depth from bars (pure) ────────────────────────────────────────────────

export interface BarSeriesInput {
  timestamps: number[];
  open: number[];
  high: number[];
  low: number[];
  close: number[];
  volume: number[];
}

const DAY_MS = 86_400_000;
const HORIZON_DAYS: Record<"1W" | "1M" | "3M" | "6M" | "1Y", number> = { "1W": 7, "1M": 30, "3M": 90, "6M": 180, "1Y": 365 };
const MONTH_MS = 30.4375 * DAY_MS;

/** Return % from `startClose` to `endClose`, null on any unusable input. */
export function pctReturn(endClose: number | null, startClose: number | null): number | null {
  if (endClose === null || startClose === null || !(startClose > 0) || !Number.isFinite(endClose)) return null;
  const r = ((endClose - startClose) / startClose) * 100;
  return Number.isFinite(r) ? Number(r.toFixed(2)) : null;
}

/** Close of the daily bar nearest to `targetMs`, within `toleranceDays`. */
function closeNear(series: BarSeriesInput, targetMs: number, toleranceDays: number): number | null {
  let best = -1;
  let bestGap = Infinity;
  for (let i = 0; i < series.timestamps.length; i++) {
    const gap = Math.abs(series.timestamps[i] - targetMs);
    if (gap < bestGap) {
      bestGap = gap;
      best = i;
    }
  }
  if (best < 0 || bestGap > toleranceDays * DAY_MS) return null;
  return finitePositive(series.close[best]);
}

/** Expected minus observed monthly bars over a window — the missing-bar
 *  provenance the brief requires on 5Y / MAX charts (never negative). */
export function missingMonthlyBars(series: BarSeriesInput, windowMs: number | null): number {
  const ts = series.timestamps.filter((t) => Number.isFinite(t));
  if (ts.length === 0) return 0;
  const last = ts[ts.length - 1];
  const first = windowMs === null ? ts[0] : last - windowMs;
  const inWindow = ts.filter((t) => t >= first).length;
  const expected = Math.max(1, Math.round((last - first) / MONTH_MS) + 1);
  return Math.max(0, expected - inWindow);
}

export interface DepthInputs {
  daily: BarSeriesInput | null;
  monthly: BarSeriesInput | null;
  technicals: TechnicalSnapshot;
}

/** Bars-derived metrics. Every field fails closed to null without bars. */
export function computeDepth(inputs: DepthInputs): DepthMetrics {
  const out = emptyDepth();
  const { daily, monthly } = inputs;
  if (daily && daily.close.length > 0) {
    const n = daily.close.length;
    const lastClose = finitePositive(daily.close[n - 1]);
    const lastTs = daily.timestamps[n - 1];
    out.day_low = finitePositive(daily.low[n - 1]);
    out.day_high = finitePositive(daily.high[n - 1]);
    out.last_bar_ts = Number.isFinite(lastTs) ? lastTs : null;
    let lo = Infinity;
    let hi = -Infinity;
    const startIdx = Math.max(0, n - 252);
    for (let i = startIdx; i < n; i++) {
      const l = daily.low[i];
      const h = daily.high[i];
      if (typeof l === "number" && Number.isFinite(l) && l > 0) lo = Math.min(lo, l);
      if (typeof h === "number" && Number.isFinite(h) && h > 0) hi = Math.max(hi, h);
    }
    if (lo < Infinity) out.range_52w_low = lo;
    if (hi > -Infinity) out.range_52w_high = hi;
    for (const h of ["1W", "1M", "3M", "6M", "1Y"] as const) {
      const days = HORIZON_DAYS[h];
      out.returns[h] = pctReturn(lastClose, closeNear(daily, lastTs - days * DAY_MS, Math.ceil(days * 0.25) + 5));
    }
    out.technicals = { ...inputs.technicals };
    if (out.technicals.volume === null) out.technicals.volume = finite(daily.volume[n - 1]);
  }
  if (monthly && monthly.close.length > 0) {
    const m = monthly.close.length;
    const lastClose = finitePositive(monthly.close[m - 1]);
    const at = (monthsBack: number) => (m - 1 - monthsBack >= 0 ? finitePositive(monthly.close[m - 1 - monthsBack]) : null);
    out.returns["2Y"] = pctReturn(lastClose, at(24));
    out.returns["5Y"] = pctReturn(lastClose, at(60));
    out.returns["MAX"] = pctReturn(lastClose, finitePositive(monthly.close[0]));
    out.missing_bar_warning = {
      "5Y": missingMonthlyBars(monthly, 5 * 12 * MONTH_MS),
      MAX: missingMonthlyBars(monthly, null),
    };
  }
  return out;
}

// ── Screener: filter, sort, CSV (pure — the client owns the state) ────────

export type ScreenerFilter =
  | "all" | "global" | "mcx" | CommodityGroup
  | "quoted" | "unavail" | "gainers" | "decliners" | "big";

export const SCREENER_FILTERS: readonly { id: ScreenerFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "global", label: "Global USD" },
  { id: "mcx", label: "MCX India" },
  { id: "Precious Metals", label: "Bullion" },
  { id: "Energy", label: "Energy" },
  { id: "Base Metals", label: "Base Metals" },
  { id: "Agriculture", label: "Agriculture" },
  { id: "quoted", label: "Quoted" },
  { id: "unavail", label: "Unavailable" },
  { id: "gainers", label: "Gainers" },
  { id: "decliners", label: "Decliners" },
  { id: "big", label: "Big Movers |Δ|≥1%" },
];

export function isQuoted(row: Pick<CommodityUniverseRow, "status">): boolean {
  return row.status !== "UNAVAILABLE";
}

export function matchesFilter(row: CommodityUniverseRow, filter: ScreenerFilter): boolean {
  switch (filter) {
    case "all":
      return true;
    case "global":
      return row.scope === "global";
    case "mcx":
      return row.scope === "mcx";
    case "Precious Metals":
    case "Energy":
    case "Base Metals":
    case "Agriculture":
      return row.group === filter;
    case "quoted":
      return isQuoted(row);
    case "unavail":
      return !isQuoted(row);
    case "gainers":
      return row.change_pct_1d !== null && row.change_pct_1d > 0;
    case "decliners":
      return row.change_pct_1d !== null && row.change_pct_1d < 0;
    case "big":
      return row.change_pct_1d !== null && Math.abs(row.change_pct_1d) >= 1;
    default:
      return false;
  }
}

/** Case-insensitive substring over the identity fields only. */
export function matchesQuery(row: CommodityUniverseRow, q: string): boolean {
  const needle = q.trim().toLowerCase();
  if (!needle) return true;
  const hay = `${row.id} ${row.instrument_id} ${row.name} ${row.group} ${row.venue} ${row.unit}`.toLowerCase();
  return hay.includes(needle);
}

export type SortKey = "name" | "group" | "price" | "chg" | "status" | "range";
export type SortDir = 1 | -1;

/** Nulls always sort LAST regardless of direction (an unavailable price never tops a sort). */
export function sortRows(rows: readonly CommodityUniverseRow[], key: SortKey, dir: SortDir): CommodityUniverseRow[] {
  const value = (r: CommodityUniverseRow): string | number | null => {
    switch (key) {
      case "name":
        return r.name;
      case "group":
        return r.group;
      case "price":
        return r.price;
      case "chg":
        return r.change_pct_1d;
      case "status":
        return r.status;
      case "range":
        return r.range_position_pct;
      default:
        return null;
    }
  };
  const out = [...rows];
  out.sort((a, b) => {
    const av = value(a);
    const bv = value(b);
    if (av === null && bv === null) return a.id.localeCompare(b.id);
    if (av === null) return 1;
    if (bv === null) return -1;
    const cmp = typeof av === "string" && typeof bv === "string" ? av.localeCompare(bv) : (av as number) - (bv as number);
    return cmp !== 0 ? cmp * dir : a.id.localeCompare(b.id);
  });
  return out;
}

export const CSV_COLUMNS = ["id", "instrument_id", "name", "scope", "group", "venue", "unit", "price", "change_pct_1d", "status", "as_of_ist", "spread_anchor"] as const;

export function csvEscape(value: string | number | null | undefined): string {
  return `"${String(value ?? "").replace(/"/g, '""')}"`;
}

/** RFC 4180 CSV of EXACTLY the rows passed in (the caller passes its filtered, sorted set). */
export function rowsToCsv(rows: readonly CommodityUniverseRow[]): string {
  const lines = [CSV_COLUMNS.join(",")];
  for (const r of rows) {
    const record: Record<(typeof CSV_COLUMNS)[number], string | number | null> = {
      id: r.id,
      instrument_id: r.instrument_id,
      name: r.name,
      scope: r.scope,
      group: r.group,
      venue: r.venue,
      unit: r.unit,
      price: r.price,
      change_pct_1d: r.change_pct_1d,
      status: r.status,
      as_of_ist: r.as_of_ist,
      spread_anchor: r.spread_anchor.display,
    };
    lines.push(CSV_COLUMNS.map((c) => csvEscape(record[c])).join(","));
  }
  return lines.join("\n");
}

export const CSV_FILENAME = "rishi_commodities_screener.csv";

// ── Overview-card adapter ─────────────────────────────────────────────────

/** The canonical row as the client price-map entry the overview page (and
 *  any legacy `useLivePrices` consumer) reads — ONE mapper, so a card can
 *  never print a different price / % / stamp / status than the screener.
 *  `change` carries the PERCENT channel by the repo's PriceData convention
 *  (lib/livePrice: every fetcher serves its move as a percent on `change`). */
export function rowToPriceData(row: CommodityUniverseRow): PriceData {
  return {
    price: row.price,
    change: row.change_pct_1d,
    changePercent24h: row.change_pct_1d,
    changeAbs: row.change_abs_1d,
    volume24h: null,
    lastUpdated: row.as_of_ist,
    status: row.status,
    source: row.source,
  };
}

// ── Persisted state: localStorage with an in-memory fallback ─────────────
// Private browsing / sandboxed iframes can throw on every storage access;
// the screener's pins, sort and scope must still work (brief §6).

const memoryStore = new Map<string, string>();

export function safeStorageGet(key: string): string | null {
  try {
    const v = globalThis.localStorage?.getItem(key);
    return v ?? memoryStore.get(key) ?? null;
  } catch {
    return memoryStore.get(key) ?? null;
  }
}

export function safeStorageSet(key: string, value: string): void {
  memoryStore.set(key, value);
  try {
    globalThis.localStorage?.setItem(key, value);
  } catch {
    /* in-memory fallback holds the value for this session */
  }
}

/** Screener view preferences (persisted; every read is validated).
 *  Key: the blueprint's v8 name — a v4 preference under the old
 *  `rishi_commodities_screener_v4` key is not migrated (it only held the
 *  scope/layout/preset choice, which resets to its defaults). */
/** The screener's column presets. Commodities unified v8 (sprint 2) splits
 *  v4's merged "Performance & Spreads" into `performance` (multi-horizon
 *  returns) and `spreads` (the Spreads & Ratios Desk). */
export type ScreenerPreset = "overview" | "performance" | "technicals" | "spreads";

export interface ScreenerPrefs {
  scope: CommodityScope;
  layout: "table" | "grid";
  preset: ScreenerPreset;
}

export const SCREENER_PREFS_KEY = "rishi_commodities_screener_v5";

export function readScreenerPrefs(): ScreenerPrefs {
  const defaults: ScreenerPrefs = { scope: "global", layout: "table", preset: "overview" };
  const raw = safeStorageGet(SCREENER_PREFS_KEY);
  if (!raw) return defaults;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return defaults;
    const p = parsed as Partial<Record<keyof ScreenerPrefs, unknown>>;
    const preset: ScreenerPreset | null =
      p.preset === "overview" || p.preset === "performance" || p.preset === "technicals" || p.preset === "spreads" ? p.preset : null;
    return {
      scope: p.scope === "mcx" ? "mcx" : "global",
      layout: p.layout === "grid" ? "grid" : "table",
      preset: preset ?? "overview",
    };
  } catch {
    return defaults;
  }
}

export function writeScreenerPrefs(prefs: ScreenerPrefs): void {
  safeStorageSet(SCREENER_PREFS_KEY, JSON.stringify(prefs));
}

/** Pinned instrument ids. Key: the blueprint's v8 name — the commodities
 *  watchlist owns its own key and no longer shares the Pulse / Today desks'
 *  `rishi_pulse_pins_v3` (those desks keep theirs; nothing is migrated, as a
 *  shared key held foreign desk ids alongside the commodity ones). */
export const PINS_KEY = "rishi_comm_pins_v5";

export function readPins(): string[] {
  const raw = safeStorageGet(PINS_KEY);
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export function writePins(ids: readonly string[]): void {
  safeStorageSet(PINS_KEY, JSON.stringify(ids));
}
