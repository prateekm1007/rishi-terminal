import type { MacroIndicator } from "@/data/economyPlus/macroData";

/**
 * lib/macro/freshness.ts — a macro figure is only current inside its release
 * cycle; outside it, the figure is stale and any commentary built on it is
 * hidden.
 *
 * WHY THIS EXISTS
 * ---------------
 * Live audit 2026-12-27: the Economy Plus page showed repo rate 6.25 % with
 * "extended pause" commentary, CPI 4.85 %, WPI 2.68 % and GDP 6.7 % — while
 * the RBI had raised to 6.00 % on 4 December and November CPI printed 6.17 %.
 * Every card carried an `asOf` ("May 2026", "Jun 2026", "Q2 FY25") that was
 * months outside its own release cycle, and nothing in the product treated
 * that as a reason to stop asserting it. The narrative ("late-cycle",
 * "rate cuts") was derived from numbers that had expired.
 *
 * THE RULE (founder directive, 2026-12-27)
 *   "Any macro figure older than its release cycle shows as stale, and its
 *    commentary is hidden."
 *
 * So freshness is a property of the SERIES KIND (how often the publisher
 * releases it), not of how recently we happened to fetch it. A monthly CPI
 * print ages out after its monthly cycle; an annual World Bank series does
 * not. An `asOf` we cannot parse is not evidence of freshness — it is
 * unsourced, and commentary stays hidden.
 */

export type MacroFreshness = "fresh" | "stale" | "unsourced";

/** Release cadence in days, with a small publication lag allowed. */
export const RELEASE_CYCLES = {
  /** RBI MPC meets ~6 times a year; 45 days covers a normal gap + lag. */
  policyRate: 45,
  /**
   * CPI / WPI print monthly with a ~12-day lag, but the publisher dates the
   * row by PERIOD START ("2026-11-01" for the November print released 12 Dec).
   * 60 days covers period + lag + one missed month.
   */
  monthlyInflation: 60,
  /** Quarterly GDP with a ~2-month lag. */
  quarterlyGrowth: 135,
  /** Monthly FRED series (fed funds, CPI index, India 10Y) — same dating. */
  monthlySeries: 60,
  /**
   * Daily market series (US Treasury yields). Three days covers a weekend
   * holiday gap; anything older is a replay, not a current print.
   */
  dailyMarket: 3,
  /** Annual World Bank / national accounts series. */
  annual: 400,
} as const;

export type ReleaseCycleKey = keyof typeof RELEASE_CYCLES;

const MONTHS = [
  "jan",
  "feb",
  "mar",
  "apr",
  "may",
  "jun",
  "jul",
  "aug",
  "sep",
  "oct",
  "nov",
  "dec",
];

/**
 * Parse the `asOf` shapes the product uses:
 *   "Jun 2026" / "May 2026"   → last day of that month
 *   "2025"                    → 31 Dec of that year
 *   "2026-11-01" / "2026-11"  → that date (month → its last day)
 * Anything else ("Q2 FY25", "not sourced", "") → null: unsourced, never fresh.
 */
export function parseAsOf(asOf: string): Date | null {
  const raw = (asOf ?? "").trim();
  if (!raw) return null;

  const iso = /^(\d{4})-(\d{2})(?:-(\d{2}))?$/.exec(raw);
  if (iso) {
    const year = Number(iso[1]);
    const month = Number(iso[2]);
    if (month < 1 || month > 12) return null;
    const day = iso[3] ? Number(iso[3]) : new Date(Date.UTC(year, month, 0)).getUTCDate();
    if (day < 1 || day > 31) return null;
    return new Date(Date.UTC(year, month - 1, day));
  }

  const yearOnly = /^(\d{4})$/.exec(raw);
  if (yearOnly) return new Date(Date.UTC(Number(yearOnly[1]), 11, 31));

  const monthYear = /^([A-Za-z]{3})[a-z]*\.?\s+(\d{4})$/.exec(raw);
  if (monthYear) {
    const idx = MONTHS.indexOf(monthYear[1].toLowerCase());
    if (idx === -1) return null;
    const year = Number(monthYear[2]);
    return new Date(Date.UTC(year, idx + 1, 0));
  }

  return null;
}

/** Days between an `asOf` and `now`; null when `asOf` cannot be dated. */
export function ageDays(asOf: string, now: Date = new Date()): number | null {
  const parsed = parseAsOf(asOf);
  if (!parsed) return null;
  return Math.floor((now.getTime() - parsed.getTime()) / 86_400_000);
}

/**
 * fresh   — inside the release cycle: the figure may be shown and discussed.
 * stale   — older than the cycle: the figure must be labelled stale and its
 *           commentary hidden.
 * unsourced — no datable `asOf`: treated exactly like stale for commentary,
 *           but never dressed as a current figure.
 */
export function assessFreshness(
  asOf: string,
  cycle: ReleaseCycleKey,
  now: Date = new Date(),
): MacroFreshness {
  const parsed = parseAsOf(asOf);
  if (!parsed) return "unsourced";
  const age = ageDays(asOf, now) as number;
  // A label inside the CURRENT calendar year is the current period, even when
  // the period is dated at its end ("2026" = the 2026 annual series). A label
  // from a later year is not evidence of anything.
  const sameYear = parsed.getUTCFullYear() === now.getUTCFullYear();
  if (age < 0) {
    if (!sameYear) return "unsourced";
    return "fresh";
  }
  return age <= RELEASE_CYCLES[cycle] ? "fresh" : "stale";
}

/** Founder rule: commentary is visible ONLY when the figure is current. */
export function commentaryVisible(status: MacroFreshness): boolean {
  return status === "fresh";
}

/** The user-facing label for a freshness status (EN — C10). */
export function freshnessLabel(status: MacroFreshness): string {
  switch (status) {
    case "fresh":
      return "current";
    case "stale":
      return "stale — outside its release cycle";
    default:
      return "not sourced";
  }
}

// --- PR #578 (60f58923): list-level freshness helpers retained alongside the landed assessFreshness above ---
const DAY_MS = 86_400_000;
const MONTH_INDEX_578: Record<string, number> = {
  Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5,
  Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11,
};

/** The next MPC decision date after the repo figure in this file. */
export const REPO_VALID_UNTIL_MS = Date.UTC(2027, 1, 6); // decision 5 Feb 2027, valid through it

/** Milliseconds at which a figure with this `asOf` label becomes stale, or null if unparseable. */
export function macroStaleAfterMs(asOf: string): number | null {
  const monthly = /^([A-Z][a-z]{2}) (\d{4})$/.exec(asOf.trim());
  if (monthly) {
    const m = MONTH_INDEX_578[monthly[1]];
    if (m === undefined) return null;
    const y = Number(monthly[2]);
    const monthEnd = Date.UTC(y, m + 1, 1); // first ms of next month
    return monthEnd + 45 * DAY_MS;
  }
  const quarterly = /^Q([1-4]) FY(\d{2})$/.exec(asOf.trim());
  if (quarterly) {
    const q = Number(quarterly[1]);
    const fyStartYear = 2000 + Number(quarterly[2]) - 1; // FY27 starts Apr 2026
    const quarterEnd = Date.UTC(fyStartYear, 3 + 3 * q, 1); // first ms after the quarter
    return quarterEnd + 135 * DAY_MS;
  }
  return null;
}

/** True only while the figure is inside its release cycle. */
export function macroIndicatorIsFresh(ind: MacroIndicator, nowMs: number): boolean {
  if (ind.value.trim() === "—" || ind.asOf.trim() === "—") return false;
  if (ind.label === "RBI Repo Rate") return nowMs < REPO_VALID_UNTIL_MS;
  const staleAt = macroStaleAfterMs(ind.asOf);
  return staleAt !== null && nowMs < staleAt;
}

/** Hide each figure that is no longer inside its release cycle. Pure. */
export function applyMacroFreshness(list: MacroIndicator[], nowMs: number): MacroIndicator[] {
  return list.map((ind) =>
    macroIndicatorIsFresh(ind, nowMs)
      ? ind
      : {
          ...ind,
          value: "—",
          trend: "flat" as const,
          trendValue: "older than its release cycle — hidden",
          signal: "neutral" as const,
          description: "Not shown: this figure is older than its release cycle, so it is withdrawn until a newer one is held.",
        },
  );
}
