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

/** The prototype tagline the finish line carries beside the edition label
 *  (v9 production directive §1: the footer/version text reads "Rishi Today
 *  v9 · Editorial intelligence & You-Call-It prototype", not v8). */
export const PROTOTYPE_TAGLINE = "Editorial intelligence & You-Call-It prototype";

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
 *  persistence: the guess-before-reveal mechanic never gamifies. The
 *  follow-up lane's optional second argument appends the verdict half
 *  ("· 1 right") once the island tracks which guesses were correct. */
export function yciScore(checked: readonly boolean[], right?: number): string {
  const done = checked.filter(Boolean).length;
  const base = `${done} / ${checked.length} checked`;
  if (right === undefined || !Number.isFinite(right)) return base;
  return `${base} · ${Math.max(0, Math.min(right, done))} right`;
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
 * The v9 production directive §5.C: the counts cover pinned signals,
 * followed stories AND saved theses — the optional `views` carries the
 * saved-thesis count (omitted by callers that predate it; zero parts are
 * never rendered as "0 x", the sentence simply omits them).
 */
export function continuityLine(state: { pins: readonly string[]; noteSaved: boolean; followed: number; views?: number }): string {
  const parts: string[] = [];
  if (state.pins.length > 0) parts.push(`${state.pins.length} pinned`);
  if (state.followed > 0) parts.push(`${state.followed} followed`);
  if (state.views !== undefined && state.views > 0) parts.push(`${state.views} saved ${state.views === 1 ? "thesis" : "theses"}`);
  if (state.noteSaved) parts.push("desk note saved in this browser");
  if (parts.length === 0) return "Nothing pinned or followed yet — your brief starts empty.";
  return `Since you're here: ${parts.join(" · ")}.`;
}

/* ── today-v9-editorial-intelligence (follow-up lane on today-v9-delta):
 * the prototype modules #775 did not carry — the hairline micro-diagram
 * specs, the Mauboussin-style expectations rows, the 4-line copy brief
 * and the finish-line checkpoints. Same purity contract as above: no
 * clock, no storage, no I/O; every number arrives as an observation
 * input and an unobserved input drops its module, never pads it. */

import type { Story } from "./story";
import type { ObservedMove } from "./edition";

/* ── micro-diagrams (the opening spread's hairline bars) ─────────────── */

/** The bar's width on a 0–100% hairline track: |pct| × 8, capped at 49% —
 *  a magnitude visual only (aria-hidden), the number prints beside it. */
export function microBarWidthPct(pct: number | null | undefined): number | null {
  if (pct === null || pct === undefined || !Number.isFinite(pct) || pct === 0) return null;
  return Math.min(Math.abs(pct) * 8, 49);
}

/** One bar growing from the centre tick: down grows left, up grows right. */
export interface MicroZeroSpec {
  kind: "zero";
  /** Bar width in track percent, or null when the move is unobserved. */
  widthPct: number | null;
  up: boolean;
}

/** The selected-extremes spread: the lagging bar grows left of centre,
 *  the leading bar grows right of it. */
export interface MicroSpreadSpec {
  kind: "spread";
  lowWidthPct: number | null;
  highWidthPct: number | null;
}

/** The centre cell's diagram — from the benchmark's own move. */
export function microZero(move: ObservedMove): MicroZeroSpec {
  const w = microBarWidthPct(move.pct);
  return { kind: "zero", widthPct: w, up: (move.pct ?? 0) > 0 };
}

/** The edges cell's diagram — from the selected leader/laggard pair. */
export function microSpread(leader: ObservedMove | null | undefined, laggard: ObservedMove | null | undefined): MicroSpreadSpec {
  return {
    kind: "spread",
    lowWidthPct: microBarWidthPct(laggard?.pct ?? null),
    highWidthPct: microBarWidthPct(leader?.pct ?? null),
  };
}

/* ── expectations rows (Mauboussin reframe of the page's stories) ─────── */

export interface ExpectationRow {
  /** The instrument the story's tape check resolved (its own label). */
  instrument: string;
  headline: string;
  /** The observed tape beside the headline, its own text. */
  tape: string;
  at: string | null;
  /** One plausible embedded expectation — REFRAMED from the story's own
   *  why/catch, always labelled illustrative, never a recommendation. */
  plausible: string;
  /** The story's watch-next line: the observable that would test it. */
  nextTest: string;
  url: string | null;
}

/** Expectations rows exist only for stories whose instrument the page
 *  actually observed on the tape — max 3, honest empty otherwise. */
export function buildExpectations(stories: ReadonlyArray<Story>, limit = 3): ExpectationRow[] {
  const rows: ExpectationRow[] = [];
  for (const s of stories) {
    if (rows.length >= limit) break;
    const t = s.tape;
    if (!t || !t.observed || !t.changeText) continue;
    rows.push({
      instrument: t.instrument,
      headline: s.title,
      tape: t.changeText,
      at: t.at,
      plausible: `The move already prices this story plus what investors expected of it. ${s.why} ${s.catch}`,
      nextTest: s.watch,
      url: s.url,
    });
  }
  return rows;
}

/* ── the 4-line morning brief (copy-brief payload) ───────────────────── */

/** The four brief lines, only from what this render observed; an
 *  unobserved input names itself, never a substitute. */
export function morningBriefLines(editionStats: ReadonlyArray<{ label: string; big: string; level: string | null; small: string; observed: boolean }>): string[] {
  const lines: string[] = [];
  const bench = editionStats[0];
  if (bench) lines.push(`• ${bench.label}: ${bench.level ?? "—"} (${bench.big}${bench.observed ? `, ${bench.small}` : " — not observed"})`);
  const stats = editionStats
    .slice(1)
    .filter((s) => s.observed)
    .slice(0, 2)
    .map((s) => `${s.label} ${s.big}${s.level ? ` (${s.level})` : ""}`);
  if (stats.length > 0) lines.push(`• Selected prints: ${stats.join(" | ")}`);
  const unobserved = editionStats.filter((s) => !s.observed).map((s) => s.label);
  if (unobserved.length > 0) lines.push(`• Not observed: ${unobserved.join(", ")} — no value is inferred.`);
  lines.push("• Every number keeps its own source and observation time. Educational research only — not investment advice.");
  return lines;
}

/* ── finish-line checkpoints (the concrete "come back when") ────────── */

/** The stories' watch-next lines, deduped, capped — the honest "come back
 *  when" list. Falls back to the transmission paths' next checks when no
 *  story carried one. */
export function finishCheckpoints(stories: ReadonlyArray<Story>, pathNexts: ReadonlyArray<string>, limit = 3): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const s of stories) {
    const w = s.watch.trim();
    if (!w || seen.has(w)) continue;
    seen.add(w);
    out.push(w);
    if (out.length >= limit) return out;
  }
  for (const n of pathNexts) {
    const t = n.trim();
    if (!t || seen.has(t)) continue;
    seen.add(t);
    out.push(t);
    if (out.length >= limit) break;
  }
  return out;
}
