// lib/commodities/screenerV8.ts — Commodities unified v8 (sprint 2): the
// All-Commodities Screener's PURE helpers.
//
// Everything here is dependency-free (no I/O beyond the safe storage
// wrappers, no clock, no fetch) so the server render, the hydrated client
// and the unit tests all compute the same thing from the same rows:
//   - breadth counts over the rows it is GIVEN (the screener passes its
//     filtered set — never the whole universe behind the user's back);
//   - heat buckets at the prototype's heatStyle thresholds;
//   - column visibility, saved screens and density under the blueprint's v8
//     storage keys — a corrupt or foreign value is ignored, never thrown,
//     and a blocked localStorage falls back to memory (universeCore);
//   - the Spreads & Ratios Desk, built ONLY from spread definitions that are
//     already in the universe spec (no new fetches, no number the universe
//     does not already disclose);
//   - the compare tray's 2–3 cap and the not-comparable rule (different
//     units or currencies → the raw values are never divided).
//
// Honesty invariants (C1/C34/C35): a missing leg renders UNAVAILABLE with
// that leg's own reason; a derived figure is labelled derived/implied; no
// fixture value from the prototype is repeated here.

import {
  COMMODITY_GROUPS,
  COMMODITY_UNIVERSE,
  EM_DASH,
  SCREENER_FILTERS,
  formatRatio,
  safeStorageGet,
  safeStorageSet,
  statusLabel,
  type CommodityCurrency,
  type CommodityGroup,
  type CommodityStatus,
  type CommodityUniverseRow,
  type ScreenerFilter,
  type ScreenerPreset,
  type SortDir,
  type SortKey,
} from "@/lib/commodities/universeCore";

const SIGN_MINUS = "\u2212";

// ── Presets ───────────────────────────────────────────────────────────────

/** The three column-table presets. `spreads` is its own desk (no columns). */
export type TablePreset = Exclude<ScreenerPreset, "spreads">;
export const TABLE_PRESETS: readonly TablePreset[] = ["overview", "performance", "technicals"];

// ── Breadth ───────────────────────────────────────────────────────────────

type MoveRow = Pick<CommodityUniverseRow, "status" | "change_pct_1d">;

export interface BreadthCounts {
  advancing: number;
  declining: number;
  /** Quoted, but the move is exactly zero or was not disclosed. */
  flat: number;
  unavailable: number;
  total: number;
}

/** Advancing / declining / flat / unavailable over exactly the rows passed
 *  in. The four buckets partition the set (they sum to `total`) so the
 *  stacked bar is always whole. */
export function breadthCounts(rows: readonly MoveRow[]): BreadthCounts {
  const out: BreadthCounts = { advancing: 0, declining: 0, flat: 0, unavailable: 0, total: rows.length };
  for (const r of rows) {
    if (r.status === "UNAVAILABLE") out.unavailable += 1;
    else if (r.change_pct_1d === null || r.change_pct_1d === 0) out.flat += 1;
    else if (r.change_pct_1d > 0) out.advancing += 1;
    else out.declining += 1;
  }
  return out;
}

export type BreadthKey = "advancing" | "declining" | "flat" | "unavailable";

/** Each bucket's width in percent of the total (0 for an empty set). */
export function breadthShares(counts: BreadthCounts): Record<BreadthKey, number> {
  if (counts.total === 0) return { advancing: 0, declining: 0, flat: 0, unavailable: 0 };
  const share = (n: number) => (n / counts.total) * 100;
  return { advancing: share(counts.advancing), declining: share(counts.declining), flat: share(counts.flat), unavailable: share(counts.unavailable) };
}

// ── Heat strip ────────────────────────────────────────────────────────────

export type HeatBucket = "surge" | "rally" | "mild-up" | "flat" | "mild-down" | "selloff" | "unavailable";

/** The prototype's heatStyle cut-offs, kept verbatim so the strip reads the
 *  same at a glance. Note the asymmetry is the design's own: the up side has
 *  a third (≥ 5 %) tier, the down side does not. */
export const HEAT_THRESHOLDS = { surge: 5, rally: 1.5, selloff: -1 } as const;

/** The bucket a row's 1D move falls into. A withheld row — or a quoted row
 *  whose move was not disclosed — is the neutral `unavailable` bucket. */
export function heatBucket(row: MoveRow): HeatBucket {
  const chg = row.change_pct_1d;
  if (row.status === "UNAVAILABLE" || chg === null) return "unavailable";
  if (chg >= HEAT_THRESHOLDS.surge) return "surge";
  if (chg >= HEAT_THRESHOLDS.rally) return "rally";
  if (chg > 0) return "mild-up";
  if (chg <= HEAT_THRESHOLDS.selloff) return "selloff";
  if (chg < 0) return "mild-down";
  return "flat";
}

export interface HeatGroup {
  group: CommodityGroup;
  tiles: CommodityUniverseRow[];
}

/** One tile per row, grouped by asset group in the universe's group order;
 *  within a group the incoming (sorted) order is preserved. */
export function groupHeatTiles(rows: readonly CommodityUniverseRow[]): HeatGroup[] {
  const out: HeatGroup[] = [];
  for (const group of COMMODITY_GROUPS) {
    const tiles = rows.filter((r) => r.group === group);
    if (tiles.length > 0) out.push({ group, tiles });
  }
  return out;
}

// ── Column visibility ─────────────────────────────────────────────────────

export type ScreenerColumnId =
  | "group" | "unitVenue" | "price" | "chg" | "status" | "range" | "action"
  | "m1" | "m3" | "y1"
  | "sma20" | "rsi14" | "macdHist" | "volume";

export interface ScreenerColumn {
  id: ScreenerColumnId;
  /** A `commoditiesUnified.col.*` key — the same label the header prints. */
  label: string;
}

const col = (id: ScreenerColumnId, key: string): ScreenerColumn => ({ id, label: `commoditiesUnified.col.${key}` });

/** The hideable columns of each table preset, in table order. The Instrument
 *  anchor column is never listed — it is the frozen key of every row. */
export const SCREENER_COLUMNS: Record<TablePreset, readonly ScreenerColumn[]> = {
  overview: [col("group", "group"), col("unitVenue", "unitVenue"), col("price", "price"), col("chg", "change1d"), col("status", "status"), col("range", "rangePos"), col("action", "action")],
  performance: [col("price", "price"), col("chg", "change1d"), col("m1", "m1"), col("m3", "m3"), col("y1", "y1"), col("action", "action")],
  technicals: [col("price", "price"), col("sma20", "sma20"), col("rsi14", "rsi14"), col("macdHist", "macdHist"), col("volume", "volume"), col("range", "range"), col("action", "action")],
};

/** Per preset, only the columns that were explicitly switched off (or back
 *  on). An absent column is visible. */
export type ColumnPrefs = Record<TablePreset, Partial<Record<ScreenerColumnId, boolean>>>;

export const COLUMN_PREFS_STORAGE = "rishi_scr_cols_v6";

export function defaultColumnPrefs(): ColumnPrefs {
  return { overview: {}, performance: {}, technicals: {} };
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/** Every stored entry is validated against the preset's own column list; an
 *  unknown preset, a column of another preset or a non-boolean value is
 *  dropped. Unparseable JSON yields the defaults. */
export function readColumnPrefs(): ColumnPrefs {
  const out = defaultColumnPrefs();
  const raw = safeStorageGet(COLUMN_PREFS_STORAGE);
  if (!raw) return out;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return out;
    for (const preset of TABLE_PRESETS) {
      const section = parsed[preset];
      if (!isRecord(section)) continue;
      const allowed = new Set<string>(SCREENER_COLUMNS[preset].map((c) => c.id));
      for (const [key, value] of Object.entries(section)) {
        if (allowed.has(key) && typeof value === "boolean") out[preset][key as ScreenerColumnId] = value;
      }
    }
  } catch {
    return defaultColumnPrefs();
  }
  return out;
}

export function writeColumnPrefs(prefs: ColumnPrefs): void {
  safeStorageSet(COLUMN_PREFS_STORAGE, JSON.stringify(prefs));
}

export function isColumnVisible(prefs: ColumnPrefs, preset: TablePreset, id: ScreenerColumnId): boolean {
  return prefs[preset][id] !== false;
}

// ── Density ───────────────────────────────────────────────────────────────

export type ScreenerDensity = "comfortable" | "compact";
export const DENSITY_STORAGE = "rishi_scr_density_v5";

export function readDensity(): ScreenerDensity {
  return safeStorageGet(DENSITY_STORAGE) === "compact" ? "compact" : "comfortable";
}

export function writeDensity(density: ScreenerDensity): void {
  safeStorageSet(DENSITY_STORAGE, density);
}

// ── Saved screen presets ──────────────────────────────────────────────────

export const SORT_KEYS: readonly SortKey[] = ["name", "group", "price", "chg", "status", "range"];

/** A saved screen = the filter, the search and the sort it was saved with.
 *  The preset (columns) and the column visibility are NOT part of it. */
export interface SavedScreen {
  name: string;
  filter: ScreenerFilter;
  query: string;
  sortKey: SortKey;
  sortDir: SortDir;
}

export const SAVED_SCREENS_STORAGE = "rishi_scr_presets_v6";
export const SAVED_SCREEN_NAME_MAX = 40;
export const SAVED_SCREENS_MAX = 12;

/** Trimmed and cut to the cap (the name input carries the same maxLength). */
export function normalizeScreenName(name: string): string {
  return name.trim().slice(0, SAVED_SCREEN_NAME_MAX);
}

const FILTER_IDS: ReadonlySet<string> = new Set(SCREENER_FILTERS.map((f) => f.id));

function coerceScreen(value: unknown): SavedScreen | null {
  if (!isRecord(value)) return null;
  const name = typeof value.name === "string" ? normalizeScreenName(value.name) : "";
  if (!name) return null;
  const filter = typeof value.filter === "string" && FILTER_IDS.has(value.filter) ? (value.filter as ScreenerFilter) : null;
  const sortKey = typeof value.sortKey === "string" && (SORT_KEYS as readonly string[]).includes(value.sortKey) ? (value.sortKey as SortKey) : null;
  const sortDir = value.sortDir === 1 || value.sortDir === -1 ? value.sortDir : null;
  const query = typeof value.query === "string" ? value.query : null;
  if (filter === null || sortKey === null || sortDir === null || query === null) return null;
  return { name, filter, query, sortKey, sortDir };
}

/** The stored list, every entry validated; a non-array, unparseable JSON or
 *  a foreign entry yields nothing — never an exception. */
export function readSavedScreens(): SavedScreen[] {
  const raw = safeStorageGet(SAVED_SCREENS_STORAGE);
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.slice(0, SAVED_SCREENS_MAX).map(coerceScreen).filter((s): s is SavedScreen => s !== null);
  } catch {
    return [];
  }
}

export function writeSavedScreens(list: readonly SavedScreen[]): void {
  safeStorageSet(SAVED_SCREENS_STORAGE, JSON.stringify(list.slice(0, SAVED_SCREENS_MAX)));
}

/** Appends a screen unless its name is empty after trimming or the list is
 *  already at the cap. Never mutates the input; returns a fresh list. */
export function addSavedScreen(list: readonly SavedScreen[], screen: SavedScreen): { list: SavedScreen[]; added: boolean } {
  const name = normalizeScreenName(screen.name);
  if (!name || list.length >= SAVED_SCREENS_MAX) return { list: [...list], added: false };
  return { list: [...list, { ...screen, name }], added: true };
}

export function removeSavedScreen(list: readonly SavedScreen[], index: number): SavedScreen[] {
  if (!Number.isInteger(index) || index < 0 || index >= list.length) return [...list];
  return list.filter((_, i) => i !== index);
}

// ── Status freshness ──────────────────────────────────────────────────────

/** Freshness ranking, best → worst. A DERIVED leg is weaker than any
 *  observation; an UNAVAILABLE leg is the weakest. */
const STATUS_RANK: Record<CommodityStatus, number> = { LIVE: 0, CACHED: 1, DELAYED: 2, DERIVED: 3, UNAVAILABLE: 4 };

/** The worse of two statuses (either one when they are equal). */
export function statusWorse(a: CommodityStatus, b: CommodityStatus): CommodityStatus {
  return STATUS_RANK[a] >= STATUS_RANK[b] ? a : b;
}

// ── Spreads & Ratios Desk ─────────────────────────────────────────────────

export type SpreadDeskKind = "ratio" | "difference" | "parity";

export interface SpreadLeg {
  id: string;
  instrument_id: string;
  short_name: string;
  unit: string;
  currency: CommodityCurrency;
  price: number | null;
  status: CommodityStatus;
  source: string | null;
  as_of_ist: string | null;
  as_of_label: string | null;
  unavailable_reason: string | null;
}

export interface SpreadDeskRow {
  /** Stable key, e.g. "ratio:GOLD:SILVER" or "parity:GOLDMCX". */
  key: string;
  kind: SpreadDeskKind;
  /** "Gold/Silver", "Brent−WTI", "Copper/Gold" or "Landed parity · Gold MCX". */
  label: string;
  group: CommodityGroup;
  /** Both legs in formula order (numerator/minuend/parity row first). */
  legs: readonly [SpreadLeg, SpreadLeg];
  /** The universe's own formula text. */
  formula: string;
  unit: string | null;
  /** null exactly when a leg is missing. */
  value: number | null;
  /** Human rendering, or "UNAVAILABLE". */
  display: string;
  /** Names every missing leg with that leg's own reason; null when both legs are quoted. */
  unavailableReason: string | null;
  /** The weaker leg (by status, then by the older stamp). */
  worseLeg: SpreadLeg;
  /** The worse leg's status label and as-of stamp. */
  freshness: string;
}

function toLeg(row: CommodityUniverseRow): SpreadLeg {
  return {
    id: row.id,
    instrument_id: row.instrument_id,
    short_name: row.short_name,
    unit: row.unit,
    currency: row.currency,
    price: row.price,
    status: row.status,
    source: row.source,
    as_of_ist: row.as_of_ist,
    as_of_label: row.as_of_label,
    unavailable_reason: row.unavailable_reason,
  };
}

/** The worse of two legs: by status rank first, then by the older stamp (a
 *  missing stamp counts as oldest); either when still tied. */
export function worseLeg(a: SpreadLeg, b: SpreadLeg): SpreadLeg {
  const ra = STATUS_RANK[a.status];
  const rb = STATUS_RANK[b.status];
  if (ra !== rb) return ra > rb ? a : b;
  const ta = a.as_of_ist ?? "";
  const tb = b.as_of_ist ?? "";
  if (ta !== tb) return ta < tb ? a : b;
  return a;
}

const MISSING_LEG_FALLBACK = "no observation is served for this leg";

function unavailableReason(legs: readonly [SpreadLeg, SpreadLeg]): string | null {
  const missing = legs.filter((l) => l.price === null);
  if (missing.length === 0) return null;
  return missing.map((l) => `${l.id}: ${l.unavailable_reason ?? MISSING_LEG_FALLBACK}`).join(" · ");
}

function ratioDisplay(label: string, value: number, unit: string): string {
  return `${label} ${formatRatio(value, unit)}`;
}

function differenceDisplay(label: string, value: number, unit: string): string {
  const sign = value > 0 ? "+" : value < 0 ? SIGN_MINUS : "";
  return `${label} ${sign}$${Math.abs(value).toFixed(2)} / ${unit.replace("USD / ", "")}`;
}

/** The desk: every spread definition the universe already declares, once
 *  each (a definition carried by two rows — Gold/Silver sits on both GOLD
 *  and SILVER — is listed once), plus the landed-parity anchor of every MCX
 *  row that has a benchmark. Reads only the rows it is given. */
export function buildSpreadDesk(rows: readonly CommodityUniverseRow[]): SpreadDeskRow[] {
  const byId = new Map(rows.map((r) => [r.id, r] as const));
  const leg = (id: string): SpreadLeg | null => {
    const r = byId.get(id);
    return r ? toLeg(r) : null;
  };
  const seen = new Set<string>();
  const out: SpreadDeskRow[] = [];
  const push = (key: string, kind: SpreadDeskKind, label: string, group: CommodityGroup, pair: readonly [string, string], formula: string, unit: string | null, value: number | null, display: string) => {
    if (seen.has(key)) return;
    seen.add(key);
    const a = leg(pair[0]);
    const b = leg(pair[1]);
    if (!a || !b) return;
    const legs: readonly [SpreadLeg, SpreadLeg] = [a, b];
    const missing = unavailableReason(legs);
    const worse = worseLeg(a, b);
    out.push({
      key,
      kind,
      label,
      group,
      legs,
      formula,
      unit,
      value: missing === null ? value : null,
      display: missing === null ? display : "UNAVAILABLE",
      unavailableReason: missing,
      worseLeg: worse,
      freshness: `${statusLabel(worse.status, worse.source)} · ${worse.as_of_label ?? EM_DASH}`,
    });
  };

  for (const spec of COMMODITY_UNIVERSE) {
    if (spec.parity) {
      const mcx = byId.get(spec.id);
      const parity = mcx?.parity ?? null;
      const value = parity?.usd_inr_implied ?? null;
      push(
        `parity:${spec.id}`,
        "parity",
        `Landed parity · ${mcx?.short_name ?? spec.id}`,
        spec.group,
        [spec.id, spec.parity.benchmarkId],
        parity?.formula ?? `${spec.parity.benchmarkId} (USD) ${spec.parity.unitConversion} × USD/INR`,
        "USD/INR",
        value,
        value === null ? "UNAVAILABLE" : `USD/INR ≈ ${value.toFixed(2)} (implied)`,
      );
      continue;
    }
    const s = spec.spread;
    if (s.kind === "ratio") {
      const a = byId.get(s.a)?.price ?? null;
      const b = byId.get(s.b)?.price ?? null;
      const value = a !== null && b !== null && b > 0 ? a / b : null;
      push(`ratio:${s.a}:${s.b}`, "ratio", s.label, spec.group, [s.a, s.b], `${byId.get(s.a)?.short_name ?? s.a} ÷ ${byId.get(s.b)?.short_name ?? s.b}`, s.unit, value, value === null ? "UNAVAILABLE" : ratioDisplay(s.label, value, s.unit));
    } else if (s.kind === "difference") {
      const a = byId.get(s.a)?.price ?? null;
      const b = byId.get(s.b)?.price ?? null;
      const value = a !== null && b !== null ? a - b : null;
      push(`difference:${s.a}:${s.b}`, "difference", s.label, spec.group, [s.a, s.b], `${byId.get(s.a)?.short_name ?? s.a} − ${byId.get(s.b)?.short_name ?? s.b}`, s.unit, value, value === null ? "UNAVAILABLE" : differenceDisplay(s.label, value, s.unit));
    }
  }
  return out;
}

// ── Compare ───────────────────────────────────────────────────────────────

export const COMPARE_MIN = 2;
export const COMPARE_MAX = 3;

/** Add (below the cap) or remove one instrument. Never mutates the input. */
export function toggleCompare(list: readonly string[], id: string): string[] {
  if (list.includes(id)) return list.filter((x) => x !== id);
  if (list.length >= COMPARE_MAX) return [...list];
  return [...list, id];
}

export interface Comparability {
  /** True only when every instrument is quoted in the SAME unit AND currency. */
  comparable: boolean;
  unitsDiffer: boolean;
  currenciesDiffer: boolean;
  /** The distinct units, in order of first appearance. */
  units: string[];
}

/** The not-comparable rule: instruments quoted in different units or
 *  currencies are flagged, and the UI then shows each value with its own
 *  unit and the MCX rows' disclosed landed-parity lineage instead of a
 *  numeric ratio. No cross-unit conversion is ever computed here. */
export function comparability(rows: readonly Pick<CommodityUniverseRow, "unit" | "currency">[]): Comparability {
  const units = [...new Set(rows.map((r) => r.unit))];
  const currencies = [...new Set(rows.map((r) => r.currency))];
  return {
    comparable: units.length <= 1 && currencies.length <= 1,
    unitsDiffer: units.length > 1,
    currenciesDiffer: currencies.length > 1,
    units,
  };
}
