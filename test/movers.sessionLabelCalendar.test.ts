/**
 * test/movers.sessionLabelCalendar.test.ts — issue #689.
 *
 * After IST midnight the prior trading day's close was still labelled
 * "Today Top 5 …": `marketState(now).sessionDate` walks back to the prior
 * trading day when closed before the open (and after midnight the calendar
 * date has already rolled), so the gate's EXPECTED session equals the
 * snapshot's own session and `currentSession` stays true. The relative word
 * "Today", however, is a claim about the USER'S IST CALENDAR DATE, not merely
 * about the latest completed NSE session.
 *
 * The fix keeps `currentSession` / `stale` boolean semantics exactly as-is and
 * changes ONLY the human label: "Today" requires the snapshot session's IST
 * date to equal today's IST calendar date; otherwise the honest
 * "Last session: <d MMM yyyy>" form is used.
 *
 * Fail-first: the two cross-calendar-day cases below (post-midnight read of
 * the 30-Dec close; pre-open 30-Dec read of the 29-Dec session) returned
 * labelText "Today" before the fix.
 */
import { describe, expect, it } from "vitest";
import { gateSnapshotToSession, sessionLabelText } from "@/lib/movers/sessionGate";
import type { LivePick, MoverRow, MoversSnapshot } from "@/lib/movers/types";

// ── Fixed clocks (all verified against lib/marketHours.ts) ──────────────────
// 2026-12-30T19:00Z = 2026-12-31 00:30 IST (Thu; 31 Dec is a trading day,
// pre-open). marketState's walk-back returns the 30 Dec session.
const AFTER_IST_MIDNIGHT = Date.parse("2026-12-30T19:00:00.000Z");
// 2026-12-30T11:00Z = 30 Dec 16:30 IST (Wed, post-close) — same calendar day.
const SAME_DAY_POST_CLOSE = Date.parse("2026-12-30T11:00:00.000Z");
// 2026-12-30T03:00Z = 30 Dec 08:30 IST (Wed, pre-open) — latest session 29 Dec.
const SAME_DAY_PRE_OPEN = Date.parse("2026-12-30T03:00:00.000Z");

// The issue's exact observation/write stamps.
const OBS_30_DEC = "2026-12-30T10:10:02Z"; // 30 Dec 15:40:02 IST
const WRITTEN_30_DEC = "2026-12-30T10:15:00Z"; // 30 Dec 15:45 IST
const OBS_29_DEC = "2026-12-29T10:10:00.000Z"; // 29 Dec 15:40 IST
const WRITTEN_29_DEC = "2026-12-29T10:15:00.000Z";

/** Minimal valid MoverRow (only gate-read fields matter; full shape typed). */
function makeRow(over: Partial<MoverRow> = {}): MoverRow {
  return {
    kind: "gainer",
    rank: 1,
    symbol: "RELIANCE",
    name: "Reliance Industries",
    price: 1210.1,
    changePct: 1.2,
    changeAbs: 14.3,
    volume: 1_000_000,
    source: "nse-movers",
    observedAt: OBS_30_DEC,
    ...over,
  };
}

/** Minimal valid LivePick. */
function makePick(over: Partial<LivePick> = {}): LivePick {
  return {
    symbol: "RELIANCE",
    name: "Reliance Industries",
    price: 1210.1,
    changePct: 1.2,
    changeAbs: 14.3,
    volume: 9_000_000,
    turnover: 1.1e10,
    source: "nse-movers",
    observedAt: OBS_30_DEC,
    universeObserved: 42,
    ...over,
  };
}

/** Minimal valid MoversSnapshot with one sourced gainer + matching pick. */
function makeSnapshot(over: Partial<MoversSnapshot> = {}): MoversSnapshot {
  return {
    gainers: [makeRow()],
    losers: [],
    movers: [],
    moversDerivation: "computed",
    moversUniverseObserved: 1,
    derivation: "computed",
    nseUniverse: null,
    pick: makePick(),
    universeObserved: 42,
    writtenAt: WRITTEN_30_DEC,
    ...over,
  };
}

describe("issue #689 — the 'Today' label is pinned to the IST calendar date", () => {
  it("after IST midnight, the prior calendar day's close keeps currentSession but is NOT labelled Today", () => {
    // The production defect: now = 31 Dec 00:30 IST; the rows are the 30 Dec
    // close (observed 15:40 IST, written 15:45 IST). The gate's session
    // semantics still consider 30 Dec the latest completed session, so the
    // booleans are unchanged — only the relative label must correct itself.
    const snap = makeSnapshot({
      gainers: [makeRow({ observedAt: OBS_30_DEC })],
      pick: makePick({ observedAt: OBS_30_DEC }),
      writtenAt: WRITTEN_30_DEC,
    });

    const gated = gateSnapshotToSession(snap, AFTER_IST_MIDNIGHT);

    // Semantics explicitly preserved (other tests/UI depend on them).
    expect(gated.currentSession).toBe(true);
    expect(gated.stale).toBe(false);
    // The human label must not claim the 30 Dec close is "Today" on 31 Dec.
    expect(gated.labelText).not.toBe("Today");
    expect(gated.labelText).toBe("Last session: 30 Dec 2026");
  });

  it("same IST calendar day post-close: the 30 Dec observations ARE labelled Today", () => {
    // Control: now = 30 Dec 16:30 IST, rows observed 30 Dec 15:40 IST — same
    // calendar day, so the relative word stays honest.
    const snap = makeSnapshot({
      gainers: [makeRow({ observedAt: "2026-12-30T10:10:00.000Z" })],
      pick: makePick({ observedAt: "2026-12-30T10:10:00.000Z" }),
      writtenAt: "2026-12-30T10:15:00.000Z",
    });

    const gated = gateSnapshotToSession(snap, SAME_DAY_POST_CLOSE);

    expect(gated.currentSession).toBe(true);
    expect(gated.stale).toBe(false);
    expect(gated.labelText).toBe("Today");
  });

  it("pre-open same calendar day: the latest 29 Dec session is labelled Last session, not Today", () => {
    // now = 30 Dec 08:30 IST (before the 09:15 open); the latest completed
    // session is 29 Dec. marketState's expected session is 29 Dec, so the
    // rows are currentSession=true — but the user's calendar date is 30 Dec.
    const snap = makeSnapshot({
      gainers: [makeRow({ observedAt: OBS_29_DEC })],
      pick: makePick({ observedAt: OBS_29_DEC }),
      writtenAt: WRITTEN_29_DEC,
    });

    const gated = gateSnapshotToSession(snap, SAME_DAY_PRE_OPEN);

    expect(gated.currentSession).toBe(true);
    expect(gated.stale).toBe(false);
    expect(gated.labelText).not.toBe("Today");
    expect(gated.labelText).toBe("Last session: 29 Dec 2026");
  });

  it("a null snapshot keeps the null label (honest empty state unchanged)", () => {
    const gated = gateSnapshotToSession(null, AFTER_IST_MIDNIGHT);
    expect(gated.snapshot).toBeNull();
    expect(gated.currentSession).toBe(false);
    expect(gated.stale).toBe(true);
    expect(gated.labelText).toBeNull();
  });

  it("when no session date can be derived but the gate is current, the old Today fallback is preserved", () => {
    // All rows + pick are unsourced (exempt from the observation check) and
    // carry no observedAt; writtenAt is unparseable, so the snapshot session
    // date is null. Pre-#689 the label was "Today" whenever currentSession was
    // true; the null-date fallback must preserve that exactly.
    const snap = makeSnapshot({
      gainers: [makeRow({ source: null, observedAt: null })],
      pick: makePick({ source: null, observedAt: null }),
      writtenAt: "not-a-date",
    });

    const gated = gateSnapshotToSession(snap, AFTER_IST_MIDNIGHT);

    expect(gated.currentSession).toBe(true);
    expect(gated.labelText).toBe("Today");
  });

  it("when no session date can be derived and the snapshot is stale, the expected-session fallback date is used", () => {
    // A sourced row with a missing observedAt fails closed (currentSession
    // false); writtenAt is unparseable too, so the session date is null. The
    // pre-existing fallback labels the EXPECTED session (30 Dec at the
    // 31-Dec-00:30-IST clock), unchanged by #689.
    const snap = makeSnapshot({
      gainers: [makeRow({ source: "nse-movers", observedAt: null })],
      pick: null,
      writtenAt: "not-a-date",
    });

    const gated = gateSnapshotToSession(snap, AFTER_IST_MIDNIGHT);

    expect(gated.currentSession).toBe(false);
    expect(gated.stale).toBe(true);
    expect(gated.labelText).toBe("Last session: 30 Dec 2026");
  });
});

describe("issue #689 — sessionLabelText pure helper", () => {
  it("current + snapshot date equals the IST calendar date → Today", () => {
    expect(
      sessionLabelText({
        currentSession: true,
        snapshotSessionIso: "2026-12-30",
        nowMs: SAME_DAY_POST_CLOSE, // 30 Dec 16:30 IST
      }),
    ).toBe("Today");
  });

  it("current + snapshot date one day behind the IST calendar date → Last session form", () => {
    // 31 Dec 00:30 IST read of the 30 Dec session (the issue's exact case).
    expect(
      sessionLabelText({
        currentSession: true,
        snapshotSessionIso: "2026-12-30",
        nowMs: AFTER_IST_MIDNIGHT,
      }),
    ).toBe("Last session: 30 Dec 2026");
  });

  it("current + pre-open calendar morning with the prior session → Last session form", () => {
    expect(
      sessionLabelText({
        currentSession: true,
        snapshotSessionIso: "2026-12-29",
        nowMs: SAME_DAY_PRE_OPEN,
      }),
    ).toBe("Last session: 29 Dec 2026");
  });

  it("non-current never says Today even when the snapshot date is today's calendar date", () => {
    expect(
      sessionLabelText({
        currentSession: false,
        snapshotSessionIso: "2026-12-30",
        nowMs: SAME_DAY_POST_CLOSE,
      }),
    ).toBe("Last session: 30 Dec 2026");
  });

  it("null snapshot date + current preserves the old Today fallback", () => {
    expect(
      sessionLabelText({ currentSession: true, snapshotSessionIso: null, nowMs: AFTER_IST_MIDNIGHT }),
    ).toBe("Today");
  });

  it("null snapshot date + stale falls back to marketState's expected session date", () => {
    // At 31 Dec 00:30 IST the expected (latest completed) session is 30 Dec.
    expect(
      sessionLabelText({ currentSession: false, snapshotSessionIso: null, nowMs: AFTER_IST_MIDNIGHT }),
    ).toBe("Last session: 30 Dec 2026");
  });
});
