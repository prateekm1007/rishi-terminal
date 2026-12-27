/**
 * Task 3 (coder directions, 2026-12-27) — the FALSE "Strong Consensus".
 *
 * THE LIVE DEFECT: components/lab/OverviewTab.tsx:196 built each holding's
 * spread as `row?.tensionSpread ?? 0`. The verdict gate (F007/D1) sets
 * `tensionSpread` to null whenever it suppresses the consensus — which is
 * every seed-quality row — so the coalesce turned "not observed" into a
 * measured 0, `spreadObserved` counted every holding, the average spread
 * came out 0 and the portfolio panel declared **"Strong Consensus — The
 * Council largely agrees. Your portfolio has coherent philosophy and
 * consistent conviction."** over holdings the council never scored. The
 * guard that was supposed to suppress the panel was made unreachable by
 * the `?? 0` two lines above it.
 *
 * Contract (C1 / rule 16 / C36):
 *   - an unscored holding contributes NO observation;
 *   - no observation anywhere → no council verdict (rendered as an
 *     explicit "No Council Verdict" state, not a hidden panel);
 *   - a REAL spread of 0 IS an observation and still counts;
 *   - a null spread never drags the average toward zero.
 */
import { describe, expect, it } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import {
  computePortfolioCouncil,
  type CouncilHoldingView,
} from "@/lib/lab/portfolioCouncil";
import { CouncilVerdictCard } from "@/components/lab/CouncilVerdictCard";
import { LanguageProvider, type Messages } from "@/lib/language";
import { overview } from "@/messages/en.json";

const unscored = (): CouncilHoldingView => ({
  topBull: null,
  topBear: null,
  tensionSpread: null,
});

const scored = (spread: number): CouncilHoldingView => ({
  topBull: "Warren Buffett",
  topBear: "George Soros",
  tensionSpread: spread,
});

function renderCard(reading: ReturnType<typeof computePortfolioCouncil>): string {
  const shell: Record<string, Messages> = { overview };
  const Provider = LanguageProvider as unknown as React.FC<{
    shell: Record<string, Messages>;
    children?: React.ReactNode;
  }>;
  return renderToStaticMarkup(
    React.createElement(
      Provider,
      { shell },
      React.createElement(CouncilVerdictCard, { reading }),
    ),
  );
}

describe("Task 3 — an unscored holding never reads as agreement", () => {
  it("all-unscored holdings produce NO council reading (pre-fix: avg 0 → Strong Consensus)", () => {
    const reading = computePortfolioCouncil([unscored(), unscored(), unscored()]);
    expect(reading).toBeNull();
  });

  it("the rendered panel states 'No Council Verdict' and never 'Strong Consensus'", () => {
    const html = renderCard(computePortfolioCouncil([unscored()]));
    expect(html).toContain("No Council Verdict");
    expect(html).not.toContain("Strong Consensus");
    expect(html).not.toContain("coherent philosophy and consistent conviction");
    // The panel itself is present (C10: a hidden panel would pass any
    // absence check, so the honest state is rendered, not omitted).
    expect(html).toContain("Rishi Council Verdict");
  });

  it("a null spread is excluded from the average, not read as 0 (mixed portfolio)", () => {
    // One observed spread of 40 among three holdings must average 40, not
    // (40 + 0 + 0) / 3 = 13 → "Moderate Divergence".
    const reading = computePortfolioCouncil([scored(40), unscored(), unscored()]);
    expect(reading).not.toBeNull();
    expect(reading!.avgSpread).toBe(40);
    expect(reading!.observedHoldings).toBe(1);
    expect(reading!.spreadLabel).toBe("Philosophical Tension");
  });

  it("positive control: a REAL spread of 0 still counts as Strong Consensus", () => {
    const reading = computePortfolioCouncil([scored(0)]);
    expect(reading).not.toBeNull();
    expect(reading!.avgSpread).toBe(0);
    expect(reading!.spreadLabel).toBe("Strong Consensus");
    expect(renderCard(reading)).toContain("0/100");
  });

  it("a fully scored panel averages the way it always did", () => {
    const reading = computePortfolioCouncil([scored(10), scored(30)]);
    expect(reading!.avgSpread).toBe(20);
    expect(reading!.spreadLabel).toBe("Moderate Divergence");
  });
});

describe("Task 3 — the coalesce cannot come back", () => {
  it("OverviewTab does not coalesce an unobserved spread to 0", () => {
    const src = readFileSync(join(process.cwd(), "components/lab/OverviewTab.tsx"), "utf8");
    // Positive control: this is the real file and it computes the reading
    // through the shared module (so the absence check below is meaningful).
    expect(src).toContain("computePortfolioCouncil");
    expect(src).toContain("CouncilVerdictCard");
    expect(src).not.toMatch(/tensionSpread:\s*[\w?.]*\s*\?\?\s*0/);
  });

  it("no Portfolio Lab surface coalesces tensionSpread to 0", () => {
    const files = ["OverviewTab.tsx", "IntelligenceTab.tsx", "CompareTab.tsx"];
    const offenders: string[] = [];
    for (const f of files) {
      const src = readFileSync(join(process.cwd(), "components/lab", f), "utf8");
      if (/tensionSpread[^\n]*\?\?[^\n]*0/.test(src)) offenders.push(f);
    }
    expect(offenders).toEqual([]);
  });
});
