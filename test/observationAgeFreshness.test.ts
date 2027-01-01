// test/observationAgeFreshness.test.ts — the freshness-semantics split
// (owner order 2026-12-29): a recent FETCH of an old observation must not
// produce a user-facing LIVE claim; and the health coverage metric must
// report the fetch window and the session-close coverage as SEPARATE
// numbers (the 2026-12-29T11:57Z incident: fresh 0/898 post-close while
// every row was the captured session close).
import { describe, expect, it } from "vitest";
import {
  presentationState,
  aggregatePresentationState,
  aggregateMarketLabel,
  STALE_AFTER_MS,
} from "@/lib/pricePresentation";

const NOW = Date.parse("2026-12-29T12:00:00Z");
const MIN = 60 * 1000;

function liveEntry(observedIso: string | null) {
  return {
    price: 100,
    change: 1.2,
    source: "yahoo",
    status: "LIVE",
    observedAt: observedIso,
  };
}

describe("presentationState — observation age vs fetch age", () => {
  it("a FRESH observation claims live (the fetch answered with today's tick)", () => {
    expect(presentationState(liveEntry(new Date(NOW - 2 * MIN).toISOString()), NOW)).toBe("live");
  });

  it("a recent FETCH of an OLD observation is CACHED, never live (the directive)", () => {
    // the upstream just answered (the fetch succeeded) but its own
    // observation is 40 minutes old — the user-facing claim is LAST
    // OBSERVED, not LIVE
    const old = new Date(NOW - 40 * MIN).toISOString();
    expect(presentationState(liveEntry(old), NOW)).toBe("cached");
    // and the boundary: past the 15-minute stale window
    const justStale = new Date(NOW - STALE_AFTER_MS - 1).toISOString();
    expect(presentationState(liveEntry(justStale), NOW)).toBe("cached");
    const justFresh = new Date(NOW - STALE_AFTER_MS + 1 * MIN).toISOString();
    expect(presentationState(liveEntry(justFresh), NOW)).toBe("live");
  });

  it("an UNDISCLOSED observation time keeps the upstream's own claim (Rule 16)", () => {
    expect(presentationState(liveEntry(null), NOW)).toBe("live");
  });

  it("the label vocabulary matches: the downgraded entry reads LAST OBSERVED MARKET DATA", () => {
    const old = new Date(NOW - 40 * MIN).toISOString();
    const entries = [liveEntry(old)];
    expect(aggregateMarketLabel(entries, NOW)).toBe("LAST OBSERVED MARKET DATA");
    expect(aggregateMarketLabel([liveEntry(new Date(NOW - 1 * MIN).toISOString())], NOW)).toBe(
      "DELAYED MARKET DATA",
    );
  });

  it("the AGGREGATE never claims fresher than the stalest reading", () => {
    const fresh = liveEntry(new Date(NOW - 1 * MIN).toISOString());
    const stale = liveEntry(new Date(NOW - 40 * MIN).toISOString());
    expect(aggregatePresentationState([fresh, stale], NOW)).toBe("cached");
    expect(aggregatePresentationState([fresh, fresh], NOW)).toBe("live");
  });

  it("non-LIVE statuses are unchanged (the rule touches only the live claim)", () => {
    for (const status of ["CACHED", "DELAYED", "STATIC", "DERIVED", "RESEARCH"]) {
      const entry = { ...liveEntry(new Date(NOW - 40 * MIN).toISOString()), status };
      expect(presentationState(entry, NOW), status).toBe(status.toLowerCase());
    }
  });
});
