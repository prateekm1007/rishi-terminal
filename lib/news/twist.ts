// P4-SECONDARY-ROUTES: "Reveal the twist" availability + Ask-Rishi link for a
// /news card. PURE and client-safe. The toggle may reveal ONLY a snippet the
// feed itself carried for that item (its <description>/summary field); when
// no real snippet exists the toggle is hidden — a twist is never written here.

export interface TwistCandidate {
  headline: string;
  summary: string;
  region?: string | null;
}

export type TwistState =
  | 'ok'
  | 'not-public'
  | 'no-snippet'
  | 'same-as-headline'
  | 'link-only'
  | 'too-short';

/** Mirrors the card's existing snippet floor (summary.length > 30). */
export const MIN_SNIPPET_CHARS = 30;

const PUBLIC_REGIONS = new Set(['INDIA', 'GLOBAL', 'CRYPTO', 'SPORTS']);

export function normalizeNewsText(s: string): string {
  return s.replace(/\\/g, '').replace(/\s+/g, ' ').trim();
}

/** Google News titles append " - Publisher"; the link text repeats the core. */
function coreHeadline(h: string): string {
  return h.replace(/\s+[-|–—]\s+\S.*$/, ' ');
}

const squash = (s: string) => s.replace(/[^a-z0-9]/gi, '').toLowerCase();

export function twistRevealState(item: TwistCandidate): { available: boolean; state: TwistState } {
  if (item.region !== undefined && item.region !== null && !PUBLIC_REGIONS.has(item.region)) {
    return { available: false, state: 'not-public' };
  }
  const summary = normalizeNewsText(item.summary ?? '');
  const headline = normalizeNewsText(item.headline ?? '');
  if (!summary) return { available: false, state: 'no-snippet' };
  if (summary === headline) return { available: false, state: 'same-as-headline' };
  if (squash(summary).startsWith(squash(coreHeadline(headline)))) {
    // Google News shape: <description> is the article link (headline + publisher).
    return { available: false, state: 'link-only' };
  }
  if (summary.length <= MIN_SNIPPET_CHARS) return { available: false, state: 'too-short' };
  return { available: true, state: 'ok' };
}

const MAX_HEADLINE_CHARS = 240;

/** The question that lands in the chat input (prefill is another phase's). */
export function askRishiQuestion(headline: string): string {
  const h = headline.slice(0, MAX_HEADLINE_CHARS);
  return `Rishi read on this headline: ${h}`;
}

export function askRishiHref(headline: string): string {
  return `/chat?q=${encodeURIComponent(askRishiQuestion(headline))}`;
}
