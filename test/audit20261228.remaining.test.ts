/**
 * Live Monday market-hours audit (2026-12-28) — remaining-slice pins.
 *
 * PR #592 (cherry-picked here as 200c2fc9 rebased onto #593) covered the
 * MACD headline, movers honesty, breadth ratio, bonds FRED rows, news
 * links/categories, tracking wording and forex columns. This file pins
 * the defects that PR explicitly deferred to other lanes and that were
 * still live on current main:
 *  - P0-2 Compare fabricated `P/B 0.0` / `ROCE 0.0` for unobserved ratios
 *    (TCS, 360ONE) and ROCE had no row fallback at all.
 *  - P2-5 Compare PEERS were the first five same-sector registry rows
 *    (alphabetical junk), not sector peers by size.
 *  - P0-8 Lab Intelligence printed a "Growth-led" macro-regime call while
 *    Overview rendered "— UNAVAILABLE" for the same regime.
 *  - P2-1 X-RAY sector allocation text was hardcoded near-white on a
 *    translucent dark chip — invisible in light theme.
 *  - P1-4 Home showed three unexplained counts (898 / 827 / 826).
 *  - P1-7 Pulse rendered a filled consensus bar + prose under
 *    "— UNAVAILABLE", and Sector Rotation scores under a withheld regime.
 *  - P0-3 Stock header "No verdict — seed data" contradicted the ledger
 *    card on the same page.
 *  - P2-4 /stocks table had no P/B or ROE columns.
 *  - P2-7 Commodities cards carried two LIVE badges.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  selectSectorPeers,
  positiveOrNull,
  explicitOrNull,
} from "@/components/lab/compareMatrixFormat";
import { computeMacroRegimeFit } from "@/components/lab/helpers";
import { moversProvenanceLines } from "@/lib/movers/presentation";
import { decodeSlimIndex, encodeSlimIndex, toScreenerRows, type SlimStockRow } from "@/lib/transport/slimWire";

const read = (rel: string) => readFileSync(rel, "utf8");

describe("P0-2 — Compare fundamentals: unobserved is null, never 0.0", () => {
  it("positiveOrNull nulls placeholder zeros and non-finite values", () => {
    expect(positiveOrNull(0)).toBeNull();
    expect(positiveOrNull(null)).toBeNull();
    expect(positiveOrNull(undefined)).toBeNull();
    expect(positiveOrNull(Number.NaN)).toBeNull();
    expect(positiveOrNull(48)).toBe(48);
  });

  it("explicitOrNull keeps a real zero (zero-debt D/E) but nulls absence", () => {
    expect(explicitOrNull(0)).toBe(0);
    expect(explicitOrNull(null)).toBeNull();
  });

  it("Compare enrichment never fabricates 0 for pe/pb/roe/roce/de", () => {
    const src = read("components/lab/CompareTab.tsx");
    expect(src).not.toContain("bulkFund[row.symbol]?.roce ?? 0");
    expect(src).not.toContain("? live / bookValue : 0");
    expect(src).toContain("positiveOrNull(bulkFund[row.symbol]?.roce) ?? positiveOrNull(row.roce)");
    expect(src).toContain("const pb = live && bookValue && bookValue > 0 ? live / bookValue : null");
  });
});

describe("P2-5 — Compare PEERS are sector peers by market cap", () => {
  const rows = [
    { symbol: "5PAISA", sector: "Fintech", mktcap: 900 },
    { symbol: "TCS", sector: "IT", mktcap: 1300000 },
    { symbol: "INFY", sector: "IT", mktcap: 650000 },
    { symbol: "WIPRO", sector: "IT", mktcap: 300000 },
    { symbol: "360ONE", sector: "Fintech", mktcap: 985000 },
    { symbol: "HDFCBANK", sector: "Banking", mktcap: 1500000 },
    { symbol: "ABSLAMC", sector: "Fintech", mktcap: 500 },
  ];

  it("largest same-sector names first, selected symbols excluded", () => {
    expect(selectSectorPeers(rows, ["TCS"], 3)).toEqual(["INFY", "WIPRO"]);
    expect(selectSectorPeers(rows, ["360ONE"], 5)).toEqual(["5PAISA", "ABSLAMC"]);
  });

  it("multi-sector arena interleaves each sector's largest peer", () => {
    const peers = selectSectorPeers(rows, ["TCS", "360ONE"], 4);
    expect(peers).toEqual(["INFY", "5PAISA", "WIPRO", "ABSLAMC"]);
    expect(peers).not.toContain("TCS");
    expect(peers).not.toContain("360ONE");
  });

  it("CompareTab consumes the helper instead of registry-order slicing", () => {
    const src = read("components/lab/CompareTab.tsx");
    expect(src).toContain("selectSectorPeers(rows, symbols, 5)");
    expect(src).not.toContain(".filter(s => sectors.includes(s.sector)");
  });
});

describe("P0-8 — Lab macro regime agrees with Overview", () => {
  it("unpriced-only portfolios report hasPricedPositions=false", () => {
    expect(computeMacroRegimeFit([{ sector: "IT", value: null }]).hasPricedPositions).toBe(false);
    expect(computeMacroRegimeFit([{ sector: "IT", value: 100 }]).hasPricedPositions).toBe(true);
  });

  it("IntelligenceTab gates its regime label on MACRO_REGIME like Overview", () => {
    const src = read("components/lab/IntelligenceTab.tsx");
    expect(src).toContain("MACRO_REGIME");
    expect(src).toContain("not established");
    expect(src).toContain("hasPricedPositions ? macroRegimeFit.");
    // No unconditional regime call next to the UNAVAILABLE overview.
    expect(src).not.toContain("{macroRegimeFit.label}\n          </div>\n          <div style={{ display: 'grid'");
  });
});

describe("P2-1/P2-3 — X-RAY sector rows are theme-aware and carry ₹", () => {
  it("sector rows are themed; the scenario value stays near-white on the dark card", () => {
    const src = read("components/portfolio/PortfolioXRay.tsx");
    // Sector rows sit on themed --bg-secondary chips: no hardcoded near-white.
    const sectorBlock = src.slice(src.indexOf("SECTOR ALLOCATION"), src.indexOf("Stress Testing"));
    expect(sectorBlock).not.toContain('color: "#F8FAFC"');
    expect(sectorBlock).toContain('color: "var(--text-primary)"');
    // The stress-scenario box sits on the always-dark card (rgba(17,24,39,0.85)):
    // var(--text-primary) is ~1.5:1 there in light themes; #F8FAFC is ~11:1.
    expect(src).toContain('fontSize: "16px", fontWeight: 800, color: "#F8FAFC"');
  });
});

describe("P1-4 — home counts name the screened universe", () => {
  it("observed counts render as a subset of the screened universe", () => {
    const lines = moversProvenanceLines(
      { derivation: "computed", universeObserved: 827, nseUniverse: null, moversDerivation: "computed", moversUniverseObserved: 827 },
      ["yahoo"],
      898,
    );
    expect(lines[0]).toContain("827 tracked symbols observed of 898 screened symbols");
    expect(lines[1]).toContain("827 tracked symbols observed of 898 screened symbols");
  });

  it("no screened universe -> the plain observed wording (unchanged)", () => {
    const lines = moversProvenanceLines(
      { derivation: "computed", universeObserved: 827, nseUniverse: null, moversDerivation: "computed", moversUniverseObserved: 827 },
      ["yahoo"],
    );
    expect(lines[0]).toContain("827 tracked symbols observed (");
    expect(lines[0]).not.toContain("screened symbols");
  });
});

describe("P1-7 — Pulse withheld-regime surfaces stay withheld", () => {
  it("consensus bar and prose hide when the regime is not established", () => {
    const src = read("app/pulse/page.tsx");
    expect(src).toContain("regimeNotEstablished");
    // pulse-remove-legacy-board (2027-01-01): the regime banner — and with it
    // the consensus bar and the council prose — left the page by the locked
    // broadsheet design. There is no consensus surface left to withhold, so
    // the pin flips to its ABSENCE (it must not come back, under a withheld
    // regime or otherwise); the page still hands Macro & Brief the fact of
    // whether the regime is established.
    expect(src).not.toContain("{!regimeNotEstablished && (");
    expect(src).not.toMatch(/consensus/i);
    expect(src).not.toContain("regimeRead");
    expect(src).toContain("regimeEstablished={!regimeNotEstablished}");
    // pulse-global-sectors (PR 2, 2027-01-01): the philosopher rotation-score
    // table left the merged Sectors tab by the locked mockup — there is no
    // score surface left to withhold, so the pin flips to its ABSENCE (the
    // scores must not come back, under a withheld regime or otherwise).
    expect(src).not.toContain("SECTOR_ROTATION");
    const sectors = read("components/pulse/SectorsTab.tsx");
    expect(sectors).not.toMatch(/hayek|friedman|keynes|forwardBias|keyMacroDriver/i);
  });

  it("macro card footer has no trailing middot on an empty trend", () => {
    // pulse-macro-deals-evidence: the indicator cards moved into the macro
    // tab's high-frequency table — the guard follows the new surface (an
    // empty as-of leaves no trailing separator).
    const src = read("lib/pulse/macroBrief.ts");
    expect(src).toContain("observed.asOf ? `${valueWithUnit} · ${observed.asOf}` : valueWithUnit");
  });
});

describe("P0-3 — stock header reconciles with the ledger card", () => {
  it("the header names the permanent record when one is rendered below", () => {
    const src = read("components/stock/StockPageClient.tsx");
    expect(src).toContain("hasLedgerVerdict");
    expect(src).toContain("ledger record below");
    const page = read("app/stock/[symbol]/page.tsx");
    expect(page).toContain("hasLedgerVerdict={showLedgerVerdict}");
  });
});

describe("P2-4 — /stocks carries P/B and ROE columns end to end", () => {
  it("pb/roce survive the slim wire round-trip and reach picker rows", () => {
    const row: SlimStockRow = {
      symbol: "TCS", name: "Tata Consultancy", sector: "IT", consensus: null,
      category: "No verdict", dataQuality: "seed", topBull: null, topBear: null,
      tension: null, tensionSpread: null, summaryScores: [],
      pe: 16.4, roe: 44, pb: 12.4, roce: 48, mktcap: 895400, de: 0.1, revcagr: 10, fcf: 40000,
    };
    const decoded = decodeSlimIndex(encodeSlimIndex([row]));
    expect(decoded[0].pb).toBe(12.4);
    expect(decoded[0].roce).toBe(48);
    expect(toScreenerRows(decoded)[0].pb).toBe(12.4);
  });

  it("StockTable renders P/B and ROE headers/cells", () => {
    const src = read("components/screener/StockTable.tsx");
    expect(src).toContain("<th>P/B</th>");
    expect(src).toContain("<th>ROE</th>");
    expect(src).toContain('data-label="P/B"');
    expect(src).toContain('data-label="ROE"');
  });
});

describe("P2-3/P2-7 — rupee sign and single-badge surfaces", () => {
  it("Holdings no longer spells Rs, Watchlist/Compare/Peers prefix ₹", () => {
    expect(read("components/lab/HoldingsTab.tsx")).not.toContain("'Rs '");
    expect(read("components/lab/WatchlistTab.tsx")).toContain("\\u20B9' + i.live.toLocaleString");
    expect(read("components/stock/PeerComparison.tsx")).toContain('"\\u20B9" + safeFixed(s.price, 2)');
  });

  it("commodity cards carry exactly one state badge (the price chip)", () => {
    const src = read("app/commodities/page.tsx");
    expect(src).not.toContain("⚡ LIVE");
    expect(src).toContain("ProvenanceChip state={chipStateForPresentation(cardState)}");
  });

  it("crypto pills only exist for categories in the served list", () => {
    const src = read("app/crypto/page.tsx");
    expect(src).toContain("presentCategories");
    expect(src).not.toContain("const sectors = ['All', 'Layer 1', 'DeFi', 'Stablecoins', ...");
  });

  it("BTC detail says Unavailable instead of blank Technical Edge boxes", () => {
    const src = read("components/crypto/CryptoDetailClient.tsx");
    expect(src).toContain("technicalEdge.length === 0");
    expect(src).toContain("no sourced on-chain or technical observations");
  });
});
