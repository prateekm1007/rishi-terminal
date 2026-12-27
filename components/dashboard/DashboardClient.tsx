"use client";

// N1 (round 3): the interactive dashboard. All rankings, the Stock of the
// Day, and its QVPS commentary arrive precomputed from the server (RSC
// props, hourly ISR) — the scoring engine and seed dataset never enter
// the client bundle. The price overlay and live fundamentals still hydrate
// client-side through the existing hooks.

import { useMemo } from "react";
import { useLivePrices, type PriceData } from "@/hooks/useLivePrices";
import { useFundamentals, useBulkFundamentals } from "@/hooks/useFundamentals";
import type { RankedStock, ShortCandidate, StockOfTheDay } from "@/lib/scoring/rankings";
import type { VerdictRanking } from "@/lib/verdicts/rank"; // TODAY-NIFTY: the ledger-sourced panel rankings
import type { MoversSnapshot } from "@/lib/movers/types"; // C5: the Today snapshot, forwarded to the tail
import dynamic from "next/dynamic";

// Z5 (Round 13): the below-fold tail (crypto grid, explore-markets tiles,
// wisdom banner) loads after first paint — every section here renders
// below the hero, market stats, world markets, stock-of-the-day, top
// signals and shorts. The homepage's first-load JS stays lean.
const DashboardTail = dynamic(() => import("./DashboardTail").then(m => m.DashboardTail), { ssr: false });

/* ── Constants ─────────────────────────────────────────────── */
// U2: the dashboard's symbol surface moved to lib/dashboardSymbols.ts — the
// server page builds the SSR initial-price snapshot from the SAME list
// (Rule 14). The nav-tiles list lives with the Explore Markets section in
// DashboardTail (Z5) — nothing presentation-only stays here.

import { TICKER_SYMS, TOP_CRYPTO, WORLD_MARKETS } from "@/lib/dashboardSymbols";

const sans  = '"Inter",system-ui,sans-serif';

/* ── Main Dashboard ────────────────────────────────────────── */

interface DashboardProps {
  /** T13 rankings, computed on the server (single engine, one pass).
   *  U4: empty when the RANKINGS_ENABLED flag is off. */
  rotatingStocks: RankedStock[];
  rotatingShorts: ShortCandidate[];
  /** Deterministic IST-date pick (T13). U4: null when the flag is off. */
  stockOfDay: StockOfTheDay | null;
  /** N1: server-computed QVPS commentary for the daily pick (seed
   *  baseline — the QVPS engine no longer runs client-side). U4: null when
   *  the flag is off. */
  sodCommentary: string | null;
  /** TODAY-NIFTY (founder order, 2026-10-14): the ledger-sourced panel
   *  rankings (today's produced verdicts, coverage-gated) — computed on
   *  the server from the SAME ledger read the Today row uses. */
  verdictBuy: VerdictRanking;
  verdictShorts: VerdictRanking;
  /** U4 (founder round 7): whether the ranked widgets run at all
   *  (RANKINGS_ENABLED via lib/featureFlags, fail-closed). */
  rankingsEnabled: boolean;
  /** U2 (founder round 7): SSR initial-price snapshot from the server page
   *  (hourly ISR, every value labelled with its own observation time).
   *  The hook hydrates from it and revalidates on mount. */
  initialPrices?: Record<string, PriceData> | null;
  /** C5 (auditor 2026-12-25): the SAME gated movers snapshot the Today
   *  panels render — forwarded so the tail's Stock-of-the-Day card
   *  resolves its symbol's price from the snapshot row, not the poll
   *  map (one price per symbol per page). */
  moversSnapshot?: MoversSnapshot | null;
}

/* ENG-6 (round 54): the RankingsDisabledPanel that used to live here was
 * dead in this file since Z5 moved the ranked sections to DashboardTail
 * (which defines and renders its own); deleted with its last caller. */

export default function DashboardClient({ rotatingStocks, rotatingShorts, stockOfDay, sodCommentary, verdictBuy, verdictShorts, rankingsEnabled, initialPrices, moversSnapshot }: DashboardProps) {
  const allSyms = useMemo(() => [
    ...TICKER_SYMS,
    ...rotatingStocks.map(s => s.symbol),
    ...rotatingShorts.map(s => s.symbol),
    ...verdictBuy.rows.map(s => s.symbol),
    ...verdictShorts.rows.map(s => s.symbol),
    ...WORLD_MARKETS.map(m => m.sym),
    ...TOP_CRYPTO.map(c => c.symbol),
    ...(stockOfDay ? [stockOfDay.symbol] : []),
  ], [rotatingStocks, rotatingShorts, verdictBuy, verdictShorts, stockOfDay]);

  const { prices } = useLivePrices(allSyms, 60000, initialPrices);
  const { fundamentals: sodFund } = useFundamentals(stockOfDay?.symbol ?? "");
  const { fundamentals: buyFund } = useBulkFundamentals(rotatingStocks.map(s => s.symbol));

  return (
    <div className="page-bg" style={{ minHeight:"100vh", background:"transparent", fontFamily:sans }}>

      {/* ── PAGE CONTENT ───────────────────────────────────── */}
      <div style={{ padding:"16px 0 40px", maxWidth:"1200px", margin:"0 auto", boxSizing:"border-box" }}>

        {/* Z5: below-fold tail — crypto, explore markets, wisdom banner (dynamic) */}
        <DashboardTail
            prices={prices}
            rankingsEnabled={rankingsEnabled}
            stockOfDay={stockOfDay}
            sodCommentary={sodCommentary}
            sodFund={sodFund}
            rotatingStocks={rotatingStocks}
            rotatingShorts={rotatingShorts}
            verdictBuy={verdictBuy}
            verdictShorts={verdictShorts}
            buyFund={buyFund}
            moversSnapshot={moversSnapshot ?? null}
          />

      </div>
    </div>
  );
}