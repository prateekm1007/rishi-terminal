// lib/today/story.ts — today-v7-unified-intelligence.
//
// PURE builders for the editorial stream: the tape check (a headline's
// matching instrument quote), the six-frame lead story and "stories worth
// your time". The frames are built from the day's timestamped news items in
// reading order; every frame's panel states what it ESTABLISHES and what it
// DOES NOT. A tape check exists ONLY when the matching instrument's quote is
// observed on this render (C1 / C36) — a headline naming an unquoted
// instrument is reported as unobserved, never as another instrument's number.
//
// No clock, no storage, no React.

import type { MoverRow } from "@/lib/movers/types";

export interface FeedItem {
  headline: string;
  source: string;
  minutesAgo: number;
  url: string;
}

/* ── the instrument vocabulary (aliases only — never a number) ───────── */

export interface TapeQuote {
  value: string;
  /** The sourced change pair ("▲ 0.42%"), or null when the source disclosed no change. */
  changeText: string | null;
  at: string | null;
}

export interface TapeInstrument {
  label: string;
  aliases: RegExp;
  /** The instrument's observed quote on this render, or null. */
  quote: TapeQuote | null;
}

export interface TapeCheck {
  instrument: string;
  observed: boolean;
  value: string | null;
  changeText: string | null;
  at: string | null;
}

const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** A readable alias for a label or name: "NIFTY 50" → nifty(\s*50)?, "S&P 500"
 *  → s&p(\s*500)?, "WTI Crude" → wti\s+crude, "Bank Nifty" → bank\s+nifty.
 *  Only a NUMERIC tail is optional (an index's number); a word tail is
 *  required, so "Bank Nifty" never matches a bare "Bank". */
function aliasFor(text: string): RegExp {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return /$^/;
  if (words.length === 1) return new RegExp(`\\b${escapeRe(words[0]!)}\\b`, "i");
  const head = escapeRe(words[0]!);
  const tail = words.slice(1).map(escapeRe).join("\\s+");
  const tailIsNumber = words.slice(1).every((w) => /^\d+$/.test(w));
  return tailIsNumber
    ? new RegExp(`\\b${head}(?:\\s*${tail})?\\b`, "i")
    : new RegExp(`\\b${head}\\s+${tail}\\b`, "i");
}

/** The movers-snapshot fields this module reads (identity only). */
export type MoverLike = Pick<MoverRow, "symbol" | "name" | "source" | "observedAt" | "price" | "changePct">;

type EntryLike = { price?: number | null; changePercent24h?: number | null; source?: string | null; lastUpdated?: string | null } | null;

/** Derives the page's instrument vocabulary from its own rows. Every
 *  alias comes from a label, a symbol or a registry name the page already
 *  renders — nothing is invented here. */
export function instrumentVocab(input: {
  indices: ReadonlyArray<{ label: string; entry: EntryLike }>;
  world: ReadonlyArray<{ label: string; entry: EntryLike }>;
  assets: ReadonlyArray<{ label: string; entry: EntryLike }>;
  movers: ReadonlyArray<MoverLike>;
  quotes?: (entry: EntryLike) => TapeQuote | null;
}): TapeInstrument[] {
  const q = input.quotes ?? (() => null);
  const out: TapeInstrument[] = [];
  for (const row of [...input.indices, ...input.world, ...input.assets]) out.push({ label: row.label, aliases: aliasFor(row.label), quote: q(row.entry) });
  for (const m of input.movers) {
    if (out.some((x) => x.label === m.symbol)) continue;
    const name = m.name ? aliasFor(m.name) : null;
    const sym = new RegExp(`\\b${escapeRe(m.symbol)}\\b`, "i");
    out.push({ label: m.symbol, aliases: name ? new RegExp(`${sym.source}|${name.source}`, "i") : sym, quote: null });
  }
  return out;
}

/** The headline's matching instrument. Null when the headline names no
 *  instrument the page knows. */
export function tapeCheckFor(text: string, vocab: ReadonlyArray<TapeInstrument>): TapeCheck | null {
  for (const inst of vocab) {
    if (inst.aliases.test(text)) {
      return {
        instrument: inst.label,
        observed: inst.quote !== null,
        value: inst.quote?.value ?? null,
        changeText: inst.quote?.changeText ?? null,
        at: inst.quote?.at ?? null,
      };
    }
  }
  return null;
}

/* ── direction words (for the contradiction frame) ───────────────────── */

const UP_WORDS = /\b(up|rises|rose|rally|rallies|gains|gained|firm|higher|climbs|climbed|jumps|jumped|surges|surged|leads|advance|advances)\b/i;
const DOWN_WORDS = /\b(down|falls|fell|slips|slipped|drags|dragged|lower|drops|dropped|weak|weakens|trims|trimmed|lags|declines|declined|loses|lost)\b/i;

/* ── the six-frame lead story ────────────────────────────────────────── */

export interface LeadFrame {
  key: string;
  no: string;
  role: string;
  kicker: string;
  title: string;
  body: string;
  establishes: string;
  doesNot: string;
  url: string | null;
}

export interface LeadStory {
  title: string;
  frames: LeadFrame[];
  supported: number;
  total: 6;
  note: string;
}

const ageText = (m: number): string => (m < 1 ? "just now" : m < 60 ? `${m}m ago` : `${Math.floor(m / 60)}h ago`);

/** The headline's direction word disagrees with the observed tape for its
 *  own instrument. False when either side is missing (no claim without both). */
function contradictsTape(headline: string, check: (headline: string) => TapeCheck | null): boolean {
  const t = check(headline);
  if (!t || !t.observed || t.changeText === null) return false;
  const dir = UP_WORDS.test(headline) ? "up" : DOWN_WORDS.test(headline) ? "down" : null;
  return dir !== null && (dir === "up") !== t.changeText.includes("▲");
}

/** Frames in reading order: the day's reports oldest first, then the price
 *  response (only when a tape check is observed), a contradiction (only
 *  when a report's direction word disagrees with its observed tape), the
 *  catch and the next checkpoint — never more than six. A feed that cannot
 *  support six renders what it can and the note says how many. */
export function buildLeadStory(items: ReadonlyArray<FeedItem>, check: (headline: string) => TapeCheck | null): LeadStory {
  const seen = new Set<string>();
  const ordered = [...items]
    .filter((i) => i.headline.trim().length > 0)
    .sort((a, b) => b.minutesAgo - a.minutesAgo)
    .filter((i) => {
      const k = i.headline.trim().toLowerCase();
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });

  const report = (item: FeedItem, role: string): LeadFrame => {
    const tape = check(item.headline);
    return {
      key: `report-${item.headline.trim().toLowerCase().slice(0, 24)}`,
      no: "",
      role,
      kicker: `${ageText(item.minutesAgo)} · ${item.source}`,
      title: item.headline.trim(),
      body: `A named feed published this headline ${ageText(item.minutesAgo)} (${item.source}).${tape ? (tape.observed ? ` The page observed ${tape.instrument} at ${tape.changeText}${tape.at ? ` (${tape.at})` : ""}.` : ` ${tape.instrument} is named, but its quote is not observed on this page.`) : ""}`,
      establishes: `That ${item.source} reported this ${ageText(item.minutesAgo)}, and nothing more.`,
      doesNot: contradictsTape(item.headline, check)
        ? "It does not explain why the tape moved the other way; a headline and a price need not agree."
        : "It does not explain why prices moved, what the market expected, or whether the report caused anything.",
      url: item.url || null,
    };
  };

  const frames: LeadFrame[] = [];
  if (ordered.length === 0) {
    return { title: "The lead story", frames: [], supported: 0, total: 6, note: "No timestamped items are observed in the news bundle — the lead story is not observed on this render." };
  }

  const contradictionSource = ordered.find((i) => contradictsTape(i.headline, check));
  const priceSource = ordered.find((i) => check(i.headline)?.observed === true);

  const reportSlots = contradictionSource ? 2 : 3;
  for (const item of ordered.slice(0, reportSlots)) {
    frames.push(report(item, frames.length === 0 ? "FIRST REPORT" : frames.length === 1 ? "FOLLOW-UP" : "LATER REPORT"));
  }

  if (priceSource) {
    const t = check(priceSource.headline)!;
    frames.push({
      key: "price-response",
      no: "",
      role: "PRICE RESPONSE",
      kicker: t.at ?? "time not disclosed",
      title: `${t.instrument} ${t.changeText} at its own clock.`,
      body: `The page's own observation for ${t.instrument} reads ${t.changeText ?? "—"}${t.at ? `, observed ${t.at}` : ""}. That is a market observation at one moment, beside the reports above. (The level itself prints once, in the rail's tables.)`,
      establishes: `The observed move of ${t.instrument} at the stated time.`,
      doesNot: "It does not establish that the reports caused the move, or what investors expected before the news.",
      url: null,
    });
  }

  if (contradictionSource) {
    const t = check(contradictionSource.headline)!;
    frames.push({
      key: "contradiction",
      no: "",
      role: "THE CONTRADICTION",
      kicker: `${contradictionSource.source} vs the tape`,
      title: `A report and a price point different ways.`,
      body: `"${contradictionSource.headline.trim()}" carries a direction word that disagrees with the page's observed tape for ${t.instrument} (${t.changeText}${t.at ? `, ${t.at}` : ""}). News direction and price direction do not have to match.`,
      establishes: "That the headline's stated direction and the observed price direction differ at the quoted time.",
      doesNot: "Why they differ. Expectations, mix and other news are not observed on this page.",
      url: contradictionSource.url || null,
    });
  }

  frames.push({
    key: "the-catch",
    no: "",
    role: "THE CATCH",
    kicker: "Editorial note",
    title: "A headline is a report, not a mechanism.",
    body: "The frames above are what feeds published and what one instrument printed. A plausible explanation of the two together is still an interpretation until a dated observation supports it.",
    establishes: "Which reports exist, when they were published, and which prices were observed.",
    doesNot: "Any causal link between a report and a price move; that is never inferred from timing alone.",
    url: null,
  });
  frames.push({
    key: "next-checkpoint",
    no: "",
    role: "NEXT CHECKPOINT",
    kicker: "What to watch",
    title: "The next dated observation completes the frame.",
    body: "Useful next evidence is a new sourced print of the instruments named here, a filing, or a follow-up report with its own timestamp. This frame updates only when a dated observation arrives.",
    establishes: "The categories of evidence that would change the read.",
    doesNot: "Nothing about the future is assumed; no later value is forecast here.",
    url: null,
  });

  const kept = frames.slice(0, 6).map((f, i) => ({ ...f, no: String(i + 1).padStart(2, "0") }));
  const note = kept.length < 6 ? `${kept.length} of 6 frames are supported by the day\u2019s timestamped items.` : "Six frames, built from the day\u2019s timestamped items.";
  return { title: "The lead story, in frames", frames: kept, supported: kept.length, note, total: 6 };
}

/* ── stories worth your time ─────────────────────────────────────────── */

export interface Story {
  key: string;
  title: string;
  standfirst: string;
  why: string;
  catch: string;
  watch: string;
  url: string | null;
  source: string;
  age: string;
  tape: TapeCheck | null;
}

export function buildStories(items: ReadonlyArray<FeedItem>, check: (headline: string) => TapeCheck | null, ageLabel: (minutesAgo: number) => string): Story[] {
  const seen = new Set<string>();
  const ordered = [...items]
    .filter((i) => i.headline.trim().length > 0)
    .sort((a, b) => a.minutesAgo - b.minutesAgo)
    .filter((i) => {
      const k = i.headline.trim().toLowerCase();
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  // A story whose instrument is quoted leads the shelf; the rest follow freshest first.
  const ranked = [...ordered].sort((a, b) => {
    const ta = check(a.headline)?.observed === true ? 0 : 1;
    const tb = check(b.headline)?.observed === true ? 0 : 1;
    return ta - tb || a.minutesAgo - b.minutesAgo;
  });
  return ranked.slice(0, 3).map((item) => {
    const tape = check(item.headline);
    const title = item.headline.trim();
    const short = title.length > 110 ? `${title.slice(0, 110).replace(/\s+\S*$/, "")}…` : title;
    return {
      key: storyKey(title),
      title: short,
      standfirst: `Reported by ${item.source} · ${ageLabel(item.minutesAgo)}.`,
      why: tape?.observed
        ? `The tape confirms it: ${tape.instrument} printed ${tape.changeText}${tape.at ? ` at ${tape.at}` : ""}.`
        : `It is a report from ${item.source} on a desk this page follows.`,
      catch: tape?.observed
        ? "A headline and a price move at different clocks do not prove cause."
        : "No matching instrument quote is observed on this page, so the tape check is not observed.",
      watch: tape?.observed ? `The next observation of ${tape.instrument}.` : "The source's follow-up and any dated filing.",
      url: item.url || null,
      source: item.source,
      age: ageLabel(item.minutesAgo),
      tape,
    };
  });
}

/* ── the follow key ──────────────────────────────────────────────────── */

/** A deterministic, url-safe key for a story (FNV-1a over the lowercased
 *  headline), so a followed story survives the next edition. */
export function storyKey(headline: string): string {
  const s = headline.trim().toLowerCase();
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `s-${h.toString(36)}`;
}
