// P4-SECONDARY-ROUTES: Live Debate Arena cards. PURE.
//
// STANCE and BLIND SPOT are copied from EXISTING documented data only:
//   stance    — the persona record's own philosophy + formula (client-safe
//               projection: lib/chat/registryDisplay via lib/chat/personas);
//   blind spot — the scorer's methodology doc (docs/methodology/*.md) sections
//               "Known failure modes" and "Sectors where it does not apply".
// A Rishi with no documented limitation (chanos — chat-only, never scored,
// no methodology doc) gets null → the UI renders "Not documented".
// Nothing is written fresh here; no score is invented (the slide's 100/100
// is illustrative and is not rendered).

import type { MdBlock } from '@/lib/methodology/markdown';

export const NOT_DOCUMENTED = 'Not documented';

export const BLIND_SPOT_HEADINGS = ['Known failure modes', 'Sectors where it does not apply'] as const;

export interface DebatePersonaSource {
  id: string;
  name: string;
  fullName: string;
  philosophy: string;
  formula?: string;
  label?: string;
}

export interface DebateDocSource {
  slug: string;
  title: string;
  blocks: MdBlock[];
}

export interface DebateCard {
  id: string;
  name: string;
  fullName: string;
  stance: string;
  stanceSource: 'persona record (philosophy + formula)';
  /** Verbatim documented limitation text, or null when none is documented. */
  blindSpot: string | null;
  blindSpotSource: string | null;
}

export function plainText(s: string): string {
  return s.replace(/\*\*([^*]+)\*\*/g, '$1').replace(/`([^`]+)`/g, '$1').replace(/\s+/g, ' ').trim();
}

/**
 * Internal rule annotations a methodology doc carries — "(T11)", "(C2)",
 * "(B-25)", "(FD-33)", "(rule 16)", "(§24)" — are engineer-facing references
 * to the repo's rulebook, not product copy. They are stripped from the
 * card text; everything else in the sentence is kept verbatim.
 */
export function stripRuleAnnotations(text: string): string {
  return text
    .replace(/\s*\((?:[A-Z]{1,4}-?\d{1,4}|rule \d+|§\d+)\)/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/** The text under the given h2 headings (paragraphs + list items), in order. */
export function sectionText(blocks: MdBlock[], headings: readonly string[]): string | null {
  const parts: string[] = [];
  let current: string | null = null;
  for (const b of blocks) {
    if (b.type === 'h2') {
      current = headings.includes(b.text) ? b.text : null;
      continue;
    }
    if (current === null) continue;
    if (b.type === 'p') parts.push(stripRuleAnnotations(plainText(b.text)));
    else if (b.type === 'ul') b.items.forEach(i => parts.push(stripRuleAnnotations(plainText(i))));
  }
  return parts.length > 0 ? parts.join(' · ') : null;
}

/** Doc → persona by the doc TITLE's parenthesised full name ("… (Warren Buffett)"). */
export function docFor(doc: DebateDocSource | undefined): string | null {
  if (!doc) return null;
  const m = doc.title.match(/\(([^()]+)\)\s*$/);
  return m ? m[1]!.trim() : null;
}

export function buildDebateCards(personas: DebatePersonaSource[], docs: DebateDocSource[]): Record<string, DebateCard> {
  const byFullName = new Map<string, DebateDocSource>();
  for (const d of docs) {
    const full = docFor(d);
    if (full && !byFullName.has(full)) byFullName.set(full, d);
  }
  const out: Record<string, DebateCard> = {};
  for (const p of personas) {
    const doc = byFullName.get(p.fullName);
    const blind = doc ? sectionText(doc.blocks, BLIND_SPOT_HEADINGS) : null;
    out[p.id] = {
      id: p.id,
      name: p.name,
      fullName: p.fullName,
      stance: `${p.philosophy}${p.formula ? ` Formula: ${p.formula}` : ''}`,
      stanceSource: 'persona record (philosophy + formula)',
      blindSpot: blind,
      // Founder audit 2026-12-31: the repo file path leaked into the product
      // UI ("docs/methodology/jhunjhunwala.md — …"). The citation names the
      // document and its sections, not the repository layout.
      blindSpotSource: blind && doc ? `${doc.title} — ${BLIND_SPOT_HEADINGS.join(' / ')}` : null,
    };
  }
  return out;
}

/** Two thinkers may not be the same one. */
export function isValidPair(a: string, b: string): boolean {
  return a !== b;
}

const TOPIC_MAX = 500;

/**
 * The two /api/chat bodies of the EXISTING debate mode (the same call the
 * stock-page debate makes: each Rishi answers through its OWN persona, the
 * second is asked to disagree). No system prompt travels — the server builds
 * it from the persona registry.
 */
export function buildDebateMessages(a: DebateCard, b: DebateCard, topic: string) {
  const t = topic.trim().slice(0, TOPIC_MAX);
  const frame = `Debate (two SIMULATED personas, educational — not the real investors, not advice). Topic: ${t}`;
  return [
    { personaId: a.id, message: `${frame} Argue your documented framework's stance: ${a.stance}. Name where your framework is blind: ${a.blindSpot ?? NOT_DOCUMENTED}.` },
    { personaId: b.id, message: `${frame} Respond from the perspective of the simulated ${b.fullName} framework, potentially disagreeing with the simulated ${a.fullName} framework. Your stance: ${b.stance}. Your blind spot: ${b.blindSpot ?? NOT_DOCUMENTED}.` },
  ];
}
