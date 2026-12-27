/**
 * Task 6 (P0, founder order 2026-12-27): ONE PRICE EVERYWHERE.
 *
 * The defect, in the founder's words: "homepage (movers snapshot) vs stock
 * page (quote cache) disagreement for Adani Enterprises/Grasim" — two
 * surfaces printed two answers for one instrument, and a row the panel
 * priced could be entirely unpriceable on its own stock page.
 *
 * The rule pinned here: there is ONE observation source (the shared quote
 * cache, migration 016/017) and ONE index source (the index strip snapshot,
 * migration 041). Every surface derives from it:
 *
 *   - the homepage's movers rows take their price, timestamp AND source
 *     from the same quote-cache observation the stock page peeks, so the
 *     panel and `/stock/<symbol>` cannot disagree about a number they
 *     both print;
 *   - the warmer writes the NSE-path rows THROUGH to the quote cache (a
 *     strictly-newer guard only), so a symbol the panel can price is a
 *     symbol the stock page can price;
 *   - NIFTY 50 / SENSEX are served from the index strip snapshot in the
 *     ticker, the market-stats widget and the Today panel alike — a
 *     quote-cache index level never competes with the exchange snapshot,
 *     and when the strip has no row the surface shows NOTHING rather than
 *     a second number;
 *   - the "Yahoo Finance (unofficial) transport" footnote is printed only
 *     when the list actually came from Yahoo's transport;
 *   - outside market hours a row says it is the last close (with its date
 *     and source), never implying a live tick.
 */
import { describe, expect, it } from "vitest";
import React from "react";
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";

import {
  applyIndexObservations,
  indexObservationEntries,
} from "../lib/markets/indexObservation";
import type { IndexStripSnapshot } from "../lib/markets/indexStrip";
import {
  moverObservationEntries,
  overlayMoverObservations,
  strictlyNewerObservations,
} from "../lib/movers/observations";
import {
  moverRowFace,
  moversDerivationLine,
  moversListDerivationLine,
} from "../lib/movers/presentation";
import type { MoverRow, MoversSnapshot } from "../lib/movers/types";
import { toPriceData } from "../lib/dashboardSnapshot";
import { marketState } from "../lib/marketHours";
import { formatIstStamp } from "../lib/pricePresentation";
import { MoversPanel } from "../components/dashboard/MoversPanel";
import { gateSnapshotToSession } from "../lib/movers/sessionGate";

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

function mover(
  partial: Partial<MoverRow> & { symbol: string; kind: MoverRow["kind"]; rank: number },
): MoverRow {
  return {
    name: null,
    price: 100,
    changePct: 1,
    volume: null,
    source: "yahoo-bulk",
    observedAt: "2026-12-24T10:00:00.000Z",
    ...partial,
  };
}

function snapshot(rows: MoverRow[]): MoversSnapshot {
  return {
    gainers: rows.filter(r => r.kind === "gainer"),
    losers: rows.filter(r => r.kind === "loser"),
    movers: rows.filter(r => r.kind === "mover"),
    derivation: "computed",
    moversDerivation: "computed",
    moversUniverseObserved: rows.length,
    nseUniverse: null,
    universeObserved: rows.length,
    pick: null,
    writtenAt: "2026-12-24T10:00:00.000Z",
  };
}

// ── A. the index has ONE serving surface ─────────────────────────────

const strip: IndexStripSnapshot = {
  rows: [
    { symbol: "NIFTY 50", source: "nse", value: 26123.45, changePct: 0.42, observedAt: "2026-12-24T09:45:00.000Z" },
    { symbol: "SENSEX", source: "bse", value: 85432.1, changePct: -0.18, observedAt: "2026-12-24T09:44:00.000Z" },
  ],
  derivation: "nse+bse",
  writtenAt: "2026-12-24T09:46:00.000Z",
};

describe("A. one index source (the strip snapshot) feeds every index surface", () => {
  it("maps a strip row to a served index observation with its own source and time", () => {
    const entries = indexObservationEntries(strip);
    expect(entries.NIFTY50.price).toBe(26123.45);
    expect(entries.NIFTY50.source).toBe("nse");
    expect(entries.NIFTY50.lastUpdated).toBe("2026-12-24T09:45:00.000Z");
    expect(entries.NIFTY50.changePercent24h).toBe(0.42);
    // A replayed exchange snapshot is CACHED — never claimed as a live tick.
    expect(entries.NIFTY50.status).toBe("CACHED");
    // A BSE row can never read as NSE.
    expect(entries.SENSEX.source).toBe("bse");
  });

  it("replaces a quote-cache index level with the strip's, leaving other symbols alone", () => {
    const served = applyIndexObservations(
      {
        NIFTY50: { price: 26001.0, lastUpdated: "2026-12-24T09:50:00.000Z", source: "yahoo-bulk" },
        RELIANCE: { price: 1170.9, lastUpdated: "2026-12-24T09:50:00.000Z", source: "yahoo-bulk" },
      },
      strip,
    );
    expect(served.NIFTY50.price).toBe(26123.45);
    expect((served.NIFTY50 as { source?: string }).source).toBe("nse");
    expect(served.RELIANCE.price).toBe(1170.9);
  });

  it("serves NOTHING for an index the strip has no row for (never a second number)", () => {
    const served = applyIndexObservations(
      { NIFTY50: { price: 26001.0 }, SENSEX: { price: 85000 } },
      { ...strip, rows: [strip.rows[0]] },
    );
    expect(served.NIFTY50.price).toBe(26123.45);
    expect("SENSEX" in served).toBe(false);
  });

  it("serves nothing for any index when the strip snapshot does not exist", () => {
    const served = applyIndexObservations({ NIFTY50: { price: 26001 }, SENSEX: { price: 85000 } }, null);
    expect(served).toEqual({});
  });

  it("wires both price routes and the homepage through the strip snapshot", () => {
    for (const path of ["app/api/prices/route.ts", "app/api/prices/batch/route.ts"]) {
      const src = read(path);
      expect(src, path).toContain("readIndexStripSnapshot");
      // The route REPLACES its index entries with the snapshot's — an import
      // that is never applied is not a wiring (the gate must bite, not greet).
      expect(src, path).toMatch(/applyIndexObservations\(\s*prices,\s*indices\s*\)/);
      // ...and it must not fetch an index from the other transport at all.
      expect(src, path).toMatch(/isIndexQuoteSymbol/);
    }
    const home = read("app/page.tsx");
    expect(home).toContain("readIndexStripSnapshot");
    expect(home).toMatch(/applyIndexObservations\(\s*pricedSnapshot,\s*indices\s*\)/);
    // The Today panel and the ticker must read the SAME strip read — one
    // snapshot variable, not a second query.
    const page = read("app/page.tsx");
    expect(page).toMatch(/const indices = isBuildPhase\(\) \? null : await readIndexStripSnapshot\(\)/);
  });
});

// ── B. movers rows ARE the quote-cache observation ───────────────────

describe("B. a movers row and its stock page print one observation", () => {
  const rows = [
    mover({ symbol: "ADANIENT", kind: "gainer", rank: 1, price: 2410.5, changePct: 4.31, source: "nse" }),
    mover({ symbol: "GRASIM", kind: "loser", rank: 1, price: 2611.2, changePct: -2.2, source: "nse" }),
    mover({ symbol: "TCS", kind: "mover", rank: 1, price: 3980.0, changePct: 0.9, source: "nse" }),
  ];

  it("turns each priceable row into the cache observation it already carries", () => {
    const entries = moverObservationEntries(rows);
    expect(entries).toHaveLength(3);
    expect(entries[0]).toEqual({
      symbol: "ADANIENT",
      price: 2410.5,
      source: "nse",
      observedAt: "2026-12-24T10:00:00.000Z",
      volume24h: null,
    });
  });

  it("refuses to write a row that is not an observation (no price, no source, no time)", () => {
    const entries = moverObservationEntries([
      mover({ symbol: "A", kind: "gainer", rank: 1, price: 0 }),
      mover({ symbol: "B", kind: "gainer", rank: 2, source: null }),
      mover({ symbol: "C", kind: "gainer", rank: 3, observedAt: "not-a-time" }),
    ]);
    expect(entries).toEqual([]);
  });

  it("never overwrites a NEWER cache observation with an older mover row", () => {
    const kept = strictlyNewerObservations(
      [
        { symbol: "NEW", price: 10, source: "nse", observedAt: "2026-12-24T10:05:00.000Z", volume24h: null },
        { symbol: "OLD", price: 20, source: "nse", observedAt: "2026-12-24T09:00:00.000Z", volume24h: null },
      ],
      { NEW: "2026-12-24T10:00:00.000Z", OLD: "2026-12-24T09:30:00.000Z" },
    );
    expect(kept.map(e => e.symbol)).toEqual(["NEW"]);
  });

  it("overlays the cache observation onto the panel rows so both surfaces agree", () => {
    const served = {
      ADANIENT: { price: 2418.75, lastUpdated: "2026-12-24T10:31:00.000Z", source: "yahoo-bulk" },
      GRASIM: { price: 2609.4, lastUpdated: "2026-12-24T10:31:00.000Z", source: "yahoo-bulk" },
      TCS: { price: 3985.1, lastUpdated: "2026-12-24T10:31:00.000Z", source: "yahoo-bulk" },
      // A symbol the cache has nothing for: omitted, the row keeps its own
      // real observation (it carries its own source and stamp).
      MISSING: { price: null, lastUpdated: null, source: null },
    };
    const overlaid = overlayMoverObservations(snapshot(rows), served);
    expect(overlaid).not.toBeNull();
    if (!overlaid) return;
    const all = [...overlaid.gainers, ...overlaid.losers, ...overlaid.movers];

    for (const row of all) {
      const obs = served[row.symbol as keyof typeof served];
      // The panel row IS the stock page's observation — same number, same
      // source string, same upstream instant.
      expect(row.price).toBe(obs.price);
      expect(row.source).toBe(obs.source);
      expect(row.observedAt).toBe(obs.lastUpdated);

      const panelFace = moverRowFace(row);
      const stockPage = toPriceData({
        price: obs.price,
        lastUpdated: obs.lastUpdated,
        source: obs.source,
        status: "CACHED",
      });
      expect(panelFace.attribution).toContain(observationStamp(obs.lastUpdated));
      expect(stockPage?.lastUpdated).toBe(row.observedAt);
      expect(stockPage?.price).toBe(row.price);
    }
  });

  it("leaves a row alone when the cache has no observation for it", () => {
    const overlaid = overlayMoverObservations(snapshot([rows[0]]), {
      ADANIENT: { price: null, lastUpdated: null, source: null },
    });
    expect(overlaid?.gainers[0].price).toBe(2410.5);
    expect(overlaid?.gainers[0].source).toBe("nse");
  });

  it("wires the homepage and the warmer through those helpers", () => {
    const page = read("app/page.tsx");
    expect(page).toContain("overlayMoverObservations");
    // ONE cache read for the whole page: the mover symbols ride the same
    // initialPriceSnapshot call the panel overlays from.
    expect(page).toMatch(/initialPriceSnapshot\(\[[\s\S]*moverRows/);
    // The warmer writes the NSE-path rows THROUGH to the shared cache (the
    // strictly-newer guard included), so a row the panel prices is a row the
    // stock page can price.
    const warm = read("lib/movers/warm.ts");
    expect(warm).toContain("recordQuoteObservations");
    expect(warm).toContain("moverObservationEntries");
    expect(warm).toContain("strictlyNewerObservations");
  });
});

/** The IST stamp the face renders for an instant (the app's own formatter). */
function observationStamp(iso: string | null): string {
  return formatIstStamp(new Date(Date.parse(iso as string)));
}

// ── C. the Yahoo footnote is conditional on the transport ────────────

describe("C. the footnote names the transport the list actually used", () => {
  it("keeps the Yahoo wording when the rows came from Yahoo", () => {
    const line = moversListDerivationLine(7, ["yahoo-bulk", "yahoo"]);
    expect(line).toContain("Yahoo Finance (unofficial) transport");
  });

  it("does not claim Yahoo when the rows came from NSE", () => {
    const line = moversListDerivationLine(7, ["nse"]);
    expect(line).not.toMatch(/Yahoo/);
    expect(line).toContain("Source: NSE");
  });

  it("names every transport when the list mixes them", () => {
    const line = moversDerivationLine("computed", 7, null, ["nse-movers", "yahoo-bulk"]);
    expect(line).toContain("Source: NSE");
    expect(line).toContain("Yahoo Finance (unofficial)");
    expect(line).toContain("transports");
  });

  it("prints no transport clause at all when the rows disclose no source", () => {
    const line = moversListDerivationLine(7, []);
    expect(line).not.toMatch(/Yahoo/);
    expect(line).not.toContain("transport");
  });

  it("renders the panel with no Yahoo wording for an NSE-only computed list", () => {
    const snap = snapshot([
      mover({ symbol: "ADANIENT", kind: "gainer", rank: 1, source: "nse" }),
      mover({ symbol: "GRASIM", kind: "loser", rank: 1, source: "nse" }),
    ]);
    const html = renderToStaticMarkup(
      React.createElement(MoversPanel, { movers: gateSnapshotToSession(snap, Date.parse("2026-12-24T10:00:00.000Z")) }),
    );
    expect(html).toContain("Source: NSE");
    expect(html).not.toMatch(/Yahoo/);
  });
});

// ── D. outside hours: last close, with date and source ───────────────

describe("D. outside market hours a row says it is the last close", () => {
  const closedNow = Date.parse("2026-12-27T06:00:00.000Z"); // Saturday, NSE closed
  const session = marketState(closedNow);
  const lastSessionStamp = `${session.sessionDate}T09:45:00+05:30`;

  it("labels a last-session observation as the last close", () => {
    const face = moverRowFace(
      mover({ symbol: "GRASIM", kind: "loser", rank: 1, source: "nse", observedAt: lastSessionStamp }),
      { nowMs: closedNow },
    );
    expect(face.sessionNote).toBe("last close (market closed)");
    // The date AND the source still travel with the number.
    expect(face.attribution).toContain("Source: NSE");
    expect(face.attribution).toContain(observationStamp(lastSessionStamp));
  });

  it("makes no live claim when the market is open and the quote is from today", () => {
    const openNow = Date.parse("2026-12-24T05:00:00.000Z"); // Thursday 10:30 IST
    const market = marketState(openNow);
    const face = moverRowFace(
      mover({ symbol: "TCS", kind: "mover", rank: 1, observedAt: `${market.sessionDate}T10:15:00+05:30` }),
      { nowMs: openNow },
    );
    expect(face.sessionNote).toBeNull();
  });

  it("flags a stale observation while the market is open", () => {
    const openNow = Date.parse("2026-12-24T05:00:00.000Z");
    const face = moverRowFace(
      mover({ symbol: "TCS", kind: "mover", rank: 1, observedAt: "2026-12-01T10:15:00+05:30" }),
      { nowMs: openNow },
    );
    expect(face.sessionNote).toContain("not from today");
  });
});
