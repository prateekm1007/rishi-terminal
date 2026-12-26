/**
 * PR-W3.2/W3.3 (master brief, after #535) — fail-first.
 *
 *  W3.2 Margin of Safety: the X-Ray card labelled the portfolio's
 *       unrealized P&L RETURN ((value−cost)/cost) as "MARGIN OF SAFETY"
 *       with intrinsic-value verdicts ("Excellent — well below
 *       intrinsic value", "✓ Good") — a +22.7% paper gain presented as
 *       a valuation cushion vs fair value, which the component cannot
 *       compute (it has no fair-value input). The figure keeps its
 *       honest name: unrealized return vs cost basis.
 *  W3.3 Stress-test sign: positive scenarios (USDINR +10% → +4.0% on an
 *       IT book, Fed Cuts → +1.0%) rendered `Loss: 981` / `Loss: 245`
 *       because the signed impact was always printed through Math.abs
 *       under the word "Loss". The label follows the sign: Gain/Loss.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { stressImpactLabel } from "@/lib/portfolio/valuation";

describe("W3.3 — stress impact label follows the sign", () => {
  it("positive impact is a Gain (the brief's USDINR/Fed-Cuts cases)", () => {
    expect(stressImpactLabel(981)).toBe("Gain");
    expect(stressImpactLabel(245)).toBe("Gain");
  });

  it("negative impact is a Loss; zero is neither", () => {
    expect(stressImpactLabel(-12800)).toBe("Loss");
    expect(stressImpactLabel(0)).toBe("No change");
  });
});

describe("W3.2 — no intrinsic-value claim without a fair value", () => {
  const src = readFileSync("components/portfolio/PortfolioXRay.tsx", "utf8");

  it("the card is labelled by what it computes: unrealized return vs cost", () => {
    expect(src).toContain("UNREALIZED RETURN");
    expect(src).not.toContain("MARGIN OF SAFETY");
    expect(src).not.toContain("well below intrinsic value");
    expect(src).not.toContain("safety margin");
    expect(src).not.toContain("marginOfSafety");
  });

  it("stress amounts render through the sign-aware label, never a bare 'Loss: Math.abs'", () => {
    expect(src).toContain("stressImpactLabel");
    expect(src).not.toContain("Loss: {Math.abs");
  });
});
