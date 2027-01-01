/**
 * lib/pulse/evidenceStates.ts — the Evidence tab's face (token:
 * pulse-macro-deals-evidence, 2027-01-01; locked mockup TAB 6).
 *
 * The integrity contract in pure form:
 *   - the withheld statistics (win rate, average forward return,
 *     verified instances) are null — honest "—" values, never 0 and
 *     never a fabricated performance number (C1/C36);
 *   - the 6-state freshness vocabulary (LIVE / CACHED / ANNUAL OK /
 *     STALE / SIMULATED / UNAVAILABLE) with a meaning and a REAL
 *     example computed from what the page actually observes;
 *   - a state with no instance in the snapshot falls back to an honest
 *     placeholder containing the em dash — never a fabricated example
 *     (the mockup's own vocabulary: customer-facing wording; the old
 *     pane's internal bookkeeping jargon is not carried forward).
 *
 * Pure: no clock, no randomness, no I/O.
 *
 * v7 (token: pulse-v7-tables-explorers): the freshness explorer below
 * ranks the snapshot into one roster row per observed series so the state
 * pills can carry live counts.
 */

import { tapeAsOf } from "@/lib/pulse/overviewStory";

export interface FreshnessStateRow {
  state: string;
  meaning: string;
}

/** The locked design's six states, in table order, with their meanings. */
export const FRESHNESS_STATES: ReadonlyArray<FreshnessStateRow> = [
  { state: "LIVE", meaning: "Observed within active session SLA" },
  { state: "CACHED", meaning: "Last observed market print within cache window" },
  { state: "ANNUAL OK", meaning: "Annual statistical release inside yearly cycle" },
  { state: "STALE", meaning: "Past expiry SLA — never disguised as cached" },
  { state: "SIMULATED", meaning: "Illustrative heuristic or persona commentary" },
  { state: "UNAVAILABLE", meaning: "No datable source connected — rendered as —" },
] as const;

/**
 * The performance statistics the manifesto withholds: no verified
 * forward-return outcomes are recorded, so every one of them renders
 * "—" (missing data, never zero — rule 3 / C36).
 */
export const WITHHELD_STATISTICS = {
  winRate: null,
  averageForwardReturn: null,
  verifiedInstances: null,
} as const;

/** The structural slices of the snapshot the examples read. */
export interface EvidenceExamplesInput {
  /** The page's /api/prices payload (per-symbol status is the wire's own claim; the stamps are the entry's own). */
  prices?: Record<string, { status?: string | null; observedAt?: string | null; lastUpdated?: string | null } | null> | null;
  /** The observed annual baseline (year + row labels) — null when no annual observation landed. */
  annual?: { year: number | null; labels: readonly string[] } | null;
  /** The ONE yield curve (lib/pulse/yieldCurve) the macro tab also plots. */
  yieldCurve?: {
    us: Array<{ tenor: string; state: string; yieldPct: number; observedAt: string | null }>;
    in10y: { tenor: string; state: string; yieldPct: number; observedAt: string | null } | null;
  } | null;
  /** Labels of the monthly indicators currently withheld (no datable source). */
  withdrawnIndicatorLabels?: readonly string[] | null;
  /** How many sectors the FX shock slider's heuristic matrix carries; null when unavailable. */
  simulatedSectorCount?: number | null;
}

/** Join a list into a compact display list, capping with a count ("EUR/USD + 3 more"). */
function joinList(items: readonly string[], cap = 4): string {
  if (items.length <= cap) return items.join(", ");
  return `${items.slice(0, cap).join(", ")} + ${items.length - cap} more`;
}

/** The observed date of a stamp ("29 Dec 2026"), or null without a parseable one. */
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function obsDate(iso: string | null): string | null {
  if (typeof iso !== "string" || !iso) return null;
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return null;
  const d = new Date(ms);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/**
 * The example column, computed from the snapshot. Every state answers a
 * string; a state with no instance answers an honest placeholder that
 * carries the em dash and no number — never a fabricated example.
 */
export function evidenceExamples(input: EvidenceExamplesInput): Record<string, string> {
  // LIVE: symbols whose wire entry carries a LIVE status of its own.
  const liveSymbols: string[] = [];
  const cachedSymbols: string[] = [];
  for (const [sym, entry] of Object.entries(input.prices ?? {})) {
    if (!entry || typeof entry.status !== "string") continue;
    if (entry.status === "LIVE") liveSymbols.push(sym);
    else if (entry.status === "CACHED") cachedSymbols.push(sym);
  }

  // CACHED: cached wire quotes, plus the US tenors the yield curve itself
  // badges CACHED (each point carries its own state).
  const cachedTenors = (input.yieldCurve?.us ?? []).filter((p) => p.state === "CACHED").map((p) => `US ${p.tenor}`);
  const cachedItems = [...cachedSymbols, ...cachedTenors];

  // STALE: the India 10Y point when the bond lane's own verdict says so,
  // then any stale US tenor — the last-held value and its date, verbatim.
  const in10y = input.yieldCurve?.in10y ?? null;
  const staleUs = (input.yieldCurve?.us ?? []).filter((p) => p.state === "STALE");

  let staleExample: string | null = null;
  if (in10y && in10y.state === "STALE") {
    const date = obsDate(in10y.observedAt);
    staleExample = `India 10Y G-Sec (${in10y.yieldPct.toFixed(2)}%${date ? `, ${date}` : ""})`;
  } else if (staleUs.length > 0) {
    staleExample = `US ${staleUs.map((p) => p.tenor).join("/")} Treasury (${staleUs[0].yieldPct.toFixed(2)}%${obsDate(staleUs[0].observedAt) ? `, ${obsDate(staleUs[0].observedAt)}` : ""})`;
  }

  const withdrawn = (input.withdrawnIndicatorLabels ?? []).filter((l) => l && l.trim());

  return {
    LIVE:
      liveSymbols.length > 0
        ? joinList(liveSymbols)
        : "— none in this snapshot (no quote carries a live status)",
    CACHED:
      cachedItems.length > 0
        ? joinList(cachedItems)
        : "— none in this snapshot (no cached print observed)",
    "ANNUAL OK":
      input.annual && input.annual.labels.length > 0
        ? `World Bank ${input.annual.year ?? "—"} ${joinList(input.annual.labels)}`
        : "— no annual series observed in this snapshot",
    STALE:
      staleExample !== null
        ? staleExample
        : "— none in this snapshot (no observation past its expiry)",
    SIMULATED:
      typeof input.simulatedSectorCount === "number" && input.simulatedSectorCount > 0
        ? `USD/INR shock slider (${input.simulatedSectorCount} sectors, heuristic), economic lenses drawer`
        : "— no simulated surface in this snapshot",
    UNAVAILABLE:
      withdrawn.length > 0
        ? joinList(withdrawn)
        : "— none in this snapshot (every observed figure carries a source)",
  };
}

// ── the freshness explorer roster (v7, token: pulse-v7-tables-explorers) ────

/** The explorer's state pills: ALL plus the six modelled states. */
export type EvidenceStateFilter = "ALL" | FreshnessStateRow["state"];

export const EVIDENCE_STATE_FILTERS: readonly EvidenceStateFilter[] = [
  "ALL", ...FRESHNESS_STATES.map((s) => s.state),
];

/** One explorer row: a series the snapshot actually observes, under its own state. */
export interface EvidenceRow {
  state: FreshnessStateRow["state"];
  /** The metric / series the row is about. */
  item: string;
  /** What the snapshot observed for it (a stamp, a statistical year, or "—"). */
  observed: string;
  /** The freshness policy the state stands for (the state's meaning). */
  rule: string;
}

const RULE_BY_STATE: Readonly<Record<string, string>> = Object.fromEntries(
  FRESHNESS_STATES.map((s) => [s.state, s.meaning]),
);

function row(state: string, item: string, observed: string): EvidenceRow | null {
  const rule = RULE_BY_STATE[state];
  // a state outside the six-state vocabulary is not relabelled — it is not a row
  return rule === undefined ? null : { state: state as FreshnessStateRow["state"], item, observed, rule };
}

/**
 * The freshness explorer's roster: one row per observed series, each under
 * the state its OWN source carries — quote symbols by their wire status, the
 * yield-curve points by the bond lane's verdict, the annual series, the
 * withheld monthly indicators and the heuristic surfaces. A status outside
 * the six-state vocabulary (DELAYED, REFERENCE, …) is never relabelled into
 * one; it simply has no row here. An empty snapshot answers an empty roster.
 */
export function evidenceRoster(input: EvidenceExamplesInput): EvidenceRow[] {
  const rows: EvidenceRow[] = [];
  for (const [sym, entry] of Object.entries(input.prices ?? {})) {
    if (!entry || typeof entry.status !== "string") continue;
    const stamp = entry.observedAt ?? entry.lastUpdated ?? null;
    const r = row(entry.status, sym, tapeAsOf(stamp) ?? "—");
    if (r) rows.push(r);
  }
  for (const p of input.yieldCurve?.us ?? []) {
    const r = row(p.state, `US ${p.tenor} Treasury`, obsDate(p.observedAt) ?? "—");
    if (r) rows.push(r);
  }
  const in10y = input.yieldCurve?.in10y ?? null;
  if (in10y) {
    const r = row(in10y.state, "India 10Y G-Sec", obsDate(in10y.observedAt) ?? "—");
    if (r) rows.push(r);
  }
  for (const label of input.annual?.labels ?? []) {
    const r = row("ANNUAL OK", label, `Statistical year ${input.annual?.year ?? "—"}`);
    if (r) rows.push(r);
  }
  for (const label of (input.withdrawnIndicatorLabels ?? []).filter((l) => l && l.trim())) {
    const r = row("UNAVAILABLE", label, "—");
    if (r) rows.push(r);
  }
  if (typeof input.simulatedSectorCount === "number" && input.simulatedSectorCount > 0) {
    const r = row("SIMULATED", `USD/INR shock slider (${input.simulatedSectorCount} sectors, heuristic)`, "Heuristic model");
    if (r) rows.push(r);
  }
  return rows;
}

/**
 * The slug form of a state ("ANNUAL OK" → "annual-ok") — the form the desk
 * palette writes into `&ev=`. Inlined (not imported from the palette's own
 * module) so the two PRs stay independently mergeable.
 */
function stateSlug(s: string): string {
  return s.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-");
}

/**
 * `&ev=` → a known state pill, in either its raw form ("ANNUAL OK") or the
 * palette's slug form ("annual-ok"); anything else (or absent) is ALL.
 */
export function parseEvidenceState(raw: string | null | undefined): EvidenceStateFilter {
  if (typeof raw !== "string") return "ALL";
  const slug = stateSlug(raw);
  return EVIDENCE_STATE_FILTERS.find((s) => stateSlug(s) === slug) ?? "ALL";
}

/** The rows a pill shows under a search: the state filter, then a case-insensitive substring over every column. */
export function filterEvidenceRows(
  rows: readonly EvidenceRow[],
  state: EvidenceStateFilter,
  query: string,
): EvidenceRow[] {
  const q = query.trim().toLowerCase();
  return rows.filter((r) => {
    if (state !== "ALL" && r.state !== state) return false;
    return q === "" || `${r.state} ${r.item} ${r.observed} ${r.rule}`.toLowerCase().includes(q);
  });
}

/** The live pill counts: ALL is the roster size, each state its own rows. */
export function evidenceCounts(rows: readonly EvidenceRow[]): Record<EvidenceStateFilter, number> {
  const counts = Object.fromEntries(EVIDENCE_STATE_FILTERS.map((s) => [s, 0])) as Record<EvidenceStateFilter, number>;
  for (const r of rows) counts[r.state] += 1;
  counts.ALL = rows.length;
  return counts;
}
