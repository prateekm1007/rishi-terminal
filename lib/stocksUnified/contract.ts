// lib/stocksUnified/contract.ts — pure, client-safe helpers for the
// stocks-unified-v2 surfaces (screener list, quick snippet, 9-tab dossier).
//
// Founder spec: "Scaling Stocks Unified v2 to All ~900 Equities" (§2 prototype
// shortcuts, §3 API contracts, §6 degradation matrix). Everything here is a
// pure function: no I/O, no clock, no server-only import — the same module is
// imported by the API routes (server) and the dossier UI (client bundle).
//
// Vocabulary note (FD-37, "Freshness-state vocabulary — OPEN"): the frozen
// `ProvenanceState` union from lib/lab/metricRegistry stays the system of
// record. The prototype's labels (Observed / Stale / Simulated / Unavailable)
// are display labels over it and are never a silent rename.
import type { Bar } from "@/lib/bars/types";
import { deriveAt } from "@/lib/replay/derived";
import { formatInstrumentPrice } from "@/lib/priceChartContract";
import type { ProvenanceState } from "@/lib/lab/metricRegistry";

/** The four dossier timeframes, in display order (§3D). */
export const SU_TIMEFRAMES = ["1M", "3M", "1Y", "5Y"] as const;
export type SuTimeframe = (typeof SU_TIMEFRAMES)[number];
export const SU_DEFAULT_TIMEFRAME: SuTimeframe = "1Y";

/** §3F: the only body the history gate answers with. */
export const SU_CHAT_MESSAGE = "Chat is disabled until verified market history is available.";

/** §3A: a P/E outside (0, 150] is excluded from the scatter plot and counted. */
export const SU_SCATTER_PE_MAX = 150;

export type SuFreshness = ProvenanceState;
export type SuValueType = "Observed" | "Reference" | "Simulated" | "Unavailable";

// ---------------------------------------------------------------------------
// instrument_id gate
// ---------------------------------------------------------------------------

export interface ParsedInstrumentId {
  exchange: string;
  symbol: string;
  isin: string | null;
}

const INSTRUMENT_ID_RE = /^([A-Z]{2,4}):([A-Z0-9&_^=-]{1,20})(?::([A-Z0-9]{12}))?$/;

/**
 * Parse a canonical `EXCHANGE:SYMBOL[:ISIN]` instrument id. Returns null for
 * anything else — lowercase, extra segments, empty parts, non-strings. ISIN
 * presence is optional because the identity table carries unresolved rows
 * (`NSE:SYMBOL`); the server resolver decides whether the id is canonical.
 */
export function parseInstrumentId(raw: unknown): ParsedInstrumentId | null {
  if (typeof raw !== "string") return null;
  const m = INSTRUMENT_ID_RE.exec(raw);
  if (!m) return null;
  return { exchange: m[1], symbol: m[2], isin: m[3] ?? null };
}

/** A bare ticker (`LUPIN`, `M&M`) — well-formed as a symbol, but NOT a canonical id. */
export function isBareSymbol(raw: unknown): boolean {
  return typeof raw === "string" && /^[A-Za-z0-9&_^=-]{1,20}$/.test(raw) && raw.length > 0;
}

// ---------------------------------------------------------------------------
// scores and outliers
// ---------------------------------------------------------------------------

/** §2: one decimal place, clamped to [0, 100]; null/NaN/±∞ stay null (rule 16). */
export function clampScore1dp(value: number | null | undefined): number | null {
  if (value === null || value === undefined || !Number.isFinite(value)) return null;
  return Math.round(Math.min(100, Math.max(0, value)) * 10) / 10;
}

export function isScatterOutlier(pe: number | null | undefined): boolean {
  return pe === null || pe === undefined || !Number.isFinite(pe) || pe <= 0 || pe > SU_SCATTER_PE_MAX;
}

// ---------------------------------------------------------------------------
// peers (§6 archetype 4, §2 dual-price fix)
// ---------------------------------------------------------------------------

export interface SuPeer {
  id: string;
  symbol: string;
  name: string;
  price: number | null;
  pe: number | null;
  roe: number | null;
}

export function distinctPeerCount(peers: readonly SuPeer[]): number {
  return new Set(peers.map((p) => p.id)).size;
}

/** Fewer than 2 distinct canonical securities → the comparison stays suppressed. */
export function peersComparable(peers: readonly SuPeer[]): boolean {
  return distinctPeerCount(peers) >= 2;
}

/**
 * Bind the active instrument's own row to the ONE canonical quote so the hero
 * header and the highlighted peer row can never show two prices (§2).
 * A non-finite or missing quote leaves the row untouched.
 */
export function syncSelfPrice<T extends { id: string; price: number | null }>(peers: readonly T[], instrumentId: string, price: number | null): T[] {
  if (price === null || !Number.isFinite(price)) return [...peers];
  return peers.map((p) => (p.id === instrumentId ? { ...p, price } : p));
}

// ---------------------------------------------------------------------------
// financials unit safety (§2, §6 archetype 5)
// ---------------------------------------------------------------------------

export type QuarterlyProfitRow = readonly [label: string, netProfitCr: number];

export type ValidationResult<T> = { ok: true; rows: T[] } | { ok: false; reason: string };

/** ₹5 lakh Cr — above any Indian company's quarterly profit. */
const MAX_PLAUSIBLE_PROFIT_CR = 5e5;
const MIN_READABLE_QUARTERS = 4;
/**
 * A quarterly series must sit within this band (×4 annualised) of the
 * registry's annual net profit. The band is wide enough for a real 98% profit
 * collapse and tight enough to catch a ₹ Cr → ₹ Lakh (×100) or raw-rupee mix-up.
 */
const UNIT_RATIO_MIN = 0.02;
const UNIT_RATIO_MAX = 50;

/**
 * Sanity-check a quarterly net-profit series BEFORE it is plotted. A series
 * that fails is withheld whole with a reason the UI can show (§6 archetype 5):
 * never clamp it, never plot a rescaled guess.
 *
 * `referenceAnnualProfitCr` is the registry's annual net profit for the same
 * instrument (₹ Cr). With it, the unit check is an order-of-magnitude
 * comparison against the company's own scale — not a fixed floor that would
 * silently withhold legitimate small-caps. Without it (null/zero/non-finite)
 * only the finiteness and magnitude checks apply, and no unit verdict is made.
 */
export function validateQuarterlyProfit(
  rows: readonly QuarterlyProfitRow[],
  referenceAnnualProfitCr: number | null | undefined,
): ValidationResult<QuarterlyProfitRow> {
  if (rows.length < MIN_READABLE_QUARTERS) {
    return { ok: false, reason: `Quarterly series withheld — only ${rows.length} quarter(s) returned, fewer than the ${MIN_READABLE_QUARTERS} needed to read a trend.` };
  }
  const magnitudes = rows.map(([, v]) => Math.abs(v));
  if (magnitudes.some((m) => !Number.isFinite(m) || m > MAX_PLAUSIBLE_PROFIT_CR)) {
    return { ok: false, reason: "Quarterly series withheld — a value is non-finite or outside the plausible ₹ Cr range (unit consistency check failed)." };
  }
  if (referenceAnnualProfitCr !== null && referenceAnnualProfitCr !== undefined && Number.isFinite(referenceAnnualProfitCr) && referenceAnnualProfitCr > 0) {
    const sorted = [...magnitudes].sort((a, b) => a - b);
    const median = sorted.length % 2 ? sorted[(sorted.length - 1) / 2] : (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2;
    const ratio = (median * 4) / referenceAnnualProfitCr;
    if (ratio < UNIT_RATIO_MIN || ratio > UNIT_RATIO_MAX) {
      return {
        ok: false,
        reason: "Quarterly series withheld — the unit consistency check failed (the series does not match this company's reported annual scale).",
      };
    }
  }
  return { ok: true, rows: [...rows] };
}

// ---------------------------------------------------------------------------
// shareholding integrity (C36)
// ---------------------------------------------------------------------------

export interface ShareholdingRow {
  period: string;
  promoter: number;
  fii: number;
  dii: number;
  public: number;
}

/** A percent row must account for ~100% of the company. */
const SHAREHOLDING_SUM_TOLERANCE_PCT = 1.5;

/**
 * Reject rows the scraper may have coerced (lib/scrapers/screener.ts writes
 * `0` for a missing cell). Two signatures, both narrow so a REAL zero is never
 * mistaken for a missing one:
 *   1. the parts do not add up to 100% (the missing share is the symptom);
 *   2. the PUBLIC slice is exactly 0 — no listed company has zero public
 *      holding, whereas promoter 0 (professionally managed) and ~0 FII/DII are
 *      genuine observations and are kept as measured zeros (C36).
 */
export function validateShareholding(rows: readonly ShareholdingRow[]): ValidationResult<ShareholdingRow> {
  if (rows.length === 0) return { ok: false, reason: "No shareholding observations returned." };
  for (const r of rows) {
    const parts = [r.promoter, r.fii, r.dii, r.public];
    if (parts.some((p) => !Number.isFinite(p) || p < 0 || p > 100)) {
      return { ok: false, reason: "Shareholding withheld — a percentage is outside 0–100." };
    }
    const sum = parts.reduce((a, b) => a + b, 0);
    if (Math.abs(sum - 100) > SHAREHOLDING_SUM_TOLERANCE_PCT) {
      return { ok: false, reason: "Shareholding withheld — the parts do not add up to 100%." };
    }
    if (r.public === 0) {
      return { ok: false, reason: "Shareholding withheld — a holder category was read as zero (missing observation)." };
    }
  }
  return { ok: true, rows: [...rows] };
}

// ---------------------------------------------------------------------------
// research chat history gate (§3F)
// ---------------------------------------------------------------------------

export type ChatGate = { allowed: true } | { allowed: false; status: 422; body: { error: "INSUFFICIENT_HISTORY"; message: string } };

/** `verifiedTimeframes` = the timeframes the bundle actually served bars for. */
export function chatGate(verifiedTimeframes: readonly string[]): ChatGate {
  if (verifiedTimeframes.length === 0) {
    return { allowed: false, status: 422, body: { error: "INSUFFICIENT_HISTORY", message: SU_CHAT_MESSAGE } };
  }
  return { allowed: true };
}

// ---------------------------------------------------------------------------
// intraday replay rows (§2: no hardcoded ₹2,114 / ×7 scale)
// ---------------------------------------------------------------------------

export interface SuReplayRow {
  time: string;
  prev: string;
  close: number;
  dPrice: number;
  dPct: number | null;
  volX: number | null;
  vwapGap: number | null;
  sup: number | null;
  res: number | null;
}

/**
 * One row per fully-elapsed intraday bar, each derived from the bars up to and
 * including it (lib/replay/derived — zero hindsight). Values are whatever the
 * bars carry, so a ₹63 stock and a ₹1,35,025 stock both render unchanged.
 */
export function buildReplayRows(bars: readonly Bar[]): SuReplayRow[] {
  const rows: SuReplayRow[] = [];
  for (let i = 1; i < bars.length; i++) {
    const past = bars.slice(0, i + 1);
    const d = deriveAt(past, i);
    if (!d.delta) continue;
    rows.push({
      time: bars[i].label,
      prev: bars[i - 1].label,
      close: d.delta.selectedClose,
      dPrice: d.delta.dPrice,
      dPct: d.delta.dPct,
      volX: d.delta.volumeRatio,
      vwapGap: d.delta.vwapPct === null ? null : d.delta.vwapPct / 100,
      sup: d.support,
      res: d.resistance,
    });
  }
  return rows;
}

// ---------------------------------------------------------------------------
// presentation
// ---------------------------------------------------------------------------

/** `₹1,35,025.00` (Indian grouping, two decimals) or the explicit word "Unavailable". */
export function formatInr(value: number | null | undefined): string {
  const formatted = formatInstrumentPrice(value, "inr-equity");
  return formatted ? formatted.text : "Unavailable";
}

// ---------------------------------------------------------------------------
// explorable valuation arithmetic (prototype "Bret Victor · Explorable
// Valuation Arithmetic"; spec §8 — finite inputs or an explicit absence)
// ---------------------------------------------------------------------------

export interface ValuationInputs {
  /** Observed price per share (same unit on both sides of the arithmetic). */
  price: number | null;
  /** Observed trailing P/E (x). */
  pe: number | null;
  /** Assumed annual EPS growth, percent. */
  growthPct: number;
  /** Assumed exit P/E (x). */
  exitPe: number;
  /** Holding period in years. */
  years: number;
}

export type ValuationOutcome =
  | { ok: true; impliedPrice: number; annualizedPct: number }
  | { ok: false; reason: string };

/**
 * Price × (1 + g)^years × (exit P/E ÷ current P/E): earnings compound at the
 * assumed rate and the multiple re-rates to the assumed exit multiple. Every
 * input must be a finite positive number; a missing observation yields an
 * explicit absence (never 0, NaN or a guessed value).
 */
export function impliedValuation(v: ValuationInputs): ValuationOutcome {
  if (v.price === null || v.pe === null || !Number.isFinite(v.price) || !Number.isFinite(v.pe) || v.price <= 0 || v.pe <= 0) {
    return { ok: false, reason: "Needs an observed price and trailing P/E — both are unavailable right now." };
  }
  if (![v.growthPct, v.exitPe, v.years].every((n) => Number.isFinite(n)) || v.exitPe <= 0 || v.years <= 0 || v.growthPct <= -100) {
    return { ok: false, reason: "Assumptions are outside the computable range." };
  }
  const impliedPrice = v.price * Math.pow(1 + v.growthPct / 100, v.years) * (v.exitPe / v.pe);
  const annualizedPct = (Math.pow(impliedPrice / v.price, 1 / v.years) - 1) * 100;
  if (!Number.isFinite(impliedPrice) || !Number.isFinite(annualizedPct)) {
    return { ok: false, reason: "Assumptions are outside the computable range." };
  }
  return { ok: true, impliedPrice, annualizedPct };
}
