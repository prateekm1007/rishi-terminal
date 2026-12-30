import { describe, expect, it, vi } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { TodayPanel } from "@/components/dashboard/TodayPanel";
import { MoversPanel } from "@/components/dashboard/MoversPanel";
import { gateSnapshotToSession } from "@/lib/movers/sessionGate";
import type { MoversSnapshot, MoverRow } from "@/lib/movers/types";

// v88 (Today hierarchy): the panel's headings read the `today` catalog through
// the shell's language provider; these bare-mount render pins use the same
// test double commodityDetailObservationGate.test.ts uses (keys, not copy).
vi.mock("@/lib/language", () => ({
  useLanguage: () => ({ t: (k: string) => k, locale: "en", setLocale: () => {}, isLoading: false, messages: {}, en: {} }),
}));

/**
 * P0 render acceptance (auditor 2026-12-25): the PRODUCTION defect was the
 * 23-Nov snapshot rendering as "Today's" on 25 Dec. These are behaviour
 * tests against the real components — the panels must lose every today
 * claim for a stale snapshot and relabel it as the last session.
 */

const mover = (over: Partial<MoverRow> & Record<string, unknown>): MoverRow => ({
  kind: "gainer", rank: 1, symbol: "RELIANCE", name: "Reliance Industries",
  price: 1218.5, changePct: 3.25, volume: 1_000_000, source: "nse",
  observedAt: "2026-11-23T09:57:31.000Z", ...over,
});

/** The frozen production snapshot (writtenAt 23 Nov 2026, 15:27 IST). */
const STALE_SNAPSHOT: MoversSnapshot = {
  gainers: [mover({})],
  losers: [mover({ kind: "loser", symbol: "BANKBARODA", changePct: -4.5 })],
  movers: [mover({ kind: "mover", symbol: "TCS", changePct: -4.5 })],
  moversDerivation: "computed",
  moversUniverseObserved: 9,
  derivation: "computed",
  nseUniverse: null,
  pick: {
    symbol: "RELIANCE", name: "Reliance Industries", price: 1210.1, changePct: -0.618,
    volume: 9_000_000, turnover: 1.1e10, source: "nse",
    observedAt: "2026-11-23T09:57:31.000Z", universeObserved: 42,
  },
  universeObserved: 42,
  writtenAt: "2026-11-23T15:27:31.000Z",
};

/** 25 Dec 2026 14:46 IST — Christmas holiday, the auditor's read moment. */
const NOW = Date.parse("2026-12-25T09:16:00.000Z");

describe("P0 render — a stale snapshot loses every 'today' claim", () => {
  it("MoversPanel: titles say 'Last session: 23 Nov 2026', never \"Today's\"", () => {
    const html = renderToStaticMarkup(
      React.createElement(MoversPanel, { movers: gateSnapshotToSession(STALE_SNAPSHOT, NOW) }),
    );
    expect(html).toContain("Last session: 23 Nov 2026 Top 5 Winners");
    expect(html).not.toContain("Today&#x27;s");
    expect(html).not.toContain("Today Top 5");
    // the rows still render (real history, honestly labelled)
    expect(html).toContain("RELIANCE");
    // the stale disclosure is present
    expect(html).toContain("data-movers-stale");
  });

  it("TodayPanel SotD: no 'traded today', no \"today's session data\"", () => {
    const html = renderToStaticMarkup(
      React.createElement(TodayPanel, {
        movers: gateSnapshotToSession(STALE_SNAPSHOT, NOW),
        verdicts: null, tracking: null, indices: null,
      }),
    );
    expect(html).not.toContain("traded today");
    expect(html).not.toContain("today&#x27;s");
    expect(html).not.toContain("today's session data");
    // the pick row survives as labelled history with its session's data
    expect(html).toContain("data-today-sod-row");
    expect(html).toContain("that session&#x27;s session data");
  });

  it("POSITIVE CONTROL (same session): 'Today' wording is kept", () => {
    const html = renderToStaticMarkup(
      React.createElement(MoversPanel, { movers: gateSnapshotToSession(STALE_SNAPSHOT, Date.parse("2026-11-23T10:00:00.000Z")) }),
    );
    // 23 Nov 15:30 IST, reading the same-day snapshot → still Today's
    expect(html).toContain("Today Top 5 Winners");
    expect(html).not.toContain("Last session");
  });
});
