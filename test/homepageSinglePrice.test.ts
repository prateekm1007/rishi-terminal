/**
 * Auditor deep-audit 2026-12-25, contradiction C5 (P1):
 *
 * "Homepage intra-page: HDFCBANK Stock-of-the-Day ₹815.7/−3.58% vs
 * Losers ₹816.6/−3.48%; TATASTEEL Δ −15.09 vs −15.10."
 *
 * Root cause: the homepage renders the same symbol from TWO reads —
 * the Today panels render the server movers SNAPSHOT rows, while the
 * Stock-of-the-Day card (DashboardTail) read the client poll map
 * (`prices[symbol]` from useLivePrices, a separate request-time cache
 * read). Two reads, two moments, two prices for one symbol on one
 * page. The invariant: when the snapshot carries a symbol, EVERY
 * render of that symbol on the page derives from that snapshot row
 * (price AND pct together — mixing a snapshot price with a poll pct
 * would be the C36 snapshot-mixing defect in miniature). The poll map
 * remains only the fallback for symbols the snapshot does not carry.
 *
 * Fail-first: pre-fix snapshotPriceFace does not exist and no snapshot
 * prop reaches DashboardTail.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

import { snapshotPriceFace } from "@/lib/movers/presentation";
import type { MoversSnapshot, MoverRow } from "@/lib/movers/types";

const row = (
  symbol: string,
  price: number,
  changePct: number | null,
  kind: MoverRow["kind"],
): MoverRow => ({
  kind,
  rank: 1,
  symbol,
  name: symbol,
  price,
  changePct,
  volume: 1000,
  source: "yahoo-finance",
  observedAt: "2026-11-23T09:57:00.000Z",
});

const baseSnapshot = (over: Partial<MoversSnapshot>): MoversSnapshot => ({
  gainers: [row("INFY", 1500.5, 2.1, "gainer")],
  losers: [row("HDFCBANK", 816.6, -3.48, "loser")],
  movers: [row("TATASTEEL", 170.2, -8.1, "mover")],
  moversDerivation: "computed",
  moversUniverseObserved: 812,
  derivation: "computed",
  nseUniverse: null,
  pick: null,
  universeObserved: 812,
  writtenAt: "2026-11-23T10:00:00.000Z",
  ...over,
});

describe("C5 — one price per symbol per page (snapshot face)", () => {
  it("resolves a losers-row symbol to the snapshot's own price/pct pair", () => {
    const face = snapshotPriceFace(baseSnapshot({}), "HDFCBANK");
    expect(face).toEqual({ price: 816.6, changePct: -3.48 });
  });

  it("the pick wins over a panel row for its symbol (one face, pick is the headline)", () => {
    const snap = baseSnapshot({
      pick: {
        symbol: "HDFCBANK",
        name: "HDFC Bank",
        price: 815.7,
        changePct: -3.58,
        volume: 9000000,
        turnover: 7341300000,
        source: "yahoo-finance",
        observedAt: "2026-11-23T09:57:00.000Z",
        universeObserved: 812,
      },
    });
    expect(snapshotPriceFace(snap, "HDFCBANK")).toEqual({ price: 815.7, changePct: -3.58 });
  });

  it("null snapshot / absent symbol → null (the poll-map fallback's cue)", () => {
    expect(snapshotPriceFace(null, "HDFCBANK")).toBeNull();
    expect(snapshotPriceFace(undefined, "HDFCBANK")).toBeNull();
    expect(snapshotPriceFace(baseSnapshot({}), "SBIN")).toBeNull();
  });

  it("an undisclosed pct stays null in the face — never borrowed from another read", () => {
    const snap = baseSnapshot({ losers: [row("HDFCBANK", 816.6, null, "loser")] });
    expect(snapshotPriceFace(snap, "HDFCBANK")).toEqual({ price: 816.6, changePct: null });
  });

  it("wiring: the snapshot flows page → DashboardClient → DashboardTail's SotD card", () => {
    const page = readFileSync("app/page.tsx", "utf8");
    expect(page).toContain("moversSnapshot={moversGate.snapshot}");
    const tail = readFileSync("components/dashboard/DashboardTail.tsx", "utf8");
    expect(tail).toContain("snapshotPriceFace(moversSnapshot");
  });
});
