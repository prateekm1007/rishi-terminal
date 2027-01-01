/**
 * lib/pulse/overviewEditorial.ts — the v7 Overview editorial layer (token:
 * pulse-v7-overview-editorial). The locked v7 mockup writes its curiosity
 * questions, causal chain, Smart Brevity beats, sentiment boxes, sector
 * spotlight captions and morning-calibration answers by hand; production
 * cannot (rule 4). Every string, statistic, option list and label this
 * module returns is COMPUTED from the SAME observed snapshot the Overview
 * tab already renders (the page's single prices / breadth / blocks fetches
 * plus the mood face and the US Treasury tenors the lens context carries).
 *
 * Honesty discipline (C1 / C35 / C36):
 *   - `null` is a real value. An unobserved input withholds its clause, its
 *     question, its node or its beat — it never becomes 0, a default read or
 *     a plausible narrative.
 *   - a node with a null input renders "—" and a withheld note.
 *   - the two sentiment bars are separate 0–100 scales and never share one;
 *     the crypto Fear & Greed reading renders only when an observed value
 *     reaches this surface, otherwise the box says so in words.
 *   - a persisted calibration answer counts only while the derived answer it
 *     was given against is the one the current snapshot still derives.
 *
 * Pure: no clock, no randomness, no I/O. The one date the module prints is
 * read off the newest OBSERVATION stamp on the tape, never the wall clock,
 * and computed arithmetically (rule 18) so SSR and hydration agree.
 */

import { istParts } from "@/lib/marketHours";
import { WORLD_ROSTER } from "./globalView";
import { dealsFace, formatCrore, type DealRow } from "./dealsFace";
import { WITHHELD_STATISTICS } from "./evidenceStates";
import {
  constituentBreadthFace,
  quoteChangePct,
  quotePrice,
  sectorBreadthCounts,
  signedPct,
  type ConstituentCounts,
  type StoryQuote,
  type StorySector,
} from "./overviewStory";

// ── persisted keys (mirror the mockup) ──────────────────────────────────────

/** The curiosity questions the reader has opened (an array of question ids). */
export const EXPLORED_QUESTIONS_STORAGE = "rishi_pulse_qs_v3";
/** The morning-calibration picks: `{ [questionId]: { p: pickedKey, a: answerKeyAtPickTime } }`. */
export const CALIBRATION_STORAGE = "rishi_pulse_cal_v4";

// ── inputs ──────────────────────────────────────────────────────────────────

/** A breadth sector row; the open/high/low fields ride the same wire. */
export interface EditorialSectorRow extends StorySector {
  last?: number | string | null;
  open?: number | string | null;
  high?: number | string | null;
  low?: number | string | null;
}

/** One provider deal row as /api/pulse/blocks serves it (every field nullable). */
export interface EditorialDealRow {
  symbol?: string | null;
  quantity?: number | null;
  price?: number | null;
  value?: number | null;
  changePct?: number | null;
  side?: string | null;
  series?: string | null;
}

/** The structural slice of the blocks payload the editorial reads. */
export interface EditorialBlocks {
  deals?: EditorialDealRow[] | null;
  count?: number | null;
  timestamp?: string | null;
}

export interface OverviewEditorialInputs {
  /** The page's ONE quote snapshot (the tape's symbols), or null before it lands. */
  prices: Readonly<Record<string, StoryQuote>> | null;
  /** The breadth payload's sector rows (the NIFTY 50 benchmark row may be present). */
  sectors: readonly EditorialSectorRow[] | null;
  /** The page's ONE block-deal payload. */
  blocks: EditorialBlocks | null;
  /** The breadth payload's constituent counts (either face the tab already reads). */
  breadth: { equityBreadth?: ConstituentCounts | null; breadth?: ConstituentCounts | null } | null;
  /** The existing market-mood score (0–100) — the ONE mood face the page renders. */
  moodScore: number | null;
  /** US 10Y Treasury yield, percent. */
  us10yPct: number | null;
  /** US 2Y Treasury yield, percent. */
  us2yPct: number | null;
  /** Crypto Fear & Greed (0–100) — only when an observed value reaches this surface. */
  cryptoFearGreed: number | null;
}

// ── small helpers ───────────────────────────────────────────────────────────

function finite(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "string" && v.trim() !== "") {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/** A score the sentiment bars may draw: a finite number inside 0–100, else null. */
function scaleScore(v: number | null): number | null {
  if (v === null || !Number.isFinite(v) || v < 0 || v > 100) return null;
  return v;
}

const plural = (n: number, one: string, many = `${one}s`): string => (n === 1 ? one : many);

function obsChange(prices: OverviewEditorialInputs["prices"], sym: string): number | null {
  return quoteChangePct(prices?.[sym] ?? null);
}

function obsLevel(prices: OverviewEditorialInputs["prices"], sym: string): number | null {
  return quotePrice(prices?.[sym] ?? null);
}

/** A rich-text run: plain text, or a figure/name the editorial sets in bold. */
export interface EditorialSegment {
  text: string;
  strong?: boolean;
}

const t = (text: string): EditorialSegment => ({ text });
const b = (text: string): EditorialSegment => ({ text, strong: true });

/** The NSE sector rows with the NIFTY 50 benchmark excluded. */
function rosterRows(sectors: OverviewEditorialInputs["sectors"]): EditorialSectorRow[] {
  return (sectors ?? []).filter((s) => s && typeof s.sector === "string" && s.sector !== "NIFTY 50");
}

const INDIA_ROSTER = WORLD_ROSTER.filter((r) => r.region === "India");
const US_ROSTER = WORLD_ROSTER.filter((r) => r.region === "US");

/** The widest India-vs-US gap on the snapshot: the pair and its signed prints. */
export interface WidestIndiaUsGap {
  india: { name: string; changePct: number };
  us: { name: string; changePct: number };
  /** |india − us| in percentage points. */
  gapPp: number;
}

/** The India/US print pair with the widest absolute gap; null unless both sides are observed. */
export function widestIndiaUsGap(prices: OverviewEditorialInputs["prices"]): WidestIndiaUsGap | null {
  let best: WidestIndiaUsGap | null = null;
  for (const india of INDIA_ROSTER) {
    const i = obsChange(prices, india.sym);
    if (i === null) continue;
    for (const us of US_ROSTER) {
      const u = obsChange(prices, us.sym);
      if (u === null) continue;
      const gap = Math.abs(i - u);
      if (best === null || gap > best.gapPp) {
        best = { india: { name: india.label, changePct: i }, us: { name: us.label, changePct: u }, gapPp: gap };
      }
    }
  }
  return best;
}

/** The constituent breadth face the tab renders (the NIFTY-50 counts, else the sector-index classification). */
function breadthFace(input: Pick<OverviewEditorialInputs, "breadth">) {
  return constituentBreadthFace(input.breadth?.equityBreadth) ?? constituentBreadthFace(input.breadth?.breadth);
}

// ── 1. the principle line ───────────────────────────────────────────────────

export interface PrincipleLine {
  /** The mono kicker: the epigram's attribution. */
  kicker: string;
  /** The epigram. Its middle clause names the two sentiment prints only when both are observed. */
  text: string;
}

/**
 * The session principle epigram — static editorial copy (the v7 mockup's
 * "Session Principle", a theme after Morgan Housel's writing; it is a
 * paraphrase, never presented as a verbatim quotation). The illustration
 * that pairs the two sentiment prints is COMPUTED and withheld unless both
 * are observed.
 */
export function principleLine(input: Pick<OverviewEditorialInputs, "moodScore" | "cryptoFearGreed">): PrincipleLine {
  const mood = scaleScore(input.moodScore);
  const fng = scaleScore(input.cryptoFearGreed);
  const illustration = mood !== null && fng !== null ? ` — Nifty breadth at ${Math.round(mood)}/100 alongside crypto sentiment at ${Math.round(fng)}/100` : "";
  return {
    kicker: "Session Principle · after Morgan Housel",
    text: `Two markets can price opposite emotions on the same morning${illustration} — because every crowd watches a different clock.`,
  };
}

/** The breadth marginalia note, templated from the observed A/D face. */
export function breadthMarginalia(input: Pick<OverviewEditorialInputs, "breadth">): string {
  const face = breadthFace(input);
  if (face === null) {
    return "An index can close green on a handful of mega-caps alone. The A/D ratio renders when constituent counts land — until then nothing is estimated.";
  }
  if (face.adRatio === null) {
    return `An index can close green on a handful of mega-caps alone. Every classified constituent advanced (${face.advances} of ${face.total}) — as broad as the count allows.`;
  }
  return `An index can close green on a handful of mega-caps alone. An A/D ratio of ${face.adRatio.toFixed(2)} (${face.advances} of ${face.total} stocks up) tells you whether today's bid was broad or narrow.`;
}

// ── 2. the curiosity rail ───────────────────────────────────────────────────

export type CuriosityQuestionId = "q_div" | "q_range" | "q_deals";
const QUESTION_IDS: ReadonlySet<string> = new Set<CuriosityQuestionId>(["q_div", "q_range", "q_deals"]);

/** The bar a sector must close at (percent of its day range) to count as "closed near its high" in the question. */
export const CONVICTION_RANGE_PCT = 85;

export interface CuriosityQuestion {
  id: CuriosityQuestionId;
  kicker: string;
  title: string;
  teaser: string;
  /** The tab jump, through the existing URL mechanism with its hand-off params. */
  href: string;
  /** False when an input is unobserved: the card then carries the honest withheld line. */
  observed: boolean;
}

/** The parse of the persisted explored-questions list: known ids only, de-duplicated; corrupt data answers []. */
export function parseExploredQuestions(raw: string | null | undefined): CuriosityQuestionId[] {
  let parsed: unknown;
  try {
    parsed = raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  const out: CuriosityQuestionId[] = [];
  for (const x of parsed) {
    if (typeof x === "string" && QUESTION_IDS.has(x) && !out.includes(x as CuriosityQuestionId)) out.push(x as CuriosityQuestionId);
  }
  return out;
}

/** A range position a row can actually be sorted by; null when the row carries no usable day range. */
export function rangePosition(row: Pick<EditorialSectorRow, "last" | "high" | "low">): number | null {
  const last = finite(row.last);
  const high = finite(row.high);
  const low = finite(row.low);
  if (last === null || high === null || low === null) return null;
  if (!(high > low)) return null;
  return Math.max(0, Math.min(100, ((last - low) / (high - low)) * 100));
}

/**
 * Exactly three questions, computed from the snapshot: the divergence
 * question from the widest India-vs-US spread, the sector-conviction
 * question from the close-in-range roster, and the block-deal question from
 * the observed deal count and value. A question whose inputs are unobserved
 * is withheld with an honest line (observed: false) — the card still jumps.
 */
export function curiosityQuestions(input: OverviewEditorialInputs): CuriosityQuestion[] {
  const gap = widestIndiaUsGap(input.prices);

  const div: CuriosityQuestion = gap
    ? {
        id: "q_div",
        kicker: "Macro vs. Equity",
        title: `Why did ${gap.india.name} move ${signedPct(gap.india.changePct)} while ${gap.us.name} moved ${signedPct(gap.us.changePct)}?`,
        teaser: `A ${gap.gapPp.toFixed(2)} pp gap between the two prints — compare India and the US on one scale.`,
        href: "/pulse?tab=global&ca=india_us",
        observed: true,
      }
    : {
        id: "q_div",
        kicker: "Macro vs. Equity",
        title: "India and US index prints are not observed right now",
        teaser: "Both an India and a US index print are not observed right now — the divergence question opens when both sides of the gap land.",
        href: "/pulse?tab=global",
        observed: false,
      };

  const roster = rosterRows(input.sectors);
  const withRange = roster.filter((r) => rangePosition(r) !== null).length;
  const nearHigh = roster.filter((r) => {
    const pos = rangePosition(r);
    return pos !== null && pos >= CONVICTION_RANGE_PCT;
  }).length;
  const range: CuriosityQuestion = withRange > 0
    ? {
        id: "q_range",
        kicker: "Sector Conviction",
        title: "Which sectors closed at their highs versus fading off peaks?",
        teaser: `${withRange} of ${roster.length} NSE sector ${plural(roster.length, "row")} carry a day range; ${nearHigh} closed in the top ${100 - CONVICTION_RANGE_PCT}% of it.`,
        href: "/pulse?tab=sectors&sort=rangePos",
        observed: true,
      }
    : {
        id: "q_range",
        kicker: "Sector Conviction",
        title: "No sector row carries a day range yet",
        teaser: "No NSE sector row carries an open/high/low range yet — the conviction sort opens when the range arrives.",
        href: "/pulse?tab=sectors",
        observed: false,
      };

  const face = dealsFace(toBlocksPayload(input.blocks));
  let deals: CuriosityQuestion;
  if (face.totalDeals === null) {
    deals = {
      id: "q_deals",
      kicker: "Institutional Flow",
      title: "The block-deal observation has not landed yet",
      teaser: "The block-deal observation has not landed yet — nothing is estimated.",
      href: "/pulse?tab=deals",
      observed: false,
    };
  } else if (face.totalDeals === 0) {
    deals = {
      id: "q_deals",
      kicker: "Institutional Flow",
      title: "No NSE block deal printed in the latest provider observation",
      teaser: "The Block Deals desk reads the same empty snapshot — no row is padded in.",
      href: "/pulse?tab=deals",
      observed: true,
    };
  } else {
    const symbols = (input.blocks?.deals ?? [])
      .map((d) => (typeof d.symbol === "string" ? d.symbol.trim() : ""))
      .filter(Boolean)
      .slice(0, 2);
    const symbolClause = symbols.length > 0 ? ` — ${symbols.join(" & ")}` : "";
    deals = {
      id: "q_deals",
      kicker: "Institutional Flow",
      title: face.totalValueCr !== null
        ? `What actually printed inside ${formatCrore(face.totalValueCr)} of block deals?`
        : `What actually printed across ${face.totalDeals} NSE block ${plural(face.totalDeals, "deal")}?`,
      teaser: `Inspect the ${face.totalDeals} execution ${plural(face.totalDeals, "print")}${symbolClause}.`,
      href: "/pulse?tab=deals",
      observed: true,
    };
  }

  return [div, range, deals];
}

/** The blocks payload in the shape lib/pulse/dealsFace reads (missing fields answer null, never 0). */
function toBlocksPayload(blocks: EditorialBlocks | null | undefined) {
  const deals = Array.isArray(blocks?.deals) ? blocks.deals : null;
  return {
    deals: deals === null ? null : deals.map((d): DealRow => ({
      symbol: typeof d?.symbol === "string" ? d.symbol : "",
      quantity: finite(d?.quantity),
      price: finite(d?.price),
      value: finite(d?.value),
      changePct: finite(d?.changePct),
      side: typeof d?.side === "string" ? d.side : null,
      series: typeof d?.series === "string" ? d.series : null,
    })),
    count: typeof blocks?.count === "number" && Number.isFinite(blocks.count) ? blocks.count : null,
    timestamp: typeof blocks?.timestamp === "string" ? blocks.timestamp : null,
  };
}

// ── 3. the causal story chain ───────────────────────────────────────────────

export interface CausalNode {
  /** 1-based position in the thread. */
  step: number;
  label: string;
  /** The observed value as printed on the node (a yield in percent, a signed day change, or "—"). */
  value: string;
  /** Tone class: pb-up / pb-down / pb-mute / "". */
  toneCls: string;
  /** The templated explanation — only over observed values. */
  explanation: string;
  /** True when every input of the node is unobserved: the node prints "—" and withholds its narrative. */
  withheld: boolean;
  /** The active node's CTA: a jump to the node's desk through the existing URL mechanism. */
  cta: { label: string; href: string };
}

const WITHHELD_NOTE = "This step is withheld rather than narrated — nothing is estimated.";

/**
 * The four-node thread (US 10Y yield → US equities → oil/gold → Nifty 50).
 * Each value comes from the snapshot and each explanation is templated from
 * observed values; a node with a null input renders "—" and a withheld note.
 */
export function causalChain(input: OverviewEditorialInputs): CausalNode[] {
  // 1. US 10Y yield
  const us10y = input.us10yPct;
  const slopeBps = us10y !== null && input.us2yPct !== null ? Math.round((us10y - input.us2yPct) * 100) : null;
  const yieldNode: CausalNode = {
    step: 1,
    label: "US 10Y Yield",
    value: us10y === null ? "—" : `${us10y.toFixed(2)}%`,
    toneCls: us10y === null ? "pb-mute" : "",
    explanation: us10y === null
      ? `The US 10Y yield is not observed right now. ${WITHHELD_NOTE}`
      : `The US 10Y Treasury yield sits at ${us10y.toFixed(2)}% on the observed snapshot${
          slopeBps === null ? "" : `, with the 2s10s slope at ${slopeBps >= 0 ? "+" : "−"}${Math.abs(slopeBps)} bps`
        }. The 10-year yield is the discount rate equities are priced against — the first link in this thread.`,
    withheld: us10y === null,
    cta: { label: "Open Yield Curve →", href: "/pulse?tab=macro" },
  };

  // 2. US equities
  const spx = obsChange(input.prices, "SPX");
  const ixic = obsChange(input.prices, "IXIC");
  const equitiesNode: CausalNode = {
    step: 2,
    label: "US Equities",
    value: spx === null ? "—" : signedPct(spx),
    toneCls: spx === null ? "pb-mute" : spx > 0 ? "pb-up" : spx < 0 ? "pb-down" : "",
    explanation: spx === null
      ? `The S&P 500 day change is not observed right now. ${WITHHELD_NOTE}`
      : `The S&P 500 moves ${signedPct(spx)} on the observed snapshot${
          ixic === null ? "" : ` while the Nasdaq reads ${signedPct(ixic)}`
        }. ${
          // the rate backdrop is named only when the yield itself is observed
          us10y === null
            ? "The US 10Y yield is not observed right now, so the rate backdrop of this step is withheld."
            : `That is the US equity leg of the thread, priced against a 10Y at ${us10y.toFixed(2)}%.`
        }`,
    withheld: spx === null,
    cta: { label: "View World Markets →", href: "/pulse?tab=global&sub=world" },
  };

  // 3. Oil / gold — each leg independently nullable
  const wti = obsChange(input.prices, "WTI");
  const gold = obsChange(input.prices, "GOLD");
  const legs: string[] = [];
  if (wti === null) legs.push("The WTI day change is not observed right now");
  else legs.push(`WTI crude moves ${signedPct(wti)}`);
  if (gold === null) legs.push("the gold day change is not observed right now");
  else legs.push(`gold ${signedPct(gold)}`);
  const oilTone = [wti, gold].every((v) => v === null)
    ? "pb-mute"
    : (wti ?? gold ?? 0) >= 0 && (gold ?? wti ?? 0) >= 0
      ? "pb-up"
      : (wti ?? gold ?? 0) <= 0 && (gold ?? wti ?? 0) <= 0
        ? "pb-down"
        : "";
  const oilNode: CausalNode = {
    step: 3,
    label: "Oil / Gold",
    value: wti === null && gold === null
      ? "—"
      : `${wti === null ? "—" : signedPct(wti)} / ${gold === null ? "—" : signedPct(gold)}`,
    toneCls: oilTone,
    explanation:
      wti === null && gold === null
        ? `The WTI and gold day changes are not observed right now. ${WITHHELD_NOTE}`
        : `${legs.join(wti !== null && gold !== null ? " and " : "; ")} on the observed snapshot — the real-asset leg of the thread, where input costs and inflation expectations are read.`,
    withheld: wti === null && gold === null,
    cta: { label: "Inspect Divergence →", href: "/pulse?tab=global&ca=Commodity" },
  };

  // 4. Nifty 50
  const nifty = obsChange(input.prices, "NIFTY50");
  const counts = sectorBreadthCounts(input.sectors ?? []);
  const face = breadthFace(input);
  const indiaNode: CausalNode = {
    step: 4,
    label: "Nifty 50",
    value: nifty === null ? "—" : signedPct(nifty),
    toneCls: nifty === null ? "pb-mute" : nifty > 0 ? "pb-up" : nifty < 0 ? "pb-down" : "",
    explanation: nifty === null
      ? `The Nifty 50 day change is not observed right now. ${WITHHELD_NOTE}`
      : `Nifty 50 moves ${signedPct(nifty)}${
          counts.total > 0 ? ` with ${counts.advancing} of ${counts.total} NSE sector indices advancing` : ""
        }${
          face ? ` and ${face.advances} of ${face.total} constituents advancing` : ""
        } — the India leg of the thread.`,
    withheld: nifty === null,
    cta: { label: "Check Sector Conviction →", href: "/pulse?tab=sectors&sort=rangePos" },
  };

  return [yieldNode, equitiesNode, oilNode, indiaNode];
}

// ── 4. Smart Brevity beats + the one-liner ──────────────────────────────────

export interface BrevityBeat {
  label: string;
  /** The beat as rich text: plain runs and the figures/names set in bold. */
  segments: ReadonlyArray<EditorialSegment>;
  /** True for the withheld beat and for any beat whose inputs are unobserved. */
  withheld: boolean;
}

/** The headline prints the divergence question may rank (commodities, India, crypto). */
const DIVERGENCE_CANDIDATES: ReadonlyArray<{ sym: string; name: string; group: string }> = [
  { sym: "WTI", name: "WTI Crude", group: "Commodity" },
  { sym: "SILVER", name: "Silver", group: "Commodity" },
  { sym: "GOLD", name: "Gold", group: "Commodity" },
  { sym: "NIFTY50", name: "Nifty 50", group: "india_us" },
  { sym: "BTC", name: "Bitcoin", group: "Crypto" },
];

/** The commodity inputs whose absence the withheld beat names. */
const WITHHELD_WHEN_MISSING: ReadonlyArray<{ sym: string; label: string }> = [
  { sym: "SPX", label: "the S&P 500 day change" },
  { sym: "WTI", label: "the WTI day change" },
  { sym: "GOLD", label: "the gold day change" },
];

/**
 * The three beats the brief also carries — what happened / the biggest
 * divergence / what stays withheld — computed here from the snapshot. Each
 * beat withholds its clause when its input is unobserved; the third beat is
 * always the withheld one and lists exactly what this snapshot is missing.
 */
export function brevityBeats(input: OverviewEditorialInputs): BrevityBeat[] {
  const observed = rosterRows(input.sectors)
    .map((r) => ({ name: r.sector, changePct: finite(r.changePct) }))
    .filter((r): r is { name: string; changePct: number } => r.changePct !== null)
    .sort((a, b) => b.changePct - a.changePct);
  const counts = sectorBreadthCounts(input.sectors ?? []);
  const leader = observed[0] ?? null;
  const runnerUp = observed[1] ?? null;
  const laggard = observed.length > 0 ? observed[observed.length - 1] : null;
  const nifty = obsChange(input.prices, "NIFTY50");

  // Beat 1 — what happened
  let happened: BrevityBeat;
  if (leader === null && nifty === null) {
    happened = { label: "What happened", segments: [t("No index or sector observation is in the current payload — nothing is estimated.")], withheld: true };
  } else {
    const segs: EditorialSegment[] = [];
    if (leader !== null) {
      segs.push(b(`${leader.name} (${signedPct(leader.changePct)})`));
      if (runnerUp && runnerUp.name !== leader.name) segs.push(t(" and "), b(`${runnerUp.name} (${signedPct(runnerUp.changePct)})`));
      if (counts.total > 0) segs.push(t(" led "), b(`${counts.advancing} of ${counts.total}`), t(" NSE sector indices"));
      else segs.push(t(" led the observed sector rows"));
      if (laggard && laggard.name !== leader.name) {
        segs.push(t(" while "), b(`${laggard.name} (${signedPct(laggard.changePct)})`), t(counts.declining === 1 ? " trailed alone" : " trailed"));
      }
    }
    if (nifty !== null) {
      if (segs.length > 0) segs.push(t("; "));
      segs.push(t("Nifty 50 moves "), b(signedPct(nifty)));
    }
    segs.push(t("."));
    happened = { label: "What happened", segments: segs, withheld: false };
  }

  // Beat 2 — the biggest divergence
  const gap = widestIndiaUsGap(input.prices);
  const realAsset = DIVERGENCE_CANDIDATES.slice(0, 3)
    .map((c) => ({ name: c.name, changePct: obsChange(input.prices, c.sym) }))
    .filter((c): c is { name: string; changePct: number } => c.changePct !== null)
    .sort((a, b2) => Math.abs(b2.changePct) - Math.abs(a.changePct))[0] ?? null;
  let why: BrevityBeat;
  if (gap === null && realAsset === null) {
    why = { label: "Why it matters", segments: [t("No cross-market print pair is observed — the biggest divergence is withheld until two prints land.")], withheld: true };
  } else {
    const segs: EditorialSegment[] = [];
    if (gap) {
      segs.push(t(`${gap.india.name} moved `), b(signedPct(gap.india.changePct)), t(` while ${gap.us.name} moved `), b(signedPct(gap.us.changePct)));
      segs.push(t(" — a "), b(`${gap.gapPp.toFixed(2)} pp`), t(" gap between prints that are not simultaneous"));
    }
    if (realAsset) {
      if (segs.length > 0) segs.push(t("; "));
      segs.push(t("the widest real-asset move was "), b(`${realAsset.name} at ${signedPct(realAsset.changePct)}`));
    }
    segs.push(t("."));
    why = { label: "Why it matters", segments: segs, withheld: false };
  }

  // Beat 3 — what stays withheld (always the withheld beat)
  const missing: string[] = [];
  for (const w of WITHHELD_WHEN_MISSING) {
    if (obsChange(input.prices, w.sym) === null) missing.push(w.label);
  }
  const unobservedSectors = rosterRows(input.sectors).filter((r) => finite(r.changePct) === null);
  if (unobservedSectors.length > 0) {
    missing.push(
      unobservedSectors.length === 1
        ? `the ${unobservedSectors[0].sector} sector change`
        : `${unobservedSectors.length} NSE sector changes`,
    );
  }
  if (input.blocks === null || typeof input.blocks.count !== "number") missing.push("the block-deal observation");
  if (input.us10yPct === null) missing.push("the US 10Y yield");
  if (scaleScore(input.cryptoFearGreed) === null) missing.push("Crypto Fear & Greed on this surface");
  const structural =
    WITHHELD_STATISTICS.winRate === null
      ? "forward-return win rate and average forward return (no verified outcome is recorded)"
      : null;
  const withheld: BrevityBeat = {
    label: "What stays withheld",
    segments: [t("Withheld on this snapshot: "), b(structural ?? "forward-return statistics"), t(missing.length > 0 ? `; ${missing.join("; ")}` : ""), t(". Monthly macro regime statistics stay withheld until datable sources land.")],
    withheld: true,
  };

  return [happened, why, withheld];
}

/** "12 Jan 2027" from an observation stamp in IST — or null. */
function istDateLabel(iso: string | null): string | null {
  if (typeof iso !== "string" || !Number.isFinite(Date.parse(iso))) return null;
  const p = istParts(Date.parse(iso));
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${p.day} ${MONTHS[p.month - 1]} ${p.year}`;
}

const TAPE_STAMPS = ["NIFTY50", "SENSEX", "SPX", "USD/INR", "GOLD", "BTC"] as const;

/** The newest observation time on the tape (ISO), or null — never the wall clock. */
export function snapshotStamp(prices: OverviewEditorialInputs["prices"]): string | null {
  let best: string | null = null;
  let bestMs = -Infinity;
  for (const sym of TAPE_STAMPS) {
    const q = prices?.[sym];
    const iso = q?.observedAt ?? q?.lastUpdated;
    if (typeof iso !== "string") continue;
    const ms = Date.parse(iso);
    if (!Number.isFinite(ms) || ms <= bestMs) continue;
    best = iso;
    bestMs = ms;
  }
  return best;
}

/**
 * The one-line summary the Copy button puts on the clipboard — built from
 * observed values only. An unobserved input drops its clause; with nothing
 * observed the line says so. The date is the snapshot's own (newest
 * observation stamp), never the clock.
 */
export function oneLiner(input: OverviewEditorialInputs): string {
  const parts: string[] = [];
  const nifty = obsChange(input.prices, "NIFTY50");
  const counts = sectorBreadthCounts(input.sectors ?? []);
  const leader = rosterRows(input.sectors)
    .map((r) => ({ name: r.sector, changePct: finite(r.changePct) }))
    .filter((r): r is { name: string; changePct: number } => r.changePct !== null)
    .sort((a, b2) => b2.changePct - a.changePct)[0] ?? null;
  if (nifty !== null) {
    let clause = `Nifty 50 ${signedPct(nifty)}`;
    if (counts.total > 0) clause += ` (${counts.advancing}/${counts.total} sectors up${leader ? `, ${leader.name} ${signedPct(leader.changePct)}` : ""})`;
    parts.push(clause);
  }
  const spx = obsChange(input.prices, "SPX");
  const usClauses: string[] = [];
  if (spx !== null) usClauses.push(`S&P 500 ${signedPct(spx)}`);
  if (input.us10yPct !== null) usClauses.push(`US 10Y ${input.us10yPct.toFixed(2)}%`);
  if (usClauses.length > 0) {
    // "Nifty … vs S&P 500 …" reads as one comparison; without an India print the US clause stands alone
    if (parts.length > 0 && spx !== null) parts[parts.length - 1] += ` vs ${usClauses.join(" & ")}`;
    else parts.push(usClauses.join(" & "));
  }
  const wti = obsChange(input.prices, "WTI");
  if (wti !== null) {
    const level = obsLevel(input.prices, "WTI");
    parts.push(`WTI ${signedPct(wti)}${level === null ? "" : ` ($${level.toFixed(2)})`}`);
  }
  const face = dealsFace(toBlocksPayload(input.blocks));
  if (face.totalDeals !== null) {
    parts.push(`Block deals ${face.totalDeals}${face.totalValueCr === null ? "" : ` (${formatCrore(face.totalValueCr)})`}`);
  }
  const date = istDateLabel(snapshotStamp(input.prices));
  if (parts.length === 0) {
    return `Rishi Market Pulse (${date ?? "undated snapshot"}): no index observation in the current payload — nothing is estimated.`;
  }
  return `Rishi Market Pulse (${date ?? "undated snapshot"}): ${parts.join(" | ")}.`;
}

// ── 5. the sentiment boxes ──────────────────────────────────────────────────

export interface SentimentReading {
  key: "nifty-mood" | "crypto-fng";
  label: string;
  /** What the score measures — the two bars never share a basis. */
  basis: string;
  /** Every bar is its own 0–100 scale. */
  scale: "0–100";
  /** The observed score, or null when it is not observed (the bar stays empty and says why). */
  score: number | null;
  toneCls: string;
  /** An honest note when the score is withheld; empty when observed. */
  note: string;
}

export interface SentimentPair {
  readings: readonly [SentimentReading, SentimentReading];
  footnote: string;
}

const toneOf = (score: number | null): string =>
  score === null ? "" : score >= 55 ? "pb-up" : score <= 45 ? "pb-down" : "";

/**
 * Two sentiment mini-bars on SEPARATE 0–100 scales: the Nifty mood from the
 * existing mood face, and the crypto Fear & Greed only when an observed
 * value already reaches this surface (otherwise an explicit withheld box).
 */
export function sentimentReadings(input: Pick<OverviewEditorialInputs, "moodScore" | "cryptoFearGreed">): SentimentPair {
  const mood = scaleScore(input.moodScore);
  const fng = scaleScore(input.cryptoFearGreed);
  return {
    readings: [
      {
        key: "nifty-mood",
        label: "Nifty Mood",
        basis: "1-day NSE constituent breadth",
        scale: "0–100",
        score: mood,
        toneCls: toneOf(mood),
        note: mood === null ? "Not observed right now — NSE constituent advances/declines are not in the payload." : "",
      },
      {
        key: "crypto-fng",
        label: "Crypto Fear & Greed",
        basis: "third-party crypto composite",
        scale: "0–100",
        score: fng,
        toneCls: toneOf(fng),
        note: fng === null ? "Not observed on the Overview snapshot — read it on the Global · Crypto desk when the analytics feed lands." : "",
      },
    ],
    footnote: "Shown on separate scales: local equity breadth vs. third-party crypto sentiment. Macro regime remains withheld.",
  };
}

// ── 6. the sector spotlight ─────────────────────────────────────────────────

export type SpotlightMode = "all" | "leaders" | "highs" | "laggard";
export const SPOTLIGHT_MODES: readonly SpotlightMode[] = ["all", "leaders", "highs", "laggard"];
/** A leader closes strictly above this day change (percent). */
export const LEADER_THRESHOLD_PCT = 1.4;
/** "Closed near high" means a range position at or above this (percent of the day range). */
export const NEAR_HIGH_RANGE_PCT = 95;

export interface SectorSpotlight {
  /** The sector names that match the spotlight. */
  matches: ReadonlySet<string>;
  matchCount: number;
  /** The roster size: every NSE sector row on the chart, NIFTY 50 excluded. */
  total: number;
  /** Rows carrying a usable open/high/low range (the only ones "closed near high" can match). */
  withRange: number;
  /** The pill label as printed ("All (10)", "Leaders (> +1.4%)"). */
  label: string;
  /** The figure caption, stating the match count. */
  caption: string;
}

/** The spotlight mode a `&spot=` URL param names; anything else (or nothing) is "all". */
export function parseSpotlightMode(raw: string | null | undefined): SpotlightMode {
  return SPOTLIGHT_MODES.find((m) => m === raw) ?? "all";
}

/** The pill label for a mode (the All label carries the roster size). */
export function spotlightLabel(mode: SpotlightMode, total: number): string {
  switch (mode) {
    case "all":
      return `All (${total})`;
    case "leaders":
      return `Leaders (> +${LEADER_THRESHOLD_PCT}%)`;
    case "highs":
      return `Closed near high (≥ ${NEAR_HIGH_RANGE_PCT}%)`;
    case "laggard":
      return "Laggard (< 0%)";
  }
}

/**
 * The spotlight over the chart's roster. Range position needs a usable
 * open/high/low; a row without it cannot match "closed near high" and is
 * counted in `withRange` so the caption can disclose it honestly.
 */
export function sectorSpotlight(rows: readonly EditorialSectorRow[] | null, mode: SpotlightMode): SectorSpotlight {
  const roster = rosterRows(rows);
  const matches = new Set<string>();
  let withRange = 0;
  for (const r of roster) {
    if (rangePosition(r) !== null) withRange += 1;
    const change = finite(r.changePct);
    let match = false;
    if (mode === "all") match = true;
    else if (mode === "leaders") match = change !== null && change > LEADER_THRESHOLD_PCT;
    else if (mode === "laggard") match = change !== null && change < 0;
    else if (mode === "highs") {
      const pos = rangePosition(r);
      match = pos !== null && pos >= NEAR_HIGH_RANGE_PCT;
    }
    if (match) matches.add(r.sector);
  }
  const total = roster.length;
  const label = spotlightLabel(mode, total);
  const matchCount = matches.size;
  let caption: string;
  if (mode === "all") {
    caption = `${total} NSE sector ${plural(total, "index", "indices")} on the chart — NIFTY 50 excluded as the benchmark. Select any row to inspect its snapshot.`;
  } else {
    caption = `Highlighting ${matchCount} of ${total} NSE sector ${plural(total, "index", "indices")} matching "${label}" (other rows dimmed to 18% opacity).`;
    const withoutRange = total - withRange;
    if (mode === "highs" && withoutRange > 0) {
      caption += ` ${withoutRange} ${plural(withoutRange, "carries", "carry")} no usable day range and ${plural(withoutRange, "cannot", "cannot")} match.`;
    }
  }
  return { matches, matchCount, total, withRange, label, caption };
}

// ── 7. the morning calibration ──────────────────────────────────────────────

export interface CalibrationOption {
  key: string;
  label: string;
}

export interface CalibrationQuestion {
  id: string;
  /** 1-based position among the questions this snapshot could derive. */
  number: number;
  prompt: string;
  options: ReadonlyArray<CalibrationOption>;
  /** The option key the data derives. */
  answerKey: string;
  /** The explanation, templated from the observed values that make the answer true. */
  explanation: string;
  cta: { label: string; href: string };
}

/** The persisted picks: `{ p: the option the reader chose, a: the derived answer at pick time }`. */
export type StoredCalibration = Record<string, { p: string; a: string }>;

/** Parse the persisted picks; corrupt, foreign or legacy shapes answer {}. */
export function parseStoredCalibration(raw: string | null | undefined): StoredCalibration {
  let parsed: unknown;
  try {
    parsed = raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
  const out: StoredCalibration = {};
  for (const [id, v] of Object.entries(parsed as Record<string, unknown>)) {
    if (!v || typeof v !== "object") continue;
    const { p, a } = v as { p?: unknown; a?: unknown };
    if (typeof p === "string" && typeof a === "string" && id.trim()) out[id] = { p, a };
  }
  return out;
}

const byLabel = (a: CalibrationOption, c: CalibrationOption) => a.label.localeCompare(c.label);

/**
 * Up to three calibration questions, in the mockup's order (block-deal
 * flow, sector leader, widest divergence from US equities), each with the
 * answer DERIVED from the data and the explanation templated. A question
 * whose inputs are missing or ambiguous (a tie at the answer, no sided
 * deal, a missing benchmark) is withheld; fewer than three may derive.
 */
export function calibrationQuestions(input: OverviewEditorialInputs): CalibrationQuestion[] {
  const out: CalibrationQuestion[] = [];

  // 1. block-deal flow
  const deals = Array.isArray(input.blocks?.deals) ? input.blocks.deals : [];
  const distribution = deals.filter((d) => d?.side === "DISTRIBUTION").length;
  const accumulation = deals.filter((d) => d?.side === "ACCUMULATION").length;
  const face = dealsFace(toBlocksPayload(input.blocks));
  const sided = distribution + accumulation;
  if (face.totalDeals !== null && face.totalDeals > 0 && (distribution > accumulation || accumulation > distribution)) {
    const distLed = distribution > accumulation;
    const valueClause = face.totalValueCr !== null ? ` (${formatCrore(face.totalValueCr)})` : "";
    out.push({
      id: "c_deals",
      number: 0,
      prompt: `Were today's ${face.totalDeals} NSE block ${plural(face.totalDeals, "print")}${valueClause} mostly accumulation or distribution?`,
      options: [
        { key: "accumulation", label: "Accumulation" },
        { key: "distribution", label: "Distribution" },
      ],
      answerKey: distLed ? "distribution" : "accumulation",
      explanation: `${distLed ? distribution : accumulation} of ${sided} tagged ${plural(sided, "print")} carried a ${
        distLed ? "negative" : "positive"
      } day change — ${distLed ? "distribution" : "accumulation"} led.`,
      cta: { label: "Block Deals →", href: "/pulse?tab=deals" },
    });
  }

  // 2. the sector that led outright
  const ranked = rosterRows(input.sectors)
    .map((r) => ({ name: r.sector, changePct: finite(r.changePct) }))
    .filter((r): r is { name: string; changePct: number } => r.changePct !== null)
    .sort((a, b2) => b2.changePct - a.changePct);
  const laggard = ranked.length > 0 ? ranked[ranked.length - 1] : null;
  if (ranked.length >= 3 && ranked[0].changePct > ranked[1].changePct && new Set(ranked.slice(0, 3).map((r) => r.name)).size === 3) {
    const [first, second, third] = ranked;
    const laggardClause = laggard && laggard.name !== first.name && laggard.name !== second.name && laggard.name !== third.name
      ? `; ${laggard.name} (${signedPct(laggard.changePct)}) trailed`
      : "";
    out.push({
      id: "c_sec",
      number: 0,
      prompt: "Which NSE sector led the session outright?",
      options: [first, second, third].map((r) => ({ key: r.name, label: r.name })).sort(byLabel),
      answerKey: first.name,
      explanation: `${first.name} (${signedPct(first.changePct)}) edged out ${second.name} (${signedPct(second.changePct)}) and ${third.name} (${signedPct(third.changePct)})${laggardClause}.`,
      cta: { label: "Sectors →", href: "/pulse?tab=sectors" },
    });
  }

  // 3. the print that diverged furthest from US equities
  const spx = obsChange(input.prices, "SPX");
  if (spx !== null) {
    const gaps = DIVERGENCE_CANDIDATES.map((c) => ({ ...c, changePct: obsChange(input.prices, c.sym) }))
      .filter((c): c is typeof c & { changePct: number } => c.changePct !== null)
      .map((c) => ({ ...c, gap: Math.abs(c.changePct - spx) }))
      .sort((a, b2) => b2.gap - a.gap);
    if (gaps.length >= 2 && gaps[0].gap > gaps[1].gap) {
      const top = gaps[0];
      out.push({
        id: "c_div",
        number: 0,
        prompt: `Which headline print diverged furthest from US equities (S&P 500 ${signedPct(spx)})?`,
        options: gaps.slice(0, 3).map((c) => ({ key: c.sym, label: c.name })).sort(byLabel),
        answerKey: top.sym,
        explanation: `${top.name} moved ${signedPct(top.changePct)} — a ${top.gap.toFixed(2)} pp gap versus the S&P 500 (${signedPct(spx)}).`,
        cta: { label: "Global chart →", href: `/pulse?tab=global&ca=${top.group}` },
      });
    }
  }

  return out.map((q, i) => ({ ...q, number: i + 1 }));
}

/** "spot-on" / "close" once the reader answered this question against the answer the data still derives; null when unanswered or stale. */
export function calibrationVerdict(question: CalibrationQuestion, stored: StoredCalibration): "spot-on" | "close" | null {
  const s = stored[question.id];
  if (!s || s.a !== question.answerKey) return null;
  return s.p === question.answerKey ? "spot-on" : "close";
}

export interface CalibrationScore {
  total: number;
  answered: number;
  spotOn: number;
  text: string;
}

/** The card's score line: "n / m spot on (m / total)", or "0 / total checked" before any answer. */
export function calibrationScore(questions: readonly CalibrationQuestion[], stored: StoredCalibration): CalibrationScore {
  const verdicts = questions.map((q) => calibrationVerdict(q, stored));
  const answered = verdicts.filter((v) => v !== null).length;
  const spotOn = verdicts.filter((v) => v === "spot-on").length;
  const total = questions.length;
  return {
    total,
    answered,
    spotOn,
    text: answered > 0 ? `${spotOn} / ${answered} spot on (${answered}/${total})` : `0 / ${total} checked`,
  };
}
