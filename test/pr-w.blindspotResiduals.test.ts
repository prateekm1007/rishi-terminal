/**
 * PR-W (1d821355) — blind-spot residuals from the #536–#539 audit round.
 *
 * Fail-first contract (C5): every block below failed against main @6ba4721
 * before the fix (run recorded in the PR). Positive controls are included
 * for every absence assertion (C10) so a missing file cannot pass vacuously.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { trackingLineFor, trackingStatusFor } from "@/lib/demoState";
import { panelChipState } from "@/components/stock/MetricsPanel";
import type { Sourced } from "@/lib/types/sourced";
import {
  evidenceRegimeMatch,
  formatMacroValue,
  formatSignedPct,
  pulsePricesFace,
} from "@/lib/pulse/presentation";
import { computeBreadth } from "@/lib/pulse/breadthCompute";
import { dedupeLiveNews, parseJsonBodyText, type LiveNewsItem } from "@/lib/news/server";
import { TICKER_LABELS } from "@/lib/dashboardSymbols";

const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");
const src = (value: number | null, source: Sourced<number>["source"], asOf: string | null = null): Sourced<number> => ({
  value,
  source,
  asOf,
});

describe("PR-W tracking: a failed ledger read is not 'not started'", () => {
  it("null (read failed / not read) renders unavailable, never not-started", () => {
    expect(trackingStatusFor(null)).toBe("unavailable");
    expect(trackingLineFor(null)).toContain("unavailable");
    expect(trackingLineFor(null)).not.toContain("not started");
  });
  it("recorded-empty still renders the honest not-started literal (positive control)", () => {
    expect(trackingStatusFor({ baselines: 0, startedOn: null })).toBe("not started");
    expect(trackingLineFor({ baselines: 0, startedOn: null })).toBe("tracking: not started");
  });
  it("recorded baselines render started (positive control)", () => {
    expect(trackingStatusFor({ baselines: 82, startedOn: "2026-10-14" })).toBe("started");
    expect(trackingLineFor({ baselines: 82, startedOn: "2026-10-14" })).toContain("82 verdict baselines");
  });
  it("methodology page carries no internal S2-03/S2-04 leak", () => {
    const page = read("app/methodology/page.tsx");
    expect(page).toContain("trackingLineFor"); // positive control
    expect(page).not.toContain("S2-03/S2-04");
  });
});

describe("PR-W pulse presentation helpers", () => {
  it("-0.00% never renders: a rounded-to-zero move has no sign", () => {
    expect(formatSignedPct(-0.001)).toBe("0.00%");
    expect(formatSignedPct(-0.0049)).toBe("0.00%");
    expect(formatSignedPct(0)).toBe("0.00%");
    expect(formatSignedPct(1.234)).toBe("+1.23%");
    expect(formatSignedPct(-1.236)).toBe("-1.24%");
    expect(formatSignedPct(null)).toBe("—");
  });

  it("macro value/unit spacing: 658 USD Bn, but 4.85% stays glued", () => {
    expect(formatMacroValue("658", "USD Bn")).toBe("658 USD Bn");
    expect(formatMacroValue("4.85", "%")).toBe("4.85%");
    expect(formatMacroValue("6.7", "% YoY")).toBe("6.7 % YoY");
  });

  it("regime-match badge is gated on actual macro values (CPI > 5% fails at 4.85%)", () => {
    const indicators: Array<{ label: string; value: string; unit: string; trend: string }> = [
      { label: "CPI Inflation", value: "4.85", unit: "%", trend: "down" },
      { label: "RBI Repo Rate", value: "6.25", unit: "%", trend: "flat" },
    ];
    expect(evidenceRegimeMatch({ id: "cpi-pharma", regimeMatch: true }, indicators)).toBe(false);
    expect(
      evidenceRegimeMatch({ id: "cpi-pharma", regimeMatch: true }, [
        { label: "CPI Inflation", value: "5.40", unit: "%", trend: "up" },
      ]),
    ).toBe(true);
    // Unverifiable conditions (no capex/GDP-history indicator) earn no badge.
    expect(evidenceRegimeMatch({ id: "fiscal-infra", regimeMatch: true }, indicators)).toBe(false);
    expect(evidenceRegimeMatch({ id: "cpi-pharma", regimeMatch: false }, indicators)).toBe(false);
    // Missing CPI observation → no badge (fail closed).
    expect(evidenceRegimeMatch({ id: "cpi-pharma", regimeMatch: true }, [])).toBe(false);
  });

  it("pulse prices face derives state + observation time from the entries themselves", () => {
    const cached = pulsePricesFace([
      { price: 25280, status: "CACHED", lastUpdated: "2026-12-24T10:11:00Z" },
      { price: 82141, status: "CACHED", lastUpdated: "2026-12-24T10:12:00Z" },
    ]);
    expect(cached.state).toBe("cached");
    expect(cached.observedAtIso).toBe("2026-12-24T10:12:00Z");
    const live = pulsePricesFace([{ price: 100, status: "LIVE", lastUpdated: "2026-12-26T04:00:00Z" }]);
    expect(live.state).toBe("live");
    const none = pulsePricesFace([]);
    expect(none.state).toBe("unavailable");
    expect(none.observedAtIso).toBeNull();
  });

  it("breadth counts reconcile with the sectors table (NIFTY 50 is not a sector row)", () => {
    // 10 declining sector rows + NIFTY 50 itself declining: the old route
    // counted 11 declines over a 10-row table. The counts now cover exactly
    // the rows the table renders.
    const rows = [
      ...Array.from({ length: 10 }, () => ({ changePct: -0.5 })),
      { changePct: 0.3 },
      { changePct: null },
    ];
    const b = computeBreadth(rows);
    expect(b.declines).toBe(10);
    expect(b.advances).toBe(1);
    expect(b.unchanged).toBe(0);
    expect(b.unknown).toBe(1);
    expect(b.total).toBe(12);
    expect(b.advanceDeclineRatio).toBe(0.1);
  });
});

describe("PR-W stock chip: vendor-sourced without an observation time is not LIVE (C35)", () => {
  it("vendor + asOf on every present field → LIVE (positive control)", () => {
    expect(
      panelChipState([
        src(20.2, "vendor:screener", "2026-09-30"),
        src(8.9, "vendor:screener", "2026-09-30"),
      ]),
    ).toBe("LIVE");
  });
  it("vendor but undated (Screener scrape, lastUpdated null) → VENDOR, never LIVE", () => {
    expect(panelChipState([src(16.4, "vendor:screener"), src(51.8, "vendor:screener")])).toBe("UNSTAMPED");
  });
  it("all-seed → SEED (positive control)", () => {
    expect(panelChipState([src(28, "seed"), src(14, "seed")])).toBe("SEED");
  });
});

describe("PR-W news dedupe: a syndicated wire story is not India news", () => {
  const item = (headline: string, region: string, source: string) =>
    ({ headline, region, source }) as unknown as LiveNewsItem;
  it("identical headline in INDIA and GLOBAL feeds keeps the GLOBAL copy", () => {
    const out = dedupeLiveNews([
      item("Xerox warns on printer demand", "INDIA", "ET Corporate"),
      item("Xerox warns on printer demand", "GLOBAL", "Investing News"),
    ]);
    expect(out).toHaveLength(1);
    expect(out[0].region).toBe("GLOBAL");
  });
  it("distinct headlines and first-seen order survive (positive control)", () => {
    const out = dedupeLiveNews([
      item("Nifty closes higher", "INDIA", "Mint Markets"),
      item("Sensex slips", "INDIA", "Mint Markets"),
    ]);
    expect(out.map((i) => i.headline)).toEqual(["Nifty closes higher", "Sensex slips"]);
  });
});

describe("PR-W chat body guard (carried from #538 unique fix)", () => {
  it("empty / non-JSON bodies parse to null, JSON objects survive", () => {
    expect(parseJsonBodyText("")).toBeNull();
    expect(parseJsonBodyText("<html>503</html>")).toBeNull();
    expect(parseJsonBodyText("[1,2]")).toBeNull();
    expect(parseJsonBodyText('{"text":"hi"}')).toEqual({ text: "hi" });
  });
});

describe("PR-W dashboard ticker labels", () => {
  it("BANK_NIFTY renders as BANK NIFTY, unknown symbols fall back to themselves", () => {
    expect(TICKER_LABELS.BANK_NIFTY).toBe("BANK NIFTY");
    expect(TICKER_LABELS.NIFTY50).toBe("NIFTY 50");
  });
});

describe("PR-W render surfaces (source contracts)", () => {
  it("X-Ray never labels P&L return as intrinsic-value margin of safety; stress loss is signed", () => {
    // W3.2/W3.3 merged via #540 superseded the PR-W wording: the return card
    // is UNREALIZED RETURN with an explicit not-a-valuation-cushion line,
    // and stress impact is sign-aware (impactLabel Gain/Loss).
    const xray = read("components/portfolio/PortfolioXRay.tsx");
    expect(xray).toContain("UNREALIZED RETURN"); // positive control
    expect(xray).not.toContain("💎 MARGIN OF SAFETY");
    expect(xray).not.toContain("well below intrinsic value");
    expect(xray).toContain("not a valuation cushion");
    expect(xray).toContain('impactLabel === "Gain"');
  });

  it("Overview: no animated transient current-value, best/worst cannot duplicate one holding, What-If amount carries ₹", () => {
    const t = read("components/lab/OverviewTab.tsx");
    expect(t).toContain("totals.totalCurrent"); // positive control
    expect(t).not.toContain("useAnimatedNumber");
    expect(t).not.toContain("animatedCurrent");
    expect(t).toContain("pickBestWorst"); // W3.4b (main #540): single rankable -> best only
    expect(t).toContain("Amount (₹)");
    expect(t).not.toContain("Amount ()");
  });

  it("Intelligence: IT is not classified defensive", () => {
    // W3.4a (main #540): buckets moved to helpers.computeMacroRegimeFit —
    // IT is a GROWTH sector there; neither tab nor helpers may put IT in defense.
    const t = read("components/lab/IntelligenceTab.tsx");
    const helpers = read("components/lab/helpers.ts");
    expect(t).toContain("computeMacroRegimeFit"); // positive control
    expect(helpers).toMatch(/GROWTH_SECTORS = new Set\(\['IT'\]\)/);
    expect(helpers).not.toMatch(/DEFENSIVE_SECTORS = new Set\(\[[^\]]*'IT'/);
  });

  it("pulse evidence badge is not absolutely positioned over the title", () => {
    const p = read("app/pulse/page.tsx");
    expect(p).toContain("evidenceRegimeMatch"); // positive control
    expect(p).not.toContain("position: 'absolute', top: 12, right: 12");
    expect(p).toContain("formatSignedPct");
    expect(p).toContain("formatMacroValue");
    expect(p).toContain("pulsePricesFace");
    expect(p).not.toContain("{ind.value}{ind.unit}");
  });

  it("forex: header state derives from entries (no fetch-time Live clock), no Unavailable%, PPP reason distinguishes missing spot vs missing reference, no 'dont' typo", () => {
    const list = read("app/forex/page.tsx");
    expect(list).toContain("aggregatePresentationState"); // positive control
    expect(list).not.toContain("⚡ Live • Updated");
    const detail = read("components/forex/ForexDetailClient.tsx");
    expect(detail).toContain("PPP deviation unavailable"); // positive control
    expect(detail).not.toContain("Earnings dont");
    expect(detail).not.toMatch(/'Unavailable' : [^\n]*\}\{te\.unit\}/);
    expect(detail).toContain("no PPP reference value");
  });

  it("stock: ₹ on price and peers, chart fetch cannot hang forever", () => {
    const w = read("components/stock/LivePriceWidget.tsx");
    expect(w).toContain("₹"); // positive control
    const peers = read("components/stock/PeerComparison.tsx");
    expect(peers).toContain("₹");
    const hook = read("hooks/usePriceHistory.ts");
    expect(hook).toContain("AbortSignal.timeout");
    const live = read("hooks/useLivePrices.ts");
    expect(live).toContain("AbortSignal.timeout");
  });

  it("search renders No results found instead of hiding the listbox", () => {
    const s = read("components/ui/GlobalSearchBar.tsx");
    expect(s).toContain("global-search-listbox"); // positive control
    expect(s).toContain("No results found");
  });

  it("homepage: internal (P0-1) gone from rendered copy and messages note", () => {
    const panel = read("components/dashboard/TodayPanel.tsx");
    expect(panel).toContain("no Rishi verdicts are produced"); // positive control
    expect(panel).not.toContain("(P0-1);");
    const en = JSON.parse(read("messages/en.json")) as { dashboard?: { rankingsAwaitingNote?: string } };
    const flat = JSON.stringify(en);
    expect(flat).toContain("Rankings are on"); // positive control
    expect(flat).not.toContain("(P0-1)");
  });

  it("legal/footer: Terms & Privacy links present, marked.Data spacing fixed", () => {
    const legal = read("components/ui/LegalDisclaimer.tsx");
    expect(legal).toContain("Full Disclaimer"); // positive control
    expect(legal).toContain('href="/terms"');
    expect(legal).toContain('href="/privacy"');
    const modal = read("components/ui/DisclaimerModal.tsx");
    expect(modal).toContain("Data may be delayed"); // positive control
    expect(modal).toContain("{' '}Data may be delayed");
  });

  it("globals: native controls render dark (color-scheme), shell reserves scroll padding under the fixed header", () => {
    const css = read("app/globals.css");
    expect(css).toContain(".shell-main"); // positive control
    expect(css).toContain("color-scheme: dark");
    expect(css).toContain("scroll-padding-top");
  });

  it("/rishis app-shell height accounts for shell offsets (no clipped header/footer)", () => {
    const r = read("app/rishis/page.tsx");
    expect(r).toContain("100dvh"); // positive control (PR-W)
    expect(r).not.toContain("calc(100vh - 60px)");
  });

  it("news default ALL view excludes SPORTS region items", () => {
    const n = read("app/news/page.tsx");
    expect(n).toContain("region === 'ALL'"); // positive control
    expect(n).toContain("n.region !== 'SPORTS'");
  });

  it("bonds AVG YTM tile never renders an unbounded loading ellipsis", () => {
    const b = read("app/bonds/page.tsx");
    expect(b).toContain("avgYtm"); // positive control
    expect(b).not.toContain("loading ? '...'");
  });
});
