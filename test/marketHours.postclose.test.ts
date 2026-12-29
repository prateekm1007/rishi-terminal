// test/marketHours.postclose.test.ts — the post-close capture window
// (issue #619 item 4 — "closing prices are not captured").
//
// THE DEFECT: the 15:30:00 IST closing tick fires exactly on the close
// boundary, where marketState is already closed, so the warm route's
// market-hours gate no-op'd it and the last quote snapshot stayed at the
// previous in-session tick — never the session close. The capture window
// keeps the warmer working past the close. These tests pin its boundaries
// on the IST clock (the only clock the gate reads).
import { describe, expect, it } from "vitest";
import {
  isPostCloseCaptureWindow,
  NSE_CLOSE_MIN,
  POST_CLOSE_CAPTURE_MIN,
  marketState,
} from "@/lib/marketHours";

/** IST wall-clock on a given date -> epoch ms (the offset is explicit). */
function ist(iso: string): number {
  return Date.parse(`${iso}+05:30`);
}

describe("isPostCloseCaptureWindow", () => {
  it("is closed one second before the close (the in-session gate still rules)", () => {
    expect(isPostCloseCaptureWindow(ist("2026-12-29T15:29:59"))).toBe(false);
  });

  it("opens exactly at the close (15:30:00 IST — the warm-c tick instant)", () => {
    expect(isPostCloseCaptureWindow(ist("2026-12-29T15:30:00"))).toBe(true);
  });

  it("stays open through the window (15:45 IST)", () => {
    expect(isPostCloseCaptureWindow(ist("2026-12-29T15:45:00"))).toBe(true);
  });

  it("closes at the window end (15:30 + 30 min = 16:00 IST)", () => {
    expect(isPostCloseCaptureWindow(ist("2026-12-29T15:59:59"))).toBe(true);
    expect(isPostCloseCaptureWindow(ist("2026-12-29T16:00:00"))).toBe(false);
  });

  it("never opens on a weekend", () => {
    // 2026-12-27 is a Sunday; 2026-12-26 a Saturday.
    expect(isPostCloseCaptureWindow(ist("2026-12-26T15:45:00"))).toBe(false);
    expect(isPostCloseCaptureWindow(ist("2026-12-27T15:45:00"))).toBe(false);
  });

  it("never opens on a sourced NSE holiday", () => {
    expect(isPostCloseCaptureWindow(ist("2026-12-25T15:45:00"))).toBe(false);
  });

  it("agrees with marketState: the window is strictly post-close", () => {
    // The window must never claim a moment the market is open — the gate
    // composes the two, so an overlap would double-warm in-session.
    for (const iso of ["2026-12-29T15:30:00", "2026-12-29T15:45:00"]) {
      const now = ist(iso);
      expect(marketState(now).open).toBe(false);
      expect(isPostCloseCaptureWindow(now)).toBe(true);
    }
    expect(marketState(ist("2026-12-29T15:29:59")).open).toBe(true);
    expect(isPostCloseCaptureWindow(ist("2026-12-29T15:29:59"))).toBe(false);
  });

  it("keeps the documented window length", () => {
    expect(POST_CLOSE_CAPTURE_MIN).toBe(30);
    expect(NSE_CLOSE_MIN).toBe(15 * 60 + 30);
  });
});
