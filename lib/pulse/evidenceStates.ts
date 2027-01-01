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
 */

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
  /** The page's /api/prices payload (per-symbol status is the wire's own claim). */
  prices?: Record<string, { status?: string | null }> | null;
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
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const obsDate = (iso: string | null) => {
    if (typeof iso !== "string" || !iso) return null;
    const ms = Date.parse(iso);
    if (!Number.isFinite(ms)) return null;
    const d = new Date(ms);
    return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
  };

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
