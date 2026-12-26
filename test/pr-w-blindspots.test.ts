/**
 * PR-W blind-spot residuals (founder audit directions #536–#539, Step 2).
 * Fail-first: every case below was RED against main @ 6ba4721 before the
 * PR-W fixes and GREEN after. Pure helpers are imported directly; UI-only
 * surfaces use the repo's source-contract style (positive control pinned
 * alongside each absence check, C10).
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { stressMoveLabel, bestWorstOf, sectorRegimeBucket } from "@/lib/lab/prWFace";
import { scoreColor, scoreLabel } from "@/components/lab/helpers";
import { evidenceRegimeMatches, fmtSignedPct, valueUnitLabel } from "@/lib/pulse/regimeGate";
import { classifyBreadth } from "@/lib/pulse/breadthClassify";
import { isSportsNews, marketImpactFor, newsRegionFor } from "@/lib/news/relevance";
import { readJsonBody, CHAT_UNAVAILABLE_MESSAGE } from "@/lib/chat/safeBody";
import { panelChipState } from "@/components/stock/MetricsPanel";
import { MACRO_INDICATORS } from "@/data/economyPlus/macroData";

const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");

describe("PR-W.1 Portfolio X-Ray: margin of safety is never the P&L return", () => {
  it("stress moves are labelled Gain/Loss by sign (USDINR +10% is a gain, not a Loss)", () => {
    expect(stressMoveLabel(400)).toBe("Gain");
    expect(stressMoveLabel(-400)).toBe("Loss");
    expect(stressMoveLabel(0)).toBe("No change");
  });

  it("X-Ray renders Margin of Safety as Unavailable without a fair value, and never calls the P&L return a safety margin", () => {
    const src = read("components/portfolio/PortfolioXRay.tsx");
    expect(src).toContain("MARGIN OF SAFETY");
    expect(src).toContain("Unavailable");
    expect(src).not.toContain("well below intrinsic value");
    expect(src).not.toContain("(totalValue - totalCost) / totalCost");
    expect(src).toContain("stressMoveLabel");
  });
});

describe("PR-W.1 Overview: no transient animated total, no duplicate best/worst, currency labelled", () => {
  it("a single holding is never both best and worst", () => {
    const rows = [{ symbol: "TCS", plPct: 22.7 }];
    const { best, worst } = bestWorstOf(rows);
    expect(best?.symbol).toBe("TCS");
    expect(worst).toBeNull();
    const two = bestWorstOf([
      { symbol: "TCS", plPct: 22.7 },
      { symbol: "INFY", plPct: -3.1 },
    ]);
    expect(two.best?.symbol).toBe("TCS");
    expect(two.worst?.symbol).toBe("INFY");
  });

  it("Overview shows the exact current value (no count-up through wrong intermediates) and a currency in What-If", () => {
    const src = read("components/lab/OverviewTab.tsx");
    expect(src).not.toContain("useAnimatedNumber");
    expect(src).not.toContain("Amount ()");
    expect(src).toContain("Amount (₹)");
    expect(src).toContain("bestWorstOf");
  });
});

describe("PR-W.1 Intelligence: IT is not classified defensive", () => {
  it("TCS (IT) buckets neutral — never 100% Defensive for a one-stock IT book", () => {
    expect(sectorRegimeBucket("IT")).toBe("neutral");
    expect(sectorRegimeBucket("FMCG")).toBe("defensive");
    expect(sectorRegimeBucket("Banking")).toBe("cyclical");
    const src = read("components/lab/IntelligenceTab.tsx");
    expect(src).toContain("sectorRegimeBucket");
  });

  it("null scores label as No verdict, never a conviction word (ported from #538)", () => {
    expect(scoreLabel(null)).toBe("No verdict");
    expect(scoreColor(null)).toBe("var(--text-muted)");
  });
});

describe("PR-W.2 Pulse evidence: regime badge gated on actual macro values", () => {
  it("CPI > 5% card does not match when CPI is 4.85%", () => {
    expect(evidenceRegimeMatches("cpi-pharma", MACRO_INDICATORS)).toBe(false);
    const hot = MACRO_INDICATORS.map((i) =>
      i.label === "CPI Inflation" ? { ...i, value: "5.40" } : i,
    );
    expect(evidenceRegimeMatches("cpi-pharma", hot)).toBe(true);
  });

  it("cards whose condition no indicator can establish never badge", () => {
    expect(evidenceRegimeMatches("fiscal-infra", MACRO_INDICATORS)).toBe(false);
    expect(evidenceRegimeMatches("late-cycle-quality", MACRO_INDICATORS)).toBe(false);
  });

  it("the badge is not absolutely positioned over the card title (clipping)", () => {
    const src = read("app/pulse/page.tsx");
    expect(src).toContain("evidenceRegimeMatches");
    expect(src).not.toContain("position: 'absolute', top: 12, right: 12");
  });
});

describe("PR-W.2 Pulse overview/breadth formatting honesty", () => {
  it("-0.00% never renders; a rounded zero is +0.00%", () => {
    expect(fmtSignedPct(-0.001)).toBe("+0.00%");
    expect(fmtSignedPct(0)).toBe("+0.00%");
    expect(fmtSignedPct(-1.234)).toBe("-1.23%");
    expect(fmtSignedPct(null)).toBe("—");
  });

  it("658 USD Bn carries its space; % units stay attached", () => {
    expect(valueUnitLabel("658", "USD Bn")).toBe("658 USD Bn");
    expect(valueUnitLabel("4.85", "%")).toBe("4.85%");
  });

  it("pulse page uses the shared formatter, $-prices BTC, and shows the breadth as-of stamp", () => {
    const src = read("app/pulse/page.tsx");
    expect(src).toContain("fmtSignedPct");
    expect(src).toContain("valueUnitLabel");
    // the breadth API's generatedAt must reach the rendered page (a stale
    // Saturday snapshot may not pose as live without its stamp)
    expect(src).toContain("breadth?.generatedAt");
    expect(src).toMatch(/\$'\s*\+|'\$' \+|`\$\{/);
    // no raw signed-percent concatenation left to render -0.00%
    expect(src).not.toMatch(/\.toFixed\(2\) \+ '%'/);
  });

  it("breadth buckets count exactly the sector rows rendered beside them (DECLINING == declining sector rows)", () => {
    const sectors = [
      { percentChange: 0.5 }, { percentChange: -0.2 }, { percentChange: -1.1 },
      { percentChange: 0 }, { percentChange: null }, { percentChange: 2.0 },
    ];
    const b = classifyBreadth(sectors);
    expect(b.advances).toBe(2);
    expect(b.declines).toBe(2);
    expect(b.unchanged).toBe(1);
    expect(b.unknown).toBe(1);
    expect(b.total).toBe(6);
    expect(b.advances + b.declines + b.unchanged + b.unknown).toBe(b.total);
  });
});

describe("PR-W.3 Forward-return reconciliation + internal-code leaks on /", () => {
  it("/methodology carries no S2-03/S2-04 leak and regenerates on the home cadence", () => {
    const src = read("app/methodology/page.tsx");
    expect(src).not.toContain("S2-03/S2-04");
    expect(src).toContain("export const revalidate = 60");
  });

  it("the rendered verdicts-empty line on / carries no (P0-1) internal code", () => {
    const src = read("components/dashboard/TodayPanel.tsx");
    expect(src).not.toContain("produced (P0-1)");
    expect(src).toContain("Forward-return tracking:");
  });

  it("the homepage news pick excludes sports items (Market Intelligence is markets, not cricket)", () => {
    const src = read("app/page.tsx");
    expect(src).toContain("isSportsNews");
    expect(isSportsNews({ region: "SPORTS", category: "Cricket" })).toBe(true);
    expect(isSportsNews({ region: "INDIA", category: "Markets" })).toBe(false);
  });
});

describe("PR-W.3 News relevance: no BULLISH cricket, no Xerox in India", () => {
  it("sports items never carry a market impact verdict", () => {
    expect(marketImpactFor({ region: "SPORTS", category: "Cricket", impact: "POSITIVE" })).toBe("NEUTRAL");
    expect(marketImpactFor({ region: "INDIA", category: "Markets", impact: "POSITIVE" })).toBe("POSITIVE");
  });

  it("a Xerox headline from an India feed is GLOBAL without an India cue, INDIA with one", () => {
    expect(newsRegionFor("Xerox shares fall after weak forecast", "INDIA")).toBe("GLOBAL");
    expect(newsRegionFor("Nifty closes at record high as Xerox India lists on NSE", "INDIA")).toBe("INDIA");
    expect(newsRegionFor("Sensex rallies on earnings", "INDIA")).toBe("INDIA");
  });

  it("the /news card never chips a sports item BULLISH/BEARISH regardless of stored impact", () => {
    const src = read("app/news/page.tsx");
    expect(src).toContain("isSportsNews");
    expect(src).toMatch(/isSportsNews\(news\)[\s\S]{0,200}news\.neutral/);
  });

  it("the static sports feed carries no POSITIVE market impact", () => {
    const src = read("data/news/index.ts");
    const sports = src.split("\n").filter((l) => l.includes("region:'SPORTS'"));
    expect(sports.length).toBeGreaterThan(0);
    for (const line of sports) expect(line).not.toContain("impact:'POSITIVE'");
  });
});

describe("PR-W.3 Chat JSON guard (ported from #538, extended to WisdomChat)", () => {
  it("an unparseable body reads as unavailable, never a parser message", async () => {
    const bad = { json: async () => { throw new SyntaxError("Unexpected token < in JSON"); } };
    expect(await readJsonBody(bad)).toBeNull();
    const good = { json: async () => ({ text: "hello" }) };
    expect(await readJsonBody(good)).toEqual({ text: "hello" });
    expect(CHAT_UNAVAILABLE_MESSAGE).not.toMatch(/json|gemini|unexpected/i);
  });

  it("WisdomChat routes its body through the guard", () => {
    expect(read("components/stock/WisdomChat.tsx")).toContain("readJsonBody");
  });
});

describe("PR-W.3 Global search: empty result is an explicit state", () => {
  it("renders No results found instead of hiding the listbox", () => {
    const src = read("components/ui/GlobalSearchBar.tsx");
    // discriminating strings: the JSX empty-state text and the dropdown
    // condition (a comment mentioning "No results found" must not pass)
    expect(src).toContain("No results found for");
    expect(src).toContain("results.length > 0 || searched");
    expect(src).toMatch(/role="option"[\s\S]{0,300}No results found for/);
  });
});

describe("PR-W.3 Forex detail honesty", () => {
  it("no 'Earnings dont' typo and no Unavailable% rendering", () => {
    const src = read("components/forex/ForexDetailClient.tsx");
    expect(src).not.toContain("Earnings dont");
    expect(src).toContain("Earnings don't");
    expect(src).not.toMatch(/'Unavailable'[^}]*\}\{te\.unit\}/);
  });

  it("the PPP unavailable message names the actually-missing input", () => {
    const src = read("components/forex/ForexDetailClient.tsx");
    expect(src).toContain("no PPP fair-value observation");
    expect(src).toContain("observedPrice(");
  });

  it("/forex header claims Live only with a genuine live spot; the cross count counts INR pairs", () => {
    const src = read("app/forex/page.tsx");
    expect(src).toContain("liveSpotCount");
    expect(src).toContain("inrPairCount");
  });
});

describe("PR-W.3 Stock detail honesty", () => {
  it("price and peers carry ₹", () => {
    expect(read("components/stock/LivePriceWidget.tsx")).toContain("₹");
    expect(read("components/stock/PeerComparison.tsx")).toContain("₹");
  });

  it("a vendor chip without an observation stamp is never panel LIVE", () => {
    const vendorNoAsOf = [
      { value: 20.2, source: "vendor:screener" as const, asOf: null },
      { value: 8.9, source: "vendor:screener" as const, asOf: null },
    ];
    expect(panelChipState(vendorNoAsOf)).not.toBe("LIVE");
    const vendorAsOf = vendorNoAsOf.map((f) => ({ ...f, asOf: "2026-06-15" }));
    expect(panelChipState(vendorAsOf)).toBe("LIVE");
  });

  it("Technical Indicators never hardcodes a green LIVE pill over daily bars — the pill carries the API source/as-of", () => {
    const src = read("components/stock/TechnicalIndicators.tsx");
    expect(src).not.toContain("}}>LIVE</span>");
    expect(src).toContain("lastUpdated");
    const hook = read("hooks/useTechnicalData.ts");
    expect(hook).toContain("source");
    expect(hook).toContain("lastUpdated");
  });

  it("chart history fetches are time-bounded so LOADING cannot stick forever", () => {
    const src = read("hooks/usePriceHistory.ts");
    expect(src).toMatch(/TIMEOUT|setTimeout/);
    expect(src).toContain("ctrl.abort()");
  });

  it("the batch price fetch is time-bounded (bonds AVG YTM dots cannot spin forever)", () => {
    expect(read("hooks/useLivePrices.ts")).toContain("AbortSignal.timeout");
    const bonds = read("app/bonds/page.tsx");
    expect(bonds).not.toMatch(/loading \? '\.\.\.'/);
  });
});

describe("PR-W.3 Legal/UI residuals", () => {
  it("the persistent footer links Terms & Privacy", () => {
    const src = read("components/ui/LegalDisclaimer.tsx");
    expect(src).toContain('href="/terms"');
    expect(src).toContain('href="/privacy"');
  });

  it("marked.Data missing space is fixed (explicit JSX space in the modal)", () => {
    const src = read("components/ui/DisclaimerModal.tsx");
    expect(src).not.toMatch(/\{sourceLine\}\s*\n\s*Data may be/);
    expect(src).toContain("Data may be delayed");
  });

  it("/stocks inputs are styled dark inline — no raw white utility left", () => {
    expect(read("components/screener/StockTable.tsx")).not.toContain("bg-white");
  });

  it("/rishis height arithmetic matches the shell offsets (no clipped header)", () => {
    const src = read("app/rishis/page.tsx");
    expect(src).not.toContain("100vh - 60px");
    expect(src).toContain("scrollMarginTop");
  });

  it("/pricing header carries a sticky-offset guard", () => {
    expect(read("app/pricing/page.tsx")).toContain("scrollMarginTop");
  });

  it("the stored-theme script clears the retired toggle state (ported from #538)", () => {
    expect(read("app/layout.tsx")).toContain("removeItem('rishi.theme')");
  });
});
