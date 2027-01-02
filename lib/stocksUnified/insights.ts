// lib/stocksUnified/insights.ts — pure, client-safe rules for the dossier
// islands and the screener (stocks-unified-v9, founder order 2027-01-02):
// filtered medians, the rule-based X-ray, the 52-week thermometer, the
// rule-based technical signal gauge, the peer quadrant and RFC-4180 CSV.
// No I/O, no clock, no imports beyond the peer type — safe for a lazily
// loaded client chunk (the persona registry stays out of it).
import type { SuPeer } from "./contract";

type MaybeNum = number | null | undefined;

function isNum(v: MaybeNum): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

const UNAVAILABLE = "UNAVAILABLE";

/** Up to two decimals, trailing zeros dropped (`0.30` → `0.3`) — the way a ratio is read aloud. */
function ratio(v: MaybeNum, unit = "x"): string {
  return isNum(v) ? `${Number(v.toFixed(2))}${unit}` : UNAVAILABLE;
}

/** One decimal place with a unit, or the explicit word — never NaN, 0 or a guess. */
function metric(v: MaybeNum, unit = "", digits = 1): string {
  return isNum(v) ? `${v.toFixed(digits)}${unit}` : UNAVAILABLE;
}

// ---------------------------------------------------------------------------
// filtered median (spec §3.4 — "computed across the active filtered set")
// ---------------------------------------------------------------------------

export function median(values: readonly MaybeNum[]): number | null {
  const nums = values.filter(isNum).sort((a, b) => a - b);
  if (nums.length === 0) return null;
  const m = Math.floor(nums.length / 2);
  return nums.length % 2 ? nums[m] : (nums[m - 1] + nums[m]) / 2;
}

export interface ScreenerMediansInput {
  price: MaybeNum;
  pe: MaybeNum;
  roe: MaybeNum;
  pos52: MaybeNum;
}

export interface ScreenerMedians {
  /** Rows in the filtered set the medians were taken over. */
  rows: number;
  price: number | null;
  pe: number | null;
  roe: number | null;
  pos52: number | null;
  /** How many of those rows carried each observation — the coverage is stated, never implied (C36). */
  observed: { price: number; pe: number; roe: number; pos52: number };
}

/** Medians over the FILTERED set. A column nobody observed is null, and the per-column coverage is reported beside it. */
export function filteredMedians(rows: readonly ScreenerMediansInput[]): ScreenerMedians {
  const count = (k: keyof ScreenerMediansInput): number => rows.filter((r) => isNum(r[k])).length;
  return {
    rows: rows.length,
    price: median(rows.map((r) => r.price)),
    pe: median(rows.map((r) => r.pe)),
    roe: median(rows.map((r) => r.roe)),
    pos52: median(rows.map((r) => r.pos52)),
    observed: { price: count("price"), pe: count("pe"), roe: count("roe"), pos52: count("pos52") },
  };
}

// ---------------------------------------------------------------------------
// rule-based fundamental X-ray (spec §4 tab 2 — "automated rule-based Pros/Cons")
// ---------------------------------------------------------------------------

export interface XrayInput {
  roe: MaybeNum;
  pe: MaybeNum;
  de: MaybeNum;
  pos52: MaybeNum;
}

export interface Xray {
  pros: string[];
  cons: string[];
}

const XRAY = { roeStrong: 20, roeMuted: 12, peReasonable: 20, peElevated: 35, deLow: 0.5, deHigh: 1, pos52Low: 40, pos52High: 80 } as const;

/**
 * Fixed, published thresholds applied to the stock's own ratios. Every line
 * quotes the value it judged. `null` input means the fundamentals were not
 * OBSERVED for this instrument — then no judgement is derived at all (C29:
 * never a judgement from seed rows).
 */
export function buildXray(x: XrayInput | null): Xray | null {
  if (!x) return null;
  const pros: string[] = [];
  const cons: string[] = [];
  if (isNum(x.roe)) {
    if (x.roe >= XRAY.roeStrong) pros.push(`Strong ROE at ${metric(x.roe, "%")} (≥ ${XRAY.roeStrong}% threshold)`);
    else if (x.roe < XRAY.roeMuted) cons.push(`Muted ROE at ${metric(x.roe, "%")} (< ${XRAY.roeMuted}%)`);
  }
  if (isNum(x.pe)) {
    if (x.pe <= XRAY.peReasonable) pros.push(`Reasonable trailing P/E of ${metric(x.pe, "x")}`);
    else if (x.pe >= XRAY.peElevated) cons.push(`Elevated valuation at ${metric(x.pe, "x")} trailing P/E`);
  }
  if (isNum(x.de)) {
    if (x.de <= XRAY.deLow) pros.push(`Low leverage (D/E ${ratio(x.de)} ≤ ${XRAY.deLow}x)`);
    else if (x.de > XRAY.deHigh) cons.push(`Higher debt load (D/E ${ratio(x.de)})`);
  }
  if (isNum(x.pos52)) {
    if (x.pos52 <= XRAY.pos52Low) pros.push(`Trading in the lower ${XRAY.pos52Low}% of the 52-week range (${metric(x.pos52, "%")})`);
    else if (x.pos52 >= XRAY.pos52High) cons.push(`Near the 52-week high (${metric(x.pos52, "%")} of the range)`);
  }
  if (pros.length === 0) pros.push("No strength clears its threshold on this snapshot.");
  if (cons.length === 0) cons.push("No automated threshold flag is triggered on this snapshot.");
  return { pros, cons };
}

// ---------------------------------------------------------------------------
// 52-week drawdown / rebound thermometer + rule-based technical signal gauge
// (spec §4 tab 1)
// ---------------------------------------------------------------------------

export interface Thermo {
  low52: number;
  high52: number;
  positionPct: number;
  /** Percent above the 52-week low (negative = below it). */
  fromLowPct: number;
  /** Percent below the 52-week high (negative = below it). */
  fromHighPct: number;
}

/** From the stock's own 52-week range and price. A missing or degenerate range is unavailable, never NaN. */
export function thermo(low52: MaybeNum, high52: MaybeNum, price: MaybeNum, pos52: MaybeNum = null): Thermo | null {
  if (!isNum(low52) || !isNum(high52) || !isNum(price) || low52 <= 0 || high52 <= low52 || price <= 0) return null;
  const positionPct = isNum(pos52) ? Math.min(100, Math.max(0, pos52)) : ((price - low52) / (high52 - low52)) * 100;
  return {
    low52,
    high52,
    positionPct,
    fromLowPct: ((price - low52) / low52) * 100,
    fromHighPct: ((price - high52) / high52) * 100,
  };
}

export type SignalState = "bull" | "bear" | "neut";

export interface Signal {
  name: string;
  state: SignalState;
  label: string;
}

export interface SignalGaugeInput {
  rsi: MaybeNum;
  adx: MaybeNum;
  /** MACD histogram. */
  macd: MaybeNum;
  /** Close against anchored VWAP; null when either is unavailable. */
  aboveVwap: boolean | null;
  price: MaybeNum;
  sma20: MaybeNum;
}

export interface SignalGauge {
  signals: Signal[];
  bull: number;
  neut: number;
  bear: number;
  verdict: "Constructive" | "Cautious" | "Balanced";
}

/**
 * A fixed rule per indicator — a readout, not a rating. Each pill names the
 * rule it applied, a signal whose input is missing is simply absent, and
 * ADX is counted NEUTRAL in both its states because trend strength carries
 * no direction (the prototype counted a strong trend as bullish; this does not).
 */
export function signalGauge(g: SignalGaugeInput): SignalGauge | null {
  const signals: Signal[] = [];
  if (isNum(g.rsi)) {
    const state: SignalState = g.rsi >= 55 ? "bull" : g.rsi <= 45 ? "bear" : "neut";
    signals.push({ name: `RSI ${g.rsi.toFixed(1)}`, state, label: state === "bull" ? "Above 55" : state === "bear" ? "Below 45" : "Mid-range" });
  }
  if (isNum(g.adx)) {
    signals.push({ name: `ADX ${g.adx.toFixed(1)}`, state: "neut", label: g.adx >= 25 ? "Strong trend (no direction)" : "Ranging" });
  }
  if (isNum(g.macd)) {
    signals.push({ name: `MACD ${g.macd >= 0 ? "+" : ""}${g.macd.toFixed(1)}`, state: g.macd >= 0 ? "bull" : "bear", label: g.macd >= 0 ? "Histogram positive" : "Histogram negative" });
  }
  if (g.aboveVwap !== null) {
    signals.push({ name: "vs VWAP", state: g.aboveVwap ? "bull" : "bear", label: g.aboveVwap ? "Above" : "Below" });
  }
  if (isNum(g.price) && isNum(g.sma20)) {
    signals.push({ name: "vs SMA 20", state: g.price >= g.sma20 ? "bull" : "bear", label: g.price >= g.sma20 ? "Above" : "Below" });
  }
  if (signals.length === 0) return null;
  const bull = signals.filter((s) => s.state === "bull").length;
  const bear = signals.filter((s) => s.state === "bear").length;
  const neut = signals.length - bull - bear;
  return { signals, bull, neut, bear, verdict: bull > bear ? "Constructive" : bear > bull ? "Cautious" : "Balanced" };
}

// ---------------------------------------------------------------------------
// peer quadrant (spec §4 tab 5 — P0 singleton gate: fewer than 2 distinct
// securities suppresses the comparison)
// ---------------------------------------------------------------------------

export interface QuadrantPoint {
  id: string;
  symbol: string;
  pe: number;
  roe: number;
}

export interface PeerQuadrant {
  points: QuadrantPoint[];
  medianPe: number;
  medianRoe: number;
}

/** Peers carrying BOTH ratios, split at their own medians. Fewer than two such peers → null (suppressed). */
export function peerQuadrant(peers: readonly SuPeer[]): PeerQuadrant | null {
  const points: QuadrantPoint[] = [];
  const seen = new Set<string>();
  for (const p of peers) {
    if (seen.has(p.id) || !isNum(p.pe) || !isNum(p.roe) || p.pe <= 0) continue;
    seen.add(p.id);
    points.push({ id: p.id, symbol: p.symbol, pe: p.pe, roe: p.roe });
  }
  if (points.length < 2) return null;
  return {
    points,
    medianPe: median(points.map((p) => p.pe)) as number,
    medianRoe: median(points.map((p) => p.roe)) as number,
  };
}

// ---------------------------------------------------------------------------
// CSV export (spec §3.4 — RFC-4180 with a UTF-8 BOM, so Excel opens ₹ and
// diacritics correctly). The BOM belongs to the download body only; source
// text stays BOM-free (rule 19 / validate:encoding).
// ---------------------------------------------------------------------------

export const CSV_BOM = "\uFEFF";

export function csvCell(v: string | number | null | undefined): string {
  if (v === null || v === undefined) return "";
  const s = typeof v === "number" ? String(v) : v;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Header + rows, CRLF line ends, one trailing line end. */
export function toCsv(header: readonly string[], rows: readonly (readonly (string | number | null | undefined)[])[]): string {
  const lines = [header, ...rows].map((r) => r.map(csvCell).join(","));
  return CSV_BOM + lines.join("\r\n") + "\r\n";
}

// ---------------------------------------------------------------------------
// shareholding (spec §3 — "promoter bps QoQ"): the change in the promoter's
// holding between the two most recent REPORTED quarters, in basis points.
// Shareholding is reported per quarter, so the step is quarter-on-quarter.
// ---------------------------------------------------------------------------

export interface PromoterQoQ {
  /** Signed basis points: 1 bp = 0.01 percentage point. */
  bps: number;
  from: string;
  to: string;
}

/** Latest vs previous promoter holding. Fewer than two observed rows → null, never a 0 that would read as "unchanged". */
export function promoterQoq(
  rows: readonly { period: string; promoter: MaybeNum }[],
): PromoterQoQ | null {
  if (rows.length < 2) return null;
  const prev = rows[rows.length - 2];
  const last = rows[rows.length - 1];
  if (!isNum(prev.promoter) || !isNum(last.promoter)) return null;
  // A percentage reported to one decimal carries at least 10 bp of
  // precision, so rounding to the nearest whole basis point invents nothing.
  return { bps: Math.round((last.promoter - prev.promoter) * 100), from: prev.period, to: last.period };
}

/** `+35 bps` / `-35 bps` / `0 bps` (ASCII sign — the CSV and the tests read the same text). */
export function formatBps(bps: number): string {
  return `${bps > 0 ? "+" : ""}${Math.round(bps)} bps`;
}

// ---------------------------------------------------------------------------
// financials (spec §4, tab 3 — "Peak/Trough highlights"): the quarters with
// the highest and the lowest REPORTED net profit. Every quarter that shares
// the extreme is marked (a tie is a tie). Fewer than one observed value, or a
// flat series, highlights nothing rather than everything.
// ---------------------------------------------------------------------------

export interface PeakTrough {
  /** Indices into the rows given, oldest-first as received. */
  peaks: number[];
  troughs: number[];
}

export function peakTrough(rows: readonly { netProfit: MaybeNum }[]): PeakTrough | null {
  const values = rows.map((r) => r.netProfit);
  const observed = values.filter(isNum);
  if (observed.length === 0) return null;
  const hi = Math.max(...observed);
  const lo = Math.min(...observed);
  if (hi === lo) return null;
  const at = (v: number) => values.flatMap((x, i) => (x === v ? [i] : []));
  return { peaks: at(hi), troughs: at(lo) };
}
