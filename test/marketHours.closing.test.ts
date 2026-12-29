/**
 * #619 P0-4 — the post-close persist window.
 *
 * The 28 Dec sighting: at 18:00 IST stock pages still showed 14:49 quotes
 * because the LAST warm tick before the close was ~15:15 and everything
 * after 15:30 no-ops ("market closed") — the official close was never
 * observed. EventBridge warm-c fires 15:30:00 IST exactly, and
 * `withinSession` is `minutes < NSE_CLOSE_MIN`, so the close tick itself
 * lands CLOSED and no-ops forever.
 *
 * The contract pinned here: a TRADING DAY carries a closing-persist
 * window [15:30, 15:30 + NSE_CLOSE_PERSIST_MIN) during which
 * marketState().closing is true (the warm route runs the closing sweep
 * and the cache re-observes at the close). Weekends and holidays never
 * close-persist (there is no session to close).
 *
 * Times are explicit UTC epochs (IST = UTC+5:30): 15:35 IST Mon 29 Dec
 * 2026 = 10:05Z; 15:29 IST = 09:59Z; 15:50 IST = 10:20Z.
 */
import { describe, expect, it } from "vitest";
import { marketState, NSE_CLOSE_PERSIST_MIN } from "@/lib/marketHours";

const TUE_2026_12_29 = Date.UTC(2026, 11, 29); // a plain trading Tuesday

describe("marketState — the closing-persist window (#619 P0-4)", () => {
  it("15:35 IST on a trading day is CLOSED but CLOSING (the sweep window)", () => {
    const ms = marketState(TUE_2026_12_29 + 10 * 3600_000 + 5 * 60_000);
    expect(ms.open).toBe(false);
    expect(ms.closing).toBe(true);
    expect(ms.freshness).toBe("close");
    expect(ms.sessionDate).toBe("2026-12-29");
  });

  it("15:29 IST is still the live session (open, not closing)", () => {
    const ms = marketState(TUE_2026_12_29 + 9 * 3600_000 + 59 * 60_000);
    expect(ms.open).toBe(true);
    expect(ms.closing).toBe(false);
  });

  it(`the window ends at +${NSE_CLOSE_PERSIST_MIN} min: 15:50 IST is closed, not closing`, () => {
    const ms = marketState(TUE_2026_12_29 + 10 * 3600_000 + 20 * 60_000);
    expect(ms.open).toBe(false);
    expect(ms.closing).toBe(false);
    expect(ms.freshness).toBe("close");
  });

  it("Sunday 15:35 IST never closes (no session to close)", () => {
    const SUN_2026_12_27 = Date.UTC(2026, 11, 27);
    const ms = marketState(SUN_2026_12_27 + 10 * 3600_000 + 5 * 60_000);
    expect(ms.open).toBe(false);
    expect(ms.closing).toBe(false);
  });

  it("a holiday 15:35 IST never closes (26 Jan 2026, Monday, adopted NSE holiday)", () => {
    const MON_2026_01_26 = Date.UTC(2026, 0, 26);
    const ms = marketState(MON_2026_01_26 + 10 * 3600_000 + 5 * 60_000);
    expect(ms.open).toBe(false);
    expect(ms.closing).toBe(false);
  });

  it("pre-open 09:00 IST is closed and not closing (the open tick has not fired)", () => {
    const ms = marketState(TUE_2026_12_29 + 3 * 3600_000 + 30 * 60_000);
    expect(ms.open).toBe(false);
    expect(ms.closing).toBe(false);
  });
});
