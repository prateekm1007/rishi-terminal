// lib/quoteChartContract.ts
// PR-W5 (auditor round, 2026-12-26): the SHARED quote ⇄ chart contract.
//
// The live defect this file answers (audit §PR-W5.1): the page header and
// the price chart printed two different numbers, symbols, precisions and
// signs for the same instrument —
//
//   /stock/360ONE  header 1,187.70  (▼ -1.68%, Mon 23 Nov)
//                  chart  1,233.7   (1D: ▼ 1.61%)
//   /stock/TCS     header 2,453.70  (▲ +3.26%)
//                  chart  2,474.9   (1D: ▼ 0.85%)
//   /crypto/BTC    header $48,924   (0 dec, 7D: —)
//                  chart  48,937.25 (1M 48,931.21)
//   /forex/USDINR  list 92.93 (LIVE) · detail 92.9300 (CACHED) · chart 92.93
//
// Root cause: the header renders the QUOTE (shared quote cache, stale
// snapshot) while the chart renders a SERIES fetched live from the vendor
// (`/api/history`). Two sources, two observation times, one screen — and
// nothing on the screen said so. This module makes the mismatch a first
// class, testable value instead of a silent contradiction (C1: never
// present a claim the data does not support; Rule 16: missing is `—`).
//
// Everything here is PURE and deterministic (Rule 18): no Date.now(), no
// locale-dependent Intl formatting, no randomness. IST arithmetic uses the
// same `istParts` helper as the observation labels, so server render and
// browser hydration produce byte-identical strings.

import { istParts } from "./marketHours";

/** The instrument classes that carry their own display contract. */
export type PriceKind = "inr-equity" | "usd-crypto" | "fx-rate" | "numeric";

/** Currency/decimals per instrument class — ONE definition (Rule 14).
 *
 *  - `inr-equity`: NSE/BSE cash equities — `₹`, en-IN grouping, 2 decimals
 *    ("₹1,187.70"). A trailing zero is a real digit, not noise: the audit's
 *    "1,233.7" vs "1,187.70" divergence was as much a precision defect as a
 *    price defect.
 *  - `usd-crypto`: `$`, 2 decimals ("$48,924.00"). The audit flagged the
 *    header's 0-decimal `$48,924` against the chart's `48,937.25`; a single
 *    precision removes that half of the divergence.
 *  - `fx-rate`: 4 decimals, no symbol ("92.9300") — a rate is a ratio, and
 *    the list/detail/chart must agree on all four digits. */
export const PRICE_CONTRACT: Record<
  PriceKind,
  { symbol: string; decimals: number; grouping: "en-IN" | "en-US" }
> = {
  "inr-equity": { symbol: "\u20B9", decimals: 2, grouping: "en-IN" },
  "usd-crypto": { symbol: "$", decimals: 2, grouping: "en-US" },
  "fx-rate": { symbol: "", decimals: 4, grouping: "en-US" },
  /** Unit-quoted instruments whose unit is carried elsewhere (COMEX gold
   *  `$/oz`, WTI `$/bbl`, G-Sec price per ₹100 face): 2 decimals, no
   *  symbol — the card owns the unit. */
  numeric: { symbol: "", decimals: 2, grouping: "en-US" },
};

/** Group a fixed-decimal number without Intl (deterministic across
 *  runtimes; `en-IN` = 2-2-3 — 12,34,567.89 — `en-US` = 3-3-3). */
export function groupFixed(value: number, decimals: number, grouping: "en-IN" | "en-US"): string {
  const fixed = Math.abs(value).toFixed(decimals);
  const [whole, frac] = fixed.split(".");
  let grouped: string;
  if (grouping === "en-IN") {
    // Last three digits, then groups of two.
    const head = whole.slice(0, -3);
    const tail = whole.slice(-3);
    grouped = head.replace(/\B(?=(\d{2})+(?!\d))/g, ",") + (head ? "," : "") + tail;
  } else {
    grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  }
  const sign = value < 0 && Number(fixed.replace(/^0+(?=\.)/, "")) !== 0 ? "-" : "";
  return frac === undefined ? sign + grouped : `${sign}${grouped}.${frac}`;
}

export interface FormattedPrice {
  /** Display text, symbol included for money kinds ("₹1,187.70"). */
  text: string;
  /** Bare number without the symbol ("1,187.70") — for tiles that draw the
   *  symbol in a separate, smaller element. */
  numeric: string;
  /** The grouping+decimal form ("1,187.70") — `text` minus the symbol. */
  symbol: string;
  decimals: number;
}

/**
 * Format a price under the shared contract.
 *
 * Fail-closed (C1/Rule 16): a non-finite, negative or absent value returns
 * `null` — the caller renders `—`. It never returns "₹0.00" for "unknown",
 * which is the class of defect this audit round is about.
 */
export function formatInstrumentPrice(
  value: number | null | undefined,
  kind: PriceKind,
): FormattedPrice | null {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return null;
  const { symbol, decimals, grouping } = PRICE_CONTRACT[kind];
  const numeric = groupFixed(value, decimals, grouping);
  return { text: `${symbol}${numeric}`, numeric, symbol, decimals };
}

/** A signed percentage with a fixed 2 decimals — "▲ +3.26%" / "▼ -1.68%".
 *  `null` for a missing change (never "0.00%", never a direction claim). */
export function formatSignedPercent(pct: number | null | undefined): string | null {
  if (typeof pct !== "number" || !Number.isFinite(pct)) return null;
  const arrow = pct > 0 ? "\u25B2" : pct < 0 ? "\u25BC" : "";
  const body = `${pct > 0 ? "+" : pct < 0 ? "-" : ""}${Math.abs(pct).toFixed(2)}%`;
  return arrow ? `${arrow} ${body}` : body;
}

export interface SeriesPointLike { t: number; v: number }

export interface SeriesSummary {
  first: number;
  last: number;
  startedAtMs: number;
  endedAtMs: number;
  count: number;
  /** Percent move first→last, `null` when the first observation is not a
   *  usable positive price. */
  changePct: number | null;
}

/**
 * Summarise a fetched series. Unusable points are dropped, never coerced
 * (Rule 16). Fewer than two usable points → `null`: a single point is an
 * observation, not a series, and has no first→last move to claim.
 */
export function summariseSeries(points: readonly SeriesPointLike[] | null | undefined): SeriesSummary | null {
  if (!Array.isArray(points)) return null;
  const usable = points
    .filter((p) => p && typeof p.t === "number" && Number.isFinite(p.t) && typeof p.v === "number" && Number.isFinite(p.v) && p.v > 0)
    .slice()
    .sort((a, b) => a.t - b.t);
  if (usable.length < 2) return null;
  const first = usable[0].v;
  const last = usable[usable.length - 1].v;
  return {
    first,
    last,
    startedAtMs: usable[0].t,
    endedAtMs: usable[usable.length - 1].t,
    count: usable.length,
    changePct: first > 0 ? ((last - first) / first) * 100 : null,
  };
}

/** "24 Dec 2026" in IST, computed arithmetically (deterministic). */
export function formatIstDate(ms: number): string | null {
  if (!Number.isFinite(ms)) return null;
  const p = istParts(ms);
  return `${p.day} ${IST_MONTHS[p.month - 1]} ${p.year}`;
}

/** "09:30" in IST — the 1D x-axis used to print UTC (04:00–10:00) for an
 *  NSE session that trades 09:15–15:30 IST. */
export function formatIstClock(ms: number): string | null {
  if (!Number.isFinite(ms)) return null;
  const p = istParts(ms);
  const hh = String(Math.floor(p.minutesFromMidnight / 60)).padStart(2, "0");
  const mm = String(p.minutesFromMidnight % 60).padStart(2, "0");
  return `${hh}:${mm}`;
}

const IST_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;

export interface QuoteObservationLike {
  price: number;
  observedAt?: string | null;
  source?: string | null;
  status?: "LIVE" | "CACHED" | string | null;
}

export type CoherenceState = "aligned" | "divergent" | "unknown";

export interface CoherenceResult {
  state: CoherenceState;
  /** Series last vs quote price, in percent. `null` when either side is
   *  unusable. */
  priceDeltaPct: number | null;
  /** True when the series' last observation and the quote share an IST
   *  calendar date. `null` when either timestamp is unknown. */
  sameSessionDate: boolean | null;
  /** One honest sentence for the banner. `null` when nothing needs saying
   *  (aligned, or no quote to compare against). */
  message: string | null;
}

export interface CoherenceInput {
  quote?: QuoteObservationLike | null;
  series?: SeriesSummary | null;
  /** Percent difference tolerated before the two numbers are called
   *  divergent. Default 0.1% — the same precision both sides print. */
  tolerancePct?: number;
}

/**
 * Decide whether the header quote and the chart series may be read as one
 * number. Three outcomes:
 *
 *  - `aligned`   — same IST session date and prices agree within tolerance.
 *                  No banner; the two surfaces are the same observation.
 *  - `divergent` — different session dates, or a price gap above
 *                  tolerance. The caller MUST render `message` (date +
 *                  source + both numbers) instead of letting the reader
 *                  discover two prices.
 *  - `unknown`   — no quote (or no series) to compare. The chart renders
 *                  its series label alone; nothing is implied about the
 *                  header.
 *
 * Pure: every string is derived from the two timestamps and two numbers.
 */
export function chartQuoteCoherence({ quote, series, tolerancePct = 0.1 }: CoherenceInput): CoherenceResult {
  if (!quote || typeof quote.price !== "number" || !Number.isFinite(quote.price) || quote.price <= 0 || !series) {
    return { state: "unknown", priceDeltaPct: null, sameSessionDate: null, message: null };
  }

  const deltaPct = ((series.last - quote.price) / quote.price) * 100;
  const quoteMs = quote.observedAt ? Date.parse(quote.observedAt) : NaN;
  const sameSessionDate =
    Number.isFinite(quoteMs) ? istParts(quoteMs).isoDate === istParts(series.endedAtMs).isoDate : null;

  const seriesDate = formatIstDate(series.endedAtMs);
  const quoteDate = Number.isFinite(quoteMs) ? formatIstDate(quoteMs) : null;
  const source = quote.source ? ` (${quote.status ?? "CACHED"} · ${quote.source})` : "";

  if (sameSessionDate === false) {
    return {
      state: "divergent",
      priceDeltaPct: deltaPct,
      sameSessionDate,
      message:
        `Chart series ends ${seriesDate} · header quote as of ${quoteDate}${source}. ` +
        `The two numbers are different observations — read them separately.`,
    };
  }

  if (Math.abs(deltaPct) > tolerancePct) {
    return {
      state: "divergent",
      priceDeltaPct: deltaPct,
      sameSessionDate,
      message:
        `Chart last ${groupFixed(series.last, 2, "en-IN")} ` +
        `differs from the header quote by ${deltaPct.toFixed(2)}% on ${seriesDate}${source}.`,
    };
  }

  return { state: "aligned", priceDeltaPct: deltaPct, sameSessionDate, message: null };
}

/**
 * The x-axis tick label for an intraday (1D/1W) series: IST clock time.
 * lightweight-charts hands the formatter a UTC epoch (seconds); the NSE
 * session is 09:15–15:30 IST, i.e. 03:45–10:00 UTC — the audit saw
 * "04:00–10:00" on the axis because the formatter printed UTC.
 */
export function intradayAxisTick(tUtcSeconds: number): string {
  return formatIstClock(tUtcSeconds * 1000) ?? "";
}

/** Day-resolution tick label for the ≥1M timeframes — "24 Dec". */
export function dailyAxisTick(tUtcSeconds: number): string {
  const p = istParts(tUtcSeconds * 1000);
  return `${p.day} ${IST_MONTHS[p.month - 1]}`;
}

/** lightweight-charts price format for an instrument class. Precision is
 *  the contract's decimals so the axis, the crosshair and the header can
 *  never disagree about how many digits exist. */
export function priceFormatSpec(kind: PriceKind): { type: "price"; precision: number; minMove: number } {
  const d = PRICE_CONTRACT[kind].decimals;
  return { type: "price", precision: d, minMove: Number(`1e-${d}`) };
}
