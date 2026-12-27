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
import { istParts, marketState } from "@/lib/marketHours";
import {
  absChangeFromPercent,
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
  /** "NSE (unofficial) · Tue 13 Oct, 15:45 IST" | "Source · —" |
   *  "no source yet". */
  attribution: string;
  /** Direction for colouring; null = neutral. */
  positive: boolean | null;
  /** Task 6: outside market hours the row IS the last close — said in words
   *  beside the number (with its date and source, which `attribution`
   *  already carries). Null when the row makes no session claim (market
   *  open and the observation is from today). */
  sessionNote: string | null;
}

/** Pure: a movers row's full rendered face. */
export function moverRowFace(
  row: MoverRow,
  opts: { nowMs?: number } = {},
): MoverRowFace {
  const tracked = STOCKS[row.symbol] !== undefined;
  const href = tracked ? `/stock/${encodeURIComponent(row.symbol)}` : null;
  const sessionNote = moverSessionNote(row.observedAt, opts.nowMs);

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
      sessionNote,
    };
  }

  const asOf =
    typeof row.observedAt === "string" && row.observedAt &&
    Number.isFinite(Date.parse(row.observedAt))
      ? formatIstStamp(new Date(Date.parse(row.observedAt)))
      : "—";
  const attribution = `${sourceDisplayName(row.source)} · ${asOf}`;

  if (!(row.price > 0) || !Number.isFinite(row.price)) {
    return { symbol: row.symbol, name: row.name, href, priceText: "—", changeText: "—", attribution, positive: null, sessionNote };
  }

  const priceText = "₹" + row.price.toLocaleString("en-IN", { maximumFractionDigits: 2 });
  const pct = row.changePct;
  if (pct === null || !Number.isFinite(pct)) {
    return { symbol: row.symbol, name: row.name, href, priceText, changeText: "—", attribution, positive: null, sessionNote };
  }
  const pair = formatChangePair(pct, absChangeFromPercent(row.price, pct));
  return {
    symbol: row.symbol,
    name: row.name,
    href,
    priceText,
    changeText: `${pair.pctText} ${pair.absText}`,
    attribution,
    positive: pct >= 0,
    sessionNote,
  };
}

/**
 * Task 6 (P0): the session qualifier a row carries beside its number.
 *
 * The founder's order: "outside market hours show last close with date and
 * source". The date and source already ride `attribution`; this says WHAT
 * the number is — the last close, not a tick. An observation from an earlier
 * session is never dressed as the current one (Rules 3/16). PURE, and null
 * when the caller supplies no clock (a surface that cannot know the session
 * makes no claim).
 */
export function moverSessionNote(
  observedIso: string | null | undefined,
  nowMs: number | undefined,
): string | null {
  if (typeof nowMs !== "number" || !Number.isFinite(nowMs)) return null;
  if (typeof observedIso !== "string" || !observedIso) return null;
  const ms = Date.parse(observedIso);
  if (!Number.isFinite(ms)) return null;
  const market = marketState(nowMs);
  const obsDate = istParts(ms).isoDate;
  if (!market.open) {
    return obsDate === market.sessionDate
      ? "last close (market closed)"
      : "last close — an earlier session";
  }
  return obsDate === market.sessionDate ? null : "not from today's session";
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
  sources: string[] = [],
): string {
  if (derivation === "nse") {
    const scope = nseUniverseLabel(nseUniverse);
    return `List: NSE's own movers ranking — ${scope} (licensed use, NSE/MD/DATA/PERM/2026/0847).`;
  }
  const n = typeof universeObserved === "number" ? universeObserved : null;
  const transport = transportClause(sources);
  return n === null
    ? `List: computed from the freshest cached observations${transport}.`
    : `List: computed from this session's cached observations — ${n} tracked symbols observed${transport}.`;
}

/**
 * Task 6 (P0, founder order 2026-12-27): the transport clause is derived from
 * the rows' OWN transports.
 *
 * The defect: the computed-path line hard-coded "(Yahoo Finance (unofficial)
 * transport)" whatever the list had actually been built from — so an
 * NSE-sourced list credited Yahoo, and a mixed list credited one of its two
 * transports. A footnote that names the wrong source is a provenance defect,
 * not a wording preference (Rules 3/16).
 *
 * PURE: distinct display names of the provided sources, in row order.
 *   []                        → "" (no transport claim at all)
 *   ["yahoo-bulk","yahoo"]    → " (Yahoo Finance (unofficial) transport)"
 *   ["nse"]                   → " (Source: NSE transport)"
 *   ["nse","yahoo-bulk"]      → " (Source: NSE + Yahoo Finance (unofficial) transports)"
 */
export function transportClause(sources: string[]): string {
  const names: string[] = [];
  for (const source of sources) {
    if (typeof source !== "string" || !source) continue;
    const name = sourceDisplayName(source);
    if (!names.includes(name)) names.push(name);
  }
  if (names.length === 0) return "";
  return names.length === 1 ? ` (${names[0]} transport)` : ` (${names.join(" + ")} transports)`;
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
      ? formatChangePair(pick.changePct, absChangeFromPercent(pick.price, pick.changePct))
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
    changeText: pair ? `${pair.pctText} ${pair.absText}` : "—",
    turnoverText,
    attribution,
    positive: pick.changePct === null ? null : pick.changePct >= 0,
  };
}

/** TODAY-MOVERS: the movers list's own derivation line — the list is
 *  ALWAYS the computed path (NSE's endpoint ranks only its own gainers
 *  and losers), so the disclosure says exactly that, with the observed
 *  count when the cache read produced one. Pure. */
export function moversListDerivationLine(
  moversUniverseObserved: number | null,
  sources: string[] = [],
): string {
  const n = typeof moversUniverseObserved === "number" ? moversUniverseObserved : null;
  const transport = transportClause(sources);
  return n === null
    ? `Movers list: computed from the freshest cached observations${transport}.`
    : `Movers list: computed from this session's cached observations — ${n} tracked symbols observed${transport}.`;
}

/**
 * Task 6: the distinct transports behind a snapshot's rows — the input the
 * derivation lines disclose. PURE.
 */
export function snapshotSources(snap: {
  gainers: MoverRow[];
  losers: MoverRow[];
  movers: MoverRow[];
}): string[] {
  const out: string[] = [];
  for (const row of [...snap.gainers, ...snap.losers, ...snap.movers]) {
    const source = row.source;
    if (typeof source !== "string" || !source || out.includes(source)) continue;
    out.push(source);
  }
  return out;
}

// NOTE (C5, auditor 2026-12-25): snapshotPriceFace lives in
// ./snapshotFace (client-safe, types-only imports) — DashboardTail is a
// 'use client' surface and this module runtime-imports @/data/stocks,
// which the N1 client-boundary gate bans from the client graph.

