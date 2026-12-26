/**
 * Auditor deep-audit 2026-12-25 (live production crawl at c73d997):
 *
 * P1 (a) "/stock/RELIANCE — 'Key Metrics LIVE' chip over seed placeholders":
 *   the panel chip was driven by the fundamentals hook's fetch success
 *   (source !== 'static'), claiming LIVE for a panel whose displayed
 *   values are seed-baseline. C35: HTTP success never establishes
 *   liveness; the chip must reflect the provenance of the DISPLAYED set.
 *
 * P1 (b) "page ≠ API; ratios derived from a Nov-23 cached price + seed
 *   fundamentals": the stock page fed the peeked quote-cache price into
 *   resolveStockMetrics as the P/B operand with NO freshness/coherence
 *   check (a 32-day-old CACHED observation divided into seed book
 *   value), while /api/stock served the raw seed record — two truths.
 *   C36: operands of one calculation must belong to compatible
 *   snapshots. The quote operand is admissible only when the
 *   observation is fresh (same window the health probe counts quotes
 *   as fresh); otherwise the declared seed basis applies, and
 *   /api/stock carries the same seed-basis resolution the page uses.
 *
 * Fail-first: on the pre-fix code the chip helper and freshness gate do
 * not exist (import failure), the stale quote derives a 'displayed'
 * P/B, and the API has no `resolved` block.
 */
import { describe, expect, it } from "vitest";

import { resolveStockMetrics } from "@/lib/scoring";
import { isQuoteFresh } from "@/lib/quotePath";
import { panelChipState } from "@/components/stock/MetricsPanel";
import { GET } from "@/app/api/stock/[symbol]/route";
import type { Sourced } from "@/lib/types/sourced";

const src = (value: number | null, source: Sourced<number>["source"]): Sourced<number> => ({
  value,
  source,
  asOf: null,
});

describe("P1(a) MetricsPanel chip reflects displayed-set provenance", () => {
  it("all-seed displayed set → SEED (never LIVE)", () => {
    expect(panelChipState([src(28, "seed"), src(14, "seed"), src(null, "seed")])).toBe("SEED");
  });

  it("all-vendor displayed set WITH disclosed as-of → LIVE (positive control)", () => {
    expect(
      panelChipState([
        { value: 20.2, source: "vendor:screener", asOf: "2026-09-30" },
        { value: 8.9, source: "vendor:screener", asOf: "2026-09-30" },
      ]),
    ).toBe("LIVE");
  });

  it("all-vendor displayed set WITH an observation time → LIVE (positive control)", () => {
    expect(
      panelChipState(
        [src(20.2, "vendor:screener"), src(8.9, "vendor:screener")],
        "2026-12-26T04:10:00.000Z",
      ),
    ).toBe("LIVE");
  });

  it("all-vendor displayed set WITHOUT an observation time → UNSTAMPED (never LIVE)", () => {
    // PR-W5.4 (live /stock/360ONE, 2026-12-26): /api/fundamentals answers
    // {"source":"screener","lastUpdated":null}. Every displayed value is
    // vendor-sourced, but the payload disclosed no observation time — a
    // green LIVE dot over it is a freshness claim the data cannot support.
    expect(
      panelChipState([src(42.9, "vendor:screener"), src(14.4, "vendor:screener")], null),
    ).toBe("UNSTAMPED");
    expect(
      panelChipState([src(42.9, "vendor:screener"), src(14.4, "vendor:screener")]),
    ).toBe("UNSTAMPED");
  });

  it("mixed vendor + seed → MIXED (panel-level LIVE refused)", () => {
    expect(panelChipState([src(20.2, "vendor:screener"), src(14, "seed")])).toBe("MIXED");
  });

  it("derived values are neither live nor seed → MIXED, never LIVE", () => {
    expect(panelChipState([src(1.06, "derived")])).toBe("MIXED");
    expect(panelChipState([src(20.2, "vendor:screener"), src(1.06, "derived")])).toBe("MIXED");
  });

  it("all-null displayed set → no chip", () => {
    expect(panelChipState([src(null, "seed"), src(null, "vendor:screener")])).toBeNull();
  });
});

describe("P1(b) P/B operand coherence — stale quotes cannot derive ratios", () => {
  it("seed-basis P/B for RELIANCE is seed price / seed BVPS", () => {
    const r = resolveStockMetrics("RELIANCE");
    expect(r).not.toBeNull();
    expect(r!.sourced.pb.value).toBeCloseTo(2500 / 1100, 4);
    expect(r!.pbPriceBasis).toBe("seed");
  });

  it("a quote WITHOUT the freshness attestation does not become the operand", () => {
    const r = resolveStockMetrics("RELIANCE", null, 1170.9);
    expect(r!.pbPriceBasis).toBe("seed");
    expect(r!.sourced.pb.value).toBeCloseTo(2500 / 1100, 4);
  });

  it("a freshness-attested quote derives the displayed basis (positive control)", () => {
    const r = resolveStockMetrics("RELIANCE", null, 1170.9, true);
    expect(r!.pbPriceBasis).toBe("displayed");
    expect(r!.sourced.pb.value).toBeCloseTo(1170.9 / 1100, 4);
  });
});

describe("isQuoteFresh — the quote-cache freshness window", () => {
  const NOW = Date.parse("2026-12-25T15:30:00.000Z");

  it("a quote observed 60s ago is fresh", () => {
    expect(isQuoteFresh("2026-12-25T15:29:00.000Z", NOW)).toBe(true);
  });

  it("a 32-day-old cached quote (the Nov-23 production case) is NOT fresh", () => {
    expect(isQuoteFresh("2026-11-23T09:59:06.000Z", NOW)).toBe(false);
  });

  it("missing/unparseable observation time is not fresh (fail-closed)", () => {
    expect(isQuoteFresh(null, NOW)).toBe(false);
    expect(isQuoteFresh(undefined, NOW)).toBe(false);
    expect(isQuoteFresh("not-a-date", NOW)).toBe(false);
  });
});

describe("P1(b) page == API on the seed basis", () => {
  it("/api/stock carries the same resolution the stock page's resolver produces", async () => {
    const res = await GET(
      {} as never,
      { params: Promise.resolve({ symbol: "RELIANCE" }) },
    );
    const body = await res.json();
    const resolved = resolveStockMetrics("RELIANCE");
    expect(resolved).not.toBeNull();
    expect(body.resolved.pe.value).toBe(resolved!.sourced.pe.value);
    expect(body.resolved.pb.value).toBe(resolved!.sourced.pb.value);
    expect(body.resolved.pbPriceBasis).toBe("seed");
    // The raw seed record stays for the chat consumer (additive block).
    expect(body.stock.symbol).toBe("RELIANCE");
    expect(body.seedStatus).toBeTruthy();
  });
});
