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
 * Owner directive (ticker parity, 2027-01-01): the Global tab's numbers
 * for the shell-ticker symbols must match the shell's top TickerStrip for
 * the same snapshot — ONE source, identical values. The source is the
 * PULSE's own snapshot: the page's single /api/prices fetch, whose symbol
 * list is pulseSnapshotSymbols() below. The Global tab itself performs NO
 * quote fetch — a symbol absent from the pulse's snapshot renders the
 * honest state, never a second fetch. (The shell ticker rides the same
 * canonical fetcher underneath — lib/livePrice's coalesced observations —
 * so both surfaces serve one observation per symbol.)
 *
 * Data sources:
 *   - quotes: the pulse page's ONE /api/prices fetch (pulseSnapshotSymbols);
 *   - crypto aggregates: /api/crypto/analytics (the /crypto wire — CMC
 *     global metrics, alternative.me Fear & Greed, per-coin RSI/volumes);
 *   - regime/flow/correlation: lib/pulse/marketsRegime.ts (ONE classifier).
 *
 * Pure: no clock, no randomness, no I/O.
 */

import { CRYPTO_ASSETS } from "@/data/crypto";
import { FOREX_PAIRS } from "@/data/forex";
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

// ── inspect / pin keys (the v7 shared DOM contract) ───────────────────────

/** The display keys the desk shell's signal inspector resolves (the v7
 *  shared DOM contract: `NIFTY 50`, `S&P 500`, `USD/INR`, `BTC` …). Every
 *  other symbol answers itself. */
const INSPECT_KEY_BY_SYMBOL: Readonly<Record<string, string>> = {
  NIFTY50: "NIFTY 50",
  SPX: "S&P 500",
};

/** The `data-inspect` / `data-pin` key for a snapshot symbol. */
export function inspectKeyForSymbol(sym: string): string {
  return INSPECT_KEY_BY_SYMBOL[sym] ?? sym;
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

// ── the pulse's ONE quote snapshot (ticker parity) ─────────────────────────

/**
 * The shell-ticker symbols the Global tab must agree with (owner
 * directive, 2027-01-01 — the mockup's 16-item ticker bar). Every one of
 * these is inside pulseSnapshotSymbols(); the parity spec asserts it.
 */
export const TICKER_PARITY_SYMBOLS = [
  "NIFTY50", "SENSEX", "BANK_NIFTY", "SPX", "DJI", "IXIC", "DAX", "FTSE",
  "HSI", "USD/INR", "GOLD", "SILVER", "WTI", "BTC", "ETH", "SOL",
] as const;

/**
 * The symbol list the pulse page's ONE /api/prices fetch requests: the
 * three desks' rosters plus the ticker-only commodities/index the page's
 * own panes read (tape, lens context). This is the pulse's snapshot — the
 * Global tab reads it as a prop and never issues a second quote fetch.
 */
export function pulseSnapshotSymbols(): string[] {
  return Array.from(
    new Set([
      ...WORLD_ROSTER.map((w) => w.sym),
      ...CRYPTO_ASSETS.map((c) => c.symbol),
      ...FOREX_PAIRS.map((p) => p.pair),
      "BANK_NIFTY",
      "GOLD",
      "SILVER",
      "WTI",
    ]),
  );
}

/**
 * The structural slice of a /api/prices entry the Global tab reads (the
 * server route is the single owner of the wire; every field is nullable —
 * an absent observation is null, never zero).
 */
export interface PulseQuoteEntry {
  price?: number | null;
  change?: number | null;
  changePercent24h?: number | null;
  status?: string | null;
  source?: string | null;
  observedAt?: string | null;
  lastUpdated?: string | null;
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
