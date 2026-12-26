/**
 * PR-W2 (pulse-integrity) regression tests — Dec 2026 audit.
 *
 * Fail-first coverage for the concrete defects fixed on this branch:
 *  1. Sector Rotation bias must come from ONE monotonic threshold function
 *     (Auto 65 == FMCG 65; Energy 62 never outranks FMCG 65; Metals 49 and
 *     Realty 48 must not disagree on severity).
 *  2. The Evidence "✓ CURRENT REGIME MATCH" badge must not render on the two
 *     entries whose conditions the static Macro seed contradicts
 *     (CPI > 5% while Macro CPI is ~4.85%; "repo paused 4+ meetings" while the
 *     repo indicator carries a 25bps cut note).
 *  3. Daily Brief must not stamp today's date over static boilerplate.
 *  4. Forex Reserves must not render as "658USD Bn" / "-$18Bn".
 *  5. Overview must not print "-0.00%" for an observed-zero move nor a fake
 *     "+0.00%" for an unobserved one — the page routes pctStr/pctColor
 *     through getPctObserved and collapses signed-zero.
 *  6. Banking (REV/COST: None) must not be assigned a computable 1% FX
 *     sensitivity in the Currency matrix.
 *  7. Block Deals must not be badged "Live NSE block deal feed." in copy,
 *     and must carry ₹ + en-IN thousands separators.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { rotationBiasFor } from "@/lib/pulse/rotationBias";
import {
  HISTORICAL_CORRELATIONS,
  SECTOR_ROTATION,
  getDailyBrief,
  MACRO_INDICATORS,
  CURRENCY_SENSITIVITY,
} from "@/data/economyPlus/macroData";

const ROOT = process.cwd();
const page = readFileSync(join(ROOT, "app/pulse/page.tsx"), "utf8");
const enMessages = JSON.parse(readFileSync(join(ROOT, "messages/en.json"), "utf8"));

const BIAS_RANK: Record<string, number> = {
  "Strongly Supportive": 0,
  Supportive: 1,
  Neutral: 2,
  Critical: 3,
  Opposed: 4,
};

describe("PR-W2.3 monotonic Sector Rotation bias", () => {
  it("is non-increasing in label rank as score increases", () => {
    const rankAt = (s: number) => BIAS_RANK[rotationBiasFor(s).label];
    for (let score = 1; score <= 100; score += 1) {
      expect(rankAt(score)).toBeLessThanOrEqual(rankAt(score - 1));
    }
  });

  it("Auto 65 / FMCG 65 share one label; ordering never inverts", () => {
    const rankAt = (s: number) => BIAS_RANK[rotationBiasFor(s).label];
    expect(rotationBiasFor(65).label).toBe("Supportive");
    expect(rankAt(62)).toBeGreaterThanOrEqual(rankAt(65)); // Energy 62 not outranked above FMCG 65
    expect(rankAt(48)).toBe(rankAt(49)); // Realty 48 and Metals 49: same tier
  });

  it("no longer carries hand-written forwardBias on rotation rows", () => {
    for (const row of SECTOR_ROTATION as any[]) {
      expect("forwardBias" in row).toBe(false);
      expect("biasColor" in row).toBe(false);
    }
    // and the page derives the badge from consensus at render time
    expect(page).toContain("rotationBiasFor(s.consensus)");
  });
});

describe("PR-W2.3 Evidence regime-match honesty", () => {
  it("does NOT match CPI > 5% while the seed CPI is below 5", () => {
    const cpiPharma = HISTORICAL_CORRELATIONS.find((c) => c.id === "cpi-pharma");
    expect(cpiPharma?.regimeMatch).toBe(false);
  });

  it("does NOT match 'Repo paused 4+ meetings' alongside a 25bps cut note", () => {
    const ratePauseIt = HISTORICAL_CORRELATIONS.find((c) => c.id === "rate-pause-it");
    expect(ratePauseIt?.regimeMatch).toBe(false);
  });

  it("one decimal on avgReturn alpha string", () => {
    const lateCycle = HISTORICAL_CORRELATIONS.find((c) => c.id === "late-cycle-quality");
    expect(lateCycle?.avgReturn).toBe("+11.0% alpha");
  });
});

describe("PR-W2 Daily Brief honesty", () => {
  it("does not stamp a fabricated calendar date on static boilerplate", () => {
    const brief = getDailyBrief();
    expect(brief.date).not.toMatch(/\d{4}/);
    expect(brief.date).toMatch(/static/i);
  });

  it("Macro Pulse section is consistent with the repo cut note (no 'paused' claim)", () => {
    const brief = getDailyBrief();
    const macro = brief.sections.find((s) => s.title === "Macro Pulse");
    expect(macro?.content).not.toMatch(/paused/i);
  });
});

describe("PR-W2 Macro indicator formatting", () => {
  it("Forex Reserves renders as '$658 Bn' with spaced delta (not '658USD Bn' / '-$18Bn')", () => {
    const fx = MACRO_INDICATORS.find((i) => i.label === "Forex Reserves") as any;
    expect(fx?.value).toBe("$658");
    expect(fx?.unit).toBe("Bn");
    expect(fx?.trendValue).toContain("-$18 Bn");
    expect(fx?.trendValue).not.toContain("-$18Bn");
  });

  it("page joins value and unit with a space unless unit starts with %/bps", () => {
    expect(page).toContain("startsWith('%')");
  });
});

describe("PR-W2 Overview percentage honesty", () => {
  it("routes pctStr through getPctObserved (no fake +0.00% / -0.00%)", () => {
    expect(page).toContain("const p = getPctObserved(live(k))");
    expect(page).not.toContain("'-0.00%'");
    expect(page).toContain("pctColor");
  });
});

describe("PR-W2 Currency sensitivity honesty", () => {
  it("Banking seed row carries None/None exposure (not a computable FX edge)", () => {
    const banking = CURRENCY_SENSITIVITY.find((c) => c.sector === "Banking") as any;
    expect(String(banking?.revenueExposure).trim().toLowerCase()).toMatch(/none|कोई नहीं/);
    expect(String(banking?.costExposure).trim().toLowerCase()).toMatch(/none|कोई नहीं/);
  });

  it("page render-gates None/None rows to '—' + Neutral pill", () => {
    expect(page).toContain("Neutral — no direct FX exposure");
    expect(page).toContain("absent(s.revenueExposure) && absent(s.costExposure)");
  });
});

describe("PR-W2 Block Deals honesty", () => {
  it("description no longer badged as a live tape", () => {
    expect(enMessages.pulse.blocks.description).not.toMatch(/live/i);
    expect(enMessages.pulse.blocks.description).toMatch(/reference/i);
  });

  it("value header carries ₹ and cells use en-IN grouping with ₹ prefix", () => {
    expect(enMessages.pulse.blocks.tableHeaders.value).toContain("₹");
    expect(page).toContain("'₹' + Number(d.value).toLocaleString('en-IN'");
  });
});
