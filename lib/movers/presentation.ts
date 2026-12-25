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
import {
  absChangeFromPercent,
  formatChangePair,
  formatIstStamp,
  sourceDisplayName,
} from "@/lib/pricePresentation";
import type { LivePick, MoverRow, MoversSnapshot } from "./types";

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
}

/** Pure: a movers row's full rendered face. */
export function moverRowFace(row: MoverRow): MoverRowFace {
  const tracked = STOCKS[row.symbol] !== undefined;
  const href = tracked ? `/stock/${encodeURIComponent(row.symbol)}` : null;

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
  const pair = formatChangePair(pct, absChangeFromPercent(row.price, pct));
  return {
    symbol: row.symbol,
    name: row.name,
    href,
    priceText,
    changeText: `${pair.pctText} ${pair.absText}`,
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
): string {
  if (derivation === "nse") {
    const scope = nseUniverseLabel(nseUniverse);
    return `List: NSE's own movers ranking — ${scope} (licensed use, NSE/MD/DATA/PERM/2026/0847).`;
  }
  const n = typeof universeObserved === "number" ? universeObserved : null;
  return n === null
    ? "List: computed from the freshest cached observations (Yahoo Finance (unofficial) transport)."
    : `List: computed from this session's cached observations — ${n} tracked symbols observed (Yahoo Finance (unofficial) transport).`;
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
): string {
  const n = typeof moversUniverseObserved === "number" ? moversUniverseObserved : null;
  return n === null
    ? "Movers list: computed from the freshest cached observations (Yahoo Finance (unofficial) transport)."
    : `Movers list: computed from this session's cached observations — ${n} tracked symbols observed (Yahoo Finance (unofficial) transport).`;
}

/** The numeric face of ONE symbol inside a movers snapshot. */
export interface SnapshotPriceFace {
  price: number;
  changePct: number | null;
}

/**
 * C5 (auditor 2026-12-25): resolve a symbol's price/pct face from the
 * SAME snapshot the Today panels render — "one price per symbol per
 * page". The Stock-of-the-Day card previously read the client poll map
 * (a separate request-time cache read), so the same symbol showed two
 * prices on one homepage (HDFCBANK ₹815.7 on the card vs ₹816.6 in
 * Losers). The pick wins (it is the panel's headline face for its
 * symbol), then gainers/losers/movers rows in that order. Price and
 * pct travel TOGETHER from the one row — an undisclosed pct stays null
 * (Rule 16), never borrowed from a different read (C36). Null when the
 * snapshot is absent or does not carry the symbol: the caller's cue to
 * fall back to its own source.
 */
export function snapshotPriceFace(
  snapshot: MoversSnapshot | null | undefined,
  symbol: string,
): SnapshotPriceFace | null {
  if (!snapshot) return null;
  const sym = symbol.toUpperCase();
  if (snapshot.pick && snapshot.pick.symbol === sym) {
    return { price: snapshot.pick.price, changePct: snapshot.pick.changePct };
  }
  for (const row of [...snapshot.gainers, ...snapshot.losers, ...snapshot.movers]) {
    if (row.symbol === sym) {
      return { price: row.price, changePct: row.changePct };
    }
  }
  return null;
}

