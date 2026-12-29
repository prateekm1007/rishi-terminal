/**
 * #619 P0-4 — the close-observation rule.
 *
 * The 28 Dec sightings: stock pages held 14:49 quotes as "the close" at
 * 18:00, and SENSEX served 82,479.22 (a pre-close observation) against an
 * official close of 82,519.08. Root cause chain: (1) the session-match
 * clause accepted ANY same-session-date observation as the close — a 14:49
 * intraday quote qualified; (2) the fresh-window clause kept serving rows
 * refreshed in the session's last 30 minutes, so the closing sweep would
 * have skipped exactly the rows it exists to re-observe.
 *
 * The contract pinned here: an observation is the CLOSE only when it was
 * made at/after 15:25 IST (the closing-auction band) on the session date;
 * and during the closing sweep (closing=true) the fresh-window clause is
 * suspended — every pre-close row takes one refresh claim and re-observes.
 *
 * IST = UTC+5:30: 15:00 IST = 09:30Z, 15:26 IST = 09:56Z, 15:31 IST =
 * 10:01Z on the same day.
 */
import { describe, expect, it } from "vitest";
import { closedMarketRowFresh } from "@/lib/quoteCache";

const SESSION = "2026-12-29";
// 16:05 IST — after the closing window, plain closed market.
const NOW_1605_IST = Date.UTC(2026, 11, 29, 10, 35);
// 15:35 IST — inside the closing sweep window.
const NOW_1535_IST = Date.UTC(2026, 11, 29, 10, 5);

function row(observedAtIst: string | null, refreshedMinutesAgo: number, nowMs: number) {
  return {
    observedAt: observedAtIst,
    refreshedAt: new Date(nowMs - refreshedMinutesAgo * 60_000).toISOString(),
  };
}

describe("closedMarketRowFresh — a close is a close (#619 P0-4)", () => {
  it("a same-session-date INTRADAY observation (15:00 IST) is NOT the close", () => {
    const r = row("2026-12-29T09:30:00.000Z", 120, NOW_1605_IST); // refreshed 2h ago — fresh-window also expired
    expect(closedMarketRowFresh(r, SESSION, NOW_1605_IST)).toBe(false);
  });

  it("a same-session-date observation at 15:31 IST IS the close", () => {
    const r = row("2026-12-29T10:01:00.000Z", 120, NOW_1605_IST);
    expect(closedMarketRowFresh(r, SESSION, NOW_1605_IST)).toBe(true);
  });

  it("the tolerance band: 15:26 IST counts as the close (auction stamps land ~15:29)", () => {
    const r = row("2026-12-29T09:56:00.000Z", 120, NOW_1605_IST);
    expect(closedMarketRowFresh(r, SESSION, NOW_1605_IST)).toBe(true);
  });

  it("an observation from a PRIOR session date is not this session's close", () => {
    const r = row("2026-12-28T10:01:00.000Z", 120, NOW_1605_IST);
    expect(closedMarketRowFresh(r, SESSION, NOW_1605_IST)).toBe(false);
  });

  it("outside the sweep, the 30-minute fresh window still serves recent refreshes (24/7 assets)", () => {
    const r = row("2026-12-29T09:30:00.000Z", 10, NOW_1605_IST); // refreshed 10 min ago
    expect(closedMarketRowFresh(r, SESSION, NOW_1605_IST)).toBe(true);
  });

  it("DURING the closing sweep the fresh window is SUSPENDED — a 15:00 observation refreshed 10 min ago must re-observe", () => {
    const r = row("2026-12-29T09:30:00.000Z", 10, NOW_1535_IST);
    expect(closedMarketRowFresh(r, SESSION, NOW_1535_IST, true)).toBe(false);
  });

  it("DURING the closing sweep a close-stamped observation still serves (already captured)", () => {
    const r = row("2026-12-29T10:01:00.000Z", 10, NOW_1535_IST);
    expect(closedMarketRowFresh(r, SESSION, NOW_1535_IST, true)).toBe(true);
  });
});
