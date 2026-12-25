/**
 * Auditor deep-audit 2026-12-25, contradiction C7:
 *
 * "Homepage World Markets labels index POINTS as dollars (S&P $7,430.93,
 * Dow $50,539.15, DAX $26,305.62, FTSE $10,938, HSI $22,697.41);
 * /pulse/markets correctly omits `$`."
 *
 * Root cause: the homepage World Markets strip was the ONLY
 * tickerRowFace caller hardcoding `{ usd: true }` — while the STATS
 * tiles directly above it already derive the unit from the symbol
 * table (`{ label, sym, usd }`). An index level is points, not a
 * currency amount: the unit must ride WORLD_MARKETS (`usd: false`),
 * never a callsite literal.
 *
 * Fail-first: pre-fix, WORLD_MARKETS entries declare no unit (the data
 * pin fails) and the strip still carries the hardcoded `{ usd: true }`
 * (the source pin fails). Positive controls: genuine USD instruments
 * (BTC, GOLD in STATS) keep their `$`.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

import { WORLD_MARKETS, STATS } from "@/lib/dashboardSymbols";
import { tickerRowFace } from "@/lib/markets/sourcedRow";

const sourcedSpx = {
  price: 7430.93,
  changePercent24h: 0.42,
  source: "yahoo-finance",
  lastUpdated: "2026-12-24T21:30:00.000Z",
};

describe("C7 — world indices are points, never dollars", () => {
  it("every WORLD_MARKETS entry declares its unit as points (usd:false)", () => {
    expect(WORLD_MARKETS.length).toBeGreaterThan(0);
    for (const m of WORLD_MARKETS) {
      expect(m.usd, `${m.sym} must declare usd:false (index points)`).toBe(false);
    }
  });

  it("the strip's derivation renders bare points for a sourced index entry", () => {
    const spx = WORLD_MARKETS.find((m) => m.sym === "SPX");
    expect(spx).toBeTruthy();
    const face = tickerRowFace(sourcedSpx, { usd: spx!.usd });
    expect(face.value).toBe("7,430.93");
    expect(face.value).not.toContain("$");
  });

  it("positive control: genuine USD instruments keep the $ (BTC/GOLD in STATS)", () => {
    const usdFace = tickerRowFace(sourcedSpx, { usd: true });
    expect(usdFace.value).toBe("$7,430.93");
    for (const sym of ["BTC", "GOLD"]) {
      const row = STATS.find((s) => s.sym === sym);
      expect(row?.usd).toBe(true);
    }
    // …and the Indian index tiles in the same table stay points.
    for (const sym of ["NIFTY50", "SENSEX", "BANK_NIFTY"]) {
      const row = STATS.find((s) => s.sym === sym);
      expect(row?.usd).toBe(false);
    }
  });

  it("the dashboard strip carries no hardcoded usd:true for WORLD_MARKETS", () => {
    const client = readFileSync("components/dashboard/DashboardClient.tsx", "utf8");
    expect(client).not.toContain("tickerRowFace(prices[sym], { usd: true })");
  });
});
