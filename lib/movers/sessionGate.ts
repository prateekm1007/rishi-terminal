// lib/movers/sessionGate.ts — P0 (auditor 2026-12-25, repaired round 3):
// read-time session gate for the movers snapshot and the Stock of the Day.
//
// The defect chain this closes: the quotes-warm workflow failed for a
// month (HTTP 402 DEPLOYMENT_DISABLED — Vercel edge refused function
// execution), the last good snapshot stayed frozen at 23 Nov 15:27 IST,
// and the homepage read market_movers with NO age check — rendering a
// month-old list as "Today's Top 5 Winners / Losers / Movers" and
// calling the pick "today's session data".
//
// C35 gate semantics (observation vs bookkeeping — auditor round 3):
//   - The EXPECTED session is marketState(now).sessionDate — today on a
//     trading day (post-open), the prior trading day on holidays,
//     weekends and pre-open mornings (the pure helper owns that
//     arithmetic, Rule 14).
//   - The SNAPSHOT's session is the IST date of its UPSTREAM
//     observation times: EVERY displayed row's observedAt AND the pick's
//     observedAt must carry the expected session's IST date. writtenAt
//     (the warmer's write time) is bookkeeping ONLY: the warmer can write
//     a current timestamp while persisting rows whose upstream
//     observations are days old (that exact case — fresh writtenAt,
//     stale observedAt — is the fail-first test). A gate that trusts
//     writtenAt alone proves the write happened, not that the data was
//     observed in this session.
//   - A row/pick with a MISSING observedAt is stale (fail-closed, Rule
//     16): no upstream timestamp can never permit a "Today" claim.
//   - All rows + pick current → currentSession is true. The "Today" WORD is
//     a separate, calendar-relative claim (issue #689): it additionally
//     requires the snapshot session date to equal the current IST calendar
//     date, because after IST midnight the latest completed session is the
//     prior calendar day while marketState still reports it as the expected
//     session. See sessionLabelText.
//   - Otherwise → STALE: rows may still render (they are real history),
//     but every "Today" claim is replaced by "Last session: <date>".
//
// This module is PURE (deterministic, no I/O) so the gate is directly
// testable — the same discipline as marketState.

import { istParts, marketState } from "@/lib/marketHours";
import type { MoversSnapshot, MoverRow } from "./types";

export interface GatedMovers {
  /** The snapshot verbatim (rows stay renderable history when stale);
   *  null when the input was null — the honest empty state is unchanged. */
  snapshot: MoversSnapshot | null;
  /** True only when every displayed row AND the pick carry upstream
   *  observations from the expected session (C35: observedAt, not
   *  writtenAt). */
  currentSession: boolean;
  /** Convenience: the input was null OR out-of-session. */
  stale: boolean;
  /** "Today" only when currentSession AND the snapshot's session date equals
   *  the CURRENT IST calendar date (issue #689 — the latest completed session
   *  can be yesterday's date after IST midnight); otherwise
   *  "Last session: <d MMM yyyy>"; null when there is no snapshot to label. */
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

/** C35: a row's observation belongs to the expected session iff its
 *  upstream observedAt parses and its IST date equals the session. A
 *  missing/unparseable observedAt is NEVER current (fail-closed). */
function rowObservationIsCurrent(
  row: Pick<MoverRow, "observedAt" | "source">,
  expectedSession: string,
): boolean {
  // An unsourced row renders NO numbers ("no source yet", price "—" —
  // the FD-15 honest-empty row): it carries no observation that could
  // masquerade as today's, so it is exempt from the session check.
  if (row.source === null || row.source === undefined || row.source === "") return true;
  if (!row.observedAt) return false;
  const ms = Date.parse(row.observedAt);
  if (!Number.isFinite(ms)) return false;
  return istParts(ms).isoDate === expectedSession;
}

/** The session date the snapshot's observations actually belong to:
 *  the median IST date across rows is unnecessary — we need ONE honest
 *  answer for the label. Use the freshest row observation (the most
 *  recent observedAt's IST date); when no row discloses an observation,
 *  fall back to writtenAt's IST date, and label it what it is. */
function snapshotSessionIsoDate(snap: MoversSnapshot): string | null {
  const stamps: number[] = [];
  for (const row of [...snap.gainers, ...snap.losers, ...snap.movers]) {
    if (row.observedAt) {
      const ms = Date.parse(row.observedAt);
      if (Number.isFinite(ms)) stamps.push(ms);
    }
  }
  if (snap.pick?.observedAt) {
    const ms = Date.parse(snap.pick.observedAt);
    if (Number.isFinite(ms)) stamps.push(ms);
  }
  if (stamps.length > 0) {
    const freshest = Math.max(...stamps);
    return istParts(freshest).isoDate;
  }
  // No usable upstream observation anywhere: writtenAt is the only
  // clock left. It dates the WRITE, not the data — but it is what the
  // "Last session" label can honestly point at (and currentSession is
  // already false in this case, so no "Today" claim rides on it).
  const writtenMs = Date.parse(snap.writtenAt);
  return Number.isFinite(writtenMs) ? istParts(writtenMs).isoDate : null;
}

/** Issue #689 — the human session label (the ONLY place the relative word
 *  "Today" is decided).
 *
 * `currentSession` means the observations match `marketState(now).sessionDate`
 * — the latest completed NSE session — and that boolean's semantics are
 * unchanged. The relative word "Today" is stricter: it is true only when the
 * snapshot's session date equals the user's CURRENT IST CALENDAR DATE. After
 * IST midnight (and on pre-open mornings) the latest completed session is the
 * prior calendar day even though the gate still considers it current; calling
 * that "Today" is the #689 defect, so it gets the explicit
 * "Last session: <d MMM yyyy>" form.
 *
 * A null `snapshotSessionIso` preserves the pre-#689 fallback exactly:
 * "Today" when the gate is current, otherwise the expected session's date.
 */
export function sessionLabelText({
  currentSession,
  snapshotSessionIso,
  nowMs = Date.now(),
}: {
  currentSession: boolean;
  snapshotSessionIso: string | null;
  nowMs?: number;
}): string {
  if (!snapshotSessionIso) {
    if (currentSession) return "Today";
    return `Last session: ${istLabel(marketState(nowMs).sessionDate)}`;
  }
  const todayIso = istParts(nowMs).isoDate;
  if (currentSession && snapshotSessionIso === todayIso) return "Today";
  return `Last session: ${istLabel(snapshotSessionIso)}`;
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
  // C35: every OBSERVATION-BEARING row (a source renders numbers) and
  // the pick must be observed in the expected session. The gate is only
  // as strong as its weakest sourced row: one stale (or timestamp-less)
  // sourced row makes the panel's "Today" claim false, so the whole
  // snapshot is labelled with its real session. Unsourced rows render
  // no numbers and cannot carry a false claim (see the helper).
  const allRows = [...snap.gainers, ...snap.losers, ...snap.movers];
  // No displayed rows → nothing to violate; the pick's own observation
  // then carries the session claim alone. With rows present, EVERY row
  // must be observed in the expected session (weakest-link gate).
  const rowsCurrent = allRows.length === 0
    ? true
    : allRows.every((row) => rowObservationIsCurrent(row, expected));
  const pickCurrent = snap.pick
    ? rowObservationIsCurrent(snap.pick, expected)
    : false;
  const currentSession = rowsCurrent && pickCurrent;
  const snapSession = snapshotSessionIsoDate(snap);
  return {
    snapshot: snap,
    currentSession,
    stale: !currentSession,
    labelText: sessionLabelText({ currentSession, snapshotSessionIso: snapSession, nowMs }),
    pickIsToday: pickCurrent && rowsCurrent,
  };
}
