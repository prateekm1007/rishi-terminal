/**
 * lib/ingest/prototypeGate — honest dual-flag prototype gate layered over
 * lib/licensing.ts FEED_LICENCE_REGISTER (single source of truth, C4/C26).
 *
 * Commercial rights in FEED_LICENCE_REGISTER are NEVER widened by env vars:
 * `feedPublicEligible()` and `feedStorageEligible()` remain strictly
 * commercial-licensed-only. Free / research-only tiers may only be admitted
 * for internal/prototype evaluation when BOTH flags are set:
 *
 *   - DATA_MODE=prototype
 *   - ALLOW_RESEARCH_ONLY_FEEDS=true
 *
 * Even then, admitted research-only rows:
 *   - return `mode: "prototype"` and `label: "PROTOTYPE_RESEARCH_ONLY"`;
 *   - return `mayLabelLive: false` (never an unlabeled LIVE badge, C1/C35);
 *   - carry an explicit prototype/research-only attribution string;
 *   - never allow unverified-terms (`rbi-dbie-macro`), pending-archive
 *     (`nse-bse-filings`), key-missing (`cmc-crypto`), or unknown feeds.
 */

import {
  FEED_LICENCE_REGISTER,
  feedLicenceRow,
  feedPublicEligible,
  type FeedLicenceRow,
} from "@/lib/licensing";

export type FeedAccessMode = "licensed" | "prototype" | "blocked";
export type FeedAccessLabel = "LICENSED" | "PROTOTYPE_RESEARCH_ONLY" | "UNAVAILABLE";

/** Explicit allowlist of non-commercial / research-only feed IDs from
 *  FEED_LICENCE_REGISTER that may be evaluated under dual-flag prototype
 *  mode. Feeds with unverified terms (e.g. rbi-dbie-macro) or pending
 *  written archives (e.g. nse-bse-filings) stay excluded. */
export const PROTOTYPE_RESEARCH_ONLY_FEED_IDS: ReadonlySet<string> = new Set([
  "coingecko-crypto-public",
]);

export interface FeedAccessOptions {
  env?: Readonly<Record<string, string | undefined>>;
  presentEnv?: ReadonlySet<string>;
}

interface FeedAccessBase {
  feedId: string;
  mode: FeedAccessMode;
  label: FeedAccessLabel;
  allowed: boolean;
  /** False for prototype and blocked rows: a research-only feed may never
   *  render an unlabeled LIVE badge. For licensed rows, callers must still
   *  verify upstream observation freshness per C35 before showing LIVE. */
  mayLabelLive: boolean;
  prototypeTag: string | null;
  attribution: string | null;
  reason: string | null;
  row: FeedLicenceRow | null;
}

export type FeedAccessDecision =
  | (FeedAccessBase & { allowed: true; mode: "licensed"; label: "LICENSED"; prototypeTag: null; attribution: string; row: FeedLicenceRow })
  | (FeedAccessBase & { allowed: true; mode: "prototype"; label: "PROTOTYPE_RESEARCH_ONLY"; mayLabelLive: false; prototypeTag: string; attribution: string; row: FeedLicenceRow })
  | (FeedAccessBase & { allowed: false; mode: "blocked"; label: "UNAVAILABLE"; mayLabelLive: false; prototypeTag: null; reason: string });

const PROTOTYPE_TAG = "PROTOTYPE · research-only, non-commercial";

/** Fail-closed dual-flag check. Both env vars must match explicitly. */
export function isPrototypeModeEnabled(
  env: Readonly<Record<string, string | undefined>> = process.env,
): boolean {
  const dataMode = (env.DATA_MODE ?? "").trim().toLowerCase();
  const allowResearch = (env.ALLOW_RESEARCH_ONLY_FEEDS ?? "").trim().toLowerCase();
  return dataMode === "prototype" && allowResearch === "true";
}

/** Evaluate access to a single FEED_LICENCE_REGISTER row without mutating
 *  or widening commercial eligibility. */
export function evaluateFeedAccess(
  feedId: string,
  opts: FeedAccessOptions = {},
): FeedAccessDecision {
  const env = opts.env ?? process.env;
  const presentEnv = opts.presentEnv ?? new Set<string>();
  const row = feedLicenceRow(feedId);

  if (!row) {
    return {
      feedId,
      mode: "blocked",
      label: "UNAVAILABLE",
      allowed: false,
      mayLabelLive: false,
      prototypeTag: null,
      attribution: null,
      reason: "unknown feed id",
      row: null,
    };
  }

  // Commercial licensed path (delegates to the single source of truth).
  if (feedPublicEligible(feedId, presentEnv)) {
    return {
      feedId,
      mode: "licensed",
      label: "LICENSED",
      allowed: true,
      mayLabelLive: true,
      prototypeTag: null,
      attribution: row.attribution,
      reason: null,
      row,
    };
  }

  // Missing required API key always fails closed, even in prototype mode.
  if (row.requiresKey && !presentEnv.has(row.requiresKey)) {
    return {
      feedId,
      mode: "blocked",
      label: "UNAVAILABLE",
      allowed: false,
      mayLabelLive: false,
      prototypeTag: null,
      attribution: row.attribution,
      reason: `missing required secret: ${row.requiresKey}`,
      row,
    };
  }

  // Explicit dual-flag research-only prototype path.
  if (
    isPrototypeModeEnabled(env) &&
    PROTOTYPE_RESEARCH_ONLY_FEED_IDS.has(feedId) &&
    row.display === "unlicensed"
  ) {
    return {
      feedId,
      mode: "prototype",
      label: "PROTOTYPE_RESEARCH_ONLY",
      allowed: true,
      mayLabelLive: false,
      prototypeTag: PROTOTYPE_TAG,
      attribution: `${row.attribution} — Prototype / Research-Only`,
      reason: null,
      row,
    };
  }

  const reason =
    row.display !== "licensed"
      ? `display rights are '${row.display}'${isPrototypeModeEnabled(env) ? " (not allowlisted for prototype mode)" : " (prototype mode disabled)"}`
      : "feed not declared publicSurface";

  return {
    feedId,
    mode: "blocked",
    label: "UNAVAILABLE",
    allowed: false,
    mayLabelLive: false,
    prototypeTag: null,
    attribution: row.attribution,
    reason,
    row,
  };
}

/** Whole-register audit over every row in FEED_LICENCE_REGISTER (C20). */
export function buildFeedAccessAudit(
  env: Readonly<Record<string, string | undefined>> = process.env,
  presentEnv: ReadonlySet<string> = new Set<string>(),
): FeedAccessDecision[] {
  return FEED_LICENCE_REGISTER.map((row) =>
    evaluateFeedAccess(row.id, { env, presentEnv }),
  );
}
