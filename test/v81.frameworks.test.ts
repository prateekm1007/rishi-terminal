/**
 * Phase 0 · slice v81-0.4 — 20 individual framework rows, 6-pillar delta,
 * Disagreement Index (max−min), and the 10-bar Highest-vs-Lowest set
 * (locked PDF p.8 "Compare Arena — 6-Pillar Delta + All 20 Individual
 * Framework Rows", p.9 "Highest vs Lowest Framework Scores (10 Bars)").
 *
 * The 20-row TCS/360ONE table below is the PDF's own acceptance fixture,
 * pinned exactly like the 42/100 and −₹314.00 fixtures. It is NOT app
 * data: in production the named frameworks' scores come from the Rishis
 * provider layer, and lib/lab/frameworkRows.ts carries no scores.
 */
import { describe, expect, it } from "vitest";
import {
  allFrameworkDeltas,
  averageScore,
  disagreementIndex,
  highestLowest,
  PILLARS,
  PERSONA_REPLY_FIELDS,
  pillarDeltas,
  type FrameworkRow,
  type Pillar,
} from "@/lib/lab/frameworkRows";

/*
 * Locked PDF p.8 — ALL 20 INDIVIDUAL FRAMEWORK RECORDS, TCS vs 360ONE.
 * [name, tcsScore, oneScore] — the HIGHER column and every DELTA in the PDF
 * are re-derived by the module and asserted, not copied in.
 */
const PDF_ROWS: Array<[string, number, number]> = [
  ["Charlie Munger", 100, 31],
  ["Mohnish Pabrai", 95, 6],
  ["Raamdeo Agrawal", 95, 71],
  ["Nemish Shah", 88, 49],
  ["Rakesh Jhunjhunwala", 81, 57],
  ["Radhakishan Damani", 75, 32],
  ["Warren Buffett", 75, 55],
  ["Seth Klarman", 68, 66],
  ["Philip Fisher", 67, 62],
  ["Ashish Kacholia", 65, 46],
  ["Porinju Veliyath", 63, 26],
  ["Benjamin Graham", 58, 15],
  ["Vijay Kedia", 58, 50],
  ["Walter Schloss", 58, 13],
  ["John Templeton", 49, 30],
  ["Peter Lynch", 60, 81],
  ["Howard Marks", 70, 81],
  ["Basant Maheshwari", 70, 79],
  ["George Soros", 39, 60],
  ["Joel Greenblatt", 39, 44],
];

const rows: FrameworkRow[] = PDF_ROWS.map(([name, a, b]) => ({
  name,
  aScore: a,
  bScore: b,
}));
const tcsScores = rows.map((r) => r.aScore);
const oneScores = rows.map((r) => r.bScore);

describe("the 20 individual rows — zero grouped names", () => {
  it("has exactly 20 rows, all distinct framework names (no grouping)", () => {
    expect(rows).toHaveLength(20);
    expect(new Set(rows.map((r) => r.name)).size).toBe(20);
  });

  it("reproduces the PDF's DELTA and HIGHER columns, row by row", () => {
    const deltas = allFrameworkDeltas(rows);
    // The PDF's explicit deltas: rows 1–15 are TCS-hi, 16–20 are 360ONE-hi.
    const higherExpect = [
      "A", "A", "A", "A", "A", "A", "A", "A", "A", "A",
      "A", "A", "A", "A", "A", "B", "B", "B", "B", "B",
    ] as const;
    deltas.forEach((d, i) => {
      expect(d.name).toBe(PDF_ROWS[i][0]);
      expect(d.delta).toBe(PDF_ROWS[i][1] - PDF_ROWS[i][2]);
      expect(d.higher).toBe(higherExpect[i]);
    });
    // The PDF's printed DELTA spot-checks:
    expect(deltas[0].delta).toBe(69); // Munger +69
    expect(deltas[1].delta).toBe(89); // Pabrai +89 (largest)
    expect(deltas[15].delta).toBe(-21); // Lynch −21
    expect(deltas[18].delta).toBe(-21); // Soros −21
  });

  it("a zero delta reports TIE, not a silent winner", () => {
    const [d] = allFrameworkDeltas([{ name: "x", aScore: 50, bScore: 50 }]);
    expect(d.higher).toBe("TIE");
    expect(d.delta).toBe(0);
  });
});

describe("the 6-pillar delta table (PDF p.8)", () => {
  const tcsPillars: Record<Pillar, number> = {
    Moat: 75, Valuation: 58, Growth: 60, Governance: 100, Sentiment: 39, Quality: 67,
  };
  const onePillars: Record<Pillar, number> = {
    Moat: 55, Valuation: 15, Growth: 81, Governance: 31, Sentiment: 60, Quality: 62,
  };

  it("is the PDF's table exactly, with re-derived deltas", () => {
    const t = pillarDeltas(tcsPillars, onePillars);
    expect(PILLARS).toHaveLength(6);
    expect(t).toEqual([
      { pillar: "Moat", aScore: 75, bScore: 55, delta: 20, higher: "A" },
      { pillar: "Valuation", aScore: 58, bScore: 15, delta: 43, higher: "A" },
      { pillar: "Growth", aScore: 60, bScore: 81, delta: -21, higher: "B" },
      { pillar: "Governance", aScore: 100, bScore: 31, delta: 69, higher: "A" },
      { pillar: "Sentiment", aScore: 39, bScore: 60, delta: -21, higher: "B" },
      { pillar: "Quality", aScore: 67, bScore: 62, delta: 5, higher: "A" },
    ]);
  });
});

describe("Disagreement Index = max − min (the PDF's 61-pt spread)", () => {
  it("the TCS spread is the PDF's 61-pt figure", () => {
    expect(disagreementIndex(tcsScores)).toBe(61); // 100 − 39
  });

  it("the 360ONE spread re-derives to 75 (81 − 6) — not a printed PDF value, a fixture consequence", () => {
    expect(disagreementIndex(oneScores)).toBe(75);
  });

  it("empty → 0, single score → 0 (no disagreement, never NaN)", () => {
    expect(disagreementIndex([])).toBe(0);
    expect(disagreementIndex([42])).toBe(0);
  });
});

describe("mean framework-fit score (the PDF's overview 69 / 100)", () => {
  it("mean of the 20 TCS scores is 68.65, displayed 69", () => {
    const m = averageScore(tcsScores);
    expect(m).toBeCloseTo(68.65, 2);
    expect(Math.round(m as number)).toBe(69);
  });

  it("empty input is null (no fabricated mean)", () => {
    expect(averageScore([])).toBeNull();
  });
});

describe("Highest 5 vs Lowest 5 (PDF p.9, 10/10 bars)", () => {
  it("the TCS highest set is the PDF's, in the PDF's order", () => {
    const { highest } = highestLowest(rows.map((r) => ({ name: r.name, score: r.aScore })));
    expect(highest).toEqual([
      { name: "Charlie Munger", score: 100 },
      { name: "Mohnish Pabrai", score: 95 },
      { name: "Raamdeo Agrawal", score: 95 },
      { name: "Nemish Shah", score: 88 },
      { name: "Rakesh Jhunjhunwala", score: 81 },
    ]);
  });

  it("the lowest set is displayed high→low and is the PDF's five", () => {
    const { lowest } = highestLowest(rows.map((r) => ({ name: r.name, score: r.aScore })));
    expect(lowest).toEqual([
      { name: "Benjamin Graham", score: 58 },
      { name: "Vijay Kedia", score: 58 },
      { name: "John Templeton", score: 49 },
      { name: "George Soros", score: 39 },
      { name: "Joel Greenblatt", score: 39 },
    ]);
  });

  it("the three-way 58 tie drops Walter Schloss (later row) — earlier row wins", () => {
    const { lowest } = highestLowest(rows.map((r) => ({ name: r.name, score: r.aScore })));
    expect(lowest.map((b) => b.name)).not.toContain("Walter Schloss");
  });

  it("n=0 gives two empty sets, never a crash", () => {
    expect(highestLowest([], 0)).toEqual({ highest: [], lowest: [] });
  });
});

describe("persona reply contract (PDF p.9 — 5 fields, not generic chat)", () => {
  it("is exactly the PDF's five fields, in the PDF's order", () => {
    expect(PERSONA_REPLY_FIELDS).toEqual([
      "framework",
      "methodology",
      "portfolioInputsUsed",
      "evidenceCited",
      "clearLimitations",
    ]);
    expect(PERSONA_REPLY_FIELDS).toHaveLength(5);
  });
});
