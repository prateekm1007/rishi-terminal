/**
 * lib/pulse/desk/brief.ts — the ONE brief builder (token: pulse-v7-desk-chrome).
 *
 * The 60-Sec Brief modal and the Copy Brief / Copy Markdown Memo actions
 * read the same three beats:
 *   1. What happened          — the leaders and the laggard the Overview
 *                               already counts (lib/pulse/overviewStory — the
 *                               ONE derivation, never a second sort);
 *   2. The biggest divergence — the widest cross-asset spread on this
 *                               snapshot, in percentage points;
 *   3. What's withheld & watch next — the statistics the Evidence tab
 *                               withholds (lib/pulse/evidenceStates), the
 *                               sources with no datable print, any STALE
 *                               observation and the block-deal read.
 *
 * Every clause is COMPUTED from the observed snapshot the tabs render; an
 * unobserved input withholds its clause rather than borrowing a number
 * (C1/C36). The designer file's exemplar sentences are never typed in.
 *
 * Pure: no clock, no randomness, no I/O.
 */

import { overviewStory, longIstStamp, signedPct, type StorySector } from "@/lib/pulse/overviewStory";
import { WITHHELD_STATISTICS } from "@/lib/pulse/evidenceStates";
import { dealsFace, formatCrore, type BlocksPayload, type DealsFace } from "@/lib/pulse/dealsFace";
import type { SignalIndex } from "./signalIndex";

export interface BriefSegment {
  text: string;
  /** Rendered in bold (the figures the beat is about). */
  strong?: boolean;
  /** A directional tone for a figure; null is neutral (no colour-only meaning — the sign is in the text). */
  tone?: "up" | "down" | null;
}

export interface BriefBeat {
  /** The Smart Brevity lead ("What happened"). */
  label: string;
  /** The modal's kicker ("1 · The Big Move"). */
  kicker: string;
  /** True when the beat is a withholding (the modal paints its rule in the stale tone). */
  withheld: boolean;
  /** The render form: plain and bold segments. */
  segments: BriefSegment[];
  /** The copy form — one plain line. */
  text: string;
}

export interface BriefInput {
  /** The signal index built over the live snapshot. */
  index: SignalIndex;
  /** The block-deal payload (the deals read). */
  blocks: BlocksPayload | null;
  /** The breadth payload's own freshness, as the masthead badge computes it. */
  breadthStatus: string | null;
  /** The observed US 10Y yield, percent — or null (the clause drops out). */
  us10yPct: number | null;
  /** Labels of the monthly indicators with no datable source. */
  withdrawnLabels: readonly string[];
  /** The Evidence tab's STALE example, verbatim — or null. */
  staleNote: string | null;
}

export interface DeskBrief {
  beats: BriefBeat[];
  /** The newest OBSERVATION stamp on the snapshot (never the wall clock); null when none is disclosed. */
  stamp: string | null;
  snapshotLine: string;
}

type Tone = "up" | "down";

const toneOf = (v: number | null): Tone | null => (v === null ? null : v > 0 ? "up" : v < 0 ? "down" : null);

/** One clause of a beat: a plain form for copy and segments for render. */
interface Clause {
  plain: string;
  render: BriefSegment[];
}

const plain = (text: string): BriefSegment => ({ text });

function joinClauses(clauses: Clause[], sep: string): { segments: BriefSegment[]; text: string } {
  const segments: BriefSegment[] = [];
  clauses.forEach((c, i) => {
    if (i > 0) segments.push(plain(sep));
    segments.push(...c.render);
  });
  return { segments, text: clauses.map((c) => c.plain).join(sep) };
}

/** The labels of the statistics the Evidence tab withholds — keyed by its
 *  own null fields so the two can never drift apart. */
const STATISTIC_LABELS: Record<keyof typeof WITHHELD_STATISTICS, string> = {
  winRate: "forward-return win rate",
  averageForwardReturn: "average forward return",
  verifiedInstances: "verified instances",
};
export const WITHHELD_STATISTIC_LABELS: readonly string[] = Object.freeze(
  (Object.keys(WITHHELD_STATISTICS) as Array<keyof typeof STATISTIC_LABELS>).map((k) => STATISTIC_LABELS[k]),
);

/** Beat 1 — the leaders and the laggard the Overview counts. */
function whatHappenedBeat(index: SignalIndex): BriefBeat {
  const nifty = index.byKey("NIFTY 50");
  const sectors: StorySector[] = index.signals
    .filter((s) => s.kind === "sector")
    .map((s) => ({ sector: s.id, changePct: s.changePct }));
  const story = overviewStory({
    sectors: [{ sector: "NIFTY 50", changePct: nifty?.changePct ?? null }, ...sectors],
    niftyChangePct: nifty?.changePct ?? null,
    spxChangePct: index.byKey("S&P 500")?.changePct ?? null,
  });

  const clauses: Clause[] = [];
  if (nifty && nifty.price !== null) {
    const figure = `${nifty.priceText} (${signedPct(nifty.changePct)})`;
    clauses.push({
      plain: `${nifty.id}: ${figure}`,
      render: [plain(`${nifty.id}: `), { text: figure, strong: true, tone: toneOf(nifty.changePct) }],
    });
  }
  const counts = story.sectorCounts;
  if (counts.total > 0) {
    const figure = `${counts.advancing} of ${counts.total}`;
    clauses.push({
      plain: `${figure} NSE sector${counts.total === 1 ? "" : "s"} advancing`,
      render: [{ text: figure, strong: true }, plain(` NSE sector${counts.total === 1 ? "" : "s"} advancing`)],
    });
  }
  if (story.leader) {
    const leaders = [story.leader, story.runnerUp].filter(
      (s, i): s is { name: string; changePct: number } => s !== null && (i === 0 || s.name !== story.leader?.name),
    );
    const render: BriefSegment[] = [];
    const names: string[] = [];
    leaders.forEach((l, i) => {
      if (i > 0) render.push(plain(", "));
      render.push({ text: `${l.name} (${signedPct(l.changePct)})`, strong: true, tone: toneOf(l.changePct) });
      names.push(`${l.name} ${signedPct(l.changePct)}`);
    });
    clauses.push({ plain: `leaders ${names.join(", ")}`, render: [...render, plain(" led")] });
  }
  if (story.laggard && story.laggard.name !== story.leader?.name) {
    const lag = story.laggard;
    clauses.push({
      plain: `laggard ${lag.name} ${signedPct(lag.changePct)}`,
      render: [
        plain(counts.declining === 1 ? " while " : " and "),
        { text: `${lag.name} (${signedPct(lag.changePct)})`, strong: true, tone: toneOf(lag.changePct) },
        plain(counts.declining === 1 ? " trails alone" : " lagged"),
      ],
    });
  }

  const withheld = clauses.length === 0;
  const joined = joinClauses(clauses, " · ");
  const WITHHOLDING =
    "The index and sector moves are not observed in the current snapshot — the read is withheld until an observation lands.";
  return {
    label: "What happened",
    kicker: "1 · The Big Move",
    withheld,
    segments: withheld ? [plain(WITHHOLDING)] : joined.segments,
    text: withheld ? WITHHOLDING : joined.text,
  };
}

/** Beat 2 — the widest cross-asset spread. */
function divergenceBeat(index: SignalIndex, us10yPct: number | null): BriefBeat {
  const crossAsset = index.signals.filter(
    (s) => (s.group === "benchmarks" || s.group === "crypto" || s.group === "forex") && s.changePct !== null,
  );
  const clauses: Clause[] = [];
  let withheld = false;
  if (crossAsset.length >= 2) {
    const top = crossAsset.reduce((best, s) => ((s.changePct as number) > (best.changePct as number) ? s : best));
    const bottom = crossAsset.reduce((best, s) => ((s.changePct as number) < (best.changePct as number) ? s : best));
    if (top.id !== bottom.id) {
      const spread = (top.changePct as number) - (bottom.changePct as number);
      const figure = `${spread.toFixed(2)} pp`;
      clauses.push({
        plain: `Widest cross-asset spread: ${top.id} ${signedPct(top.changePct)} against ${bottom.id} ${signedPct(bottom.changePct)} — ${figure}`,
        render: [
          plain("Widest cross-asset spread: "),
          { text: `${top.id} ${signedPct(top.changePct)}`, strong: true, tone: toneOf(top.changePct) },
          plain(" against "),
          { text: `${bottom.id} ${signedPct(bottom.changePct)}`, strong: true, tone: toneOf(bottom.changePct) },
          plain(" — a "),
          { text: figure, strong: true },
          plain(" spread"),
        ],
      });
    }
  }
  if (clauses.length === 0) withheld = true;
  if (us10yPct !== null && Number.isFinite(us10yPct)) {
    const figure = `${us10yPct.toFixed(2)}%`;
    clauses.push({
      plain: `US 10Y ${figure}`,
      render: [plain("US 10Y yield at "), { text: figure, strong: true }],
    });
  }
  const WITHHOLDING = "Fewer than two cross-asset prints carry an observed change — the widest spread is withheld.";
  const joined = joinClauses(clauses, " · ");
  return {
    label: "The biggest divergence",
    kicker: "2 · The Biggest Divergence",
    withheld,
    segments: withheld ? [plain(WITHHOLDING), ...joined.segments] : joined.segments,
    text: withheld ? [WITHHOLDING, ...clauses.map((c) => c.plain)].join(" · ") : joined.text,
  };
}

/** The block-deal clause in the Deals tab's own vocabulary. */
function dealsClause(face: DealsFace): string | null {
  if (face.totalDeals === null) return null;
  if (face.totalDeals === 0) return "No block-deal observation in the latest provider payload";
  const n = face.totalDeals;
  let clause = `${n} NSE block print${n === 1 ? "" : "s"}`;
  if (face.totalValueCr !== null) clause += ` totaling ${formatCrore(face.totalValueCr)}`;
  if (face.distributionCount === n && n > 0) clause += " (all skewed to distribution)";
  else if (face.distributionCount > 0) clause += ` (${face.distributionCount} of ${n} skewed to distribution)`;
  return clause;
}

/** Beat 3 — what stays withheld and what to watch next. */
function withheldBeat(input: BriefInput): BriefBeat {
  const labels = Array.from(new Set(input.withdrawnLabels.map((l) => l.trim()).filter(Boolean)));
  const clauses: Clause[] = [];
  const stats = WITHHELD_STATISTIC_LABELS.join(", ");
  clauses.push({
    plain: `Withheld: ${stats}`,
    render: [plain("Withheld until outcomes are recorded: "), { text: stats, strong: true }],
  });
  if (labels.length > 0) {
    clauses.push({
      plain: `Unavailable: ${labels.join(", ")}`,
      render: [plain("No datable source yet for "), { text: labels.join(", "), strong: true }],
    });
  }
  if (input.staleNote) {
    clauses.push({
      plain: `STALE: ${input.staleNote}`,
      render: [plain("Flagged stale: "), { text: input.staleNote, strong: true }],
    });
  }
  const deals = dealsClause(dealsFace(input.blocks));
  if (deals) {
    clauses.push({ plain: `Block deals: ${deals}`, render: [plain("Block deals: "), { text: deals, strong: true }] });
  }
  const joined = joinClauses(clauses, " · ");
  return {
    label: "What's withheld & watch next",
    kicker: "3 · What's Withheld & Watch Next",
    withheld: true,
    segments: joined.segments,
    text: joined.text,
  };
}

/** The newest upstream observation stamp on the snapshot; null when none is disclosed. */
function newestObservation(index: SignalIndex): string | null {
  let best: string | null = null;
  for (const s of index.signals) {
    if (s.observedAt === null) continue;
    const ms = Date.parse(s.observedAt);
    if (!Number.isFinite(ms)) continue;
    if (best === null || ms > Date.parse(best)) best = s.observedAt;
  }
  return best;
}

/** Build the three beats and the snapshot line from the observed snapshot. */
export function buildBrief(input: BriefInput): DeskBrief {
  const beats: BriefBeat[] = [
    whatHappenedBeat(input.index),
    divergenceBeat(input.index, input.us10yPct),
    withheldBeat(input),
  ];
  const stampIso = newestObservation(input.index);
  const stamp = stampIso ? longIstStamp(stampIso) : null;
  return {
    beats,
    stamp,
    snapshotLine: `Snapshot: ${stamp ?? "—"} · breadth ${input.breadthStatus ?? "—"}`,
  };
}
