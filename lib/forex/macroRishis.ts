// lib/forex/macroRishis.ts — PR-U4: THE canonical Forex Rishi roster.
//
// One roster, read by both surfaces that name Forex Rishis:
//   - app/forex/rishis/page.tsx (the roster page), and
//   - components/forex/ForexDetailClient.tsx (the USD/INR macro cards).
//
// The roster is the scorer roster in lib/consensus/universalConsensus
// (runForexScorers: Soros, Dalio, Druckenmiller, Paul Tudor Jones) — the
// only Forex scorers that exist. The roster page previously listed
// Raghuram Rajan (no scorer exists) and omitted Ray Dalio, so the two
// surfaces contradicted each other. Names mark simulated lenses on
// public frameworks — these are real analysts, and nothing here is
// their view (the detail surface says so next to the scores).

export interface MacroRishi {
  name: string;
  initials: string;
  /** Detail-card lens label. */
  lens: string;
  /** Roster-page philosophy label. */
  philosophyLabel: string;
  title: string;
  origin: string;
  icon: string;
  color: string;
  expertise: string;
  /** Detail-card quote (a paraphrase of the public framework, attributed). */
  philosophy: string;
  bio: string;
}

export const MACRO_RISHIS: readonly MacroRishi[] = [
  {
    name: "George Soros",
    initials: "GS",
    lens: "Reflexivity",
    philosophyLabel: "Reflexivity Theory",
    title: "The Man Who Broke the Bank of England",
    origin: "Global",
    icon: "🦅",
    color: "var(--accent-gold)",
    expertise: "Central bank psychology, currency crises, macro trends",
    philosophy: "Markets are always biased in one direction or another. The key is to find the bias.",
    bio: "Co-founder of Quantum Fund. Broke the Bank of England. Father of reflexivity theory.",
  },
  {
    name: "Ray Dalio",
    initials: "RD",
    lens: "Debt Cycles",
    philosophyLabel: "Debt Cycle Analysis",
    title: "Founder of Bridgewater",
    origin: "Global",
    icon: "🌊",
    color: "#c084fc",
    expertise: "Debt cycles, interest-rate differentials, macro regimes",
    philosophy: "Understand the machine — interest rates and debt cycles drive all major currency moves.",
    bio: "Founder of Bridgewater. Creator of the economic machine framework. All-weather portfolio pioneer.",
  },
  {
    name: "Stanley Druckenmiller",
    initials: "SD",
    lens: "Macro Momentum",
    philosophyLabel: "Top-Down Analysis",
    title: "Macro Master",
    origin: "Global",
    icon: "🎯",
    color: "#60a5fa",
    expertise: "Regime change detection, position sizing, trend following",
    philosophy: "Earnings dont move the overall market; the Federal Reserve does.",
    bio: "Managed the Quantum Fund alongside Soros (public record). Macro, currency and rate specialist.",
  },
  {
    name: "Paul Tudor Jones",
    initials: "PT",
    lens: "Risk-First Technicals",
    philosophyLabel: "Risk-First Approach",
    title: "Defensive Trader",
    origin: "Global",
    icon: "🛡️",
    color: "var(--accent-green)",
    expertise: "Technical analysis, macro overlays, volatility trading",
    philosophy: "The most important rule is to play defense — protect capital first, then let winners run.",
    bio: "Founder of Tudor Investment Corporation. Known for macro trading across rates and currencies (public record).",
  },
] as const;

export const MACRO_RISHI_NAMES: readonly string[] = MACRO_RISHIS.map((r) => r.name);
