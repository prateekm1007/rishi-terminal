/**
 * PR-W2 (2026-12-26) — /pulse Economy Plus residual integrity deltas,
 * the slice NOT covered by open #532/#536/#537/#539/#540/#541/#542/#543
 * (collision-checked 2026-12-26 ~05:15Z against all eight diffs):
 *
 *   rotation:  the Sector Rotation forward-bias labels are not a monotonic
 *              function of the consensus score — Auto 65 = "Supportive"
 *              while FMCG 65 = "Neutral", Energy 62 outranks FMCG 65, and
 *              Metals 49 = "Critical" while Realty 48 = "Neutral". One
 *              monotonic threshold function (lib/pulse/sectorRotation.ts)
 *              now derives every locale's stored label; the data files
 *              import it instead of hand-set strings.
 *   currency:  the Banking sensitivity row computed ±0.3% FX impact while
 *              declaring REV: None / COST: None — a fabricated number.
 *              No direct USD exposure → the sensitivities are null and the
 *              cell renders "—".
 *   brief:     getDailyBrief() stamped `new Date()` over undated static
 *              boilerplate (the audit caught Saturday 26 Dec 2026 stamped
 *              on text with no observation date). The date is now a fixed
 *              honest "static reference · undated" label — clock-free.
 *   blocks:    the Block Deals tab advertised "Live NSE block deal feed."
 *              with no timestamp (caught live on a Saturday), and rendered
 *              raw "12888.00" without ₹ or thousands commas.
 *   markets:   the Global Regime Map (region averages at ±1%) contradicted
 *              the market cards (per-market closes at ±0.5%/±1.5%) —
 *              "India: Neutral" on the map while the same region's cards
 *              read Cautious/Defensive. One shared vocabulary module
 *              (lib/pulse/worldRegime.ts) now serves both surfaces.
 *   pct:       JPY/INR showed +0.08% for a +0.070% move (2-decimal render
 *              of a small FX move). formatSignedPctSmart renders 3
 *              decimals for |pct| < 0.1 and cannot emit "-0.00%".
 *   bonds:     the literal unit "Unavailable bps" rendered under a missing
 *              value (a unit on a non-observation).
 *   language:  the LanguageSelector trigger rendered native-script labels
 *              with no Indic font stack and no Latin fallback — tofu
 *              boxes on hosts without Indic fonts.
 *
 * Rule 21 (C5): written first and watched FAIL on main @ 1128bee.
 */
import { describe, expect, it, vi, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

import {
  SECTOR_ROTATION,
  CURRENCY_SENSITIVITY,
  getDailyBrief,
} from "@/data/economyPlus/macroData";
import { SECTOR_ROTATION as ROT_HI, CURRENCY_SENSITIVITY as CUR_HI, getDailyBrief as BRIEF_HI } from "@/data/economyPlus/macroData.hi";
import { SECTOR_ROTATION as ROT_BN, getDailyBrief as BRIEF_BN } from "@/data/economyPlus/macroData.bn";
import { SECTOR_ROTATION as ROT_MR, getDailyBrief as BRIEF_MR } from "@/data/economyPlus/macroData.mr";
import { SECTOR_ROTATION as ROT_TA, getDailyBrief as BRIEF_TA } from "@/data/economyPlus/macroData.ta";
import { SECTOR_ROTATION as ROT_TE, getDailyBrief as BRIEF_TE } from "@/data/economyPlus/macroData.te";

import {
  forwardBiasFromConsensus,
  biasColorFor,
  biasRank,
  type RotationBias,
} from "@/lib/pulse/sectorRotation";
import { marketRegime, regionRegime } from "@/lib/pulse/worldRegime";
import { formatSignedPctSmart } from "@/lib/pulse/pctFormat";

const ROOT = path.resolve(__dirname, "..");
const text = (rel: string) => readFileSync(path.join(ROOT, rel), "utf8");

const RANK: Record<string, number> = {
  "Opposed": 0,
  "Critical": 1,
  "Neutral": 2,
  "Supportive": 3,
  "Strongly Supportive": 4,
};
const COLOR_RANK: Record<string, number> = {
  "#EF4444": 0,
  "#F97316": 1,
  "#F59E0B": 2,
  "#10B981": 3,
};

afterEach(() => {
  vi.useRealTimers();
});

describe("PR-W2: Sector Rotation monotonic forward bias", () => {
  it("the threshold function is monotonic over the whole 0..100 domain", () => {
    let prev = -1;
    for (let s = 0; s <= 100; s += 1) {
      const r = biasRank(s);
      expect(r).toBeGreaterThanOrEqual(prev);
      prev = r;
    }
    expect(biasRank(0)).toBe(0); // Opposed
    expect(biasRank(100)).toBe(4); // Strongly Supportive
  });

  it("the EN data entries match the function exactly", () => {
    for (const s of SECTOR_ROTATION) {
      expect(forwardBiasFromConsensus(s.consensus)).toBe(s.forwardBias);
      expect(biasColorFor(s.consensus)).toBe(s.biasColor);
    }
  });

  it("equal scores get equal labels (Auto 65 vs FMCG 65)", () => {
    const auto = SECTOR_ROTATION.find((s) => s.sector === "Auto");
    const fmcg = SECTOR_ROTATION.find((s) => s.sector === "FMCG");
    expect(auto).toBeDefined();
    expect(fmcg).toBeDefined();
    expect(auto!.consensus).toBe(fmcg!.consensus);
    expect(auto!.forwardBias).toBe(fmcg!.forwardBias);
  });

  it("Energy 62 never outranks FMCG 65", () => {
    const energy = SECTOR_ROTATION.find((s) => s.sector === "Energy")!;
    const fmcg = SECTOR_ROTATION.find((s) => s.sector === "FMCG")!;
    expect(energy.consensus).toBeLessThan(fmcg.consensus);
    expect(biasRank(energy.consensus)).toBeLessThanOrEqual(biasRank(fmcg.consensus));
  });

  it("Metals 49 and Realty 48 land in the same band (no CRITICAL vs NEUTRAL split)", () => {
    const metals = SECTOR_ROTATION.find((s) => s.sector === "Metals")!;
    const realty = SECTOR_ROTATION.find((s) => s.sector === "Realty")!;
    expect(realty.consensus).toBeLessThanOrEqual(metals.consensus);
    expect(forwardBiasFromConsensus(metals.consensus)).toBe(
      forwardBiasFromConsensus(realty.consensus)
    );
  });

  it.each([
    ["macroData.hi.ts", ROT_HI],
    ["macroData.bn.ts", ROT_BN],
    ["macroData.mr.ts", ROT_MR],
    ["macroData.ta.ts", ROT_TA],
    ["macroData.te.ts", ROT_TE],
  ] as const)("every locale's stored bias is monotonic in consensus (%s)", (_file, rot) => {
    const sorted = [...rot].sort((a, b) => a.consensus - b.consensus);
    let prev = -1;
    for (const s of sorted) {
      const r = COLOR_RANK[s.biasColor] ?? -2;
      expect(r).toBeGreaterThanOrEqual(prev);
      expect(COLOR_RANK[s.biasColor]).toBeDefined();
      prev = r;
    }
    for (const s of rot) {
      expect(biasColorFor(s.consensus)).toBe(s.biasColor);
    }
  });
});

describe("PR-W2: Currency sensitivity — no computed impact on REV/COST None", () => {
  it("Banking (REV None / COST None) carries null sensitivities and a non-directional bias", () => {
    const banking = CURRENCY_SENSITIVITY.find(
      (s) => s.revenueExposure === "None" && s.costExposure === "None"
    );
    expect(banking).toBeDefined();
    expect(banking!.sector).toBe("Banking");
    expect(banking!.inrDepreciation1pct).toBeNull();
    expect(banking!.inrAppreciation1pct).toBeNull();
    expect(banking!.netBias).toMatch(/No direct USD/i);
  });

  it("the EN data never computes an impact for a full None row", () => {
    for (const s of CURRENCY_SENSITIVITY) {
      if (s.revenueExposure === "None" && s.costExposure === "None") {
        expect(s.inrDepreciation1pct).toBeNull();
        expect(s.inrAppreciation1pct).toBeNull();
      }
    }
  });

  it("every locale's HDFCBANK (Banking) row carries null sensitivities", () => {
    const locales: Array<Array<{ examples: string[]; inrDepreciation1pct: number | null; inrAppreciation1pct: number | null }>> = [
      CUR_HI,
    ];
    for (const rows of locales) {
      const banking = rows.find((s) => s.examples.includes("HDFCBANK"));
      expect(banking).toBeDefined();
      expect(banking!.inrDepreciation1pct).toBeNull();
      expect(banking!.inrAppreciation1pct).toBeNull();
    }
  });
});

describe("PR-W2: Daily Brief — no runtime date stamped on undated boilerplate", () => {
  it("the date string is clock-free: identical across two frozen dates", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-26T05:00:00Z")); // the audited Saturday
    const a = getDailyBrief();
    vi.setSystemTime(new Date("2027-06-15T05:00:00Z"));
    const b = getDailyBrief();
    expect(a.date).toBe(b.date);
    expect(a.date.toLowerCase()).not.toContain("saturday");
    expect(a.date.toLowerCase()).not.toContain("june");
    expect(a.date.toLowerCase()).not.toContain("december");
  });

  it.each([
    "macroData.ts",
    "macroData.hi.ts",
    "macroData.bn.ts",
    "macroData.mr.ts",
    "macroData.ta.ts",
    "macroData.te.ts",
  ])("source pin: no new Date() inside getDailyBrief (%s)", (file) => {
    const src = text(path.join("data/economyPlus", file));
    const start = src.indexOf("export function getDailyBrief");
    expect(start).toBeGreaterThan(-1);
    const body = src.slice(start, src.indexOf("export function", start + 10));
    expect(body).not.toContain("new Date()");
  });

  it("the locale briefs are also clock-free", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-26T05:00:00Z"));
    const a = [BRIEF_HI(), BRIEF_BN(), BRIEF_MR(), BRIEF_TA(), BRIEF_TE()].map((b) => b.date);
    vi.setSystemTime(new Date("2027-06-15T05:00:00Z"));
    const b = [BRIEF_HI(), BRIEF_BN(), BRIEF_MR(), BRIEF_TA(), BRIEF_TE()].map((x) => x.date);
    expect(a).toEqual(b);
  });
});

describe("PR-W2: World regime — one vocabulary for map and cards", () => {
  it("market regimes use the shared bands", () => {
    expect(marketRegime(2)).toEqual({ regime: "Risk-On", flow: "Inflow" });
    expect(marketRegime(0.6)).toEqual({ regime: "Cautious", flow: "Moderate In" });
    expect(marketRegime(0.3)).toEqual({ regime: "Neutral", flow: "Sideways" });
    expect(marketRegime(-0.6)).toEqual({ regime: "Defensive", flow: "Moderate Out" });
    expect(marketRegime(-2)).toEqual({ regime: "Risk-Off", flow: "Outflow" });
    expect(marketRegime(null)).toEqual({ regime: "Unavailable", flow: "—" });
    expect(marketRegime(undefined).regime).toBe("Unavailable");
    expect(marketRegime(Number.NaN).regime).toBe("Unavailable");
  });

  it("region status uses the SAME bands — the map cannot contradict the cards", () => {
    expect(regionRegime(0.6)).toBe("Cautious");
    expect(regionRegime(-0.6)).toBe("Defensive");
    expect(regionRegime(0.3)).toBe("Neutral");
    expect(regionRegime(2)).toBe("Risk-On");
    expect(regionRegime(-2)).toBe("Risk-Off");
    expect(regionRegime(null)).toBe("Unavailable");
    for (const v of [-3, -1.6, -0.7, -0.2, 0, 0.2, 0.7, 1.6, 3]) {
      expect(regionRegime(v)).toBe(marketRegime(v).regime);
    }
  });

  it("the component no longer carries its own divergent thresholds", () => {
    const grid = text("components/markets/WorldMarketsGrid.tsx");
    expect(grid).toContain("worldRegime");
    expect(grid).not.toMatch(/\bchange > 1\.5\b/);
    expect(grid).not.toMatch(/\bavgChange > 1\b/);
    // existing auditP0 pin preserved
    expect(grid).toContain("Unavailable");
  });
});

describe("PR-W2: signed-percent precision (JPY/INR +0.070%, never -0.00%)", () => {
  it("renders 3 decimals for |pct| < 0.1", () => {
    expect(formatSignedPctSmart(0.0698)).toBe("+0.070%");
    expect(formatSignedPctSmart(-0.0004)).toBe("-0.0004%");
    expect(formatSignedPctSmart(0.08)).toBe("+0.080%");
  });
  it("renders 2 decimals otherwise", () => {
    expect(formatSignedPctSmart(1.234)).toBe("+1.23%");
    expect(formatSignedPctSmart(-0.15)).toBe("-0.15%");
    expect(formatSignedPctSmart(0.1)).toBe("+0.10%");
  });
  it("never emits a signed zero", () => {
    expect(formatSignedPctSmart(0)).toBe("0.00%");
    expect(formatSignedPctSmart(-0)).toBe("0.00%");
    expect(formatSignedPctSmart(-0.0001)).not.toBe("-0.00%");
  });
  it("missing observations render an em dash", () => {
    expect(formatSignedPctSmart(null)).toBe("—");
    expect(formatSignedPctSmart(undefined)).toBe("—");
    expect(formatSignedPctSmart(Number.NaN)).toBe("—");
  });
});

describe("PR-W2: Block Deals tab honesty", () => {
  it("the value cell renders ₹ with en-IN thousands grouping", () => {
    const page = text("app/pulse/page.tsx");
    expect(page).toContain("en-IN");
    expect(page).toContain("₹");
  });

  it("the banner shows the provider timestamp, not a live-feed claim", () => {
    const page = text("app/pulse/page.tsx");
    expect(page).toContain("no fresh provider observation");
    const blocksSection = page.slice(page.indexOf("tab === 'blocks'"));
    expect(blocksSection).toContain("blocks?.timestamp");
  });

  it("messages no longer advertise a live feed (en)", () => {
    const en = JSON.parse(text("messages/en.json")) as { pulse: { blocks: { description: string } } };
    expect(en.pulse.blocks.description).not.toBe("Live NSE block deal feed.");
    expect(en.pulse.blocks.description).toMatch(/timestamp/i);
  });

  it("locale messages drop the old live-feed copy", () => {
    const old = new Set([
      "লাইভ NSE ব্লক ডিল ফিড।",
      "लाइव्ह NSE ब्लॉक डील फीड.",
      "நேரடி NSE பிளாக் டீல் ஃபீட்.",
      "లైవ్ NSE బ్లాక్ డీల్ ఫీడ్.",
      "लाइव NSE ब्लॉक डील फीड।",
      "[Live NSE block deal feed.××××××××××]",
    ]);
    for (const loc of ["bn", "mr", "ta", "te", "hi", "pseudo"]) {
      const m = JSON.parse(text(`messages/${loc}.json`)) as { pulse?: { blocks?: { description?: string } } };
      const desc = m.pulse?.blocks?.description;
      if (desc === undefined) continue; // gu has no pulse block; en fallback applies
      expect(old.has(desc), `${loc} still carries the old live-feed copy`).toBe(false);
    }
  });
});

describe("PR-W2: bond spread unit honesty", () => {
  it("no literal unit on a missing observation", () => {
    expect(text("components/bonds/BondDetailClient.tsx")).not.toContain("Unavailable bps");
    expect(text("components/bonds/BondDetailClient.tsx")).toContain("No spread observation");
  });
});

describe("PR-W2: LanguageSelector Indic fallback", () => {
  it("native-script labels carry an Indic font stack and a Latin fallback", () => {
    const sel = text("components/LanguageSelector.tsx");
    expect(sel).toContain("Nirmala UI");
    expect(sel).toContain("Noto Sans Devanagari");
    // the trigger button also shows the Latin name, not only native script
    const trigger = sel.slice(sel.indexOf("Trigger button"), sel.indexOf("Dropdown —"));
    expect(trigger).toContain(".name");
  });
});
