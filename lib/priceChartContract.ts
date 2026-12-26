/**
 * PR-W5: the shared price-chart contract for the stock series chart.
 *
 * One observation, one rendering: the chart header price, its % change
 * and its as-of time ALL come from the fetched series (its last valid
 * point), never from the seed `stock.price` (the 985/3600 loading flash
 * on 360ONE/TCS) and never from a different quote channel. When the
 * series is absent the summary is null and the UI renders `—`.
 *
 * Axis times: lightweight-charts renders timestamps as UTC. To show IST
 * wall time (the NSE session 09:30–15:30, not UTC 04:00–10:00) timestamps
 * are shifted by +05:30 before plotting and shifted back on hover.
 */

export interface SeriesPoint {
  t: number; // epoch ms (observation time)
  v: number; // observed value
}

export interface SeriesSummary {
  last: number | null;
  lastT: number | null;
  changePct: number | null;
  positive: boolean;
}

export function seriesSummary(points: SeriesPoint[]): SeriesSummary {
  const valid = (Array.isArray(points) ? points : []).filter(
    (p) => p && Number.isFinite(p.t) && Number.isFinite(p.v),
  );
  if (valid.length < 2) {
    return { last: null, lastT: null, changePct: null, positive: false };
  }
  const first = valid[0].v;
  const lastP = valid[valid.length - 1];
  const changePct = first > 0 ? ((lastP.v - first) / first) * 100 : null;
  return {
    last: lastP.v,
    lastT: lastP.t,
    changePct,
    positive: changePct != null && changePct >= 0,
  };
}

/** UTC+05:30 in seconds — the IST wall-clock shift for chart axes. */
export const IST_OFFSET_SECONDS = 19800;

/** Observation epoch-ms -> chart timestamp (seconds, IST wall time as UTC). */
export function toChartTimestamp(tMs: number): number {
  return Math.floor(tMs / 1000) + IST_OFFSET_SECONDS;
}

/** Chart timestamp (seconds, IST-shifted) -> observation epoch-ms. */
export function fromChartTimestamp(tsSeconds: number): number {
  return (tsSeconds - IST_OFFSET_SECONDS) * 1000;
}

const IST_FORMATTER = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

/** Deterministic IST label for an observation time, e.g. "23 Nov 2026, 15:30 IST". */
export function formatIstDateTime(tMs: number): string {
  if (!Number.isFinite(tMs)) return "—";
  return `${IST_FORMATTER.format(new Date(tMs))} IST`;
}

/* ────────────────────────────────────────────────────────────────────────
 * PR-W5 continuation (auditor 2026-12-26, session `2c5ff2df`): the part the
 * first slice left open — the CHART and the PAGE HEADER are two different
 * observations (the chart is the vendor series, the header is the shared
 * quote cache). On /stock/360ONE they read 1,233.7 vs 1,187.70, on /stock/TCS
 * they carried opposite signs, and nothing on the screen said so. The
 * functions below make that a value, so the surfaces can state it.
 *
 * They also own the instrument-class formatting contract (₹ 2dp / $ 2dp /
 * 4dp FX / unit-quoted numeric) so the header tile and the chart axis can
 * never disagree about digits.
 * ──────────────────────────────────────────────────────────────────────── */

/** The instrument classes that carry their own display contract. */
export type PriceKind = "inr-equity" | "usd-crypto" | "fx-rate" | "numeric";

export const PRICE_CONTRACT: Record<
  PriceKind,
  { symbol: string; decimals: number; grouping: "en-IN" | "en-US" }
> = {
  "inr-equity": { symbol: "\u20B9", decimals: 2, grouping: "en-IN" },
  "usd-crypto": { symbol: "$", decimals: 2, grouping: "en-US" },
  "fx-rate": { symbol: "", decimals: 4, grouping: "en-US" },
  numeric: { symbol: "", decimals: 2, grouping: "en-US" },
};

/** Group a fixed-decimal number WITHOUT Intl (deterministic across the
 *  server render and every browser: `en-IN` = 2-2-3, `en-US` = 3-3-3). */
export function groupFixed(value: number, decimals: number, grouping: "en-IN" | "en-US"): string {
  const fixed = Math.abs(value).toFixed(decimals);
  const [whole, frac] = fixed.split(".");
  let grouped: string;
  if (grouping === "en-IN") {
    const head = whole.slice(0, -3);
    const tail = whole.slice(-3);
    grouped = head.replace(/\B(?=(\d{2})+(?!\d))/g, ",") + (head ? "," : "") + tail;
  } else {
    grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  }
  const sign = value < 0 && Number(fixed) !== 0 ? "-" : "";
  return frac === undefined ? sign + grouped : `${sign}${grouped}.${frac}`;
}

export interface FormattedPrice {
  /** Display text, symbol included for money kinds ("₹1,187.70"). */
  text: string;
  /** Bare number without the symbol ("1,187.70") — axis / tile helpers. */
  numeric: string;
  symbol: string;
  decimals: number;
}

/**
 * Format a price under the shared class contract.
 *
 * Fail-closed (C1/Rule 16): an absent, non-finite or negative value returns
 * `null` — the caller renders `—`. It never returns "₹0.00" for "unknown".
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

/** A signed percentage with fixed 2 decimals — "▲ +3.26%" / "▼ -1.68%".
 *  `null` for a missing change (never "0.00%", never a direction claim). */
export function formatSignedPercent(pct: number | null | undefined): string | null {
  if (typeof pct !== "number" || !Number.isFinite(pct)) return null;
  const arrow = pct > 0 ? "\u25B2" : pct < 0 ? "\u25BC" : "";
  const body = `${pct > 0 ? "+" : pct < 0 ? "-" : ""}${Math.abs(pct).toFixed(2)}%`;
  return arrow ? `${arrow} ${body}` : body;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;

/** "24 Dec 2026" in IST, computed arithmetically (no locale dependence). */
export function formatIstDate(ms: number): string | null {
  if (!Number.isFinite(ms)) return null;
  const shifted = new Date(ms + IST_OFFSET_SECONDS * 1000);
  return `${shifted.getUTCDate()} ${MONTHS[shifted.getUTCMonth()]} ${shifted.getUTCFullYear()}`;
}

/** "09:30" in IST. */
export function formatIstClock(ms: number): string | null {
  if (!Number.isFinite(ms)) return null;
  const shifted = new Date(ms + IST_OFFSET_SECONDS * 1000);
  return `${String(shifted.getUTCHours()).padStart(2, "0")}:${String(shifted.getUTCMinutes()).padStart(2, "0")}`;
}

/** IST calendar date key — the session-membership test two observations
 *  must share to be readable as one number. */
export function istDateKey(ms: number): string | null {
  if (!Number.isFinite(ms)) return null;
  return formatIstDate(ms);
}

export interface QuoteObservationLike {
  price: number;
  observedAt?: string | null;
  source?: string | null;
  status?: "LIVE" | "CACHED" | string | null;
}

export type CoherenceState = "aligned" | "divergent" | "unknown";

export interface CoherenceResult {
  state: CoherenceState;
  /** Series last vs quote price, percent. `null` when either side is
   *  unusable. */
  priceDeltaPct: number | null;
  /** True when both observations fall on the same IST calendar date.
   *  `null` when the quote disclosed no parsable observation time. */
  sameSessionDate: boolean | null;
  /** One honest sentence for the banner; `null` when nothing needs saying. */
  message: string | null;
}

export interface CoherenceInput {
  quote?: QuoteObservationLike | null;
  series?: SeriesSummary | null;
  /** Percent difference tolerated before the two numbers are called
   *  divergent. Default 0.1% — the precision both sides print. */
  tolerancePct?: number;
}

/**
 * Decide whether the page header's quote and the chart's series may be read
 * as one number.
 *
 *  - `aligned`   — same IST session date, prices within tolerance. No banner.
 *  - `divergent` — different dates, or a gap above tolerance. The caller MUST
 *                  render `message` (both dates, both sources, both numbers).
 *  - `unknown`   — no quote or no series to compare; the chart says nothing
 *                  about the header.
 *
 * Pure: every string derives from the two timestamps and the two numbers.
 */
export function chartQuoteCoherence({ quote, series, tolerancePct = 0.1 }: CoherenceInput): CoherenceResult {
  if (
    !quote ||
    typeof quote.price !== "number" ||
    !Number.isFinite(quote.price) ||
    quote.price <= 0 ||
    !series ||
    series.last == null ||
    series.lastT == null
  ) {
    return { state: "unknown", priceDeltaPct: null, sameSessionDate: null, message: null };
  }

  const deltaPct = ((series.last - quote.price) / quote.price) * 100;
  const quoteMs = quote.observedAt ? Date.parse(quote.observedAt) : NaN;
  const seriesKey = istDateKey(series.lastT);
  const quoteKey = Number.isFinite(quoteMs) ? istDateKey(quoteMs) : null;
  const sameSessionDate = quoteKey === null ? null : quoteKey === seriesKey;

  const seriesDate = seriesKey;
  const quoteDate = quoteKey;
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
        `Chart last ${groupFixed(series.last, 2, "en-IN")} differs from the header quote ` +
        `by ${deltaPct.toFixed(2)}% on ${seriesDate}${source}.`,
    };
  }

  return { state: "aligned", priceDeltaPct: deltaPct, sameSessionDate, message: null };
}
