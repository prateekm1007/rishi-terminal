// test/quoteCache.postclose.test.ts — the closed-market freshness rule in
// the post-close capture window (issue #619 item 4).
//
// THE DEFECT: `closedMarketRowFresh` treated ANY same-session observation
// as "the close" — so a 15:15 row (the last in-session tick) served as
// the close all evening and the closing tick had no reason to re-observe
// it. During the capture window (15:30–16:00 IST on the session day) a
// pre-close observation is not the close: the row must be re-observed
// once. Outside the window the rule is unchanged.
import { describe, expect, it } from "vitest";
import { closedMarketRowFresh, CLOSED_MARKET_FRESH_MS } from "@/lib/quoteCache";

/** IST wall-clock -> epoch ms. */
function ist(iso: string): number {
  return Date.parse(`${iso}+05:30`);
}

const SESSION = "2026-12-29";

function row(observedIst: string, refreshedIst: string) {
  return {
    observedAt: new Date(ist(observedIst)).toISOString(),
    refreshedAt: new Date(ist(refreshedIst)).toISOString(),
  };
}

describe("closedMarketRowFresh — post-close capture window", () => {
  it("re-observes a pre-close row during the capture window (the defect)", () => {
    // A 15:15 observation at 15:45: NOT the close — the row is stale so the
    // batch takes one refresh claim and writes the closing observation.
    expect(closedMarketRowFresh(row("2026-12-29T15:15:00", "2026-12-29T15:15:00"), SESSION, ist("2026-12-29T15:45:00"))).toBe(false);
  });

  it("does not fall through to the fresh-window clause for a pre-close row", () => {
    // refreshedAt 1 minute ago — the fresh-window clause alone would serve
    // it; the capture window must still force the re-observation.
    expect(closedMarketRowFresh(row("2026-12-29T15:15:00", "2026-12-29T15:44:00"), SESSION, ist("2026-12-29T15:45:00"))).toBe(false);
  });

  it("serves an observation taken at the close (15:30) during the window", () => {
    expect(closedMarketRowFresh(row("2026-12-29T15:30:00", "2026-12-29T15:30:00"), SESSION, ist("2026-12-29T15:45:00"))).toBe(true);
  });

  it("serves an observation taken after the close (15:35) during the window", () => {
    expect(closedMarketRowFresh(row("2026-12-29T15:35:00", "2026-12-29T15:35:00"), SESSION, ist("2026-12-29T15:45:00"))).toBe(true);
  });

  it("is unchanged outside the window: a same-session row serves all evening", () => {
    // 17:00 IST — the window is closed, the session-match clause holds for
    // the 15:15 row exactly as before (no re-observation churn at night).
    expect(closedMarketRowFresh(row("2026-12-29T15:15:00", "2026-12-29T15:15:00"), SESSION, ist("2026-12-29T17:00:00"))).toBe(true);
  });

  it("is unchanged before the window: the in-session TTL rule is not this function's concern", () => {
    // 15:29 IST — marketState is open; this pure rule is only consulted on
    // the closed path, but its session-match answer must not flip early.
    expect(closedMarketRowFresh(row("2026-12-29T15:15:00", "2026-12-29T15:15:00"), SESSION, ist("2026-12-29T15:29:00"))).toBe(true);
  });

  it("keeps the fresh-window clause for other calendars outside the window", () => {
    // A row observed yesterday, refreshed 5 minutes ago, read at noon: the
    // fresh-window clause serves it (24h assets) — unchanged behavior.
    const freshRow = row("2026-12-28T15:15:00", "2026-12-29T11:55:00");
    expect(closedMarketRowFresh(freshRow, SESSION, ist("2026-12-29T12:00:00"))).toBe(true);
    // ...and the window constant is the documented 30 minutes.
    expect(CLOSED_MARKET_FRESH_MS).toBe(30 * 60 * 1000);
  });
});
