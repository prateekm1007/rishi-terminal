/**
 * lib/today/v9.ts — Today v9 edition builders (token:
 * today-v9-delta). Pure view-model builders over OBSERVED inputs only:
 * every builder returns null (or an honest empty state) when its inputs
 * were not observed — no exemplar figures, no invented prints, no
 * streaks. The UI wiring (TodayPanel sections + the one client island)
 * feeds these from the live snapshot; storage stays with the shared
 * briefStore keys (lib/today/briefStore.ts) — this module never forks
 * a second store.
 */

/** The edition footer reads exactly this (locked v9 audit fix). */
export const EDITION_LABEL = "Rishi Today v9";

/** The hedged expectations-table header (locked v9 audit fix): a share
 *  price sketches one plausible embedded expectation — never "the"
 *  expectation, never a causal claim. */
export const EXPECTATION_HEADER = "One plausible expectation (illustrative)";

const signed = (v: number, dp = 2): string => `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(dp)}%`;

/** One intraday print of a stock/index move, with its own clock label. */
export interface YciPrint {
  pct: number | null;
  /** IST clock label the print carries, e.g. "13:10 IST". */
  istLabel: string;
}

export interface YciOption {
  id: "correct" | "wrong1" | "wrong2";
  label: string;
}

export interface YciSeed {
  id: string;
  eyebrow: string;
  question: string;
  options: readonly YciOption[];
  /** Observed prints the reveal reconciles — two prints at two clocks
   *  are two facts, never averaged into one. */
  prints: readonly YciPrint[];
  /** The reveal's explanatory sentence, composed by the caller from
   *  observed inputs (schema text, never a causal claim). */
  revealNote: string;
}

export interface YciCardView {
  id: string;
  eyebrow: string;
  question: string;
  options: readonly YciOption[];
  /** "OBSERVED: +1.53% AT 13:10 IST (+1.76% AT 11:52 IST)" — every print
   *  named at its own clock; identical prints de-duplicated. */
  revealHeading: string;
  revealNote: string;
}

/**
 * The dual-timestamp reconciliation heading: each observed print at its
 * own IST clock. Null when no print was observed — a reveal built on an
 * unobserved print would be a fabricated observation.
 */
export function dualPrintHeading(prints: readonly YciPrint[]): string | null {
  const seen = new Set<string>();
  const parts: string[] = [];
  for (const p of prints) {
    if (p.pct === null || !Number.isFinite(p.pct) || !p.istLabel) continue;
    const key = `${p.istLabel}|${p.pct}`;
    if (seen.has(key)) continue;
    seen.add(key);
    parts.push(`${signed(p.pct)} AT ${p.istLabel.toUpperCase()}`);
  }
  if (parts.length === 0) return null;
  const [first, ...rest] = parts;
  return rest.length === 0 ? `OBSERVED: ${first}` : `OBSERVED: ${first} (${rest.join(", ")})`;
}

/**
 * One You-Call-It card, or null when the card cannot be built honestly:
 * exactly one correct option, a non-empty question, and at least one
 * observed print. A card missing any leg is omitted from the edition —
 * never padded with a guessed reveal.
 */
export function yciCard(seed: YciSeed): YciCardView | null {
  if (!seed.id || !seed.eyebrow || !seed.question) return null;
  const correct = seed.options.filter((o) => o.id === "correct");
  if (correct.length !== 1) return null;
  if (seed.options.some((o) => !o.label)) return null;
  const revealHeading = dualPrintHeading(seed.prints);
  if (revealHeading === null) return null;
  return {
    id: seed.id,
    eyebrow: seed.eyebrow,
    question: seed.question,
    options: seed.options,
    revealHeading,
    revealNote: seed.revealNote,
  };
}

/** Build the edition's cards, dropping every seed that cannot be honest. */
export function buildYouCallItCards(seeds: readonly YciSeed[]): YciCardView[] {
  const out: YciCardView[] = [];
  for (const s of seeds) {
    const card = yciCard(s);
    if (card) out.push(card);
  }
  return out;
}

/** "2 / 3 checked" — a session count only. No streaks, no prompts, no
 *  persistence: the guess-before-reveal mechanic never gamifies. */
export function yciScore(checked: readonly boolean[]): string {
  const done = checked.filter(Boolean).length;
  return `${done} / ${checked.length} checked`;
}

export interface GoldSilverRatio {
  /** Oz of silver one oz of gold buys, 1dp. */
  ratio: number;
  /** vs the previous ratio when one was observed. */
  direction: "silver-outran" | "gold-outran" | "flat" | null;
}

/** Derived cross-asset arithmetic from two observed prints — labelled
 *  DERIVED wherever it renders. Null unless both legs were observed. */
export function goldSilverRatio(goldUsd: number | null | undefined, silverUsd: number | null | undefined, prevRatio?: number | null): GoldSilverRatio | null {
  if (goldUsd === null || goldUsd === undefined || silverUsd === null || silverUsd === undefined) return null;
  if (!Number.isFinite(goldUsd) || !Number.isFinite(silverUsd) || goldUsd <= 0 || silverUsd <= 0) return null;
  const ratio = Math.round((goldUsd / silverUsd) * 10) / 10;
  const direction =
    prevRatio === null || prevRatio === undefined || !Number.isFinite(prevRatio)
      ? null
      : ratio < prevRatio - 0.05
        ? "silver-outran"
        : ratio > prevRatio + 0.05
          ? "gold-outran"
          : "flat";
  return { ratio, direction };
}

/**
 * The conditional filing checkpoint: a rival's anticipated filing is a
 * WATCH item, never a fact. Until a filing is observed the line stays
 * conditional ("If/when X files: …"); once filed, the caller passes the
 * filed line verbatim.
 */
export function filingCheckpoint(input: { subject: string; filed: boolean; filedLine: string; watchLine: string }): string {
  if (!input.subject || !input.watchLine) return "";
  return input.filed && input.filedLine ? input.filedLine : `If/when ${input.subject} files: ${input.watchLine}`;
}

/** News-desk filter view: EVERY filter (including the digital-assets
 *  desk) renders its honest empty state when its feed carried nothing —
 *  an empty filter never borrows another desk's items. */
export function newsFilterView(filterKey: string, itemCount: number): { empty: boolean; message: string | null } {
  if (!filterKey || !Number.isFinite(itemCount) || itemCount < 0) return { empty: true, message: null };
  if (itemCount > 0) return { empty: false, message: null };
  return { empty: true, message: "No items in this filter on this snapshot — nothing is estimated." };
}

/**
 * The Edition Continuity strip line, built from the SHARED briefStore
 * state (pins + desk note, read in the client island over the raw
 * storage strings — this builder stays pure over already-read values).
 */
export function continuityLine(state: { pins: readonly string[]; noteSaved: boolean; followed: number }): string {
  const parts: string[] = [];
  if (state.pins.length > 0) parts.push(`${state.pins.length} pinned`);
  if (state.followed > 0) parts.push(`${state.followed} followed`);
  if (state.noteSaved) parts.push("desk note saved in this browser");
  if (parts.length === 0) return "Nothing pinned or followed yet — your brief starts empty.";
  return `Since you're here: ${parts.join(" · ")}.`;
}
