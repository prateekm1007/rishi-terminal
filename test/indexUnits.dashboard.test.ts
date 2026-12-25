import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { WORLD_MARKETS } from "../lib/dashboardSymbols";
import { tickerRowFace } from "../lib/markets/sourcedRow";

const dashboard = readFileSync("components/dashboard/DashboardClient.tsx", "utf8");
// Synthetic formatting fixture only — not a market observation.
const observedIndex = {
  price: 1234.5,
  changePercent24h: 0.42,
  source: "yahoo",
  lastUpdated: "2026-01-01T00:00:00.000Z",
};

describe("C7 — dashboard index levels are points, never USD", () => {
  it("declares every World Markets row as non-USD and renders no currency prefix", () => {
    expect(WORLD_MARKETS.length).toBeGreaterThan(0); // positive control: rows exist
    for (const market of WORLD_MARKETS) {
      expect(market, market.sym).toHaveProperty("usd", false);
      const face = tickerRowFace(observedIndex, { usd: market.usd });
      expect(face.value, market.sym).toBe("1,234.5");
      expect(face.value, market.sym).not.toContain("$");
    }
  });

  it("keeps the dollar prefix for genuinely USD-denominated assets", () => {
    expect(tickerRowFace(observedIndex, { usd: true }).value).toBe("$1,234.5");
  });

  it("uses the per-row unit metadata at the dashboard render seam", () => {
    expect(dashboard).toContain("WORLD_MARKETS.map(({ label, sym, usd }) => {");
    expect(dashboard).toContain("tickerRowFace(prices[sym], { usd })");
    expect(dashboard).not.toContain("WORLD_MARKETS.map(({ label, sym }) => {");
  });
});
