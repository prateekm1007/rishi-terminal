/**
 * LAB SURFACE HYGIENE — founder fix queue 2026-12-31 (/lab audit P2).
 * Fail-first: every pin REDs against main beb60e93, then the fixes land and
 * the file goes GREEN (raw output in
 * docs/evidence/round-lab-surface-hygiene/red-green.txt).
 *
 *   P2  Watchlist sort option "Change24h": the option text came from
 *       t('lab.sort.change24h') — a lab.* key that has NEVER existed in
 *       en.json (recorded in bundleBoundary.language.test.ts's KNOWN_MISSING
 *       set) and renders through the humanize fallback, which cannot split
 *       "24h" off the camelCase. The option now uses a real watchlist
 *       namespace key: "Change (24h)".
 *   P2  Watchlist ✕ remove button clipped off the right edge: the actions
 *       column is now sticky-right (the same pattern the Compare heatmap
 *       uses on the left), so the button stays visible while the table
 *       scrolls — and the glyph is the font-safe × (U+00D7), not ✕
 *       (U+2715), which rendered as an empty box.
 *   P2  "TCSTata Consultancy Services": the Rishi Intelligence knowledge-gap
 *       and conflict rows render {symbol} and {name} as ADJACENT DOM text
 *       separated only by a CSS margin — copied or screen-read text
 *       concatenates. A real "·" separator now sits between them.
 *   P2  Holdings LTP "2,518.9": toLocaleString('en-IN') drops the trailing
 *       zero the Watchlist shows (₹2,518.90). The LTP column now formats
 *       with minimumFractionDigits: 2.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const watchlist = readFileSync("components/lab/WatchlistTab.tsx", "utf8");
const intel = readFileSync("components/lab/IntelligenceTab.tsx", "utf8");
const holdings = readFileSync("components/lab/HoldingsTab.tsx", "utf8");
const en = JSON.parse(readFileSync("messages/en.json", "utf8"));

describe("lab-surface-hygiene — founder fix queue 2026-12-31 (/lab P2)", () => {
  it("the sort option reads from a real key — no lab.* humanized fallback", () => {
    expect(watchlist).not.toContain("lab.sort.change24h");
    expect(watchlist).toContain("watchlist.sortChange24h");
    expect(en.watchlist.sortChange24h).toBe("Change (24h)");
  });

  it("the remove column is sticky-right and uses the font-safe ×", () => {
    expect(watchlist).toMatch(/position: 'sticky',\s*right: 0/);
    expect(watchlist).not.toContain("✕");
  });

  it("symbol and name never render as concatenated DOM text", () => {
    // a real separator between the ticker and the company name in both the
    // knowledge-gap rows and the conflict-pair rows — a span whose content
    // STARTS with the name (>{g.name}) has no separator before it
    expect(intel).not.toMatch(/\>\{g\.name\}<\/span>/);
    expect(intel).not.toMatch(/\>\{c\.name\}<\/span>/);
    expect(intel.match(/· \{g\.name\}/g)?.length ?? 0).toBeGreaterThanOrEqual(1);
    expect(intel.match(/· \{c\.name\}/g)?.length ?? 0).toBeGreaterThanOrEqual(1);
  });

  it("the Holdings LTP keeps its trailing zero (₹2,518.90, matching the Watchlist)", () => {
    // Founder fix queue 2027-01-01 (lab-compare-and-integrity defect 6): the
    // LTP cell moved from the movers live price to the /stock detail
    // channel's quote — the trailing-zero guard now bites on the NEW source
    // (the guard's intent is unchanged; the pinned variable is the fix).
    expect(holdings).toContain(
      "detailQuote.ltp.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })",
    );
    // and the LTP still reads the detail-bundle channel, never a movers price
    expect(holdings).toContain("fetchStockDetailBundle");
  });
});
