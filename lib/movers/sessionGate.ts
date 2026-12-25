// lib/movers/sessionGate.ts — P0 (auditor 2026-12-25): read-time session
// gate for the movers snapshot and the Stock of the Day.
//
// The defect chain this closes: the quotes-warm workflow failed for a
// month (HTTP 402 DEPLOYMENT_DISABLED — Vercel edge refused function
// execution), the last good snapshot stayed frozen at 23 Nov 15:27 IST,
// and the homepage read market_movers with NO age check — rendering a
// month-old list as "Today's Top 5 Winners / Losers / Movers" and
// calling the pick "today's session data".
//
// Gate semantics (C35/C36 — observation vs expectation):
//   - The EXPECTED session is marketState(now).sessionDate — today on a
//     trading day (post-open), the prior trading day on holidays,
//     weekends and pre-open mornings. The existing pure helper owns that
//     arithmetic (one source of truth, Rule 14).
//   - The SNAPSHOT's session is the IST date of its writtenAt (the
//     warmer stamps the moment it wrote; computeMoversFromRows already
//     scoped every row to the same session date, so writtenAt's IST date
//     is the snapshot's session).
//   - Equal → currentSession: "Today" wording is true.
//   - Not equal → STALE: rows may still render (they are real history),
//     but every "Today" claim is replaced by "Last session: <date>".
//     A missing/undeclared write date is stale (fail-closed, Rule 16).
//
// This module is PURE (deterministic, no I/O) so the gate is directly
// testable — the same discipline as marketState.

import { istParts, marketState } from "@/lib/marketHours";
import type { MoversSnapshot } from "./types";

export interface GatedMovers {
  /** The snapshot verbatim (rows stay renderable history when stale);
   *  null when the input was null — the honest empty state is unchanged. */
  snapshot: MoversSnapshot | null;
  /** True only when the snapshot belongs to the expected session. */
  currentSession: boolean;
  /** Convenience: the input was null OR out-of-session. */
  stale: boolean;
  /** "Today" when currentSession; "Last session: <d MMM yyyy>" when not;
   *  null when there is no snapshot to label. */
  labelText: string | null;
  /** Whether the Stock of the Day may carry "today / this session"
   *  wording. False for stale snapshots (the pick row may still render
   *  as labelled history with the session date). */
  pickIsToday: boolean;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;

/** "23 Nov 2026" — the label's date form (en, matching the panel copy). */
function istLabel(isoDate: string): string {
  const y = Number(isoDate.slice(0, 4));
  const m = Number(isoDate.slice(5, 7));
  const d = Number(isoDate.slice(8, 10));
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

/** Pure read-time gate. See the module comment for semantics. */
export function gateSnapshotToSession(
  snap: MoversSnapshot | null,
  nowMs: number = Date.now(),
): GatedMovers {
  if (!snap) {
    return { snapshot: null, currentSession: false, stale: true, labelText: null, pickIsToday: false };
  }
  const expected = marketState(nowMs).sessionDate;
  const writtenMs = Date.parse(snap.writtenAt);
  const snapSession = Number.isFinite(writtenMs) ? istParts(writtenMs).isoDate : null;
  const currentSession = snapSession !== null && snapSession === expected;
  return {
    snapshot: snap,
    currentSession,
    stale: !currentSession,
    labelText: currentSession ? "Today" : `Last session: ${istLabel(snapSession ?? expected)}`,
    pickIsToday: currentSession,
  };
}
