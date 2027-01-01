/**
 * lib/pulse/overviewStory.ts — the Overview tab's editorial layer,
 * computed from the observed snapshot (token: pulse-shell-6tab, 2027-01-01).
 *
 * The locked mockup writes its headline, deck and figure titles by hand;
 * production cannot (rule 4: never fabricate). Every string this module
 * returns is templated over values the caller actually observed, and
 * missing inputs drop their clause or collapse to an honest generic
 * headline — never a hardcoded market claim.
 *
 * Math discipline (the brief, B-41/C36 class): the A/D ratio is
 * advances ÷ declines; the advance share is advances ÷ total — two
 * formulas, two labels, never aliased. Sector counts exclude the NIFTY
 * 50 benchmark row so "9 up / 1 down" reconciles to the 10 sector
 * indices. `null` is a real value: counts that were not observed answer
 * null and propagate.
 *
 * Pure: no clock, no randomness, no locale-dependent formatting (the
 * IST stamps are computed arithmetically from the observation timestamp
 * so SSR and hydration agree byte-for-byte — rule 18).
 */

import { istParts } from "@/lib/marketHours";
import { observedChangePct, type ObservedChangeSource } from "./overviewChange";

// ── quote extraction ───────────────────────────────────────────────────────

/** The fields a wire quote entry discloses that the tape reads. */
export interface StoryQuote extends ObservedChangeSource {
  price?: number | string | null;
  last?: number | string | null;
  regularMarketPrice?: number | string | null;
  /** The upstream's own observation time (ISO); null when undisclosed. */
  observedAt?: string | null;
  /** Serve-side mirror of the observation time (ISO string or null). */
  lastUpdated?: string | null;
}

function finite(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "string" && v.trim() !== "") {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/** The observed level, or null — a quote without a usable price renders "—". */
export function quotePrice(q: StoryQuote | null | undefined): number | null {
  if (!q) return null;
  return (
    finite(q.price) ??
    finite(q.last) ??
    finite(q.regularMarketPrice) ??
    null
  );
}

/** The observed percent change — the ONE extraction (observedChangePct). */
export function quoteChangePct(q: StoryQuote | null | undefined): number | null {
  return observedChangePct(q);
}

// ── deterministic IST stamps (rule 18) ───────────────────────────────────────

const IST_WEEKDAYS_LONG = [
  "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday",
] as const;
const IST_MONTHS_SHORT = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
] as const;

/** Full month names for the long dateline ("1 January 2027", the locked design's format). */
const IST_MONTHS_LONG = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
] as const;

const two = (n: number) => String(n).padStart(2, "0");

/** "Friday, 1 January 2027 · 03:05 IST" — or null when no timestamp. */
export function longIstStamp(iso: string | null | undefined): string | null {
  if (typeof iso !== "string" || !Number.isFinite(Date.parse(iso))) return null;
  const p = istParts(Date.parse(iso));
  const hh = two(Math.floor(p.minutesFromMidnight / 60));
  const mm = two(p.minutesFromMidnight % 60);
  return `${IST_WEEKDAYS_LONG[p.weekday]}, ${p.day} ${IST_MONTHS_LONG[p.month - 1]} ${p.year} · ${hh}:${mm} IST`;
}

/** "03:05 IST" — or null when no timestamp. */
export function shortIstStamp(iso: string | null | undefined): string | null {
  if (typeof iso !== "string" || !Number.isFinite(Date.parse(iso))) return null;
  const p = istParts(Date.parse(iso));
  return `${two(Math.floor(p.minutesFromMidnight / 60))}:${two(p.minutesFromMidnight % 60)} IST`;
}

/** "31 Dec · 15:41 IST" (the tape's as-of) — or null when no timestamp. */
export function tapeAsOf(iso: string | null | undefined): string | null {
  if (typeof iso !== "string" || !Number.isFinite(Date.parse(iso))) return null;
  const p = istParts(Date.parse(iso));
  return `${p.day} ${IST_MONTHS_SHORT[p.month - 1]} · ${two(Math.floor(p.minutesFromMidnight / 60))}:${two(p.minutesFromMidnight % 60)} IST`;
}

// ── formatting helpers (pure) ────────────────────────────────────────────────

/** "▲ 0.92%" / "▼ 0.90%" — the tape's change face; null answers "—". */
export function tapePct(v: number | null): string {
  if (v === null || !Number.isFinite(v)) return "—";
  return `${v > 0 ? "▲" : v < 0 ? "▼" : ""} ${Math.abs(v).toFixed(2)}%`.trim();
}

/** "+0.92%" / "−0.90%" — signed with a true minus sign; null answers "—". */
export function signedPct(v: number | null): string {
  if (v === null || !Number.isFinite(v)) return "—";
  return `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(2)}%`;
}

/** "+2.15%" with an explicit plus/minus and the name it belongs to. */
function namedPct(name: string, v: number | null): string | null {
  return v === null ? null : `${name} ${signedPct(v)}`;
}

// ── sector breadth (the benchmark excluded) ────────────────────────────────

export interface StorySector {
  sector: string;
  changePct?: number | string | null;
}

export interface SectorBreadthCounts {
  advancing: number;
  declining: number;
  unobserved: number;
  total: number;
}

/**
 * Sign counts over the NSE SECTOR rows, NIFTY 50 excluded (the benchmark is
 * not a sector; counting it printed "10 up / 1 down" beside a chart of 10).
 * A sector with no disclosed change counts as unobserved, never as flat.
 */
export function sectorBreadthCounts(sectors: readonly StorySector[]): SectorBreadthCounts {
  let advancing = 0;
  let declining = 0;
  let unobserved = 0;
  for (const s of sectors) {
    if (s.sector === "NIFTY 50") continue;
    const p = finite(s.changePct);
    if (p === null) unobserved += 1;
    else if (p >= 0) advancing += 1;
    else declining += 1;
  }
  return { advancing, declining, unobserved, total: advancing + declining + unobserved };
}

// ── constituent breadth face (A/D ratio and advance share — separate truths) ─

export interface ConstituentCounts {
  advances?: number | null;
  declines?: number | null;
  unchanged?: number | null;
}

export interface ConstituentBreadthFace {
  advances: number;
  declines: number;
  unchanged: number;
  total: number;
  /** advances ÷ declines — null when declines is 0 or the counts are missing. */
  adRatio: number | null;
  /** advances ÷ total — null when there is no classified total. */
  advanceShare: number | null;
}

/**
 * The ONE face for the constituent breadth block: A/D ratio (adv ÷ dec)
 * and advance share (adv ÷ total) as separate labeled truths, plus the
 * counts themselves. Missing counts answer null (no face), never 0.
 */
export function constituentBreadthFace(c: ConstituentCounts | null | undefined): ConstituentBreadthFace | null {
  if (!c) return null;
  const a = finite(c.advances);
  const d = finite(c.declines);
  const u = finite(c.unchanged) ?? 0;
  if (a === null || d === null) return null;
  const total = a + d + u;
  if (total <= 0) return null;
  return {
    advances: a,
    declines: d,
    unchanged: u,
    total,
    adRatio: d > 0 ? a / d : null,
    advanceShare: a / total,
  };
}

// ── the story itself ────────────────────────────────────────────────────────

export interface OverviewStoryInputs {
  /** The sector rows as served (the benchmark row may be present; it is excluded). */
  sectors: readonly StorySector[];
  /** NIFTY 50 day change, percent (the ONE extraction). */
  niftyChangePct: number | null;
  /** S&P 500 day change, percent. */
  spxChangePct: number | null;
}

export interface OverviewStory {
  /** The editorial headline (h2) — computed, honest, never hardcoded. */
  headline: string;
  /** The deck paragraph under the headline. */
  deck: string;
  /** The sector bar chart's figure title. */
  chartTitle: string;
  /** Sign counts with the benchmark excluded. */
  sectorCounts: SectorBreadthCounts;
  /** Best/worst observed sectors (null when nothing was observed). */
  leader: { name: string; changePct: number } | null;
  runnerUp: { name: string; changePct: number } | null;
  laggard: { name: string; changePct: number } | null;
}

/**
 * The Overview editorial, computed from the observed snapshot. With no
 * sector observation the headline is the honest generic one — no claim
 * about leaders or laggards is made.
 */
export function overviewStory(inputs: OverviewStoryInputs): OverviewStory {
  const rows = inputs.sectors.filter((s) => s.sector !== "NIFTY 50");
  const observed = rows
    .map((s) => ({ name: s.sector, changePct: finite(s.changePct) }))
    .filter((s): s is { name: string; changePct: number } => s.changePct !== null)
    .sort((a, b) => b.changePct - a.changePct);
  const counts = sectorBreadthCounts(inputs.sectors);

  const leader = observed[0] ?? null;
  const runnerUp = observed[1] ?? null;
  const laggard = observed.length > 0 ? observed[observed.length - 1] : null;

  let headline: string;
  let chartTitle: string;
  if (leader === null || laggard === null) {
    headline = "No sector snapshot is available yet — figures stay withheld until an observation lands.";
    chartTitle = "NSE sector snapshot — no observation in the current payload";
  } else {
    const leaders = runnerUp && runnerUp.name !== leader.name
      ? `${leader.name} and ${runnerUp.name}`
      : leader.name;
    const advanceWord = counts.total > 0 ? `${counts.advancing} of ${counts.total}` : "";
    const laggardClause = counts.declining === 1
      ? `while ${laggard.name} trails alone`
      : `while ${laggard.name} lags`;
    headline = `${leaders} lead${runnerUp && runnerUp.name !== leader.name ? "" : "s"} ${advanceWord} NSE sector${counts.total === 1 ? "" : "s"} ${laggardClause}`.replace(/\s+/g, " ").trim();
    chartTitle = `${leaders} led ${counts.advancing} advancing NSE sector${counts.advancing === 1 ? "" : "s"} while ${laggard.name} trailed${counts.declining === 1 ? " alone" : ""}`;
  }

  const deckClauses: string[] = [];
  if (inputs.niftyChangePct !== null) {
    deckClauses.push(
      `Nifty 50 moves ${signedPct(inputs.niftyChangePct)}${counts.total > 0 ? ` with ${counts.advancing} of ${counts.total} NSE sectors advancing` : ""}`,
    );
  }
  if (inputs.spxChangePct !== null) {
    // The verb carries the direction; the figure is the signed observation for a
    // gain and the unsigned magnitude for an easing ("eases +0.90 %" beside a
    // ▼ 0.90 % tape was a sign contradiction — signedPct(abs(v)) always prints a plus).
    deckClauses.push(
      inputs.spxChangePct >= 0
        ? `the S&P 500 gains ${signedPct(inputs.spxChangePct)}`
        : `the S&P 500 eases ${Math.abs(inputs.spxChangePct).toFixed(2)}%`,
    );
  }
  const deck = deckClauses.length > 0
    ? `${deckClauses.join("; ")}. Figures render as observations land — nothing here is estimated.`
    : "No index observation in the current payload — figures render as observations land and nothing is estimated.";

  return { headline, deck, chartTitle, sectorCounts: counts, leader, runnerUp, laggard };
}

/** Join observed "name +x%" items into a comma list; null items drop out. */
export function joinObserved(items: Array<string | null>, conj: string): string | null {
  const present = items.filter((x): x is string => x !== null);
  if (present.length === 0) return null;
  if (present.length === 1) return present[0];
  return `${present.slice(0, -1).join(", ")} ${conj} ${present[present.length - 1]}`;
}

export { namedPct };
