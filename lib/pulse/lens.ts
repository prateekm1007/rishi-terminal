/**
 * lib/pulse/lens.ts — the ONE Economist Lens model shared by /pulse (all
 * analytical tabs) and the Today page (v8.1 Master Storybook §4.C).
 *
 * A lens is a *framing* of values that were actually observed — never a
 * forecast. Every read is templated over the caller's observed inputs;
 * when an input was not observed the read says so instead of inventing a
 * number. Every read is labelled SIMULATED (an illustrative persona read
 * of observed data, not a real person's view and not advice) — the same
 * disclosure the Economy Plus page has carried since P0-PARITY.
 *
 * Pure: no clock, no randomness, no locale-dependent formatting.
 */

import { NAMED_LENSES, type LensKey, type NamedLens } from "@/lib/economistLens";

/** The lens vocabulary (none / all / hayek / friedman / keynes) is owned by lib/economistLens. */
export type { LensKey, NamedLens };

/** Observed inputs. `null` = not observed in this payload. */
export interface LensContext {
  /** US 10Y Treasury yield, percent (FRED DGS10). */
  us10yPct: number | null;
  /** US 2Y yield, percent (FRED DGS2). */
  us2yPct: number | null;
  /** USD/INR level. */
  usdinr: number | null;
  /** USD/INR day change, percent (positive = rupee weaker). */
  usdinrChangePct: number | null;
  /** Market Mood score 0–100 (NSE constituent A/D). */
  moodScore: number | null;
  topSector: { name: string; changePct: number } | null;
  worstSector: { name: string; changePct: number } | null;
}

export interface LensRead {
  lens: NamedLens;
  /** The takeaway, anchored to observed values. */
  text: string;
  /** Always true: a simulated illustrative read, never a real person's view. */
  simulated: true;
}

const pct = (v: number, dp = 2): string => `${v.toFixed(dp)}%`;
const signedPct = (v: number, dp = 2): string => `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(dp)}%`;
/** A spread/slope in percentage points (not a percent). */
const signedPts = (v: number, dp = 2): string => `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(dp)} pts`;
const NOT_OBSERVED = "not observed right now";

/** 10Y minus 2Y in percentage points; null unless both tenors are observed. */
export function curveSlopePct(ctx: LensContext): number | null {
  if (ctx.us10yPct === null || ctx.us2yPct === null) return null;
  return ctx.us10yPct - ctx.us2yPct;
}

function hayekRead(ctx: LensContext): string {
  const slope = curveSlopePct(ctx);
  const yieldClause =
    ctx.us10yPct === null
      ? `the US 10Y is ${NOT_OBSERVED}`
      : slope === null
        ? `the US 10Y sits at ${pct(ctx.us10yPct)}`
        : `the US 10Y sits at ${pct(ctx.us10yPct)} with the 2s10s slope at ${signedPts(slope)}`;
  const fxClause =
    ctx.usdinr === null
      ? `USD/INR is ${NOT_OBSERVED}`
      : `USD/INR is ${ctx.usdinr.toFixed(4)}${ctx.usdinrChangePct === null ? "" : ` (${signedPct(ctx.usdinrChangePct, 3)} on the day)`}`;
  return `Prices carry the information: ${yieldClause} and ${fxClause}. Watch balance-sheet cash flow and capital allocation over rate-cut speculation.`;
}

function friedmanRead(ctx: LensContext): string {
  const fxClause =
    ctx.usdinr === null
      ? `USD/INR is ${NOT_OBSERVED}`
      : `USD/INR at ${ctx.usdinr.toFixed(4)}${ctx.usdinrChangePct === null ? "" : ` (${signedPct(ctx.usdinrChangePct, 3)})`} keeps imported-inflation risk in view`;
  const yieldClause =
    ctx.us10yPct === null
      ? `the long US yield is ${NOT_OBSERVED}`
      : ctx.us10yPct >= 5
        ? `US long yields sit above 5% (${pct(ctx.us10yPct)})`
        : `US long yields sit at ${pct(ctx.us10yPct)}`;
  return `Liquidity and the currency do the work: ${fxClause} while ${yieldClause}. Money growth relative to nominal output is the anchor; policy lags are long and variable.`;
}

function keynesRead(ctx: LensContext): string {
  const moodClause =
    ctx.moodScore === null
      ? `market breadth is ${NOT_OBSERVED}`
      : `Market Mood reads ${ctx.moodScore}/100`;
  const sectorClause =
    ctx.topSector && ctx.worstSector
      ? `${ctx.topSector.name} (${signedPct(ctx.topSector.changePct)}) leads while ${ctx.worstSector.name} (${signedPct(ctx.worstSector.changePct)}) lags`
      : ctx.topSector
        ? `${ctx.topSector.name} (${signedPct(ctx.topSector.changePct)}) leads`
        : `no sector move is observed`;
  return `Animal spirits in the short run: ${moodClause} and ${sectorClause}. Sentiment hinges on fiscal execution and market leadership; the gap itself is not sourced here.`;
}

const READERS: Record<NamedLens, (ctx: LensContext) => string> = {
  hayek: hayekRead,
  friedman: friedmanRead,
  keynes: keynesRead,
};

/** All three named reads for a context (used by the "all" lens). */
export function lensReads(ctx: LensContext): LensRead[] {
  return NAMED_LENSES.map((lens) => ({ lens, text: READERS[lens](ctx), simulated: true }));
}

/**
 * The reads that apply for the selected lens.
 * None → no reads; All → every named lens; a named lens → that lens only.
 */
export function lensTakeaway(lens: LensKey, ctx: LensContext): LensRead[] {
  if (lens === "none") return [];
  if (lens === "all") return lensReads(ctx);
  return lensReads(ctx).filter((r) => r.lens === lens);
}

/** Default lens context: nothing observed. */
export const EMPTY_LENS_CONTEXT: LensContext = {
  us10yPct: null,
  us2yPct: null,
  usdinr: null,
  usdinrChangePct: null,
  moodScore: null,
  topSector: null,
  worstSector: null,
};
