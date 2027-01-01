/**
 * R13 TODAY-AND-TRACKING (founder order, 2026-10-12, DEMO-2 + DEMO-4):
 *
 *   "Build the Today view with an honest empty state (DEMO-4). Add
 *    'tracking: not started' to methodology (DEMO-2)."
 *
 * Acceptance (issue #366): both render on main.
 *
 * What this pin enforces:
 *   1. lib/demoState is the ONE source (rule 14) — the tracking literal is
 *      "not started" and the line reads "tracking: not started" verbatim.
 *   2. The methodology page renders the line through that source (source
 *      pin: the import + the data-methodology-tracking surface exist).
 *   3. The homepage mounts the TodayPanel (the honest Today view) and
 *      passes the Stock-of-the-Day prop — the panel is the demo path's
 *      landing surface.
 *   4. The TodayPanel is a SERVER component — no "use client" directive —
 *      so the honest Today view costs zero first-load JS (the C9 pairing
 *      for the demo LCP budget, ENG-3).
 *   5. The honest states are LITERALS in the panel (no fabricated counts):
 *      "none" for verdicts produced today, the honest no-pick state, and
 *      the tracking status from the one source.
 *
 * Fail-first (C5): on the pre-fix tree the page sources lack the imports
 * and the demoState module does not exist — every leg below fails.
 */
import { describe, expect, it } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { trackingLine, TRACKING_STATUS } from "../lib/demoState";

const read = (p: string) => readFileSync(p, "utf8");

describe("R13 — the Today view and the tracking line", () => {
  it("the tracking literal comes from the ONE source and reads verbatim", () => {
    expect(existsSync("lib/demoState.ts")).toBe(true);
    expect(TRACKING_STATUS).toBe("not started");
    expect(trackingLine()).toBe("tracking: not started");
  });

  it("the methodology page renders the line through the one source", () => {
    const page = read("app/methodology/page.tsx");
    expect(page).toContain("from '@/lib/demoState'");
    expect(page).toContain("data-methodology-tracking");
    // Internal ticket IDs (S2-03/S2-04) left the customer page by founder
    // order (v8.8.4 live audit, 2026-01-01, P0-2); the tracking line still
    // rides the ONE source — the pin is the mechanism, not the ticket IDs.
    expect(page).not.toContain("S2-03/S2-04");
    // TODAY-VERDICTS (founder order, 2026-10-14): the line still rides
    // the ONE source — now the state-derived pair (trackingLineFor /
    // trackingStatusFor, both exported by lib/demoState) fed by the
    // verdicts ledger's tracking state. The literal import retired WITH
    // the state-dependence: a build-baked "not started" would outlive
    // the first recorded baseline (rule 1).
    expect(page).toContain("trackingFactsFor");
    expect(page).toContain("trackingStatusFor");
    // the state comes from the ONE ledger read, not a local literal
    expect(page).toContain("readTrackingState");
  });

  it("the homepage mounts the honest Today view", () => {
    const page = read("app/page.tsx");
    expect(page).toContain("TodayPanel");
    // LIVE-TODAY (round 56): the mount now also passes the movers
    // snapshot (the live Top Winners / Top Losers view). The pin moves
    // WITH the contract — it still bites on the exact mount shape.
    // TODAY-MOVERS (founder order, 2026-10-13): the mount literal gains
    // the live-news prop — the gate still pins the mounting AND the SOD
    // and movers props (unchanged intent, updated shape).
    // TODAY-FULL (founder order, 2026-10-14): the seed-gated stockOfDay
    // prop is RETIRED from this mount (the SOD row renders the LIVE pick
    // from the movers snapshot; the ranked trio's own SOD card in
    // DashboardTail keeps its seed-gated semantics) — the gate still
    // pins the mounting AND the movers/news props (updated shape).
    // TODAY-VERDICTS (founder order, 2026-10-14): the mount gains the
    // verdicts-ledger pair — the panel's verdicts row and tracking row
    // render from the ledger (one read each, the movers read's class).
    // AUDIT 2026-12-27: the mount gained `indexStripFallback` (the strip's
    // quote-backed slots) and is now formatted across lines. The pin asserts
    // every prop individually so formatting cannot break it, and it still
    // bites on a missing/renamed prop.
    const todayMount = page.slice(page.indexOf("<TodayPanel"), page.indexOf("/>", page.indexOf("<TodayPanel")) + 2);
    for (const required of [
      "movers={moversGate}",
      "newsBento={newsBento}",
      "verdicts={verdicts}",
      "tracking={tracking}",
      "indices={indices}",
      "indexStripFallback={indexStripFallback}",
    ]) {
      expect(todayMount).toContain(required);
    }
    expect(page).toContain("readMoversSnapshot");
    expect(page).toContain("readVerdictsToday");
    expect(page).toContain("readTrackingState");
    // INDEXSTRIP: the strip snapshot rides the same cache-read class.
    expect(page).toContain("readIndexStripSnapshot");
  });

  it("the TodayPanel is a server component with honest literals (B-18 positive control)", () => {
    const panel = read("components/dashboard/TodayPanel.tsx");
    // server component: no "use client" (zero first-load JS)
    expect(panel.startsWith("'use client'")).toBe(false);
    expect(panel.startsWith('"use client"')).toBe(false);
    // Owner override 2026-12-28: empty SOD / empty verdicts dashed boxes
    // are gone. Those rows render only when a live pick / live verdicts exist.
    expect(panel).toContain("Verdicts produced today");
    expect(panel).not.toContain("no live pick yet");
    expect(panel).not.toContain("illustrative seed data");
    expect(panel).toContain("not a verdict");
    expect(panel).toContain("HomeNewsBento");
    expect(panel).toContain("data-today-tracking-footer");
    // the tracking status rides the ONE source, not a local literal
    expect(panel).toContain("from '@/lib/demoState'");
    // TODAY-VERDICTS: the state-derived pair (lib/demoState exports
    // both the literal fallback and the ledger-state wording — the
    // panel renders the pair, never a local literal). P0-6/P2-7
    // (2026-12-28): status + trackingFactsFor detail, one wording.
    expect(panel).toContain("trackingStatusFor");
    expect(panel).toContain("trackingFactsFor");
    // the deterministic IST date renders (rule 18 class: fixed timezone)
    expect(panel).toContain("Asia/Kolkata");
    // LIVE-TODAY: the movers view mounts inside the panel
    expect(panel).toContain("MoversPanel");
    expect(panel).toContain("movers");
  });
});
