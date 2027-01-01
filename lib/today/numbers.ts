// lib/today/numbers.ts — today-v7-unified-intelligence.
//
// PURE arithmetic for the numbers rail: the selected-stock spread, the
// diverging mover map, the DERIVED cross-asset ratios, the stake-impact
// column, the oil-shock scenario, the "what remains unknown" rows and the
// "what would change this page" triggers. Every function propagates a
// missing input as null (C36); nothing here reads a clock, storage or React.
//
// The stake column and the scenario are ARITHMETIC over observed values and
// are labelled as such by their callers — never a forecast, never advice.

import { signedPct, type ObservedMove } from "./edition";

export { selectedSpread } from "./edition";

const finite = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/* ── the mover map ───────────────────────────────────────────────────── */

export interface MoverMapRow {
  symbol: string;
  pct: number;
  /** Bar length as a percentage of the half-track (widest move = 50). */
  widthPct: number;
  side: "pos" | "neg";
}

/** Diverging bars with zero at the centre: the widest selected move fills
 *  half the track. A row with no disclosed change is dropped — never drawn
 *  as a zero-width bar that would read as "unchanged". */
export function moverMapRows(rows: ReadonlyArray<{ symbol: string; pct: number | null }>): MoverMapRow[] {
  const observed = rows.map((r) => ({ symbol: r.symbol, pct: finite(r.pct) })).filter((r): r is { symbol: string; pct: number } => r.pct !== null);
  const widest = observed.reduce((m, r) => Math.max(m, Math.abs(r.pct)), 0);
  return observed.map((r) => ({
    symbol: r.symbol,
    pct: r.pct,
    widthPct: widest === 0 ? 0 : (Math.abs(r.pct) / widest) * 50,
    side: r.pct >= 0 ? "pos" : "neg",
  }));
}

/* ── derived ratios (labelled DERIVED) ───────────────────────────────── */

export interface Priced {
  price: number | null;
  at: string | null;
}

export interface DerivedRatio {
  label: string;
  value: string;
  derived: true;
  /** The two inputs the ratio was computed from, each with its own clock. */
  basis: string;
}

/** Gold / silver (ounces of silver per ounce of gold) and ETH / BTC, ONLY
 *  when both inputs are observed prices. A missing input withholds its
 *  ratio — a ratio is never computed from a single leg. */
export function derivedRatios(p: { gold?: Priced | null; silver?: Priced | null; btc?: Priced | null; eth?: Priced | null }): DerivedRatio[] {
  const out: DerivedRatio[] = [];
  const ok = (x: Priced | null | undefined): x is Priced => Boolean(x) && finite(x!.price) !== null && x!.price! > 0;
  if (ok(p.gold) && ok(p.silver)) {
    out.push({
      label: "Gold / silver",
      value: (p.gold!.price! / p.silver!.price!).toFixed(1),
      derived: true,
      basis: `gold ${p.gold!.at ?? "time not disclosed"} ÷ silver ${p.silver!.at ?? "time not disclosed"}`,
    });
  }
  if (ok(p.btc) && ok(p.eth)) {
    out.push({
      label: "ETH / BTC",
      value: (p.eth!.price! / p.btc!.price!).toFixed(4),
      derived: true,
      basis: `ether ${p.eth!.at ?? "time not disclosed"} ÷ bitcoin ${p.btc!.at ?? "time not disclosed"}`,
    });
  }
  return out;
}

/* ── the stake-impact column ─────────────────────────────────────────── */

/** The day's move on the reader's stake, rounded to whole rupees with
 *  en-IN grouping ("+₹3,250" / "−₹2,610"). Null when the move is not
 *  disclosed or the stake is not a positive number. */
export function stakeImpact(amount: number | null | undefined, pct: number | null | undefined): string | null {
  const a = finite(amount);
  const m = finite(pct);
  if (a === null || m === null || a <= 0) return null;
  const v = Math.round((a * m) / 100);
  return `${v < 0 ? "\u2212₹" : "+₹"}${Math.abs(v).toLocaleString("en-IN")}`;
}

/* ── the oil-shock scenario ──────────────────────────────────────────── */

export const SHOCK_MIN = -10;
export const SHOCK_MAX = 15;
export const SHOCK_STEP = 1;
export const SHOCK_DEFAULT = 5;

/** Scenario price = observed base × (1 + shock). Arithmetic only — not a
 *  price target or forecast. Null without a base print, or for a shock
 *  outside the slider's range. */
export function scenarioPrice(base: number | null | undefined, shock: number): number | null {
  const b = finite(base);
  const s = finite(shock);
  if (b === null || b <= 0 || s === null || s < SHOCK_MIN || s > SHOCK_MAX) return null;
  return b * (1 + s / 100);
}

/* ── what remains unknown ────────────────────────────────────────────── */

export interface UnknownRow {
  missing: string;
  wontSay: string;
}

/** Every input this render lacks becomes one "missing → so we will not say"
 *  row. An observed input removes its row. */
export function unknownRows(input: { breadth: boolean; usdInr: ObservedMove | null; yields: boolean; lens: boolean }): UnknownRow[] {
  const rows: UnknownRow[] = [];
  if (!input.breadth) rows.push({ missing: "NSE breadth (advances / declines) on this server render", wontSay: "Whether most stocks are up or down here; the Market Mood card loads breadth separately" });
  if (!input.usdInr || finite(input.usdInr.pct) === null) rows.push({ missing: "USD/INR", wontSay: "What the rupee is doing" });
  if (!input.yields) rows.push({ missing: "US yield curve", wontSay: "What rates explain" });
  if (!input.lens) rows.push({ missing: "Economist Lens inputs (US 2Y / 10Y, USD/INR)", wontSay: "Any lens reading" });
  return rows;
}

/* ── what would change this page ─────────────────────────────────────── */

/** Observable triggers derived from the snapshot's OWN levels — each names
 *  the level it would have to cross. No input, no trigger (never an
 *  invented level). */
export function pageTriggers(input: {
  benchmark: ObservedMove | null;
  benchmarkLabel?: string;
  spread: number | null;
  cross: { label: string; pct: number } | null;
  ratio: { label: string; value: string } | null;
}): string[] {
  const out: string[] = [];
  const b = input.benchmark ? finite(input.benchmark.pct) : null;
  if (b !== null) {
    const label = input.benchmarkLabel ?? "the index";
    out.push(`${label} moving beyond 0.5% either way from its observed ${signedPct(b)} move.`);
  }
  const s = finite(input.spread);
  if (s !== null) out.push(`The selected-stock spread narrowing below half its observed ${s.toFixed(2)} pp.`);
  if (input.cross && finite(input.cross.pct) !== null) {
    out.push(`${input.cross.label} giving back its observed ${signedPct(input.cross.pct)} move at the next close.`);
  }
  if (input.ratio) out.push(`The ${input.ratio.label} ratio crossing its derived ${input.ratio.value}.`);
  return out;
}
