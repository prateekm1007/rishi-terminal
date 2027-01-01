/**
 * lib/pulse/sectorRange.ts — the Sectors tab's range-conviction math (token:
 * pulse-v7-tables-explorers, 2027-01-01; v7 mockup TAB 3).
 *
 * The v7 Sectors table reads each NSE sector index's own OHLC print:
 *   - Close in Range: rangePos = (last − low) ÷ (high − low), clamped 0–100;
 *   - Open → Last: the intraday move (last − open) ÷ open;
 *   - vs. Nifty (pp): the sector change minus the NIFTY 50 benchmark change;
 *   - Near Session Highs: how many sectors closed at ≥ 85% of their day range.
 *
 * Null is a real value (C36). The mockup's prototype answered 50 for a
 * degenerate band and 0 for a missing open — fabricated defaults. Here a
 * degenerate band (high = low), a missing OHLC leg or an unobserved
 * benchmark change propagates null, and the cell renders "—".
 *
 * Pure and deterministic: no clock, no randomness, no I/O.
 */

/** The Near Session Highs threshold (percent of the day range). */
export const NEAR_HIGH_PCT = 85;

/** The return-mode toggle: raw % change, or relative to the NIFTY 50 (pp). */
export type SectorReturnMode = "abs" | "rel";

/** The sortable columns of the v7 sector table. */
export type SectorSortKey = "name" | "last" | "chg" | "intraday" | "rangePos";

export const SECTOR_SORT_KEYS: readonly SectorSortKey[] = ["name", "last", "chg", "intraday", "rangePos"];

/** The OHLC slice a row carries (the breadth wire's numeric fields are
 *  number-or-null; strings are tolerated and parsed, never guessed). */
export interface SectorOhlcLike {
  last?: number | string | null;
  open?: number | string | null;
  high?: number | string | null;
  low?: number | string | null;
  changePct?: number | string | null;
}

/** A finite number, or null for anything else (null, undefined, NaN, text). */
export function finiteNumber(v: unknown): number | null {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
}

/**
 * rangePos = (last − low) ÷ (high − low) × 100, clamped to 0–100.
 * Null when any of last / high / low is unobserved or the band is degenerate
 * (high ≤ low) — there is no position inside a zero-width band.
 */
export function rangePosition(r: SectorOhlcLike): number | null {
  const last = finiteNumber(r.last);
  const high = finiteNumber(r.high);
  const low = finiteNumber(r.low);
  if (last === null || high === null || low === null) return null;
  const span = high - low;
  if (span <= 0) return null;
  const pos = ((last - low) / span) * 100;
  // a print outside its own band is anomalous; it sits at the band edge, never beyond it
  return Math.max(0, Math.min(100, pos));
}

/**
 * The intraday move (last − open) ÷ open × 100. Null when the open is
 * unobserved or not positive, or the last is unobserved.
 */
export function intradayFromOpen(r: SectorOhlcLike): number | null {
  const last = finiteNumber(r.last);
  const open = finiteNumber(r.open);
  if (last === null || open === null || open <= 0) return null;
  return ((last - open) / open) * 100;
}

/**
 * The sector's return relative to the benchmark, in percentage points:
 * change − benchmarkChange. Null when either is unobserved.
 */
export function relativeChangePct(changePct: number | null, benchmarkChangePct: number | null): number | null {
  if (changePct === null || benchmarkChangePct === null) return null;
  if (!Number.isFinite(changePct) || !Number.isFinite(benchmarkChangePct)) return null;
  return changePct - benchmarkChangePct;
}

export interface NearHighTally {
  /** Rows whose rangePos ≥ NEAR_HIGH_PCT. */
  nearHigh: number;
  /** Rows with a computable rangePos (an honest denominator for the share). */
  observed: number;
  /** The roster size — the KPI's printed denominator. */
  total: number;
}

/** Count the near-high closes over the roster handed in (the caller excludes the benchmark). */
export function nearHighTally(rows: readonly SectorOhlcLike[]): NearHighTally {
  let nearHigh = 0;
  let observed = 0;
  for (const r of rows) {
    const pos = rangePosition(r);
    if (pos === null) continue;
    observed += 1;
    if (pos >= NEAR_HIGH_PCT) nearHigh += 1;
  }
  return { nearHigh, observed, total: rows.length };
}

/** "n / roster size"; "—" for an empty roster (no count without a set). */
export function nearHighLabel(t: NearHighTally): string {
  return t.total === 0 ? "—" : `${t.nearHigh} / ${t.total}`;
}

/** "70%" for a position; "—" without one. */
export function rangePosLabel(pos: number | null): string {
  return pos === null ? "—" : `${Math.round(pos)}%`;
}

/** "909 – 935" (en-IN, no decimals) for a band; "—" when either edge is unobserved. */
export function lowHighLabel(low: number | string | null | undefined, high: number | string | null | undefined): string {
  const lo = finiteNumber(low);
  const hi = finiteNumber(high);
  if (lo === null || hi === null) return "—";
  const f = (v: number) => v.toLocaleString("en-IN", { maximumFractionDigits: 0 });
  return `${f(lo)} – ${f(hi)}`;
}

/** "+0.70 pp" / "−0.70 pp" with a true minus; null answers "—". */
export function signedPp(v: number | null): string {
  if (v === null || !Number.isFinite(v)) return "—";
  return `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(2)} pp`;
}

/** A case-insensitive substring match over the sector name; a blank query matches every row. */
export function sectorMatchesQuery(sector: string, query: string): boolean {
  const q = query.trim().toLowerCase();
  return q === "" || sector.toLowerCase().includes(q);
}

/**
 * Deterministic sort: observed values only; a row without the sort's input
 * sorts last regardless of direction (unobserved is not zero). Ties keep the
 * roster order (a stable sort).
 */
export function sortSectorRows<T extends SectorOhlcLike & { sector: string }>(
  rows: readonly T[],
  key: SectorSortKey,
  dir: 1 | -1,
): T[] {
  const valueOf = (r: T): number | null => {
    switch (key) {
      case "last":
        return finiteNumber(r.last);
      case "chg":
        return finiteNumber(r.changePct);
      case "intraday":
        return intradayFromOpen(r);
      case "rangePos":
        return rangePosition(r);
      default:
        return null;
    }
  };
  return [...rows].sort((a, b) => {
    if (key === "name") return a.sector.localeCompare(b.sector) * dir;
    const av = valueOf(a);
    const bv = valueOf(b);
    if (av === null && bv === null) return a.sector.localeCompare(b.sector);
    if (av === null) return 1;
    if (bv === null) return -1;
    return (av - bv) * dir;
  });
}

/** The default direction of a sort key on first click (names ascend, numbers descend). */
export function defaultSortDir(key: SectorSortKey): 1 | -1 {
  return key === "name" ? 1 : -1;
}

/** `&sec=` → the return mode; anything but "rel" is the default "abs". */
export function parseSectorMode(raw: string | null | undefined): SectorReturnMode {
  return raw === "rel" ? "rel" : "abs";
}

/** `&sort=` → a known sort key, or null when absent / unknown (the caller keeps its default). */
export function parseSectorSort(raw: string | null | undefined): SectorSortKey | null {
  return SECTOR_SORT_KEYS.find((k) => k === raw) ?? null;
}
