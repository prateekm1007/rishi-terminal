// lib/movers/presentation.ts — LIVE-TODAY (round 56): the ONE owner of
// the movers-row rendered face (Rule 14 — the component never interprets
// wording rules locally), mirroring lib/markets/sourcedRow.ts (FD-15)
// for the Today view's Top Winners / Top Losers panels.
//
// FD-15 gate, carried over verbatim in spirit: a row whose source is
// missing renders NO numbers — "no source yet" — because an unlabelled
// number supports no claim. A source that disclosed no observation time
// keeps its name with an em-dash as-of (Rule 3: missing renders as —,
// never a fabricated time).

import { STOCKS } from "@/data/stocks";
import { registryKeyForNseSymbol } from "@/lib/verdicts/candidates";
import {
  displayedAbsChange,
  formatChangePair,
  formatIstStamp,
  sourceDisplayName,
} from "@/lib/pricePresentation";
import type { LivePick, MoverRow } from "./types";

export interface MoverRowFace {
  /** The ticker as displayed (already sanitized upstream). */
  symbol: string;
  /** Registry name when tracked, else null (never a guessed name). */
  name: string | null;
  /** The stock-page link, or null for untracked symbols (no dead
   * links — the stock route 404s off-registry symbols). */
  href: string | null;
  /** "₹1,234.55" — or "—" when the source gate fails. */
  priceText: string;
  /** "▲ +4.31% (+12.20)" — or "—" when no change was disclosed. */
  changeText: string;
  /** "Source: NSE · Tue 13 Oct, 15:45 IST" | "Market Data · —" |
   *  "no source yet". */
  attribution: string;
  /** Direction for colouring; null = neutral. */
  positive: boolean | null;
}

/** Pure: a movers row's full rendered face. */
export function moverRowFace(row: MoverRow): MoverRowFace {
  const registryKey = registryKeyForNseSymbol(row.symbol);
  const tracked = registryKey !== null;
  const href = tracked ? `/stock/${encodeURIComponent(registryKey)}` : null;

  // FD-15 gate: no source → no numbers, the founder's words.
  if (typeof row.source !== "string" || !row.source) {
    return {
      symbol: row.symbol,
      name: row.name,
      href,
      priceText: "—",
      changeText: "—",
      attribution: "no source yet",
      positive: null,
    };
  }

  const asOf =
    typeof row.observedAt === "string" && row.observedAt &&
    Number.isFinite(Date.parse(row.observedAt))
      ? formatIstStamp(new Date(Date.parse(row.observedAt)))
      : "—";
  const attribution = `${sourceDisplayName(row.source)} · ${asOf}`;

  if (!(row.price > 0) || !Number.isFinite(row.price)) {
    return { symbol: row.symbol, name: row.name, href, priceText: "—", changeText: "—", attribution, positive: null };
  }

  const priceText = "₹" + row.price.toLocaleString("en-IN", { maximumFractionDigits: 2 });
  const pct = row.changePct;
  if (pct === null || !Number.isFinite(pct)) {
    return { symbol: row.symbol, name: row.name, href, priceText, changeText: "—", attribution, positive: null };
  }
  const pair = formatChangePair(pct, displayedAbsChange(row.price, pct, row.changeAbs));
  return {
    symbol: row.symbol,
    name: row.name,
    href,
    priceText,
    // C36 (P0-5): when the feed disclosed no absolute move, render the
    // percent alone — never a back-calculated rupee figure, never a
    // dangling "—".
    changeText: pair.absText !== "—" ? `${pair.pctText} ${pair.absText}` : pair.pctText,
    attribution,
    positive: pct >= 0,
  };
}

/** The panel-level derivation line — how the list was produced (Rule 3:
 * label data by what it is). Pure.
 *
 * NSEPERM (round 57): the NSE line carries the universe that served
 * (scope disclosure) and the licensed-use note — the permission
 * letter (NSE/MD/DATA/PERM/2026/0847) is the licensing record; the
 * line stays plain-language for the panel reader. */
export function moversDerivationLine(
  derivation: "nse" | "computed",
  universeObserved: number | null,
  nseUniverse: string | null = null,
  rowSources: ReadonlyArray<string | null | undefined> = [],
  screenedUniverse?: number | null,
): string {
  if (derivation === "nse") {
    const scope = nseUniverseLabel(nseUniverse);
    return `List: NSE's own movers ranking — ${scope} (licensed use, NSE/MD/DATA/PERM/2026/0847).`;
  }
  const n = typeof universeObserved === "number" ? universeObserved : null;
  const via = transportPhrase(rowSources);
  const ofScreened =
    n !== null && typeof screenedUniverse === "number" && screenedUniverse > n
      ? ` of ${screenedUniverse} screened symbols`
      : "";
  return n === null
    ? `List: computed from the freshest cached observations (${via}).`
    : `List: computed from this session's cached observations — ${n} tracked symbols observed${ofScreened} (${via}).`;
}

/** Transport id -> plain transport name for the footnote. (sourceDisplayName
 *  returns the licence-mandated attribution wording, which is not a transport
 *  name, so the footnote maps ids itself. Founder order 2026-12-29: the
 *  footnote speaks the same professional class vocabulary as every other
 *  surface — "Market Data", never scraped-source caveats.) */
export function transportName(source: string): string {
  const s = source.toLowerCase();
  if (s === "yahoo" || s.startsWith("yahoo-") || s.startsWith("yahoo_")) return "Market Data";
  if (s === "nse" || s.startsWith("nse-")) return "NSE";
  if (s === "coingecko" || s.startsWith("coingecko-")) return "CoinGecko";
  return source.toUpperCase();
}

/** Audit 2026-12-27: the footnote's transport credit comes from the ROWS
 *  actually shown (their `source` ids), never a hardcoded provider name.
 *  Distinct display names, in first-seen order; no source → said plainly. */
export function transportPhrase(
  rowSources: ReadonlyArray<string | null | undefined>,
): string {
  const names: string[] = [];
  for (const src of rowSources) {
    if (typeof src !== "string" || !src) continue;
    const name = transportName(src);
    if (!names.includes(name)) names.push(name);
  }
  return names.length === 0
    ? "no source on any listed row"
    : `via ${names.join(" and ")}`;
}

/** The NSE universe key as a reader-facing scope label (pure). */
export function nseUniverseLabel(universe: string | null): string {
  if (universe === "ALL") return "all securities";
  if (universe === "NIFTY") return "Nifty 50";
  return universe ?? "NSE's universe";
}

/** TODAY-FULL: the live Stock of the Day's rendered face (pure) — the
 * same FD-15 discipline as a movers row: no source → no numbers; no
 * observation time → em-dash as-of; missing change → "—" (never 0).
 * The turnover (the day's traded value) is formatted in Indian
 * crore/lakh grouping so the pick's scale reads at a glance. */
export function livePickFace(pick: LivePick): {
  symbol: string;
  name: string | null;
  href: string | null;
  priceText: string;
  changeText: string;
  turnoverText: string;
  attribution: string;
  positive: boolean | null;
} {
  const tracked = STOCKS[pick.symbol] !== undefined;
  const href = tracked ? `/stock/${encodeURIComponent(pick.symbol)}` : null;

  if (typeof pick.source !== "string" || !pick.source) {
    return {
      symbol: pick.symbol,
      name: pick.name,
      href,
      priceText: "—",
      changeText: "—",
      turnoverText: "—",
      attribution: "no source yet",
      positive: null,
    };
  }

  const asOf =
    typeof pick.observedAt === "string" && pick.observedAt &&
    Number.isFinite(Date.parse(pick.observedAt))
      ? formatIstStamp(new Date(Date.parse(pick.observedAt)))
      : "—";
  const attribution = `${sourceDisplayName(pick.source)} · ${asOf}`;

  const priceText =
    pick.price > 0 && Number.isFinite(pick.price)
      ? "₹" + pick.price.toLocaleString("en-IN", { maximumFractionDigits: 2 })
      : "—";
  const pair =
    pick.changePct !== null && Number.isFinite(pick.changePct)
      ? formatChangePair(pick.changePct, displayedAbsChange(pick.price, pick.changePct, pick.changeAbs))
      : null;
  const turnoverText =
    pick.turnover > 0 && Number.isFinite(pick.turnover)
      ? "₹" + Math.round(pick.turnover).toLocaleString("en-IN")
      : "—";

  return {
    symbol: pick.symbol,
    name: pick.name,
    href,
    priceText,
    changeText: pair
      ? pair.absText !== "—"
        ? `${pair.pctText} ${pair.absText}`
        : pair.pctText
      : "—",
    turnoverText,
    attribution,
    positive: pick.changePct === null ? null : pick.changePct >= 0,
  };
}

/**
 * AUDIT 2026-12-27 (P0): the panel's provenance lines, rendered STRICTLY
 * from the feed object that produced the snapshot.
 *
 * The defect: `MoversPanel` always rendered BOTH lines, so an NSE-credited
 * card sat above "…0 tracked symbols observed (Market Data transport)".
 * Two sources named for one list, and the secondary line reported ZERO
 * observations — a false provenance statement about rows the reader
 * can see (C1/C35).
 *
 * Rules:
 *  - The panel's own derivation line always renders, worded for the path
 *    that actually won (`derivation`).
 *  - The movers list line renders only when the list WAS computed and the
 *    session observed at least one symbol. Zero/unknown observations say so
 *    plainly, without naming a transport that supplied nothing.
 */
export function moversProvenanceLines(snap: {
  derivation: "nse" | "computed";
  universeObserved: number | null;
  nseUniverse: string | null;
  moversDerivation: "computed" | null;
  moversUniverseObserved: number | null;
}, rowSources: ReadonlyArray<string | null | undefined> = [], screenedUniverse?: number | null): string[] {
  // P1-4 (live audit 2026-12-28): the home page showed three unexplained
  // counts (898 screened / 827 / 826 observed). Observed counts now name
  // the screened universe they are a subset of, so the three numbers
  // read as one story instead of three conflicting totals.
  const lines = [moversDerivationLine(snap.derivation, snap.universeObserved, snap.nseUniverse, [], screenedUniverse)];
  const observed =
    typeof snap.moversUniverseObserved === "number" && Number.isFinite(snap.moversUniverseObserved)
      ? snap.moversUniverseObserved
      : null;
  if (snap.moversDerivation === "computed" && observed !== null && observed > 0) {
    lines.push(moversListDerivationLine(observed, rowSources, screenedUniverse));
  } else {
    lines.push(
      "Movers list: no tracked symbols were observed this session, so that list is empty — nothing is estimated.",
    );
  }
  return lines;
}

/** TODAY-MOVERS: the movers list's own derivation line — the list is
 *  ALWAYS the computed path (NSE's endpoint ranks only its own gainers
 *  and losers), so the disclosure says exactly that, with the observed
 *  count when the cache read produced one. Pure. */
export function moversListDerivationLine(
  moversUniverseObserved: number | null,
  rowSources: ReadonlyArray<string | null | undefined> = [],
  screenedUniverse?: number | null,
): string {
  const n = typeof moversUniverseObserved === "number" ? moversUniverseObserved : null;
  const via = transportPhrase(rowSources);
  const ofScreened =
    n !== null && typeof screenedUniverse === "number" && screenedUniverse > n
      ? ` of ${screenedUniverse} screened symbols`
      : "";
  return n === null
    ? `Movers list: computed from the freshest cached observations (${via}).`
    : `Movers list: computed from this session's cached observations — ${n} tracked symbols observed${ofScreened} (${via}).`;
}

// NOTE (C5, auditor 2026-12-25): snapshotPriceFace lives in
// ./snapshotFace (client-safe, types-only imports) — DashboardTail is a
// 'use client' surface and this module runtime-imports @/data/stocks,
// which the N1 client-boundary gate bans from the client graph.

