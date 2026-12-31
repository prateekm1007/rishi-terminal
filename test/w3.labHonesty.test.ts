/**
 * PR-W3 (master brief, /lab residuals after #534/#535) — fail-first.
 *
 * Residuals pinned here (each RED on the pre-W3 tree):
 *  W3.4a IT classified "100% Defensive": IntelligenceTab's macro-regime
 *        fit put the IT sector in the DEFENSIVE bucket, so a pure-TCS
 *        portfolio read "Defensive (Growth slowdown hedge)". IT is
 *        export-led growth exposure — its own bucket.
 *  W3.4b Duplicate best/worst: with exactly one rankable holding the
 *        same position rendered as both ▲ best and ▼ worst.
 *  W3.4c What-If "Amount ()": the currency placeholder was empty.
 *  W3.4d Transient current value: the hero animated 0 -> total over
 *        650ms (and rendered before the stored portfolio loaded), so
 *        intermediate wrong figures (e.g. 2,424 for a 24,537 book) were
 *        user-visible. No count-up on a financial total; '—' until the
 *        portfolio is loaded AND every position is priced.
 *  W3.1r Score fabrication: a null consensus (seed/no-verdict rows)
 *        rendered as a hard `0` score (HoldingsTab column + OverviewTab
 *        weighted average). Unknown score renders '—' / null.
 *
 * W3.2/W3.3 (X-Ray margin-of-safety label, stress-test Gain/Loss sign)
 * land after #535 merges (it owns PortfolioXRay's cost-basis fix);
 * see the closing report. The holdings loading leak itself (unpriced
 * position showing cost as LTP/0.00%) was fixed by #534's valuePosition
 * and is re-pinned by test/portfolioNullHonesty.test.ts.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { computeMacroRegimeFit, pickBestWorst } from "@/components/lab/helpers";

describe("W3.4a — macro regime fit: IT is growth exposure, not defensive", () => {
  it("a pure-IT (TCS) portfolio is 100% growth, 0% defensive", () => {
    const fit = computeMacroRegimeFit([{ sector: "IT", value: 24537 }]);
    expect(fit.defensive).toBe(0);
    expect(fit.growth).toBe(100);
    expect(fit.label).toContain("Growth");
  });

  it("FMCG/Pharma remain defensive; Banking/Energy remain cyclical", () => {
    const fit = computeMacroRegimeFit([
      { sector: "FMCG", value: 4000 },
      { sector: "Pharma", value: 1000 },
      { sector: "Banking", value: 3000 },
      { sector: "Energy", value: 2000 },
    ]);
    expect(fit.defensive).toBe(50);
    expect(fit.cyclical).toBe(50);
    expect(fit.growth).toBe(0);
  });

  it("unpriced positions (value null) carry no weight in any bucket", () => {
    const fit = computeMacroRegimeFit([
      { sector: "IT", value: null },
      { sector: "FMCG", value: 10000 },
    ]);
    expect(fit.defensive).toBe(100);
    expect(fit.growth).toBe(0);
  });

  it("empty / all-unpriced portfolio is Neutral 0/0/0, never a fake tilt", () => {
    const fit = computeMacroRegimeFit([{ sector: "IT", value: null }]);
    expect(fit).toMatchObject({ cyclical: 0, defensive: 0, growth: 0, label: "Neutral" });
  });

  it("IntelligenceTab renders the growth bucket and no longer lists IT as defensive", () => {
    const src = readFileSync("components/lab/IntelligenceTab.tsx", "utf8");
    expect(src).not.toContain("IT, Pharma, FMCG, Healthcare, Staples");
    expect(src).toContain("computeMacroRegimeFit");
    expect(src).toContain("growth");
  });
});

describe("W3.4b — best/worst never name the same holding twice", () => {
  const pos = (symbol: string, plPct: number | null) => ({ symbol, plPct });

  it("single rankable holding: best only, worst undefined", () => {
    const { best, worst } = pickBestWorst([pos("TCS", 22.7)]);
    expect(best?.symbol).toBe("TCS");
    expect(worst).toBeUndefined();
  });

  it("two holdings: distinct best and worst", () => {
    const { best, worst } = pickBestWorst([pos("TCS", 22.7), pos("INFY", -3.1)]);
    expect(best?.symbol).toBe("TCS");
    expect(worst?.symbol).toBe("INFY");
  });

  it("null P&L rows are unrankable; empty input ranks nothing", () => {
    expect(pickBestWorst([pos("TCS", null)])).toEqual({ best: undefined, worst: undefined });
    expect(pickBestWorst([])).toEqual({ best: undefined, worst: undefined });
  });
});

describe("W3.4c/d + W3.1r — Overview/Holdings rendering honesty (source pins)", () => {
  const overview = readFileSync("components/lab/OverviewTab.tsx", "utf8");
  const holdings = readFileSync("components/lab/HoldingsTab.tsx", "utf8");

  it("What-If amount carries its currency", () => {
    // The legacy OverviewTab simulator (which rendered the literal "Amount (₹)"
    // label) was removed 2026-12-31 — the B.1 What-If Shield is the one
    // simulator, and it carries the currency through formatINR(toPaise(…)).
    const b1 = readFileSync("components/lab/v81/OverviewB1.tsx", "utf8");
    expect(overview).not.toContain("Amount ()");
    expect(b1).toContain("formatINR(toPaise(wfAmount)");
  });

  it("no animated count-up on CURRENT VALUE (no transient wrong totals)", () => {
    expect(overview).not.toContain("animatedCurrent");
    expect(overview).not.toContain("useAnimatedNumber(totals.totalCurrent");
  });

  it("null consensus is never fabricated as a 0 score", () => {
    expect(overview).not.toContain("row?.consensus ?? 0");
    expect(holdings).not.toContain("row?.consensus ?? 0");
    expect(holdings).toContain("h.score === null");
  });

  it("Overview hero renders '—' for the portfolio score when nothing is scored", () => {
    expect(overview).toContain("totals.avgScore === null");
  });
});
