/**
 * An index level is points, not currency.
 *
 * Auditor's 2026-12-25 deep production sweep, verbatim: the homepage World
 * Markets widget printed **$7,430.93** for the S&P 500, **$50,539.15** Dow,
 * **$25,187.15** Nasdaq, **$26,305.62** DAX, **$10,938** FTSE and
 * **$22,697.41** Hang Seng — while `/pulse/markets`, reading the same feed,
 * correctly showed bare levels. The cause was one hard-coded flag:
 * `tickerRowFace(prices[sym], { usd: true })` for every row in WORLD_MARKETS.
 *
 * Fail-first: this file exercises `WORLD_MARKETS[i].usd` and the face builder.
 * At the base commit WORLD_MARKETS carries no `usd` field at all (so the row
 * assertion fails) while the render passed `usd: true` (so the face of an index
 * carries "$"). Both are covered below; the second is the number the audit saw.
 */
import { describe, expect, it } from "vitest";
import { WORLD_MARKETS } from "@/lib/dashboardSymbols";
import { tickerRowFace } from "@/lib/markets/sourcedRow";

const SPX_ENTRY = {
  price: 7430.93,
  source: "yahoo",
  changePercent24h: 0.42,
  lastUpdated: "2026-12-24T20:00:00.000Z",
};

describe("homepage World Markets — index points, never dollars", () => {
  it("every row declares its unit, and every index row is not USD", () => {
    for (const row of WORLD_MARKETS) {
      expect(row, `${row.label} must declare its unit`).toHaveProperty("usd");
      expect(row.usd, `${row.label} is an index level, not a currency amount`).toBe(false);
    }
  });

  it("the S&P 500 renders as points — the exact number the audit flagged, without '$'", () => {
    const indexRow = WORLD_MARKETS.find((r) => r.sym === "SPX")!;
    // Declared, not defaulted: an absent flag is the pre-fix state and must not
    // buy a silent pass by being falsy.
    expect(indexRow.usd).toBe(false);
    const face = tickerRowFace(SPX_ENTRY, { usd: indexRow.usd });
    expect(face.value).toBe("7,430.93");
    expect(face.value).not.toContain("$");
  });

  it("PRE-FIX CONTRAST: with the old hard-coded usd:true the same row reads '$7,430.93'", () => {
    const face = tickerRowFace(SPX_ENTRY, { usd: true });
    expect(face.value).toBe("$7,430.93");
  });

  it("positive control: a genuine USD-priced instrument still carries '$'", () => {
    const face = tickerRowFace({ ...SPX_ENTRY, price: 4321.5 }, { usd: true });
    expect(face.value).toBe("$4,321.5");
  });

  it("an unsourced index row still shows no number (the FD-15 gate is untouched)", () => {
    const face = tickerRowFace(null, { usd: false });
    expect(face.value).toBe("—");
    expect(face.attribution).toBe("no source yet");
  });
});
