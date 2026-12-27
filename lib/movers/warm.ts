// lib/movers/warm.ts — LIVE-TODAY (founder order, 2026-10-13): the
// warmer's movers step. Runs INSIDE the authenticated quotes-warm tick
// (Bearer QUOTES_WARM_SECRET) after the equity slice and the ISR60
// quick set, so the dashboard's Top Winners / Top Losers panels stay
// within one minute of the market during the session.
//
// Production order (both disclosed in the warmer's response):
//   1. NSE's own movers endpoint (unofficial, the nsetools/openchart
//      contract) — the exchange's own ranking when the transport is
//      reachable from this egress;
//   2. the computed derivation from the shared quote cache — always
//      available, ranked from the freshest session observations, every
//      row keeping its own source + observed_at.
//
// A movers failure NEVER fails the warm tick (it is disclosed, not
// thrown): the tick's equity coverage is the critical path, and the
// panels honestly show the previous snapshot (each row still carrying
// its own stamps) until a later tick succeeds. `error` on a successful
// outcome carries the PRIOR path's failure (why the fallback ran) —
// operator disclosure, not a serving failure.

import { fetchNseMovers } from "./nse";
import { computeMoversFromCache } from "./compute";
import { writeMoversSnapshot } from "./store";
import { moverObservationEntries, strictlyNewerObservations } from "./observations";
import { peekCachedQuotes, recordQuoteObservations } from "@/lib/quoteCache";
import { STOCKS } from "@/data/stocks";
import type { MoverRow, MoversSnapshot } from "./types";

/** The panel row count (the founder's ask: "top 5 losers and top 5
 *  winner stocks"). One constant, one derivation (Rule 14). */
export const MOVERS_LIMIT = 5;

export interface MoversWarmOutcome {
  path: "nse" | "computed" | "none";
  gainers: number;
  losers: number;
  universeObserved: number | null;
  /** null when the winning path succeeded cleanly; otherwise the
   *  prior path's failures (disclosed) or the reason nothing served. */
  error: string | null;
}

const msg = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/**
 * Task 6 (P0, founder order 2026-12-27): "one price everywhere".
 *
 * The NSE path's rows are real observations, but they used to live ONLY in
 * market_movers — so the panel priced a symbol whose stock page had never
 * heard of it (the Adani Enterprises / Grasim disagreement). Write each
 * priceable row THROUGH to the shared quote cache, the ONE equity
 * observation source every other surface serves from. A strictly-newer
 * guard keeps a fresher cached observation from being regressed by a row the
 * upstream stamped earlier.
 *
 * Best-effort by contract: a cache write failure is DISCLOSED in the
 * warmer's outcome and never fails the tick (the equity coverage is the
 * critical path, and the panel's own rows remain honest — each carries its
 * own source and stamp).
 */
async function writeRowsThrough(rows: MoverRow[]): Promise<{ written: number; error: string | null }> {
  const entries = moverObservationEntries(rows);
  if (entries.length === 0) return { written: 0, error: null };
  try {
    const existing = await peekCachedQuotes(entries.map((e) => e.symbol));
    const observed: Record<string, string | null> = {};
    for (const [symbol, peeked] of Object.entries(existing)) {
      observed[symbol] = peeked.quote.observedAt;
    }
    return await recordQuoteObservations(strictlyNewerObservations(entries, observed));
  } catch (e) {
    return { written: 0, error: msg(e) };
  }
}

/** Join registry names onto NSE rows (tracked symbols only; the panel
 * links exactly those). */
function withRegistryNames(rows: MoverRow[]): MoverRow[] {
  return rows.map((r) => ({ ...r, name: STOCKS[r.symbol]?.name ?? null }));
}

/**
 * One movers step: try NSE, fall back to the computed derivation, write
 * whichever won, return the disclosure. `nowMs` injectable for tests.
 */
export async function refreshMovers(nowMs: number = Date.now()): Promise<MoversWarmOutcome> {
  const priorErrors: string[] = [];

  // TODAY-MOVERS: the third panel's list is ALWAYS computed from the
  // shared quote cache (NSE's endpoint ranks only its own gainers and
  // losers — a movers list built from those rows would be a lie by
  // omission). ONE read per tick: the computed path reuses these rows
  // for its winners/losers too, and TODAY-FULL's live Stock-of-the-Day
  // pick (most-traded by value) rides the SAME read.
  const computed = await computeMoversFromCache(MOVERS_LIMIT, nowMs);

  // Path 1: NSE's own movers ranking.
  const nse = await fetchNseMovers(MOVERS_LIMIT);
  if (nse.result) {
    const snap: MoversSnapshot = {
      gainers: withRegistryNames(nse.result.gainers),
      losers: withRegistryNames(nse.result.losers),
      movers: computed ? computed.movers : [],
      moversDerivation: computed ? "computed" : null,
      moversUniverseObserved: computed ? computed.universeObserved : null,
      derivation: "nse",
      nseUniverse: nse.result.universe,
      pick: computed ? computed.livePick : null,
      universeObserved: null,
      writtenAt: new Date(nowMs).toISOString(),
    };
    try {
      await writeMoversSnapshot(snap);
      // Task 6: the rows become shared-cache observations, so every stock
      // page agrees with the panel it was clicked from.
      const through = await writeRowsThrough([...snap.gainers, ...snap.losers]);
      return {
        path: "nse",
        gainers: snap.gainers.length,
        losers: snap.losers.length,
        universeObserved: null,
        error: through.error ? `quote-cache write-through failed: ${through.error}` : null,
      };
    } catch (e) {
      // A store failure on the NSE rows does not justify skipping the
      // always-available derivation — fall through with the disclosure.
      priorErrors.push(`nse store write failed: ${msg(e)}`);
    }
  } else if (nse.error) {
    priorErrors.push(`nse: ${nse.error}`);
  }

  // Path 2: computed from the shared quote cache (rows already read
  // above for the movers list — ONE cache read per tick).
  if (computed) {
    const snap: MoversSnapshot = {
      gainers: computed.gainers,
      losers: computed.losers,
      movers: computed.movers,
      moversDerivation: "computed",
      moversUniverseObserved: computed.universeObserved,
      derivation: "computed",
      nseUniverse: null,
      pick: computed.livePick,
      universeObserved: computed.universeObserved,
      writtenAt: new Date(nowMs).toISOString(),
    };
    try {
      await writeMoversSnapshot(snap);
      return {
        path: "computed",
        gainers: snap.gainers.length,
        losers: snap.losers.length,
        universeObserved: snap.universeObserved,
        error: priorErrors.length > 0 ? priorErrors.join(" | ") : null,
      };
    } catch (e) {
      priorErrors.push(`computed store write failed: ${msg(e)}`);
    }
  } else {
    priorErrors.push("computed: quote_cache read returned nothing");
  }

  return {
    path: "none",
    gainers: 0,
    losers: 0,
    universeObserved: null,
    error: priorErrors.join(" | ") || "no derivations available",
  };
}
