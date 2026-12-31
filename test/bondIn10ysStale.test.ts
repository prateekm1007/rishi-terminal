/**
 * IN10YS STALE — founder TRACK B (locked 6-tab mockup order, 2027-01-01):
 * "Stop badging a 5-month-old observation (1 Aug 2026 via
 * yahoo-etf-proxy) as CACHED — reclassify strictly to STALE across both
 * table and detail page. Eliminate the brief '— REFERENCE' flash on
 * initial table render."
 *
 * Live evidence (register item 4): /bonds/IN10YS rendered a 1 Aug 2026
 * observation (≈5 months old) beside a CACHED badge on BOTH the bonds
 * table and the detail hero — "CACHED" claims a replay inside the cache
 * window; no honest cache window is five months.
 *
 * The fix rides the ONE presentation owner (rule 14):
 * lib/pricePresentation.presentationState gains an age-aware downgrade —
 * a CACHED/DELAYED observation whose ORIGINAL observation time is older
 * than CACHED_STALE_AFTER_MS (one trading week) renders `stale`. The
 * value stays (it is a real observation); the LABEL carries the honesty.
 * IN10YS (153 days) → STALE; a 29-Dec US yield (3 days) → CACHED. No
 * observation time on the entry → unchanged (fail-closed: age unproved).
 *
 * Fail-first (C5): every pin in the first two describes is RED on main
 * 0a695a17 — the `stale` state does not exist there; the table chip
 * renders cached-or-reference only; the AVG tile's weakest has no stale.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  presentationState,
  statusLabel,
  observedPrice,
  aggregatePresentationState,
  CACHED_STALE_AFTER_MS,
} from "@/lib/pricePresentation";
import { chipStateForPresentation } from "@/components/shared/ProvenanceChip";
import { averageObservedYieldsByCurrency } from "@/lib/bonds/yieldAggregate";
import { bondQuotePresentation } from "@/lib/bonds/quotePresentation";

const read = (p: string) => readFileSync(p, "utf8");

const DAY = 24 * 60 * 60 * 1000;
const now = Date.parse("2027-01-01T03:05:00Z");

describe("presentationState — the age-aware STALE downgrade (the ONE owner)", () => {
  it("a cached observation 5 months old renders stale — the IN10YS case", () => {
    const st = presentationState(
      { price: 6.84, status: "CACHED", source: "yahoo-etf-proxy", observedAt: "2026-08-01T00:00:00Z" },
      now,
    );
    expect(st).toBe("stale");
  });

  it("a cached observation 3 days old stays cached — the 29-Dec US yield case", () => {
    const st = presentationState(
      { price: 4.83, status: "CACHED", source: "fred", observedAt: "2026-12-29T00:00:00Z" },
      now,
    );
    expect(st).toBe("cached");
  });

  it("the client hook's lastUpdated is read as the observation time (same concept)", () => {
    const st = presentationState(
      { price: 6.84, status: "CACHED", lastUpdated: "2026-08-01T00:00:00Z" },
      now,
    );
    expect(st).toBe("stale");
  });

  it("no observation time → the transport's own status stands (fail-closed on age)", () => {
    expect(presentationState({ price: 6.84, status: "CACHED" }, now)).toBe("cached");
    // a delayed transport older than the window is stale too — the delay
    // disclosure never outlived the data itself
    expect(
      presentationState({ price: 5.1, status: "DELAYED", source: "yahoo", lastUpdated: "2026-07-15T00:00:00Z" }, now),
    ).toBe("stale");
    // LIVE is untouched — a session quote is fresh by construction
    expect(presentationState({ price: 101.5, status: "LIVE" }, now)).toBe("live");
  });

  it("the boundary is one trading week — named, exported, and honored on both sides", () => {
    expect(CACHED_STALE_AFTER_MS).toBe(7 * DAY);
    expect(presentationState({ price: 6.84, status: "CACHED", observedAt: new Date(now - 7 * DAY + DAY).toISOString() }, now)).toBe("cached");
    expect(presentationState({ price: 6.84, status: "CACHED", observedAt: new Date(now - 8 * DAY).toISOString() }, now)).toBe("stale");
  });

  it("the label and the chip both say STALE; the value survives (an observation with its age disclosed)", () => {
    const entry = { price: 6.84, status: "CACHED", source: "yahoo-etf-proxy", observedAt: "2026-08-01T00:00:00Z" };
    expect(statusLabel(presentationState(entry, now), "yahoo-etf-proxy")).toContain("STALE");
    expect(chipStateForPresentation(presentationState(entry, now))).toBe("stale");
    expect(observedPrice(entry, now)).toBe(6.84);
  });

  it("the aggregate ranks stale below cached — a page of mixed ages never claims CACHED", () => {
    const mixed = aggregatePresentationState(
      [
        { price: 4.83, status: "CACHED", observedAt: "2026-12-29T00:00:00Z" },
        { price: 6.84, status: "CACHED", observedAt: "2026-08-01T00:00:00Z" },
      ],
      now,
    );
    expect(mixed).toBe("stale");
  });
});

describe("bonds table — the row chip and the REFERENCE flash (source pins)", () => {
  const page = read("app/bonds/page.tsx");

  it("the row carries a stale chip state with its own disclosure title", () => {
    expect(page).toContain("ytmIsStale");
    expect(page).toMatch(/ytmIsStale \? 'stale'/);
    expect(page).toContain("older than the one-week cache window");
  });

  it("the initial render shows LOADING, never a REFERENCE claim (the flash)", () => {
    // while the batch + macro fetches are in flight, the chip is loading
    expect(page).toMatch(/loading && !macro/);
    expect(page).toContain("chipStateForPresentation('loading')");
    expect(page).toContain("Fetching observations — no claim yet");
  });

  it("the AVG-yield tile names stale when any member row is stale (no same-metric badge mix)", () => {
    const agg = averageObservedYieldsByCurrency([
      { country: "India", ytm: 6.84, ytmIsLive: false, ytmIsCached: true, ytmIsStale: true },
      { country: "India", ytm: 6.4, ytmIsLive: true, ytmIsCached: false, ytmIsStale: false },
    ]);
    expect(agg.groups[0]!.weakest).toBe("stale");
  });
});

describe("ProvenanceChip — the stale variant exists and is visually distinct", () => {
  const chip = read("components/shared/ProvenanceChip.tsx");

  it("stale and loading are chip states with their own styles", () => {
    expect(chip).toMatch(/stale: \{/);
    expect(chip).toMatch(/loading: \{/);
    expect(chip).toMatch(/case 'stale': return 'stale'/);
    expect(chip).toMatch(/case 'loading': return 'loading'/);
  });
});

describe("bond detail — the hero badge rides the same owner (source pin)", () => {
  const client = read("components/bonds/BondDetailClient.tsx");

  it("the detail's chip maps through presentationState (stale arrives with the owner change)", () => {
    expect(client).toContain("presentationState(livePriceData)");
    expect(client).toContain("chipStateForPresentation(priceSt)");
  });
});

describe("bond quote presentation — the stale case never falls to UNAVAILABLE", () => {

  it("a stale state renders the observed yield with STALE words, never UNAVAILABLE over a value", () => {
    const p = bondQuotePresentation("stale", 6.84);
    expect(p.headline).toBe("STALE OBSERVED YIELD");
    expect(p.ytmState).toBe("STALE");
    expect(p.yieldText).toBe("6.84%");
  });

  it("source pin: the case exists in the ONE quote-wording owner", () => {
    expect(read("lib/bonds/quotePresentation.ts")).toContain("case 'stale':");
  });
});
