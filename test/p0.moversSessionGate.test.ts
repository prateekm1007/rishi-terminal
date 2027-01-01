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

  it("a snapshot from the current EXPECTED session keeps currentSession, but a later IST calendar date gets the Last-session label (#689)", () => {
    // 24 Dec 2026 was the prior trading day (25 Dec = Christmas, NSE holiday).
    // A snapshot written during the 24-Dec session, read on 25 Dec, is the
    // expected "last completed session": the gate's BOOLEAN semantics are
    // unchanged and it stays currentSession/stale=false. Issue #689 changed
    // ONLY the human label — "Today" additionally requires the snapshot date
    // to equal the current IST calendar date, so a 24-Dec session read on
    // 25 Dec is "Last session: 24 Dec 2026", never "Today".
    const written24 = "2026-12-24T10:00:00.000Z"; // 15:30 IST close-ish
    const gated = gateSnapshotToSession(snap(written24), NOW);
    expect(gated.currentSession).toBe(true);
    expect(gated.stale).toBe(false);
    expect(gated.labelText).toBe("Last session: 24 Dec 2026");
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

// ── C35 hardening (auditor round 3, finding 3): the gate must key on the
// UPSTREAM observedAt, never on the warmer's writtenAt. The warmer can
// write a current timestamp while persisting rows whose observations are
// days old; a writtenAt-only gate would call that "Today". ──────────────

describe("P0 — C35: writtenAt never establishes the session (fail-first)", () => {
  // A trading-day morning: 23 Dec 2026 10:00 IST (Wed, NSE open).
  const TRADING_NOW = Date.parse("2026-12-23T04:30:00.000Z");

  const row = (observedAt: string | null) => ({
    kind: "gainer" as const, rank: 1, symbol: "TCS", name: "Tata Consultancy",
    price: 3400, changePct: 1.2, volume: 1_000_000,
    source: "nse-movers", observedAt,
  });

  const snapWith = (g: Array<ReturnType<typeof row>>, writtenAt: string, pickObserved: string | null) => ({
    gainers: g, losers: [], movers: [],
    moversDerivation: "computed" as const, moversUniverseObserved: g.length,
    derivation: "computed" as const, nseUniverse: null,
    pick: pickObserved !== undefined
      ? { symbol: "RELIANCE", name: null, price: 1210.1, changePct: -0.618, volume: 9e6,
          turnover: 1.1e10, source: "nse", observedAt: pickObserved, universeObserved: 42 }
      : null,
    universeObserved: 42, writtenAt,
  } as never);

  it("fail-first: fresh writtenAt (today) + 20-Nov row observedAt → STALE, never Today", () => {
    const g = gateSnapshotToSession(
      snapWith([row("2026-11-20T10:00:00.000Z")], "2026-12-23T04:29:00.000Z", "2026-12-23T04:29:00.000Z") as never,
      TRADING_NOW,
    );
    expect(g.currentSession).toBe(false);
    expect(g.stale).toBe(true);
    expect(g.pickIsToday).toBe(false);
    expect(g.labelText).toMatch(/Last session:/);
  });

  it("fail-first: fresh writtenAt + row observedAt MISSING (null) → STALE (fail-closed)", () => {
    const g = gateSnapshotToSession(
      snapWith([row(null)], "2026-12-23T04:29:00.000Z", "2026-12-23T04:29:00.000Z") as never,
      TRADING_NOW,
    );
    expect(g.currentSession).toBe(false);
    expect(g.pickIsToday).toBe(false);
  });

  it("fail-first: fresh writtenAt + pick observedAt stale → pick loses today wording even with current rows", () => {
    const g = gateSnapshotToSession(
      snapWith([row("2026-12-23T04:25:00.000Z")], "2026-12-23T04:29:00.000Z", "2026-11-20T10:00:00.000Z") as never,
      TRADING_NOW,
    );
    expect(g.currentSession).toBe(false); // weakest-link: the pick is displayed data too
    expect(g.pickIsToday).toBe(false);
  });

  it("every displayed row + pick observed in the expected session → Today (positive control)", () => {
    const g = gateSnapshotToSession(
      snapWith(
        [row("2026-12-23T04:25:00.000Z"), row("2026-12-23T04:27:00.000Z")],
        "2026-12-23T04:29:00.000Z",
        "2026-12-23T04:28:00.000Z",
      ) as never,
      TRADING_NOW,
    );
    expect(g.currentSession).toBe(true);
    expect(g.pickIsToday).toBe(true);
    expect(g.labelText).toBe("Today");
  });

  it("an unparseable observedAt string is stale too (never trusted verbatim)", () => {
    const g = gateSnapshotToSession(
      snapWith([row("not-a-date")], "2026-12-23T04:29:00.000Z", "2026-12-23T04:29:00.000Z") as never,
      TRADING_NOW,
    );
    expect(g.currentSession).toBe(false);
  });
});
