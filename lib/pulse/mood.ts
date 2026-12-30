/**
 * lib/pulse/mood — the Pulse market-mood READOUT.
 *
 * AUDIT P0 (24 Dec 2026): the pre-fix page seeded the score at 50 and
 * counted missing inputs as zero movement, so a feed outage rendered
 * "NEUTRAL 50/100" — a judgement made from no data. That honesty rule is
 * unchanged: no observed NSE constituent advances/declines ⇒ the mood is
 * unavailable (score null, rendered "—" by the page), never a default
 * neutral.
 *
 * P0-PARITY (founder order, 29 Dec 2026): this file no longer SCORES. The
 * score and its band come from the one shared selector
 * (lib/pulse/marketMood.ts — `selectMarketMood`, NSE constituent A/D); this
 * module only presents them with the Pulse page's readout label, colour and
 * descriptive line. Before this, a second formula over an 11-index sign ratio
 * and a NIFTY leg printed "BEARISH 27/100" while the home page's Market Mood
 * card printed "28 / 100 · Bearish" from the same breadth payload.
 */

import type { MarketMoodLabel, MarketMoodScore } from "./marketMood";

export type PulseMood =
  | { available: false; label: "UNAVAILABLE"; score: null; color: string; description: string }
  | { available: true; label: string; score: number; color: string; description: string };

/** Descriptive mood readouts only (PULSE-MOOD pin): what the readings show,
 *  never positioning advice. One per shared band (lib/pulse/marketMood.ts).
 *  Colours are theme tokens only — the earlier raw hex values (#34D399,
 *  #FB923C) measured 2.26:1 on the light surface and failed WCAG AA. */
const MOOD_READOUTS: Record<MarketMoodLabel, { label: string; color: string; description: string }> = {
  Bullish: { label: "BULLISH", color: "var(--green)", description: "Broad strength and positive momentum." },
  "Cautiously Bullish": { label: "CAUTIOUSLY BULLISH", color: "var(--accent)", description: "Positive bias with uneven individual readings." },
  Neutral: { label: "NEUTRAL", color: "var(--amber)", description: "Mixed signals across breadth and momentum readings." },
  "Cautiously Bearish": { label: "CAUTIOUSLY BEARISH", color: "var(--warn-fg)", description: "Weak undertone with defensive sectors holding better." },
  Bearish: { label: "BEARISH", color: "var(--red)", description: "Risk-off conditions across risk assets." },
};

/**
 * Present the shared Market Mood score for the Pulse page. `null` (the
 * selector found no observed constituent A/D) renders UNAVAILABLE with no
 * score — never a default. The readout's label is the score's own band
 * (`MarketMoodScore.label`), upper-cased for this page's chip. Pure.
 */
export function computePulseMood(mood: MarketMoodScore | null): PulseMood {
  if (mood === null) {
    return {
      available: false,
      label: "UNAVAILABLE",
      score: null,
      color: "var(--text-muted)",
      description: "Market mood unavailable — NSE advances/declines are not observed.",
    };
  }
  const readout = MOOD_READOUTS[mood.label];
  return { available: true, label: readout.label, score: mood.score, color: readout.color, description: readout.description };
}

/** The rendered face of the breadth counts (live audit 2026-12-28, P0-7).
 *
 *  The pre-fix tab counted ADVANCING/DECLINING/UNCHANGED over the 11
 *  SECTOR rows while the A/D RATIO came from the API's 12-index
 *  classification (which includes NIFTY 50) — two universes on one
 *  card, so 6 advancing / 4 declining printed beside a ratio of 1.75
 *  (7/4) that no reader could reproduce. Every figure now derives from
 *  the ONE classified set the API computed (`breadth.breadth`), so
 *  ratio ≡ advances/declines by construction. Missing counts render
 *  "—", never a recount and never 0. Pure. */
export interface BreadthCountsFace {
  advances: string;
  declines: string;
  unchanged: string;
  unknown: number;
  adRatio: string;
}

export function breadthCountsFace(breadth: {
  advances?: unknown;
  declines?: unknown;
  unchanged?: unknown;
  unknown?: unknown;
  advanceDeclineRatio?: unknown;
} | null | undefined): BreadthCountsFace {
  const n = (v: unknown): number | null =>
    typeof v === "number" && Number.isFinite(v) ? v : null;
  const adv = n(breadth?.advances);
  const dec = n(breadth?.declines);
  const unc = n(breadth?.unchanged);
  const unk = n(breadth?.unknown);
  const ratio = n(breadth?.advanceDeclineRatio);
  return {
    advances: adv === null ? "—" : String(adv),
    declines: dec === null ? "—" : String(dec),
    unchanged: unc === null ? "—" : String(unc),
    unknown: unk ?? 0,
    adRatio: ratio === null ? "—" : ratio.toFixed(2),
  };
}
