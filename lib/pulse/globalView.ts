/**
 * lib/pulse/globalView.ts — the Global tab's pure model (token:
 * pulse-global-sectors, 2027-01-01; PR 2 of 3).
 *
 * The locked mockup (upload/db0d3be654e42a61/rishi_market_pulse_complete_
 * wsj_meets_storybook_interactive_mockup.html) merges the former
 * standalone World Markets, Crypto and Forex views into one Global desk
 * with three sub-views. This module owns the STRUCTURE (the sub-view
 * vocabulary, the world roster, the region/category/group filters and the
 * presentation-state labels); every VALUE renders from the observed
 * payload — the mockup's example numbers are never hardcoded.
 *
 * Data sources are the ones the standalone surfaces already ride:
 *   - world + crypto + forex quotes: hooks/useLivePrices (the shared
 *     /api/prices/batch lane /crypto, /forex and /pulse/markets read);
 *   - crypto aggregates: /api/crypto/analytics (the /crypto wire);
 *   - regime/flow/correlation: lib/pulse/marketsRegime.ts (ONE classifier).
 *
 * The rosters mirror the /crypto and /forex registries (data/crypto.ts,
 * data/forex.ts) and the /pulse/markets world list; migrating those
 * surfaces to import this module is a follow-up outside this token's
 * file scope (C26) — the shapes are kept identical so the migration is
 * a rename.
 *
 * Pure: no clock, no randomness, no I/O.
 */

import type { PresentationState } from "@/lib/pricePresentation";

/** The Global sub-view vocabulary (the mockup's sub-nav). */
export const GLOBAL_SUBVIEWS = ["world", "crypto", "forex"] as const;
export type GlobalSubView = (typeof GLOBAL_SUBVIEWS)[number];

// ── the world roster (8 observed indices across 4 regions) ─────────────────

export type WorldRegion = "US" | "Europe" | "Asia" | "India";

export interface WorldRosterEntry {
  label: string;
  sym: string;
  region: WorldRegion;
  desc: string;
}

/** The eight world indices the Global desk observes (the same symbols
 *  /pulse/markets reads — SPX, DJI, IXIC, DAX, FTSE, HSI, NIFTY50, SENSEX). */
export const WORLD_ROSTER: readonly WorldRosterEntry[] = [
  { label: "S&P 500", sym: "SPX", region: "US", desc: "US Large Cap" },
  { label: "Dow Jones", sym: "DJI", region: "US", desc: "US Blue Chip" },
  { label: "Nasdaq", sym: "IXIC", region: "US", desc: "US Tech" },
  { label: "DAX", sym: "DAX", region: "Europe", desc: "Germany" },
  { label: "FTSE 100", sym: "FTSE", region: "Europe", desc: "UK" },
  { label: "Hang Seng", sym: "HSI", region: "Asia", desc: "Hong Kong" },
  { label: "Nifty 50", sym: "NIFTY50", region: "India", desc: "India Large Cap" },
  { label: "Sensex", sym: "SENSEX", region: "India", desc: "India Blue Chip" },
];

export function filterWorldByRegion<T extends { region: string }>(
  roster: readonly T[],
  region: string,
): T[] {
  return region === "All" ? [...roster] : roster.filter((r) => r.region === region);
}

// ── crypto category vocabulary (the /crypto mapping — one vocabulary) ──────

/** Map the registry's sector label to the /crypto page's pill category.
 *  Mirrors app/crypto/page.tsx's categoryOf so the two surfaces cannot
 *  drift; the tracked universe (data/crypto.ts) carries no stablecoins
 *  today, so that bucket simply has no pill until one is tracked. */
export function cryptoCategoryOf(rawSector: string): string {
  if (rawSector === "Smart Contract Platform" || rawSector === "Store of Value" || rawSector === "Interoperability") {
    return "Layer 1";
  }
  if (rawSector === "DeFi") return "DeFi";
  if (/stable/i.test(rawSector)) return "Stablecoins";
  return rawSector;
}

// ── forex group vocabulary (the #755 pill convention) ──────────────────────

export type ForexGroup = "INR" | "G10";

/** An INR cross has INR on either leg; every other tracked pair is a G10
 *  major (#755's rule, from app/forex's pill groups). */
export function forexGroupOf(pair: { baseCurrency: string; quoteCurrency: string }): ForexGroup {
  return pair.baseCurrency === "INR" || pair.quoteCurrency === "INR" ? "INR" : "G10";
}

/** Round-5 audit (finding 14, mirrored from app/forex): decimal places
 *  follow the magnitude — a sub-1 rate at 2dp loses the value. */
export function fxDecimalPlaces(v: number | null | undefined): number {
  if (v == null || !Number.isFinite(v)) return 2;
  const a = Math.abs(v);
  if (a < 1) return 4;
  if (a < 10) return 3;
  return 2;
}

// ── feed-state presentation (the honest tag vocabulary) ───────────────────

/** The broadsheet tag for a wire entry's presentation state. `unavailable`
 *  and the in-flight `loading` answer null — the cell renders a bare "—",
 *  never a fabricated state. */
export function feedTag(state: PresentationState): { label: string; cls: string } | null {
  switch (state) {
    case "live": return { label: "LIVE", cls: "pb-tag-live" };
    case "cached": return { label: "CACHED", cls: "pb-tag-cached" };
    case "delayed": return { label: "DELAYED", cls: "pb-tag-muted" };
    case "derived": return { label: "DERIVED", cls: "pb-tag-muted" };
    case "static": return { label: "STATIC", cls: "pb-tag-muted" };
    case "research": return { label: "RESEARCH", cls: "pb-tag-muted" };
    default: return null;
  }
}
