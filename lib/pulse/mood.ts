/**
 * lib/pulse/mood — the Pulse market-mood readout (AUDIT P0, 24 Dec 2026).
 *
 * The pre-fix page seeded the score at 50 and counted missing inputs as
 * zero movement, so a feed outage rendered "NEUTRAL 50/100" — a judgement
 * made from no data. The rule now: no current breadth ratio AND no
 * current index move ⇒ the mood is unavailable (score null, rendered "—"
 * by the page), never a default neutral.
 */

export interface PulseMoodInputs {
  /** Advance/decline ratio from the live breadth feed (null = unobserved). */
  adRatio: number | null;
  /** NIFTY 50 24h change pct from the live price observation (null = unobserved). */
  niftyChangePct: number | null;
}

export type PulseMood =
  | { available: false; label: "UNAVAILABLE"; score: null; color: string; description: string }
  | { available: true; label: string; score: number; color: string; description: string };

function clamp(n: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, n));
}

export function computePulseMood({ adRatio, niftyChangePct }: PulseMoodInputs): PulseMood {
  if (adRatio === null && niftyChangePct === null) {
    return {
      available: false,
      label: "UNAVAILABLE",
      score: null,
      color: "var(--text-muted)",
      description: "Market mood unavailable — live breadth and index readings are missing.",
    };
  }

  let score = 50;
  if (adRatio !== null) score += (adRatio - 1) * 25;
  if (niftyChangePct !== null) score += niftyChangePct * 10;
  score = clamp(Math.round(score), 0, 100);

  // Descriptive mood readouts only (PULSE-MOOD pin): what the readings
  // show, never positioning advice.
  if (score >= 70) return { available: true, label: "BULLISH", score, color: "var(--green)", description: "Broad strength and positive momentum." };
  if (score >= 55) return { available: true, label: "CAUTIOUSLY BULLISH", score, color: "#34D399", description: "Positive bias with uneven individual readings." };
  if (score <= 30) return { available: true, label: "BEARISH", score, color: "var(--red)", description: "Risk-off conditions across risk assets." };
  if (score <= 45) return { available: true, label: "CAUTIOUSLY BEARISH", score, color: "#FB923C", description: "Weak undertone with defensive sectors holding better." };
  return { available: true, label: "NEUTRAL", score, color: "var(--amber)", description: "Mixed signals across breadth and momentum readings." };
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
