// lib/bars/rollup.ts — P3-BARS-REPLAY: the REAL multi-TF rollup. PURE.
//
// From the 5m base: 10m = 2 bars, 15m = 3, 30m = 6, 1H = 12, 4H = 48,
//   o = first.o · h = max · l = min · c = last.c · v = sum
//   the latest member bar's `event` rides the rolled bar (never invented).
//
// STRICTLY CLOSED (the non-negotiable): a bucket is served only once its
// interval has fully elapsed at `nowMs`. Buckets are keyed by CLOCK (the
// session anchor), never by counting consecutive bars, so a gap in the
// upstream series cannot shift the grid.
//   - `stocks` (NSE equities): the anchor is 09:15 IST of each bar's own
//     trading day (lib/marketHours: Mon–Fri, adopted holidays); base bars
//     outside 09:15–15:30 IST are dropped; the final PARTIAL session bucket
//     (e.g. 15:25–15:30 at 10m) ends at the session close and therefore joins
//     only after 15:30.
//   - 24/7 classes: the anchor is UTC midnight; a bucket that starts before
//     `fromMs` is a partial window edge and is dropped.
// Every timeframe is COMPUTED from the base — never aliased to another.
import {
  holidaysForYear,
  istParts,
  NSE_CLOSE_MIN,
  NSE_OPEN_MIN,
} from "@/lib/marketHours";
import { BASE_BAR_MS, tfMs, type Bar, type BarsAsset, type BarsTimeframe } from "./types";

const IST_OFFSET_MS = 330 * 60_000;
const DAY_MS = 24 * 60 * 60_000;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;

/** The IST clock label of a bar ("09:15"); with the IST date ("29 Dec 09:15")
 *  when the series spans more than one IST day. Computed arithmetically
 *  (lib/marketHours istParts) so server and every browser agree. */
export function barLabel(ts: number, multiDay: boolean): string {
  const p = istParts(ts);
  const hh = String(Math.floor(p.minutesFromMidnight / 60)).padStart(2, "0");
  const mm = String(p.minutesFromMidnight % 60).padStart(2, "0");
  const clock = `${hh}:${mm}`;
  if (!multiDay) return clock;
  return `${String(p.day).padStart(2, "0")} ${MONTHS[p.month - 1]} ${clock}`;
}

export function spansMultipleIstDays(bars: Bar[]): boolean {
  const days = new Set<string>();
  for (const b of bars) days.add(istParts(b.ts).isoDate);
  return days.size > 1;
}

/** The NSE equity session window for the IST date of `ts`, or null on a
 *  weekend or an adopted holiday. */
export function tradingSessionAt(ts: number): { openMs: number; closeMs: number } | null {
  const p = istParts(ts);
  const weekday = p.weekday >= 1 && p.weekday <= 5;
  if (!weekday || holidaysForYear(p.year).has(p.isoDate)) return null;
  const istMidnightMs = Math.floor((ts + IST_OFFSET_MS) / DAY_MS) * DAY_MS - IST_OFFSET_MS;
  return {
    openMs: istMidnightMs + NSE_OPEN_MIN * 60_000,
    closeMs: istMidnightMs + NSE_CLOSE_MIN * 60_000,
  };
}

export interface RollupContext {
  asset: BarsAsset;
  /** The clock the closed rule is judged against (the OBSERVATION time — a
   *  cached fetch is never re-read as fresher than it was). */
  nowMs: number;
  /** Window start (inclusive, on the bucket start). */
  fromMs: number;
  /** Window end (exclusive, on the bucket start). */
  toMs: number;
}

export function rollup(base: Bar[], tf: BarsTimeframe, ctx: RollupContext): Bar[] {
  const span = tfMs(tf);
  // 1. one bar per timestamp (the LAST observation wins), ascending.
  const byTs = new Map<number, Bar>();
  for (const b of base) {
    if (Number.isFinite(b.ts)) byTs.set(b.ts, b);
  }
  const sorted = [...byTs.values()].sort((a, b) => a.ts - b.ts);

  // 2. session membership / window / elapsed interval, grouped by bucket start.
  const groups = new Map<number, Bar[]>();
  for (const b of sorted) {
    if (b.ts + BASE_BAR_MS > ctx.nowMs) continue; // in progress at the observation time
    let start: number;
    let end: number;
    if (ctx.asset === "stocks") {
      const session = tradingSessionAt(b.ts);
      if (!session || b.ts < session.openMs || b.ts + BASE_BAR_MS > session.closeMs) continue;
      start = session.openMs + Math.floor((b.ts - session.openMs) / span) * span;
      end = Math.min(start + span, session.closeMs); // the final partial session bucket
    } else {
      const utcMidnight = Math.floor(b.ts / DAY_MS) * DAY_MS;
      start = utcMidnight + Math.floor((b.ts - utcMidnight) / span) * span;
      end = start + span;
    }
    if (start < ctx.fromMs || start >= ctx.toMs || end > ctx.nowMs) continue; // window edge / not closed
    const group = groups.get(start);
    if (group) group.push(b);
    else groups.set(start, [b]);
  }

  // 3. aggregate each closed bucket.
  const out: Bar[] = [];
  for (const start of [...groups.keys()].sort((a, b) => a - b)) {
    const members = groups.get(start)!;
    const first = members[0]!;
    const last = members[members.length - 1]!;
    let h = first.h;
    let l = first.l;
    let v = 0;
    let event;
    for (const m of members) {
      if (m.h > h) h = m.h;
      if (m.l < l) l = m.l;
      v += m.v;
      if (m.event !== undefined) event = m.event; // the latest member carrying one wins
    }
    out.push({ ts: start, label: "", o: first.o, h, l, c: last.c, v, ...(event ? { event } : {}) });
  }
  // 4. IST clock labels (with the IST date when the series spans days).
  const multiDay = spansMultipleIstDays(out);
  for (const b of out) b.label = barLabel(b.ts, multiDay);
  return out;
}

/** `rollup` — kept as the named export the route reads (the labels are part of the contract). */
export function rollupLabelled(base: Bar[], tf: BarsTimeframe, ctx: RollupContext): Bar[] {
  return rollup(base, tf, ctx);
}
