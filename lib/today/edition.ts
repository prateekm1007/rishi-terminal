// lib/today/edition.ts — today-v7-unified-intelligence.
//
// PURE builders for the computed edition: the editorial lead + deck ("the
// hero"), the "tape, at a glance" figures and "the session in three
// observations" (the opening spread). The Rishi Today v7 prototype ships a
// FROZEN exemplar; the live page computes every sentence from what its
// existing data sources observed. A missing input drops its clause and is
// labelled "not observed" — never a zero, never a guess (C1 / C36).
//
// No clock, no storage, no React: the callers hand in already-derived
// observation faces (percent move + IST stamp) so the render path stays
// deterministic (Rule 18). The index LEVEL is deliberately not part of a
// hero figure: the page renders one NIFTY 50 level, in the Benchmarks card.

import { formatIstStamp } from "@/lib/pricePresentation";

/** One observed percent move: `pct` is null when no sourced change was
 *  disclosed; `at` is the IST observation stamp, or null when the source
 *  disclosed no time (Rule 3 — never a fabricated clock). */
export interface ObservedMove {
  pct: number | null;
  at: string | null;
}

export interface SelectedStock {
  symbol: string;
  move: ObservedMove;
  /** The snapshot row's own price text ("₹1,218.5"), when it has one. */
  priceText?: string | null;
}

export interface CrossPrint {
  label: string;
  move: ObservedMove;
}

export interface EditionInput {
  benchmark: ObservedMove | null;
  benchmarkLabel: string;
  leader: SelectedStock | null;
  laggard: SelectedStock | null;
  crossAsset: CrossPrint | null;
}

export interface HeroStat {
  label: string;
  big: string;
  small: string;
  tone: "up" | "down" | "mute";
  observed: boolean;
  /** Only stocks carry a level here; an index never does. */
  level: string | null;
}

export interface Edition {
  headline: string;
  deck: string;
  /** True when no observed input shaped the headline (the honest generic). */
  generic: boolean;
  stats: HeroStat[];
}

export interface OpeningCell {
  eyebrow: string;
  big: string;
  tone: "up" | "down" | "mute";
  title: string;
  body: string;
}

export interface OpeningSpread {
  title: string;
  centre: OpeningCell;
  edges: OpeningCell;
  outside: OpeningCell;
  canSay: string[];
  cannotSay: string[];
}

/* ── derivation from the page's own rows ─────────────────────────────── */

const finite = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** The minimum a wire entry must disclose for a move to be an observation
 *  (the FD-15 gate: no source → no number). */
export interface MoveEntry {
  changePercent24h?: number | null;
  source?: string | null;
  lastUpdated?: string | null;
}

export function moveOf(entry: MoveEntry | null | undefined): ObservedMove {
  if (!entry || typeof entry.source !== "string" || !entry.source) return { pct: null, at: null };
  return { pct: finite(entry.changePercent24h), at: stampOf(entry.lastUpdated) };
}

/** A movers-snapshot row: the move is gated on the row's disclosed source,
 *  the clock on its own `observedAt`. */
export function stockMoveOf(row: { changePct: number | null; source: string | null; observedAt: string | null }): ObservedMove {
  if (typeof row.source !== "string" || !row.source) return { pct: null, at: null };
  return { pct: finite(row.changePct), at: stampOf(row.observedAt) };
}

/** "Tue 13 Oct, 15:15 IST" for a valid ISO stamp, else null. */
export function stampOf(iso: string | null | undefined): string | null {
  if (typeof iso !== "string" || !iso || !Number.isFinite(Date.parse(iso))) return null;
  return formatIstStamp(new Date(iso));
}

/* ── formatting (the prototype's signed style) ───────────────────────── */

/** "+3.25%" / "−0.42%" / "0.00%" — or null when the move is not observed. */
export function signedPct(pct: number | null): string | null {
  const p = finite(pct);
  if (p === null) return null;
  const sign = p > 0 ? "+" : p < 0 ? "\u2212" : "";
  return `${sign}${Math.abs(p).toFixed(2)}%`;
}

const norm = (m: ObservedMove | null | undefined): { pct: number | null; at: string | null } =>
  m ? { pct: finite(m.pct), at: m.at ?? null } : { pct: null, at: null };

const obs = (m: { pct: number | null }): boolean => m.pct !== null;
const clock = (at: string | null): string => (at ? `at ${at}` : "observation time not disclosed");
const thin = 0.25; // percent: an index move smaller than this is "little changed"
const wide = 2; // pp: a selected-stock spread at least this wide is "wide"

/* ── the hero ────────────────────────────────────────────────────────── */

export function buildEdition(input: EditionInput): Edition {
  const b = norm(input.benchmark);
  const l = input.leader ? { ...input.leader, move: norm(input.leader.move) } : null;
  const g = input.laggard ? { ...input.laggard, move: norm(input.laggard.move) } : null;
  const x = input.crossAsset ? { ...input.crossAsset, move: norm(input.crossAsset.move) } : null;
  const bObs = obs(b);
  const lObs = l !== null && obs(l.move);
  const gObs = g !== null && obs(g.move);
  const xObs = x !== null && obs(x.move);

  let headline: string;
  let generic = false;
  if (bObs && lObs && gObs) {
    headline =
      Math.abs(b.pct!) < thin
        ? `${l!.symbol} leads, ${g!.symbol} lags — a quiet ${input.benchmarkLabel}.`
        : `${l!.symbol} leads, ${g!.symbol} lags, the ${input.benchmarkLabel} is ${b.pct! < 0 ? "lower" : "higher"}.`;
  } else if (lObs && gObs) {
    headline = `${l!.symbol} leads, ${g!.symbol} lags; the index move is not observed.`;
  } else if (bObs) {
    headline =
      Math.abs(b.pct!) < thin
        ? `A quiet ${input.benchmarkLabel}, with the selected extremes not observed.`
        : `${input.benchmarkLabel} is ${b.pct! < 0 ? "lower" : "higher"} at its own clock.`;
  } else if (xObs) {
    headline = `${x!.label} shows the largest move this page observed.`;
  } else {
    headline = "Today\u2019s tape, as observed.";
    generic = true;
  }

  const deck: string[] = [];
  // Each figure keeps its OWN clock: a stock's stamp is printed whenever it
  // differs from the stamp already given for the figure before it.
  const clockIfNew = (at: string | null, prev: string | null): string => (at && at !== prev ? ` (${at})` : "");
  if (bObs) {
    const word = b.pct! < 0 ? "down" : b.pct! > 0 ? "up" : "unchanged";
    deck.push(`At ${b.at ?? "an undisclosed time"}, ${input.benchmarkLabel} was ${word} ${Math.abs(b.pct!).toFixed(2)}%`);
    let prev = b.at;
    if (lObs) {
      deck.push(`with ${l!.symbol} ${l.move.pct! < 0 ? "down" : "up"} ${Math.abs(l.move.pct!).toFixed(2)}%${clockIfNew(l.move.at, prev)}`);
      prev = l.move.at ?? prev;
    }
    if (gObs) {
      deck.push(`and ${g!.symbol} ${g.move.pct! < 0 ? "down" : "up"} ${Math.abs(g.move.pct!).toFixed(2)}%${clockIfNew(g.move.at, prev)}`);
    }
  } else if (lObs && gObs) {
    deck.push(`${l!.symbol} was ${l.move.pct! < 0 ? "down" : "up"} ${Math.abs(l.move.pct!).toFixed(2)}% ${l.move.at ? `at ${l.move.at}` : "at an undisclosed time"}`);
    deck.push(`and ${g!.symbol} ${g.move.pct! < 0 ? "down" : "up"} ${Math.abs(g.move.pct!).toFixed(2)}% ${g.move.at ? `at ${g.move.at}` : "at an undisclosed time"}`);
  }
  let sentence = deck.join(", ");
  if (xObs) sentence += `${sentence ? ". " : ""}${x!.label} was ${x.move.pct! < 0 ? "down" : "up"} ${Math.abs(x.move.pct!).toFixed(2)}% ${clock(x.move.at)}`;
  sentence += `${sentence ? ". " : ""}Each figure keeps its own timestamp.`;

  const stat = (label: string, m: { pct: number | null; at: string | null }, level: string | null): HeroStat => {
    const o = obs(m);
    const tone = !o || m.pct === 0 ? "mute" : m.pct! > 0 ? "up" : "down";
    return {
      label,
      big: o ? signedPct(m.pct)! : "—",
      small: o ? clock(m.at) : "not observed",
      tone,
      observed: o,
      level: o ? level : null,
    };
  };

  const stats: HeroStat[] = [
    stat(input.benchmarkLabel, b, null),
    stat(l?.symbol ?? "Leading selected stock", l?.move ?? { pct: null, at: null }, l?.priceText ?? null),
    stat(g?.symbol ?? "Lagging selected stock", g?.move ?? { pct: null, at: null }, g?.priceText ?? null),
    stat(x?.label ?? "Cross-asset", x?.move ?? { pct: null, at: null }, null),
  ];

  return { headline, deck: sentence, generic, stats };
}

/* ── the opening spread ──────────────────────────────────────────────── */

export interface OpeningInput extends EditionInput {
  /** The other cross-asset prints on the page, each with its own clock. */
  otherCross: CrossPrint[];
}

/** The selected-stock spread in percentage points: leader minus laggard,
 *  only when BOTH extremes are observed. */
export function selectedSpread(leader: ObservedMove | null | undefined, laggard: ObservedMove | null | undefined): number | null {
  const a = norm(leader);
  const b = norm(laggard);
  if (a.pct === null || b.pct === null) return null;
  return a.pct - b.pct;
}

export function buildOpeningSpread(input: OpeningInput): OpeningSpread {
  const b = norm(input.benchmark);
  const bObs = obs(b);
  const l = input.leader ? { ...input.leader, move: norm(input.leader.move) } : null;
  const g = input.laggard ? { ...input.laggard, move: norm(input.laggard.move) } : null;
  const spread = selectedSpread(l?.move, g?.move);
  const prints = [input.crossAsset, ...input.otherCross]
    .filter((p): p is CrossPrint => p !== null && obs(norm(p.move)))
    .map((p) => ({ ...p, move: norm(p.move) }));
  const largest = prints.length > 0 ? prints.reduce((a, c) => (Math.abs(c.move.pct!) > Math.abs(a.move.pct!) ? c : a)) : null;

  const centre: OpeningCell = bObs
    ? {
        eyebrow: "THE CENTRE · INDIA",
        big: signedPct(b.pct)!,
        tone: b.pct === 0 ? "mute" : b.pct! > 0 ? "up" : "down",
        title: `${input.benchmarkLabel} ${b.at ? `at ${b.at}` : "· time not disclosed"}`,
        body: `The headline index was ${Math.abs(b.pct!) < thin ? "little changed" : `moved ${signedPct(b.pct)}`} at its own observation time. Other figures on this page keep their own clocks; they are not treated as simultaneous.`,
      }
    : {
        eyebrow: "THE CENTRE · INDIA",
        big: "—",
        tone: "mute",
        title: `${input.benchmarkLabel} not observed`,
        body: `No sourced ${input.benchmarkLabel} observation reached this render, so the page prints no index move rather than a stale or borrowed one.`,
      };

  const edges: OpeningCell =
    spread !== null
      ? {
          eyebrow: "THE EDGES · STOCKS",
          big: `${spread.toFixed(2)} pp`,
          tone: "mute",
          title: "Between selected extremes",
          body: `${l!.symbol} ${signedPct(l!.move.pct)} versus ${g!.symbol} ${signedPct(g!.move.pct)}${l!.move.at ? ` in the ${l!.move.at} snapshot` : ""}. That is a selected-stock spread, not a measure of full-market breadth.`,
        }
      : {
          eyebrow: "THE EDGES · STOCKS",
          big: "—",
          tone: "mute",
          title: "The selected extremes are not observed",
          body: "Both a leading and a lagging selected stock are needed to draw a spread; one is not observed on this render, so none is drawn.",
        };

  const rest = largest ? prints.filter((p) => p !== largest) : [];
  const outside: OpeningCell = largest
    ? {
        eyebrow: "THE OUTSIDE WORLD · CROSS-ASSET",
        big: signedPct(largest.move.pct)!,
        tone: largest.move.pct! > 0 ? "up" : "down",
        title: `${largest.label} ${largest.move.at ? `at ${largest.move.at}` : "· time not disclosed"}`,
        body:
          (rest.length > 0
            ? `${rest.map((p) => `${p.label} ${signedPct(p.move.pct)}`).join(", ")} in the same recorded set. `
            : "") + "These prints are not simultaneous; each keeps its own observation time.",
      }
    : {
        eyebrow: "THE OUTSIDE WORLD · CROSS-ASSET",
        big: "—",
        tone: "mute",
        title: "No cross-asset print observed",
        body: "No world, commodity or crypto quote with a disclosed source reached this render, so the outside-world cell stays empty.",
      };

  const canSay: string[] = [];
  if (bObs) canSay.push(`the ${input.benchmarkLabel} move at its own observation time`);
  if (spread !== null) canSay.push("the spread between the selected extremes, as a selected-stock measure");
  if (largest) canSay.push(`the largest observed cross-asset move (${largest.label})`);

  const cannotSay: string[] = [];
  if (!bObs) cannotSay.push(`what the ${input.benchmarkLabel} did; its move is not observed`);
  if (spread === null) cannotSay.push("the spread between selected extremes");
  if (!largest) cannotSay.push("which cross-asset print moved most");
  cannotSay.push("whether most NSE stocks advanced or declined; breadth is not part of this server render");
  cannotSay.push("that any two of these prints happened at the same moment");

  const title =
    bObs && spread !== null && Math.abs(b.pct!) < thin && spread >= wide
      ? "A quiet index can hide a very active market."
      : bObs && spread !== null
        ? `A ${b.pct! < 0 ? "lower" : "higher"} index, a ${spread >= wide ? "wide" : "narrow"} selected spread beneath.`
        : bObs
          ? `The ${input.benchmarkLabel}, at its own clock.`
          : "The session in three observations.";

  return { title, centre, edges, outside, canSay, cannotSay };
}
