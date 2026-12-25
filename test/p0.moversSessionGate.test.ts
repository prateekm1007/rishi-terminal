import { describe, expect, it } from "vitest";
import { gateSnapshotToSession, type GatedMovers } from "@/lib/movers/sessionGate";

/**
 * P0 (auditor 2026-12-25): the homepage rendered a 23-Nov snapshot as
 * "Today's" winners/losers/movers on 25 Dec because the read path had NO
 * age/session check while the warmer had failed for a month (HTTP 402
 * DEPLOYMENT_DISABLED). Fail-first: a snapshot from a PRIOR session must
 * be gated — "Today" wording drops, an explicit "Last session: <date>"
 * label replaces it, and Stock of the Day's "today/session" copy is
 * withheld for stale data.
 */

/** Minimal MoversSnapshot-shaped fixture (only the gate's inputs). */
const snap = (writtenAt: string, withPick = true) => ({
  gainers: [], losers: [], movers: [],
  moversDerivation: "computed" as const,
  moversUniverseObserved: 3,
  derivation: "computed" as const,
  nseUniverse: null,
  pick: withPick
    ? {
        symbol: "RELIANCE", name: "Reliance Industries", price: 1210.1, changePct: -0.618,
        volume: 9_000_000, turnover: 1.1e10, source: "nse", observedAt: writtenAt,
        universeObserved: 42,
      }
    : null,
  universeObserved: 42,
  writtenAt,
} as never);

/** 2026-12-25 14:46 IST-ish (post-close, Christmas holiday — NSE closed). */
const NOW = Date.parse("2026-12-25T09:16:00.000Z");
/** The frozen production snapshot: written 23 Nov 2026, 15:27-15:28 IST. */
const STALE = "2026-11-23T15:27:31.000Z";
/** A same-session write: 25 Dec 2026 (holiday, but the write date is the
 * point — the gate compares the snapshot's IST session date to the
 * EXPECTED session date; on a holiday the expected session is 24 Dec, so
 * even a 25-Dec write is out-of-session and must gate — see the test). */
const TODAY_WRITE = "2026-12-25T04:00:00.000Z";

describe("P0 — movers snapshot session gate (fail-first)", () => {
  it("a 23-Nov snapshot on 25-Dec is NOT current-session (the production defect)", () => {
    const gated = gateSnapshotToSession(snap(STALE), NOW);
    expect(gated.currentSession).toBe(false);
    expect(gated.labelText).toBe("Last session: 23 Nov 2026");
    expect(gated.stale).toBe(true);
  });

  it("a stale snapshot still renders its rows (history, honestly labelled) — not deleted", () => {
    const gated = gateSnapshotToSession(snap(STALE), NOW);
    // The rows stay: hiding a month of data is not the fix; the LABEL is.
    expect(gated.snapshot).not.toBeNull();
  });

  it("a snapshot written in the CURRENT expected session is Today's (positive control)", () => {
    // 24 Dec 2026 was the prior trading day (25 Dec = Christmas, NSE holiday).
    // A snapshot written during the 24-Dec session, read on 25 Dec, is the
    // expected "last completed session" — still current for display.
    const written24 = "2026-12-24T10:00:00.000Z"; // 15:30 IST close-ish
    const gated = gateSnapshotToSession(snap(written24), NOW);
    expect(gated.currentSession).toBe(true);
    expect(gated.labelText).toBe("Today");
    expect(gated.stale).toBe(false);
  });

  it("null snapshot stays null (no change to the honest empty state)", () => {
    const gated = gateSnapshotToSession(null, NOW);
    expect(gated.snapshot).toBeNull();
    expect(gated.currentSession).toBe(false);
  });

  it("the pick is withheld from 'today' wording when stale (SotD copy gate)", () => {
    const gated = gateSnapshotToSession(snap(STALE), NOW);
    // Consumers use pickIsToday to keep or drop "traded today / today's
    // session data" wording; the pick DATA remains for the labelled row.
    expect(gated.pickIsToday).toBe(false);
  });

  it("the pick keeps today wording only in the current session", () => {
    const written24 = "2026-12-24T10:00:00.000Z";
    expect(gateSnapshotToSession(snap(written24), NOW).pickIsToday).toBe(true);
  });

  it("a 25-Dec write on a holiday (warmer no-op day) is NOT today's session either", () => {
    // The expected session on a holiday is the PRIOR trading day; a write
    // stamped today belongs to no NSE session and must not masquerade.
    const gated = gateSnapshotToSession(snap(TODAY_WRITE), NOW);
    expect(gated.currentSession).toBe(false);
  });
});
