/**
 * lib/ingest/freshness — per-source freshness verdicts for the
 * licence-safe lane (c3aa9bc6, direction 5: "constantly updated" is
 * measured, not claimed).
 *
 * Semantics: the budget in lib/licensing.ts FEED_LICENCE_REGISTER is a
 * PIPELINE budget — it bounds the age of the last successful FETCH.
 * The upstream period age is reported separately (dataAgeMs) because
 * annual World Bank periods are legitimately old the day they publish.
 * A feed that is unlicensed, keyless, or unknown can never verdict
 * FRESH, however recent its timestamps look.
 */

import {
  FEED_LICENCE_REGISTER,
  feedLicenceRow,
  feedPublicEligible,
  feedResearchServeEligible,
} from "@/lib/licensing";

export type FreshnessVerdict =
  | "FRESH"
  | "STALE"
  | "MISSING"
  | "NOT_CONFIGURED"
  | "UNLICENSED"
  | "RESEARCH"
  | "UNKNOWN_FEED";

export interface FeedFreshness {
  feedId: string;
  verdict: FreshnessVerdict;
  attribution: string;
  budgetMs: number | null;
  lastObservedAt: string | null;
  lastFetchedAt: string | null;
  /** Upstream period age (now - lastObservedAt); null when unobserved. */
  dataAgeMs: number | null;
  /** Pipeline age (now - lastFetchedAt); null when never fetched. */
  pipelineAgeMs: number | null;
  publicEligible: boolean;
}

export interface FreshnessInput {
  lastObservedAt: string | null;
  lastFetchedAt: string | null;
}

function ageMs(iso: string | null, now: Date): number | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  return Number.isFinite(t) ? now.getTime() - t : null;
}

export function evaluateFreshness(
  feedId: string,
  input: FreshnessInput,
  now: Date,
  presentEnv: ReadonlySet<string>,
  researchGateEnabled = false,
): FeedFreshness {
  const row = feedLicenceRow(feedId);
  const researchServe = feedResearchServeEligible(feedId, presentEnv, researchGateEnabled);
  const base = {
    feedId,
    attribution: row?.attribution ?? "",
    budgetMs: row?.freshnessBudgetMs ?? null,
    lastObservedAt: input.lastObservedAt,
    lastFetchedAt: input.lastFetchedAt,
    dataAgeMs: ageMs(input.lastObservedAt, now),
    pipelineAgeMs: ageMs(input.lastFetchedAt, now),
    publicEligible: feedPublicEligible(feedId, presentEnv),
  };
  if (!row) return { ...base, verdict: "UNKNOWN_FEED" };
  if (researchServe) {
    if (row.requiresKey && !presentEnv.has(row.requiresKey) && !(feedId === "coingecko-demo-crypto" && presentEnv.has("COINGECKO_API_KEY"))) {
      return { ...base, verdict: "NOT_CONFIGURED" };
    }
    if (!input.lastFetchedAt || base.pipelineAgeMs === null) {
      return { ...base, verdict: "RESEARCH" };
    }
    const verdict = base.pipelineAgeMs > row.freshnessBudgetMs ? "STALE" : "RESEARCH";
    return { ...base, verdict };
  }
  if (!row.publicSurface || row.display !== "licensed" || row.derived !== "licensed") {
    return { ...base, verdict: "UNLICENSED" };
  }
  if (row.requiresKey && !presentEnv.has(row.requiresKey)) {
    return { ...base, verdict: "NOT_CONFIGURED" };
  }
  if (!input.lastFetchedAt || base.pipelineAgeMs === null) {
    return { ...base, verdict: "MISSING" };
  }
  const verdict = base.pipelineAgeMs > row.freshnessBudgetMs ? "STALE" : "FRESH";
  return { ...base, verdict };
}

/** One verdict per registered feed (inputs keyed by feedId; absent = never ran). */
export function buildFreshnessReport(
  inputs: readonly (FreshnessInput & { feedId: string })[],
  now: Date,
  presentEnv: ReadonlySet<string>,
  researchGateEnabled = false,
): FeedFreshness[] {
  const byId = new Map(inputs.map((i) => [i.feedId, i]));
  return FEED_LICENCE_REGISTER.map((row) =>
    evaluateFreshness(
      row.id,
      byId.get(row.id) ?? { lastObservedAt: null, lastFetchedAt: null },
      now,
      presentEnv,
      researchGateEnabled,
    ),
  );
}
