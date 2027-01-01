/**
 * lib/pulse/crossAsset.ts — the Global tab's cross-asset divergence chart
 * model (token: pulse-v7-tables-explorers, 2027-01-01; v7 mockup TAB 2).
 *
 * One row per observable cross-asset print on the pulse's ONE snapshot —
 * commodities, crypto, India, Europe, Asia, FX and the US — ranked on one
 * shared scale. Two explorers reshape the figure, both pure:
 *   - the baseline toggle (`[data-ca-base]`): 0% shows each print's own day
 *     change; vs. Nifty / vs. S&P 500 re-centre zero on that benchmark and
 *     label every value in percentage points (pp) — value − benchmark;
 *   - the spotlight pills (`#caSpotPills`, fed by `&ca=`): the matching rows
 *     stay lit, every other row dims (the renderer dims; this module only
 *     decides membership and counts it).
 *
 * The figure title and caption are computed here from the rows — the
 * caption states the non-simultaneous-print caveat from the rows' OWN
 * as-of stamps, never from a typed sentence.
 *
 * Null is a real value (C36): an unobserved print carries changePct null and
 * renders "—" with no bar; a relative value against an unobserved benchmark
 * is null, never 0. The mockup's exemplar figures never enter this file.
 *
 * Pure and deterministic: no clock, no randomness, no I/O.
 */

import { signedPct, tapeAsOf } from "@/lib/pulse/overviewStory";
import { inspectKeyForSymbol, type PulseQuoteEntry } from "@/lib/pulse/globalView";

export type CrossAssetGroup = "Commodity" | "Crypto" | "India" | "Europe" | "Asia" | "FX" | "US";

/** The spotlight vocabulary (the `&ca=` hand-off values). */
export type CaSpot = "all" | "Commodity" | "Crypto" | "india_us" | "eu_asia";

/** The baseline vocabulary. */
export type CaBase = "abs" | "nifty" | "spx";

export interface CrossAssetRow {
  /** The inspector / pin key (the shared DOM contract). */
  key: string;
  /** The display name on the row's label. */
  label: string;
  group: CrossAssetGroup;
  /** The print's own day change (percent); null when unobserved. */
  changePct: number | null;
  /** The print's own observation stamp (ISO), when the feed disclosed one. */
  observedAt: string | null;
}

/** The fifteen cross-asset prints the figure ranks (the mockup's roster). */
export const CROSS_ASSET_ROSTER: ReadonlyArray<{ sym: string; label: string; group: CrossAssetGroup }> = [
  { sym: "WTI", label: "WTI Crude", group: "Commodity" },
  { sym: "SILVER", label: "Silver", group: "Commodity" },
  { sym: "ETH", label: "ETH", group: "Crypto" },
  { sym: "SOL", label: "SOL", group: "Crypto" },
  { sym: "GOLD", label: "Gold", group: "Commodity" },
  { sym: "BTC", label: "BTC", group: "Crypto" },
  { sym: "NIFTY50", label: "Nifty 50", group: "India" },
  { sym: "SENSEX", label: "Sensex", group: "India" },
  { sym: "DAX", label: "DAX", group: "Europe" },
  { sym: "HSI", label: "Hang Seng", group: "Asia" },
  { sym: "FTSE", label: "FTSE 100", group: "Europe" },
  { sym: "USD/INR", label: "USD/INR", group: "FX" },
  { sym: "DJI", label: "Dow Jones", group: "US" },
  { sym: "SPX", label: "S&P 500", group: "US" },
  { sym: "IXIC", label: "Nasdaq", group: "US" },
];

/** The spotlight pills, in the mockup's order. */
export const CA_SPOTS: ReadonlyArray<{ value: CaSpot; label: string }> = [
  { value: "all", label: "All" },
  { value: "Commodity", label: "Commodities" },
  { value: "Crypto", label: "Crypto" },
  { value: "india_us", label: "India vs US" },
  { value: "eu_asia", label: "Europe & Asia" },
];

/** The baseline toggle, in the mockup's order. */
export const CA_BASES: ReadonlyArray<{ value: CaBase; label: string }> = [
  { value: "abs", label: "vs. 0%" },
  { value: "nifty", label: "vs. Nifty" },
  { value: "spx", label: "vs. S&P 500" },
];

/** The roster symbols each baseline reads its offset from. */
const BENCHMARK_SYMBOL: Record<Exclude<CaBase, "abs">, string> = { nifty: "NIFTY50", spx: "SPX" };

function obsChange(e: PulseQuoteEntry | null | undefined): number | null {
  return e && typeof e.changePercent24h === "number" && Number.isFinite(e.changePercent24h)
    ? e.changePercent24h
    : null;
}

function obsAt(e: PulseQuoteEntry | null | undefined): string | null {
  const iso = e?.observedAt ?? e?.lastUpdated ?? null;
  return typeof iso === "string" && iso ? iso : null;
}

/** One row per roster entry in roster order; an unobserved print carries nulls. */
export function crossAssetRows(quotes: Readonly<Record<string, PulseQuoteEntry>> | null): CrossAssetRow[] {
  return CROSS_ASSET_ROSTER.map((r) => {
    const e = quotes?.[r.sym] ?? null;
    return { key: inspectKeyForSymbol(r.sym), label: r.label, group: r.group, changePct: obsChange(e), observedAt: obsAt(e) };
  });
}

/** `&ca=` → a known spotlight; anything else is "all". */
export function parseCaSpot(raw: string | null | undefined): CaSpot {
  return CA_SPOTS.find((s) => s.value === raw)?.value ?? "all";
}

/** An unknown baseline is the raw 0% view. */
export function parseCaBase(raw: string | null | undefined): CaBase {
  return raw === "nifty" || raw === "spx" ? raw : "abs";
}

/** The benchmark's own observed change for a baseline: 0 for "abs", the row's change, or null when unobserved. */
export function benchmarkChange(rows: readonly CrossAssetRow[], base: CaBase): number | null {
  if (base === "abs") return 0;
  const row = rows.find((r) => r.key === inspectKeyForSymbol(BENCHMARK_SYMBOL[base]));
  return row ? row.changePct : null;
}

/** The value a row's bar shows under a baseline: its own change, or that change minus the benchmark's (pp). */
export function caValue(row: CrossAssetRow, base: CaBase, benchChange: number | null): number | null {
  if (row.changePct === null) return null;
  if (base === "abs") return row.changePct;
  return benchChange === null ? null : row.changePct - benchChange;
}

/** Spotlight membership (pure — the renderer dims the non-members). */
export function caMatchesSpot(row: CrossAssetRow, spot: CaSpot): boolean {
  switch (spot) {
    case "all":
      return true;
    case "Commodity":
    case "Crypto":
      return row.group === spot;
    case "india_us":
      return row.group === "India" || row.group === "US";
    case "eu_asia":
      return row.group === "Europe" || row.group === "Asia";
    default:
      return true;
  }
}

/** How many roster rows a spotlight keeps lit (computed, never typed). */
export function spotMatchCount(rows: readonly CrossAssetRow[], spot: CaSpot): number {
  return rows.filter((r) => caMatchesSpot(r, spot)).length;
}

/** Rank the rows by the value they display under the baseline (largest first; unobserved last, roster order kept). */
export function sortCrossAssetRows(rows: readonly CrossAssetRow[], base: CaBase, benchChange: number | null): CrossAssetRow[] {
  return rows
    .map((row, i) => ({ row, i, v: caValue(row, base, benchChange) }))
    .sort((a, b) => {
      if (a.v === null && b.v === null) return a.i - b.i;
      if (a.v === null) return 1;
      if (b.v === null) return -1;
      return b.v - a.v || a.i - b.i;
    })
    .map((x) => x.row);
}

export interface CrossAssetScale {
  /** The x of the zero line inside the 760-wide viewBox. */
  zeroX: number;
  /** Pixels per unit (percent, or pp in a relative mode). */
  pxPerPct: number;
  /** The axis ticks, ascending, always including 0. */
  ticks: number[];
}

/** The plot's left and right edges inside the viewBox (labels sit outside). */
export const CA_PLOT = { left: 130, right: 700 } as const;

/** The smallest "nice" step (1, 2, 2.5, 5 × 10^k) that spans the range in ~5 ticks. */
function niceStep(span: number): number {
  const target = span / 5;
  const mag = Math.pow(10, Math.floor(Math.log10(target)));
  for (const m of [1, 2, 2.5, 5, 10]) {
    if (m * mag >= target) return m * mag;
  }
  return 10 * mag;
}

/**
 * The shared scale every bar is drawn on, derived from the values themselves
 * (the mockup's fixed zero position was tuned to its exemplar; live prints
 * need a scale that follows the data). Zero is always inside the domain.
 */
export function crossAssetScale(values: readonly (number | null)[]): CrossAssetScale {
  const observed = values.filter((v): v is number => v !== null && Number.isFinite(v));
  let lo = Math.min(0, ...observed);
  let hi = Math.max(0, ...observed);
  if (!(hi > lo)) {
    lo = -1;
    hi = 1;
  }
  const step = niceStep(hi - lo);
  const loN = Math.floor(lo / step) * step;
  const hiN = Math.ceil(hi / step) * step;
  const pxPerPct = (CA_PLOT.right - CA_PLOT.left) / (hiN - loN);
  const ticks: number[] = [];
  for (let t = loN; t <= hiN + step / 2; t += step) ticks.push(Math.round(t * 1000) / 1000);
  return { zeroX: CA_PLOT.left + (0 - loN) * pxPerPct, pxPerPct, ticks };
}

/** "+2.60 pp" / "−1.10 pp" / "0.00 pp"; null answers "—". */
export function formatPp(v: number | null): string {
  if (v === null || !Number.isFinite(v)) return "—";
  return `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(2)} pp`;
}

/** The value label a row prints under its baseline: signed % or signed pp. */
export function formatCaValue(v: number | null, base: CaBase): string {
  return base === "abs" ? signedPct(v) : formatPp(v);
}

const BENCHMARK_LABEL: Record<Exclude<CaBase, "abs">, string> = { nifty: "Nifty 50", spx: "S&P 500" };

/** The figure title, computed from the rows under the active baseline. */
export function crossAssetTitle(rows: readonly CrossAssetRow[], base: CaBase): string {
  if (base !== "abs") {
    const name = BENCHMARK_LABEL[base];
    const bench = benchmarkChange(rows, base);
    if (bench === null) return `Relative to ${name} — the benchmark's change is not observed, so every relative value is withheld`;
    const others = rows.filter((r) => r.changePct !== null && r.key !== inspectKeyForSymbol(BENCHMARK_SYMBOL[base]));
    const ahead = others.filter((r) => (r.changePct as number) - bench > 0).length;
    if (others.length === 0) return `Relative to ${name} (${signedPct(bench)}): no other cross-asset print is observed`;
    const verb = base === "nifty" ? "outpaced India" : "finished ahead of the US benchmark";
    return `Relative to ${name} (${signedPct(bench)}): ${ahead} of ${others.length} observed prints ${verb}`;
  }
  const observed = rows.filter((r) => r.changePct !== null);
  if (observed.length === 0) return "Cross-asset tape — no cross-asset print observed in the current snapshot";
  const avgByGroup = new Map<CrossAssetGroup, number>();
  for (const g of Array.from(new Set(observed.map((r) => r.group)))) {
    const vals = observed.filter((r) => r.group === g).map((r) => r.changePct as number);
    avgByGroup.set(g, vals.reduce((s, v) => s + v, 0) / vals.length);
  }
  const ranked = [...avgByGroup.entries()].sort((a, b) => b[1] - a[1]);
  if (ranked.length === 1) {
    return `Cross-asset tape: ${ranked[0][0]} is the only observed group (${signedPct(ranked[0][1])} average over ${observed.length} print${observed.length === 1 ? "" : "s"})`;
  }
  const [top, bottom] = [ranked[0], ranked[ranked.length - 1]];
  return `Cross-asset tape: ${top[0]} led (${signedPct(top[1])} average) while ${bottom[0]} trailed (${signedPct(bottom[1])} average)`;
}

/** The non-simultaneous-print sentence, built from the rows' own as-of stamps. */
function printStampsSentence(rows: readonly CrossAssetRow[]): string {
  const observed = rows.filter((r) => r.changePct !== null);
  const byStamp = new Map<string, Set<string>>();
  let unstamped = 0;
  for (const r of observed) {
    const stamp = tapeAsOf(r.observedAt);
    if (stamp === null) {
      unstamped += 1;
      continue;
    }
    const groups = byStamp.get(stamp) ?? new Set<string>();
    groups.add(r.group);
    byStamp.set(stamp, groups);
  }
  const parts = [...byStamp.entries()].map(([stamp, groups]) => `${Array.from(groups).join("/")} ${stamp}`);
  if (parts.length === 0) {
    return "Non-simultaneous prints: the feed disclosed no observation stamp for these prints, so a shared print time cannot be claimed.";
  }
  let sentence = `Non-simultaneous prints: ${parts.join(" · ")}.`;
  if (unstamped > 0) sentence += ` ${unstamped} print${unstamped === 1 ? "" : "s"} without an observation stamp.`;
  return sentence;
}

/** The figure caption: the spotlight count when one is active, then the print caveat. */
export function crossAssetCaption(rows: readonly CrossAssetRow[], spot: CaSpot): string {
  const observed = rows.filter((r) => r.changePct !== null).length;
  const source = `All values come from this one snapshot (${observed} of ${rows.length} prints observed).`;
  if (spot !== "all") {
    const label = CA_SPOTS.find((s) => s.value === spot)?.label ?? spot;
    return `Highlighting ${spotMatchCount(rows, spot)} of ${rows.length} cross-asset prints matching "${label}" (other rows dimmed to 18% opacity). ${source} ${printStampsSentence(rows)}`;
  }
  return `${source} ${printStampsSentence(rows)}`;
}
