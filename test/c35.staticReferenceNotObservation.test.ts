/**
 * C35 — a STATIC reference-table value is NOT a market observation, and it
 * must not be able to reach a surface on the observation channel.
 *
 * THE LIVE DEFECT (auditor finding, 2026-12-25: "the UI contract is not
 * corrected … a positive static fallback can therefore be displayed and
 * labelled LIVE, despite the API reporting status: STATIC and observedAt:
 * null"):
 *
 *   POST /api/prices/batch for COTTON serves
 *     { price: 68.0, change: null, status: "STATIC",
 *       source: "static-commodities", observedAt: null, lastUpdated: null }
 *   (lib/livePrice.ts:1023-1029 — a reference table entry, honestly labelled
 *   STATIC on the wire).
 *
 *   hooks/useLivePrices.normalizeBatchEntry kept that 68.0 on
 *   `PriceData.price` — the same field every genuine observation uses. So
 *   every consumer whose only test is "is there a positive price?" treated a
 *   reference value as a quote:
 *
 *     app/commodities/page.tsx:59   observedCount = price > 0  → the STATIC
 *                                   value was counted as an observation in
 *                                   the page header.
 *     app/commodities/page.tsx:248  isLive = price > 0         → the card
 *                                   rendered "$68.00 ⚡ LIVE".
 *     components/commodities/CommodityDetailClient.tsx:58
 *                                   hasLivePrice = price > 0   → the detail
 *                                   header rendered the reference as the
 *                                   price and switched on the 52W position,
 *                                   "From 52W Low/High", 52W average and the
 *                                   production-cost margin.
 *     app/bonds/page.tsx:48, components/bonds/BondDetailClient.tsx:22 and
 *     components/crypto/CryptoDetailClient.tsx:59 share the same predicate.
 *
 * THE CONTRACT PINNED HERE (one owner: hooks/useLivePrices.ts, the single
 * transport normalizer every batch consumer reads):
 *   - `price` is the OBSERVATION channel. LIVE / CACHED / DERIVED observations
 *     keep their price there.
 *   - a STATIC reference value travels on `referencePrice` (verbatim, never
 *     scaled) and keeps `status: "STATIC"`, `source`, and a null observation
 *     time. Nothing that reads `price` can see it, so every `price > 0`
 *     predicate above fails closed on its own.
 *   - presentation keeps the STATIC / UNAVAILABLE distinction (C35: distinct
 *     states) through lib/pricePresentation, which reads `referencePrice`.
 *
 * This test does NOT change the reference NUMBER. The static cotton figure
 * (68.0 today, 0.68 under PR #497's numeric correction) is whatever the
 * reference table says; this contract only forbids calling it a quote.
 */
import { describe, expect, it } from "vitest";
import { normalizeBatchEntry, type PriceData } from "@/hooks/useLivePrices";
import {
  aggregateMarketLabel,
  aggregatePresentationState,
  presentationState,
  statusLabel,
} from "@/lib/pricePresentation";

/** The exact wire entry lib/livePrice.ts serves for COTTON (COMMODITY_STATIC_USD). */
const COTTON_STATIC_WIRE = {
  price: 68.0,
  change: null,
  status: "STATIC",
  source: "static-commodities",
  observedAt: null,
  lastUpdated: null,
} as const;

/** The exact wire entry for a US treasury static-yield fallback (bond path). */
const US10Y_STATIC_WIRE = {
  price: 7.2,
  change: null,
  status: "STATIC",
  source: "static-yields-us",
  observedAt: null,
  lastUpdated: null,
} as const;

// ── The consumer predicates, verbatim (file:line above) ─────────────────────
// Each is reproduced rather than imported because these pages are client
// components; the point of the contract is that the PREDICATE DOES NOT CHANGE
// and the entry it receives now fails closed.
const cardIsLive = (e: PriceData | null | undefined): boolean =>
  typeof e?.price === "number" && e.price > 0; // app/commodities/page.tsx:248
const detailHasLivePrice = (e: PriceData | null | undefined): boolean =>
  typeof e?.price === "number" && e.price > 0; // CommodityDetailClient.tsx:58
const observedCount = (prices: Record<string, PriceData>): number =>
  Object.values(prices).filter((p) => typeof p.price === "number" && p.price > 0).length; // app/commodities/page.tsx:59

describe("C35 — a STATIC reference value never rides the observation channel", () => {
  it("MUST FAIL PRE-FIX: the cotton STATIC wire entry keeps its value on referencePrice, not on price", () => {
    const entry = normalizeBatchEntry(COTTON_STATIC_WIRE);
    expect(entry).not.toBeNull();
    // The defect: main hands 68.0 to `price` (the observation channel).
    expect(entry!.price).toBeNull();
    // The reference value survives verbatim for surfaces that opt in.
    expect(entry!.referencePrice).toBe(68.0);
    // Provenance stays exact — the static state is not laundered into LIVE.
    expect(entry!.status).toBe("STATIC");
    expect(entry!.source).toBe("static-commodities");
    // A reference table has no session: no observation time is manufactured.
    expect(entry!.lastUpdated).toBeNull();
  });

  it("MUST FAIL PRE-FIX: the bond static-yield fallback is not an observation either", () => {
    const entry = normalizeBatchEntry(US10Y_STATIC_WIRE);
    expect(entry!.price).toBeNull();
    expect(entry!.referencePrice).toBe(7.2);
    expect(entry!.status).toBe("STATIC");
  });

  it("MUST FAIL PRE-FIX: the commodity card's own liveness predicate fails closed on COTTON", () => {
    const entry = normalizeBatchEntry(COTTON_STATIC_WIRE);
    expect(cardIsLive(entry)).toBe(false);
    expect(detailHasLivePrice(entry)).toBe(false);
    // …and the header's observation count does not count the reference.
    expect(observedCount({ COTTON: entry as PriceData })).toBe(0);
  });

  it("MUST FAIL PRE-FIX: the detail page's derived fields stay suppressed (52W, margin, from-52W)", () => {
    const entry = normalizeBatchEntry(COTTON_STATIC_WIRE) as PriceData;
    const hasLivePrice = detailHasLivePrice(entry);
    const displayPrice = hasLivePrice ? (entry.price as number) : null;
    // The three outputs the auditor flagged as seed-derived when the upstream
    // is absent. With no observation there is no display price at all, so
    // each dependent figure is unavailable rather than computed from a
    // reference/seed number.
    expect(displayPrice).toBeNull();
    const pos52w = displayPrice !== null ? (displayPrice - 72) / (95 - 72) * 100 : null;
    const costMargin = displayPrice !== null ? (displayPrice - 65) / 65 * 100 : null;
    expect(pos52w).toBeNull();
    expect(costMargin).toBeNull();
  });

  it("positive control: a genuine LIVE cotton observation still lights every predicate", () => {
    const entry = normalizeBatchEntry({
      price: 0.68,
      change: null,
      changePercent24h: null,
      status: "LIVE",
      source: "yahoo-commodity",
      observedAt: "2026-12-25T06:30:00.000Z",
      lastUpdated: "2026-12-25T06:30:00.000Z",
    });
    expect(entry).not.toBeNull();
    expect(entry!.price).toBe(0.68);
    // No reference value is invented for an observation.
    expect(entry!.referencePrice).toBeUndefined();
    expect(cardIsLive(entry)).toBe(true);
    expect(detailHasLivePrice(entry)).toBe(true);
    expect(observedCount({ COTTON: entry as PriceData })).toBe(1);
    expect(entry!.lastUpdated).toBe("2026-12-25T06:30:00.000Z");
  });

  it("positive control: a CACHED replay stays an observation with its ORIGINAL timestamp", () => {
    const entry = normalizeBatchEntry({
      price: 68.4,
      status: "CACHED",
      source: "yahoo-bulk",
      observedAt: "2026-12-24T10:00:00.000Z",
      lastUpdated: "2026-12-24T10:00:00.000Z",
    });
    expect(entry!.price).toBe(68.4);
    expect(entry!.referencePrice).toBeUndefined();
    expect(cardIsLive(entry)).toBe(true);
    // The replay never re-stamps itself as fresh (C35: fetch ≠ observation).
    expect(entry!.lastUpdated).toBe("2026-12-24T10:00:00.000Z");
  });

  it("UNAVAILABLE still yields no entry at all (unchanged null contract)", () => {
    expect(normalizeBatchEntry({ status: "UNAVAILABLE" })).toBeNull();
    expect(normalizeBatchEntry(undefined)).toBeNull();
  });

  it("an unrecognised status keeps its price on the observation channel (no silent relabelling)", () => {
    // Fail-closed presentation is lib/pricePresentation's job; the transport
    // normalizer never invents a state, and never moves a value it cannot
    // classify onto referencePrice either.
    const entry = normalizeBatchEntry({ price: 100, status: "PROBABLY_FINE" });
    expect(entry!.price).toBe(100);
    expect(entry!.referencePrice).toBeUndefined();
    expect(entry!.status).toBe("PROBABLY_FINE");
    expect(presentationState(entry)).toBe("unavailable");
  });
});

describe("C35 — presentation keeps STATIC distinct from UNAVAILABLE and from LIVE", () => {
  it("a STATIC entry carrying only a referencePrice presents as static, never live", () => {
    const entry = normalizeBatchEntry(COTTON_STATIC_WIRE) as PriceData;
    expect(presentationState(entry)).toBe("static");
    const label = statusLabel(presentationState(entry), entry.source);
    expect(label.startsWith("STATIC")).toBe(true);
    expect(label).toBe("STATIC · STATIC-COMMODITIES");
  });

  it("one STATIC reference tile among LIVE entries keeps the page badge STATIC (regression guard — holds before and after the channel split)", () => {
    const staticEntry = normalizeBatchEntry(COTTON_STATIC_WIRE) as PriceData;
    const liveEntry = normalizeBatchEntry({
      price: 2650,
      status: "LIVE",
      source: "nse",
      lastUpdated: "2026-12-25T06:40:00.000Z",
    }) as PriceData;
    expect(aggregatePresentationState([liveEntry, staticEntry])).toBe("static");
    expect(aggregateMarketLabel([liveEntry, staticEntry])).toBe("STATIC MARKET DATA");
    // Positive control: live-only still reads LIVE (the gate is not a blanket mute).
    expect(aggregateMarketLabel([liveEntry])).toBe("LIVE MARKET DATA");
  });

  it("a STATIC entry with neither price nor referencePrice stays unavailable", () => {
    expect(
      presentationState({ status: "STATIC", price: null, source: "static-commodities" }),
    ).toBe("unavailable");
  });
});
