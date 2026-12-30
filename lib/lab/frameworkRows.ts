/**
 * lib/lab/frameworkRows — v8.1 Compare-Arena shared calculation layer
 * (locked PDF p.8 "Compare Arena — 6-Pillar Delta + All 20 Individual
 * Framework Rows", p.9 "Highest vs Lowest Framework Scores").
 *
 * Pure math + types only. The named frameworks and their per-stock scores
 * are DATA (a provider / the Rishis registry), never constants in this
 * module — the PDF's 20-row TCS/360ONE table is pinned as a TEST fixture,
 * exactly like the 42/100 and −₹314.00 fixtures, not transplanted into code.
 *
 * Two quantities the PDF tightens:
 *   • DELTA = TCS score − 360ONE score, with an explicit HIGHER side
 *     (never a "which looks better" grouping — "ZERO GROUPED ROWS").
 *   • DISAGREEMENT INDEX = max − min over the per-framework scores for a
 *     stock (the PDF's "61-pt spread" / "above 61-pt conflict"). This is a
 *     DIFFERENT quantity from lib/engine/disagreementIndex.ts (an entropy /
 *     std-dev composite) — the Lab uses max−min; the old module is untouched.
 *
 *   A low framework-fit score means WEAKER FIT with that framework's rules,
 *   not a bearish price forecast ("Low Fit ≠ Bearish"); bullish/neutral/
 *   bearish stance is a separate, directionally-backed signal.
 */

/** One scored framework record for a stock-vs-reference comparison. */
export interface FrameworkRow {
  name: string;
  /** 0–100 fit score vs the first reference (e.g. TCS). */
  aScore: number;
  /** 0–100 fit score vs the second reference (e.g. 360ONE). */
  bScore: number;
}

export type HigherSide = "A" | "B" | "TIE";

export interface FrameworkDelta {
  name: string;
  aScore: number;
  bScore: number;
  /** aScore − bScore (signed). */
  delta: number;
  /** Which reference scores higher. */
  higher: HigherSide;
}

/** The DELTA + HIGHER columns for one row (PDF p.8). */
export function frameworkDelta(row: FrameworkRow): FrameworkDelta {
  const delta = row.aScore - row.bScore;
  const higher: HigherSide =
    row.aScore > row.bScore ? "A" : row.bScore > row.aScore ? "B" : "TIE";
  return { name: row.name, aScore: row.aScore, bScore: row.bScore, delta, higher };
}

export function allFrameworkDeltas(rows: FrameworkRow[]): FrameworkDelta[] {
  return rows.map(frameworkDelta);
}

/** The six pillars of the PDF p.8 delta table (TCS vs 360ONE). */
export type Pillar =
  | "Moat"
  | "Valuation"
  | "Growth"
  | "Governance"
  | "Sentiment"
  | "Quality";

export const PILLARS: readonly Pillar[] = [
  "Moat",
  "Valuation",
  "Growth",
  "Governance",
  "Sentiment",
  "Quality",
] as const;

export interface PillarDelta {
  pillar: Pillar;
  aScore: number;
  bScore: number;
  delta: number;
  higher: HigherSide;
}

/** The 6-pillar delta table: the same delta op over the six pillars. */
export function pillarDeltas(
  a: Record<Pillar, number>,
  b: Record<Pillar, number>,
): PillarDelta[] {
  return PILLARS.map((p) => ({
    pillar: p,
    aScore: a[p],
    bScore: b[p],
    delta: a[p] - b[p],
    higher: a[p] > b[p] ? "A" : b[p] > a[p] ? "B" : "TIE",
  }));
}

/**
 * Disagreement Index (v8.1 Lab): max − min over the per-framework scores for
 * one stock. Empty input → 0 (no frameworks, no disagreement); a single
 * score → 0. This is the PDF's "61-pt spread".
 */
export function disagreementIndex(scores: number[]): number {
  if (scores.length === 0) return 0;
  let min = scores[0];
  let max = scores[0];
  for (const s of scores) {
    if (s < min) min = s;
    if (s > max) max = s;
  }
  return max - min;
}

/** Mean framework-fit score (the PDF's "69" for the 20 TCS rows). */
export function averageScore(scores: number[]): number | null {
  if (scores.length === 0) return null;
  return scores.reduce((s, x) => s + x, 0) / scores.length;
}

export interface Scored {
  name: string;
  score: number;
}

export interface BarSet {
  /** Highest `n`, ties broken by original row order (earlier row first). */
  highest: Scored[];
  /** Lowest `n`, ties broken by original row order; displayed high→low. */
  lowest: Scored[];
}

/**
 * The "Highest 5 vs Lowest 5" 10-bar set (PDF p.9, "10/10 BARS"). Selection
 * tie-break is by original order (earlier row wins) so a three-way tie keeps
 * the earliest rows — matching the PDF, which keeps Graham & Kedia and drops
 * Schloss among three 58s. The lowest set is re-displayed high→low.
 */
export function highestLowest(rows: Scored[], n = 5): BarSet {
  const idx = rows.map((r, i) => ({ r, i }));
  const highest = idx
    .slice()
    .sort((x, y) => y.r.score - x.r.score || x.i - y.i)
    .slice(0, n)
    .map(({ r }) => ({ name: r.name, score: r.score }));
  const lowest = idx
    .slice()
    .sort((x, y) => x.r.score - y.r.score || x.i - y.i)
    .slice(0, n)
    .map(({ r }) => ({ name: r.name, score: r.score }))
    .sort((x, y) => y.score - x.score);
  return { highest, lowest };
}

/**
 * The 5-field persona reply contract (PDF p.9 "REQUIRED PERSONA RESPONSE
 * CONTRACT (NOT GENERIC CHAT)"): every reply from a named framework surfaces
 * exactly these five fields. The prose is a data/provider concern; this is
 * the shape the surface must fill.
 */
export const PERSONA_REPLY_FIELDS = [
  "framework",
  "methodology",
  "portfolioInputsUsed",
  "evidenceCited",
  "clearLimitations",
] as const;

export type PersonaReplyField = (typeof PERSONA_REPLY_FIELDS)[number];
