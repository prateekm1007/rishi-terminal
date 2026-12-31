// scripts/ci/recordClass.mjs — pure RELIANCE record-class classifier for
// the post-deploy smoke (task smoke762498, post-#681).
//
// Why this module exists: the smoke's record-control used two hard-coded
// verdict section labels ("RISHI COMMENTARY" + "Pillar Breakdown") from the
// old RishiScoreDual layout. The current stock page renders the verdict
// path through ConsensusHero ("RISHI CONSENSUS") + RishiCouncil
// ("Rishi Council — Consensus & Dissent") when verdictsAllowed(dataQuality)
// is true (live|delayed — lib/dataQuality.ts). A separate, append-only
// LedgerVerdictCard (data-ledger-verdict, C22) can accompany a seed page.
// The classifier therefore accepts BOTH verdict generations, counts the
// ledger card for the report line but never as a pass class on its own,
// and keeps `none` as a hard failure: a page with no recognised record
// class must never pass.
//
// Why the ledger card is not a class of its own (auditor finding on
// 2476056a): the card renders only when verdictsAllowed(dataQuality) is
// false, and the `missing` record returns before that line, so a correct
// page with the card is always a seed page and is classed `seed` by
// precedence. A ledger card without the seed marker is therefore a drifted
// seed marker — the stale-label failure this control exists to catch — and
// must stay `none` (red), exactly as it was before this module existed.
//
// This module is plain ESM (.mjs), imported by postDeploySmoke.mjs and by
// the Vitest regression test. It performs no network or git I/O.

/** Exact first-byte marker for the in-page seed record (NoVerdictRecord). */
export const SEED_RECORD_MARKER = "NO VERDICT — ILLUSTRATIVE SEED DATA";

/** Exact first-byte marker for the whole-page insufficient record. */
export const MISSING_RECORD_MARKER = "INSUFFICIENT DATA — NO VERDICT IS PRODUCED";

/** Ledger verdict card root attribute (components/stock/LedgerVerdictCard.tsx). */
export const LEDGER_VERDICT_MARKER = "data-ledger-verdict";

/**
 * Independent verdict surfaces. A full verdict record must show at least
 * two DISTINCT groups (the old rule required commentary + pillars); the
 * current layout supplies consensus-hero + rishi-council. Markers are
 * literal substrings of the server-rendered HTML (HTML entities are not
 * decoded, so use text that appears unescaped).
 */
export const VERDICT_SURFACE_GROUPS = Object.freeze([
  Object.freeze({ id: "consensus-hero", markers: Object.freeze(["RISHI CONSENSUS"]) }),
  Object.freeze({ id: "rishi-council", markers: Object.freeze(["Rishi Council"]) }),
  Object.freeze({ id: "commentary", markers: Object.freeze(["RISHI COMMENTARY"]) }),
  Object.freeze({ id: "pillar-breakdown", markers: Object.freeze(["Pillar Breakdown"]) }),
]);

/** Count literal occurrences of `needle` in `haystack` (0 for empty needle). */
export function countOccurrences(haystack, needle) {
  if (!needle) return 0;
  let count = 0;
  let at = haystack.indexOf(needle);
  while (at !== -1) {
    count += 1;
    at = haystack.indexOf(needle, at + needle.length);
  }
  return count;
}

/**
 * Classify the stock record rendered in an SSR HTML string.
 *
 * @param {string} strippedHtml HTML with SSR comments removed (the smoke
 *   already runs stripSsrComments; passing raw HTML is also safe for these
 *   markers because none of them live inside an HTML comment).
 * @returns {{
 *   cls: "missing"|"seed"|"verdict"|"none",
 *   seed: number, missing: number, ledger: number,
 *   verdictSurfaces: number, presentGroups: string[],
 * }}
 */
export function classifyRecordClass(strippedHtml) {
  const html = typeof strippedHtml === "string" ? strippedHtml : "";
  const seed = countOccurrences(html, SEED_RECORD_MARKER);
  const missing = countOccurrences(html, MISSING_RECORD_MARKER);
  const ledger = countOccurrences(html, LEDGER_VERDICT_MARKER);

  const presentGroups = VERDICT_SURFACE_GROUPS.filter((group) =>
    group.markers.some((marker) => countOccurrences(html, marker) > 0),
  ).map((group) => group.id);

  // Two independent surfaces preserve the original "both verdict sections"
  // intent — a single heading is not a complete verdict record.
  const verdictSurfaces = presentGroups.length;

  // Precedence matches the smoke's historical order: a whole-page missing
  // record wins, then the seed record (which may additionally carry a
  // ledger card), then a full verdict record. The ledger count is reported
  // but is not a class: see the header.
  let cls = "none";
  if (missing > 0) cls = "missing";
  else if (seed > 0) cls = "seed";
  else if (verdictSurfaces >= 2) cls = "verdict";

  return { cls, seed, missing, ledger, verdictSurfaces, presentGroups };
}
