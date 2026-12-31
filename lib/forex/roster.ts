// PR-U (consultant deep-pass, item 4): the ONE canonical forex macro
// roster. Two surfaces used to ship different hand-written lists —
// /forex/rishis (Soros, Druckenmiller, Tudor Jones, Rajan) and the
// USD/INR-style pair detail (Soros, Dalio, Druckenmiller) — an
// auditor-visible contradiction (C4: one source of truth per concept).
//
// Both surfaces now import FOREX_MACRO_RISHIS. The presentation fields
// each surface needs (title/icon for the page, lens/bio for the detail
// cards) live here together so a roster change cannot drift again.
//
// Honest-scope note (rule 3): these are simulated lenses on public
// frameworks — NOT the real investors' views (the same disclosure both
// surfaces already render).

export interface ForexMacroRishi {
  /** Canonical display name (matches the philosophy quotes' attribution). */
  name: string;
  initials: string;
  /** Short lens label for the pair-detail cards. */
  lens: string;
  /** Public-framework philosophy line (factual, non-advisory). */
  philosophy: string;
  /** Factual public-record bio line. */
  bio: string;
  /** /forex/rishis card fields. */
  title: string;
  origin: 'Global' | 'India';
  icon: string;
  color: string;
  expertise: string;
}

export const FOREX_MACRO_RISHIS: ForexMacroRishi[] = [
  {
    name: 'George Soros',
    initials: 'GS',
    lens: 'Reflexivity',
    philosophy: 'Markets are always biased in one direction or another. The key is to find the bias.',
    bio: 'Co-founder of Quantum Fund. Broke the Bank of England. Father of reflexivity theory.',
    title: 'The Man Who Broke the Bank of England',
    origin: 'Global',
    icon: '🦅',
    color: 'var(--accent-gold)',
    expertise: 'Central bank psychology, currency crises, macro trends',
  },
  {
    name: 'Stanley Druckenmiller',
    initials: 'SD',
    lens: 'Macro Momentum',
    philosophy: 'Earnings don’t move the overall market; the Federal Reserve does.',
    bio: 'Managed the Quantum Fund alongside Soros (public record). Macro, currency and rate specialist.',
    title: 'Macro Master',
    origin: 'Global',
    icon: '🎯',
    color: '#60a5fa',
    expertise: 'Regime change detection, position sizing, trend following',
  },
  {
    name: 'Paul Tudor Jones',
    initials: 'PTJ',
    lens: 'Risk-First Macro',
    philosophy: 'The secret to making money is not losing it first — defense wins.',
    bio: 'Founder of Tudor Investment Corporation. Macro trader known for risk discipline.',
    title: 'Defensive Trader',
    origin: 'Global',
    icon: '🛡️',
    color: 'var(--accent-green)',
    expertise: 'Technical analysis, macro overlays, volatility trading',
  },
  {
    name: 'Raghuram Rajan',
    initials: 'RR',
    lens: 'Policy-Aware Macro',
    philosophy: 'Central bank credibility and capital flows set the currency regime.',
    bio: 'Former RBI Governor and IMF Chief Economist (public record).',
    title: 'The Institutional Thinker',
    origin: 'India',
    icon: '🏛️',
    color: '#c084fc',
    expertise: 'Emerging markets, central bank actions, capital flows',
  },
];

export const FOREX_MACRO_RISHI_NAMES = FOREX_MACRO_RISHIS.map((r) => r.name);
