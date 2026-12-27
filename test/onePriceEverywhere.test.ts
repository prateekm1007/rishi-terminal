/**
 * T6 (coder directions, P0) — ONE PRICE EVERYWHERE.
 *
 * Defect: the homepage movers snapshot and the stock-page quote cache
 * are two independent writers (NSE-movers vs yahoo-bulk), so the same
 * symbol showed two different prices on two pages minutes apart.
 * The direction: ONE observation store (quote_cache), with the movers
 * writer ALSO writing its rows there (write-through), every reader
 * (stock page, peers, ticker, Lab) reading that one source with a
 * peek-cache fallback, and the Nifty 50 ticker row fed by the SAME
 * index snapshot the Today panel shows. Outside market hours the one
 * observation is the last close, labelled with its date and source.
 *
 * This file pins: (1) the pure merge preference (newest observed_at
 * wins; ties keep the designated primary), (2) the write-through
 * mapper (nse-movers + yahoo-bulk rows become cache rows verbatim),
 * (3) the index override (NIFTY 50 ticker row = Today panel snapshot
 * row, byte-identical price/change/as-of), (4) the derivation
 * footnotes cite Yahoo ONLY when the list really came from Yahoo, and
 * (5) source/display wiring (the stock page and ticker read the
 * merged observation; the movers warmer writes through).
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import {
  mergeObservations,
  moversRowsToCacheRows,
  type CacheQuoteRow,
} from "@/lib/quotes/observation";
import { moversDerivationLine, moversListDerivationLine } from "@/lib/movers/presentation";
import { applyIndexSnapshotToTicker } from "@/lib/markets/indexStrip";
import { tickerRowFace } from "@/lib/markets/sourcedRow";
import type { MoverRow } from "@/lib/movers/types";

const row = (over: Partial<CacheQuoteRow> & { symbol: string }): CacheQuoteRow => ({
  price: 100,
  prevClose: null,
  source: "yahoo-bulk",
  observed_at: "2026-12-24T10:00:00.000Z",
  fetched_at: "2026-12-24T10:00:30.000Z",
  ...over,
});

describe("T6 merge — newest observation wins, ties keep the primary", () => {
  it("a newer movers-written row beats an older yahoo row (homepage == stock page)", () => {
    const merged = mergeObservations(
      row({ symbol: "ADANIENT", price: 2400, source: "yahoo-bulk", observed_at: "2026-12-24T09:45:00.000Z" }),
      row({ symbol: "ADANIENT", price: 2412.5, source: "nse-movers", observed_at: "2026-12-24T10:15:00.000Z" }),
    );
    expect(merged?.price).toBe(2412.5);
    expect(merged?.source).toBe("nse-movers");
  });

  it("equal observed_at keeps the designated primary (the movers writer)", () => {
    const merged = mergeObservations(
      { symbol: "GRASIM", price: 2600, source: "nse-movers", observed_at: "2026-12-24T10:00:00.000Z" },
      { symbol: "GRASIM", price: 2599, source: "yahoo-bulk", observed_at: "2026-12-24T10:00:00.000Z" },
    );
    expect(merged?.price).toBe(2600);
  });

  it("a null primary falls back to the other; both null stays null", () => {
    const other = row({ symbol: "TCS", price: 3200 });
    expect(mergeObservations(null, other)?.price).toBe(3200);
    expect(mergeObservations(other, null)?.price).toBe(3200);
    expect(mergeObservations(null, null)).toBeNull();
  });

  it("a row without a parseable observed_at never beats a dated one", () => {
    const dated = row({ symbol: "INFY", price: 1500, observed_at: "2026-12-24T10:00:00.000Z" });
    const undated = row({ symbol: "INFY", price: 1490, source: "yahoo-bulk", observed_at: null });
    expect(mergeObservations(dated, undated)?.price).toBe(1500);
    expect(mergeObservations(undated, dated)?.price).toBe(1500);
  });
});

describe("T6 write-through — movers rows land in the one store verbatim", () => {
  const mover = (over: Partial<MoverRow> & { symbol: string }): MoverRow => ({
    name: null,
    kind: "gainer",
    rank: 1,
    price: 2412.5,
    changePct: 3.2,
    volume: 12345,
    source: "nse-movers",
    observedAt: "2026-12-24T10:15:00.000Z",
    ...over,
  });

  it("keeps price, source, and observed_at identical to the homepage row", () => {
    const cache = moversRowsToCacheRows(
      [mover({ symbol: "ADANIENT" }), mover({ symbol: "GRASIM", price: 2601, source: "yahoo-bulk", changePct: -1.4 })],
      "2026-12-24T10:16:00.000Z",
    );
    expect(cache).toHaveLength(2);
    expect(cache[0]).toMatchObject({
      symbol: "ADANIENT",
      price: 2412.5,
      source: "nse-movers",
      observed_at: "2026-12-24T10:15:00.000Z",
      fetched_at: "2026-12-24T10:16:00.000Z",
    });
    expect(cache[1]?.source).toBe("yahoo-bulk");
  });

  it("drops rows with no price or no observed_at (nothing fabricated)", () => {
    const cache = moversRowsToCacheRows(
      [
        mover({ symbol: "A", price: 0 }),
        mover({ symbol: "B", observedAt: null }),
        mover({ symbol: "C", price: Number.NaN }),
      ],
      "2026-12-24T10:16:00.000Z",
    );
    expect(cache).toEqual([]);
  });
});

describe("T6 index — Nifty 50 ticker row IS the Today panel snapshot row", () => {
  const snapshot = {
    rows: [
      { symbol: "NIFTY 50", source: "nse" as const, value: 26123.45, changePct: 0.42, observedAt: "2026-12-24T10:00:00.000Z" },
      { symbol: "SENSEX", source: "bse" as const, value: 85700.1, changePct: 0.31, observedAt: "2026-12-24T10:00:00.000Z" },
    ],
    derivation: "d",
    writtenAt: "2026-12-24T10:01:00.000Z",
  };

  it("the ticker entry becomes the snapshot leg verbatim (price/change/as-of identical)", () => {
    const ticker = new Map([
      ["NIFTY50", { price: 26001, changePercent24h: 0.1, source: "nse-index", lastUpdated: "2026-12-24T09:00:00.000Z" }],
    ]);
    const out = applyIndexSnapshotToTicker(ticker, snapshot);
    const face = tickerRowFace(out.get("NIFTY50"), { usd: false });
    expect(out.get("NIFTY50")?.price).toBe(26123.45);
    expect(out.get("NIFTY50")?.changePercent24h).toBe(0.42);
    expect(out.get("NIFTY50")?.lastUpdated).toBe("2026-12-24T10:00:00.000Z");
    expect(out.get("NIFTY50")?.source).toBe("nse");
    // the face the ticker renders is byte-identical to the snapshot leg
    expect(face.value).toContain("26,123.45");
    expect(face.attribution).toBe("Source: NSE · Thu 24 Dec, 15:30 IST");
  });

  it("no snapshot (or no NIFTY leg) leaves the ticker untouched", () => {
    const ticker = new Map([["NIFTY50", { price: 26001, changePercent24h: 0.1, source: "nse-index", lastUpdated: null }]]);
    expect(applyIndexSnapshotToTicker(ticker, null).get("NIFTY50")?.price).toBe(26001);
    expect(
      applyIndexSnapshotToTicker(ticker, { ...snapshot, rows: [] }).get("NIFTY50")?.price,
    ).toBe(26001);
  });
});

describe("T6 footnote — Yahoo is cited only when the list really came from Yahoo", () => {
  it("computed derivation with yahoo rows cites the transport", () => {
    expect(moversDerivationLine("computed", 412, null)).toContain("Yahoo Finance (unofficial) transport");
  });

  it("computed derivation with NO yahoo rows does not cite Yahoo", () => {
    const line = moversDerivationLine("computed", 412, null, ["nse-bulk"]);
    expect(line).not.toContain("Yahoo");
    expect(line).toContain("412 tracked symbols observed");
  });

  it("nse derivation never cites Yahoo", () => {
    expect(moversDerivationLine("nse", null, "ALL")).not.toContain("Yahoo");
  });

  it("the list line cites Yahoo only when the list's rows are yahoo-sourced", () => {
    expect(moversListDerivationLine(true)).toContain("Yahoo Finance (unofficial) transport");
    expect(moversListDerivationLine(false)).not.toContain("Yahoo");
  });
});

describe("T6 wiring — one observation source is actually read and written", () => {
  const read = (rel: string) => readFileSync(join(process.cwd(), rel), "utf8");

  it("the stock page reads the merged observation (cache primary, peek fallback)", () => {
    // the stock page's SSR peek is serveCachedQuotes (lib/quotePath) —
    // the one read path every surface shares; it merges readMergedQuote.
    const src = read("lib/quotePath.ts");
    expect(src).toContain("readMergedQuote");
    expect(read("app/stock/[symbol]/page.tsx")).toContain("serveCachedQuotes");
  });

  it("the movers warmer writes its rows through to the one store", () => {
    const src = read("lib/movers/warm.ts");
    expect(src).toContain("writeMoversToQuoteCache");
  });

  it("the ticker is fed the Today panel's index snapshot", () => {
    const src = read("components/dashboard/DashboardClient.tsx");
    expect(src).toContain("applyIndexSnapshotToTicker");
  });
});
