// lib/pricePresentation.ts
// Phase 5.1 (T47/T48 correction): presentation state is DERIVED from the
// server's provenance status — the UI must never collapse every numeric
// value into "LIVE". A STATIC reference value, a DERIVED computation, a
// CACHED replay and a LIVE observation are semantically different things,
// and each renders with its own honest label.
//
// Freshness wording is also honest here: Yahoo-transported quotes are
// DELAYED data (docs/DATA_PROVIDER_MATRIX.md), so a freshly fetched Yahoo
// quote renders "DELAYED", not "LIVE" — delayed is not realtime.
//
// Y3 (Round 12): observation labels carry the full honest stamp — IST date,
// clock, timezone, and market state with a session qualifier ("market
// closed · last session quote") — and the transport chip names its source
// in plain language ("Delayed · Yahoo Finance (unofficial)"), never
// transport jargon like "YAHOO-BULK".
//
// P0 (Round 52, founder order 2026-10-12, words verbatim): "A quote older
// than 15 minutes shows 'as of <time> · stale' and never 'market open ·
// intraday quote'. Compute market status from IST trading hours at display
// time." The observation label therefore takes the DISPLAY-TIME clock and
// derives the market state itself (marketState(nowMs)) — the ISR-frozen
// server state and the calendar-date-only match that granted "intraday"
// to a 13:28 quote are both gone.

import { istParts, marketState } from "./marketHours";

export type PresentationState =
  | "loading"
  | "live"
  | "cached"
  | "stale"
  | "delayed"
  | "research"
  | "derived"
  | "static"
  | "unavailable";

/** IN10YS (founder TRACK B, 2027-01-01): a CACHED replay whose ORIGINAL
 *  observation is older than one trading week is not "cached" in any
 *  honest sense — it renders STALE, value kept, age disclosed. The
 *  boundary is a wall-clock week (7 × 24h): it covers a weekend plus a
 *  holiday, so a Friday close cached over a long weekend stays CACHED
 *  (the locked 6-tab mockup keeps the 29-Dec US yields CACHED on 1 Jan),
 *  while the 1-Aug IN10YS observation (153 days) is STALE. Trading
 *  calendars are not modelled here — the wire's LIVE/DELAYED session
 *  states already carry intraday freshness; this is the OUTER bound on
 *  any replay claim. */
export const CACHED_STALE_AFTER_MS = 7 * 24 * 60 * 60 * 1000;

export interface PresentationEntry {
  /** Round 9: nullable-tolerant — the client hook's PriceData carries
   *  `number | null` fields and feeds the same contract (Rule 14: one
   *  presentation ownership point for wire entries AND client entries). */
  price?: number | null;
  change?: number | null;
  source?: string | null;
  status?: string | null;
  /** The entry's ORIGINAL observation time (the wire's `observedAt`):
   *  the age basis for the STALE downgrade. Absent on entries whose
   *  transport disclosed none — fail-closed, the status stands. */
  observedAt?: string | number | Date | null;
  /** The client hook's name for the SAME concept (PriceData.lastUpdated
   *  carries the server's original observation time verbatim — see
   *  hooks/useLivePrices). Read as a fallback to observedAt so client
   *  entries need no reshaping. */
  lastUpdated?: string | null;
  /** C35 (2026-12-25): the STATIC reference value, when the transport
   *  separated it from the observation channel (`price`). A STATIC entry with
   *  only a reference value is still STATIC — it must not collapse into
   *  UNAVAILABLE, because the two are different claims (C35: distinct states).
   *  The reference value never supports a LIVE claim, an observation time, or
   *  a derived market figure. */
  referencePrice?: number | null;
}

/** The entry's original observation time as epoch ms, or null when the
 *  transport disclosed none (never the fetch time — a fabricated stamp
 *  would grant fake freshness). */
function observationTimeMs(entry: PresentationEntry): number | null {
  const raw = entry.observedAt ?? entry.lastUpdated ?? null;
  if (raw === null || raw === undefined || raw === "") return null;
  const ms =
    typeof raw === "number" ? raw
    : raw instanceof Date ? raw.getTime()
    : Date.parse(raw);
  return Number.isFinite(ms) ? ms : null;
}

/** The age-aware downgrade shared by the state map and the aggregate:
 *  CACHED/DELAYED replays older than CACHED_STALE_AFTER_MS are STALE. */
function staleIfAged(
  state: "cached" | "delayed",
  entry: PresentationEntry,
  nowMs: number,
): PresentationState {
  const observed = observationTimeMs(entry);
  if (observed === null) return state; // fail-closed: age unproved
  return nowMs - observed > CACHED_STALE_AFTER_MS ? "stale" : state;
}

/** Provider transports whose quotes are delayed, not realtime ticks.
 *  Evidence: docs/DATA_PROVIDER_MATRIX.md — "Yahoo chart/quote … delayed
 *  snapshot; never labelled realtime". NSE is a separate transport with its
 *  own audit profile (not listed delayed) and is intentionally absent here. */
const DELAYED_SOURCES = [
  "yahoo",
  // Keyed fallbacks (audit 2026-12-27): free/demo plans on both transports are
  // delayed snapshots, not realtime ticks — a filled hole must never upgrade
  // the badge to "LIVE MARKET DATA".
  "twelvedata",
  "fmp",
];

export function isDelayedSource(source: string | null | undefined): boolean {
  if (!source) return false;
  const s = source.toLowerCase();
  return DELAYED_SOURCES.some(d => s === d || s.startsWith(`${d}-`) || s.startsWith(`${d}_`));
}

/**
 * Map a server price entry to the presentation state.
 *
 * Rules (fail-closed):
 * - status LIVE with a usable price  → "live"
 * - status CACHED / DERIVED / STATIC → the literal state (never relabelled live)
 * - status STATIC may carry its value on `referencePrice` instead of `price`
 *   (C35: the observation channel is closed to reference data) — it is still
 *   "static", never "unavailable" and never "live"
 * - status UNAVAILABLE, missing entry, or no usable value of either kind
 *                                    → "unavailable"
 * - anything unrecognised            → "unavailable" (never "live" by default)
 */
export function presentationState(
  entry: PresentationEntry | null | undefined,
  nowMs: number = Date.now(),
): PresentationState {
  if (!entry) return "unavailable";
  const usablePrice = typeof entry.price === "number" && Number.isFinite(entry.price) && entry.price > 0;
  const usableReference =
    typeof entry.referencePrice === "number" &&
    Number.isFinite(entry.referencePrice) &&
    entry.referencePrice > 0;

  switch (entry.status) {
    case "LIVE":
      return usablePrice ? "live" : "unavailable";
    case "CACHED":
      return usablePrice ? staleIfAged("cached", entry, nowMs) : "unavailable";
    case "DELAYED":
      return usablePrice ? staleIfAged("delayed", entry, nowMs) : "unavailable";
    case "RESEARCH":
      return usablePrice ? "research" : "unavailable";
    case "DERIVED":
      return usablePrice ? "derived" : "unavailable";
    case "STATIC":
      return usablePrice || usableReference ? "static" : "unavailable";
    default:
      // Missing status or UNAVAILABLE or anything unknown — no honest claim
      // of freshness can be made, so the tile shows unavailable.
      return "unavailable";
  }
}

/**
 * C35 (2026-12-25): the OBSERVED price of the instrument, or `null`.
 *
 * This is the only sanctioned way for an analytics surface to obtain a price.
 * It returns a number for a genuine observation only — `live`, or `cached` (a
 * valid replay that carries its original observation time), or `stale` (the
 * same replay past the one-week cache window — an observation with its age
 * disclosed by the label). It returns `null`
 * for `static` (a reference-table value), `derived` (computed from other
 * inputs, not observed for this instrument) and `unavailable`.
 *
 * The caller must render unavailability — it must NOT fall back to a seed row,
 * an adapter default, or a sibling instrument's value. That fallback is what
 * produced the 2026-12-25 audit finding: a commodity detail page derived "At
 * 46% of 52-week range" and a "27% above breakeven" margin from the seed row
 * while the upstream had no observation for the instrument (C29/C35).
 */
export function observedPrice(
  entry: PresentationEntry | null | undefined,
  nowMs: number = Date.now(),
): number | null {
  const state = presentationState(entry, nowMs);
  if (state !== "live" && state !== "cached" && state !== "stale" && state !== "delayed" && state !== "research") return null;
  const price = entry?.price;
  return typeof price === "number" && Number.isFinite(price) && price > 0 ? price : null;
}

/** Monospace status label shown under the price. */
export function statusLabel(state: PresentationState, source: string | null | undefined): string {
  const src = (source ?? "canonical").toUpperCase();
  switch (state) {
    case "live":
      // Phase 5.1: Yahoo-transported observations are delayed data — a
      // freshly fetched delayed quote is not a realtime market tick.
      // Y3: the chip names the transport in plain language — the freshness
      // detail (when, market state) lives on the observation line.
      return isDelayedSource(source) ? `Delayed · ${sourceDisplayName(source)}` : `LIVE · ${src}`;
    case "cached":
      // Y3: "CACHED · YAHOO-BULK" was jargon; a replayed delayed snapshot
      // is still delayed data — the state word discloses it.
      return isDelayedSource(source) ? `Delayed · ${sourceDisplayName(source)}` : `CACHED · ${src}`;
    case "stale":
      // IN10YS: the replay is older than the one-week cache window — the
      // state word says so; the source stays disclosed.
      return `STALE · ${sourceDisplayName(source)}`;
    case "delayed":
      return `DELAYED · ${sourceDisplayName(source)}`;
    case "research":
      return `RESEARCH · ${sourceDisplayName(source)}`;
    case "derived":
      return isDelayedSource(source) ? `Derived · ${sourceDisplayName(source)}` : `DERIVED · ${src}`;
    case "static":
      return `STATIC · ${src}`;
    case "unavailable":
      return "UNAVAILABLE";
    default:
      return "LOADING…";
  }
}

/**
 * Y3: plain-language display name for a transport source.
 *
 * FOUNDER PRESENTATION RULING (2026-12-29, recorded in
 * docs/FOUNDER_DECISIONS.md): user-facing surfaces drop the
 * "(unofficial)"-style provider qualifiers — licensing is founder-owned
 * and the consolidated source disclosure lives on the terms/data-sources
 * page, not repeated on every tile. Yahoo transports therefore render
 * "Yahoo Finance"; the honesty that STAYS is the delay disclosure (the
 * "Delayed ·" chip), the observation stamps and the staleness markers —
 * those describe the DATA, not the licence.
 *
 * NSE stays "Source: NSE" — the licence letter (NSE/MD/DATA/PERM/2026/
 * 0847 §4) PRESCRIBES that attribution and it must not be "altered,
 * obscured or minimised".
 */
export function sourceDisplayName(source: string | null | undefined): string {
  const s = (source ?? "canonical").toLowerCase();
  if (s === "yahoo" || s.startsWith("yahoo-") || s.startsWith("yahoo_")) {
    return "Yahoo Finance";
  }
  // NSEPERM (round 57, founder order 2026-10-14: "now that we have
  // permission"): NSE market data reached through these transports is
  // formally LICENSED (letter ref NSE/MD/DATA/PERM/2026/0847, 13 Oct
  // 2026) — and the letter PRESCRIBES the attribution wording for every
  // page or screen where the data or a derived figure appears: exactly
  // "Source: NSE" (§4), "not … altered, obscured or minimised".
  if (s === "nse" || s.startsWith("nse-")) {
    return "Source: NSE";
  }
  // FD-15 (round 54): the ticker rows attribute CoinGecko-transported
  // crypto quotes by their branded name (the same wording the #361
  // contract uses); everything else keeps the machine wording.
  if (s === "coingecko" || s.startsWith("coingecko-")) {
    return "CoinGecko";
  }
  // Clean brand names for the remaining transports (the 2026-12-29
  // presentation ruling: no jargon, no qualifiers — the chip's state
  // word already discloses delay/derived/reference).
  if (s === "finnhub" || s.startsWith("finnhub-")) return "Finnhub";
  if (s === "coinmarketcap" || s.startsWith("coinmarketcap-")) return "CoinMarketCap";
  if (s === "twelvedata" || s.startsWith("twelvedata-")) return "Twelve Data";
  if (s === "alphavantage" || s.startsWith("alphavantage-")) return "Alpha Vantage";
  if (s === "fmp" || s.startsWith("fmp-")) return "FMP";
  if (s === "mcx-derived") return "MCX (derived)";
  if (s === "fred-csv") return "FRED";
  if (s === "static-commodities") return "Reference";
  return (source ?? "canonical").toUpperCase();
}

/** Label colour — muted for anything that is not a realtime observation. */
export function statusColor(state: PresentationState): string {
  switch (state) {
    case "live":
      return "#22C55E"; // realtime observation
    case "cached":
      return "#F59E0B"; // replayed legitimate observation
    case "delayed":
    case "research":
      return "#F59E0B";
    case "derived":
      return "#60A5FA"; // computed from other observations
    case "static":
      return "#94A3B8"; // reference value
    default:
      return "#64748B";
  }
}

/**
 * Absolute price change implied by the same observation's price and PERCENT
 * change (H2, audit 2026-10-01).
 *
 * The prices API transports only a percent change — lib/livePrice.ts reads
 * `regularMarketChangePercent` / `pChange` (so an entry's `change` and
 * `changePercent24h` are the same number, in percent). The absolute move is
 * therefore derived exactly from the observation's own pair:
 * prev = price / (1 + pct/100), abs = price − prev = price·pct/(100+pct).
 *
 * Never mix a live price with a seed baseline price to compute a change —
 * that rendered "−1.63% (−1332.30)" on /stock/RELIANCE (live 1167.70 minus
 * the 2500 seed constant) while the true move was ≈ −19.30.
 *
 * Fails closed to null on degenerate pairs (pct ≤ −100, non-finite,
 * non-positive price): the UI renders "—", never a guess.
 */
export function absChangeFromPercent(price: number, pct: number): number | null {
  if (!Number.isFinite(price) || !Number.isFinite(pct) || price <= 0) return null;
  const denom = 100 + pct;
  if (denom <= 0) return null;
  return (price * pct) / denom;
}

/** The upstream's native absolute move, or null when it was not disclosed.
 *
 *  C36: absolute change and percentage change are different fields and
 *  must never alias one another. Reconstructing the absolute move from
 *  (price, pct) — ltp − ltp/(1+pct/100) — fabricates a previous close
 *  from a ROUNDED percent (the implied closes need not be tick-valid),
 *  which is exactly how a movers panel can print ten rupee changes that
 *  no feed ever disclosed (live audit 2026-12-28, P0-5). The percent
 *  still renders; the absolute stays "—" until a feed discloses it.
 *  `absChangeFromPercent` remains exported for the one named caller that
 *  documents its own derivation (the pulse currency route); this display
 *  preference never derives. */
export function displayedAbsChange(
  _price: number,
  _pct: number | null,
  nativeAbs: number | null | undefined,
): number | null {
  if (typeof nativeAbs === "number" && Number.isFinite(nativeAbs)) return nativeAbs;
  return null;
}

// ── Round 9 (Coder Directions 2026-10-02, directive 14) ─────────────────────
// UI provenance helpers: missing change → "—", observation time from the
// SERVER's upstream timestamp (never the browser fetch time), and page-level
// badge states DERIVED from the actual entry statuses. All pure; all owned
// HERE (Rule 14 — no page-local interpretation of these concepts).

/** An entry carrying an observation timestamp (the wire's observedAt or,
 *  for legacy shapes, lastUpdated). */
export interface ObservedEntry {
  observedAt?: string | null;
  lastUpdated?: string | null;
}

/**
 * The entry's disclosed observation timestamp as the VERBATIM ISO string:
 * `observedAt` first, the legacy `lastUpdated` shape second, null when
 * neither discloses one. Shared by latestObservedAt and
 * observationDateFromEntry so the single-entry and multi-entry clocks can
 * never disagree about what counts as a disclosed observation (the G4B
 * defect: latestObservedAt read only `observedAt` while the wire's
 * normalized PriceData carries `lastUpdated` — the page-level "Observed …"
 * clock was unreachable and every surface fell back to "not disclosed").
 */
function observationIso(entry: ObservedEntry): string | null {
  const iso =
    typeof entry.observedAt === "string" && entry.observedAt
      ? entry.observedAt
      : typeof entry.lastUpdated === "string" && entry.lastUpdated
        ? entry.lastUpdated
        : null;
  if (!iso) return null;
  return Number.isFinite(Date.parse(iso)) ? iso : null;
}

/**
 * The LATEST disclosed upstream observation time across a set of entries,
 * or null when no entry disclosed one. Non-string / non-parsable values are
 * ignored (never coerced, never substituted with the fetch time — a
 * fabricated observation timestamp is a Rule 3/16 violation).
 */
export function latestObservedAt(entries: ObservedEntry[]): string | null {
  let best: string | null = null;
  let bestMs = -Infinity;
  for (const e of entries) {
    const raw = observationIso(e);
    if (!raw) continue;
    const ms = Date.parse(raw);
    if (ms > bestMs) {
      bestMs = ms;
      best = raw;
    }
  }
  return best;
}

/** Parse an entry's observation timestamp into a Date, or null when the
 *  upstream did not disclose one. This is the ONLY sanctioned source for a
 *  "Updated …" clock in the market UI — `new Date()` (browser fetch time)
 *  presented as an observation time is the Round-9 defect this replaces. */
export function observationDateFromEntry(entry: ObservedEntry): Date | null {
  const iso = observationIso(entry);
  return iso ? new Date(Date.parse(iso)) : null;
}

/** Conservative aggregation precedence for a page-level badge: the badge
 *  never claims a fresher state than the STALEST usable tile carries.
 *  static < stale < research/delayed < cached < derived < live; no usable
 *  entry → unavailable. (IN10YS 2027-01-01: stale ranks below cached so a
 *  page mixing a 3-day replay with a 5-month one never claims CACHED.) */
const AGGREGATE_RANK: Record<"static" | "stale" | "research" | "delayed" | "cached" | "derived" | "live", number> = {
  static: 0,
  stale: 1,
  research: 2,
  delayed: 2,
  cached: 3,
  derived: 4,
  live: 5,
};

/**
 * Aggregate the presentation state for a page-level badge (dashboard/alerts).
 *
 * Rules (fail-closed, conservative):
 * - entries with no usable value (missing/≤0/non-finite) are EXCLUDED —
 *   they cannot support any freshness claim. A STATIC entry whose value sits
 *   on `referencePrice` (C35: reference data never rides the observation
 *   channel) IS included: the page is showing a reference, so the badge must
 *   say STATIC rather than claim the remaining LIVE tiles as the whole truth;
 * - an entry with a usable value but NO recognised status makes the whole
 *   aggregate "unavailable" (an unlabelled number supports no claim);
 * - otherwise the WEAKEST state present wins: one STATIC tile among LIVE
 *   ones renders the badge STATIC — a mixed bar is never relabelled LIVE.
 * - no usable entries at all → "unavailable" (a fetch having happened is
 *   not a data state).
 */
export function aggregatePresentationState(
  entries: Array<PresentationEntry | null | undefined>,
  nowMs: number = Date.now(),
): PresentationState {
  let weakest: "static" | "stale" | "research" | "delayed" | "cached" | "derived" | "live" | null = null;
  for (const entry of entries) {
    if (!entry) continue;
    const usablePrice =
      typeof entry.price === "number" && Number.isFinite(entry.price) && entry.price > 0;
    const usableReference =
      typeof entry.referencePrice === "number" &&
      Number.isFinite(entry.referencePrice) &&
      entry.referencePrice > 0;
    const usable = usablePrice || (entry.status === "STATIC" && usableReference);
    if (!usable) continue;
    switch (entry.status) {
      case "LIVE":
        if (weakest === null) weakest = "live";
        break;
      case "CACHED":
      case "DERIVED":
      case "DELAYED":
      case "RESEARCH": {
        // Conservative: the aggregate holds the MINIMUM rank seen so far —
        // through the SAME age-aware downgrade the state map applies, so a
        // 5-month replay drags the badge to STALE, not CACHED.
        const st: "stale" | "cached" | "derived" | "delayed" | "research" =
          entry.status === "CACHED"
            ? (staleIfAged("cached", entry, nowMs) as "cached" | "stale")
            : entry.status === "DERIVED" ? "derived"
            : entry.status === "DELAYED"
              ? (staleIfAged("delayed", entry, nowMs) as "delayed" | "stale")
              : "research";
        if (weakest === null || AGGREGATE_RANK[weakest] > AGGREGATE_RANK[st]) weakest = st;
        break;
      }
      case "STATIC":
        weakest = "static";
        break;
      default:
        // A usable price with no recognised status supports no claim.
        return "unavailable";
    }
  }
  return weakest ?? "unavailable";
}

/** The rendered change pair: `▲ +1.63%` / `(+19.30)` — or em dashes when
 *  the observation did not carry a change. A GENUINE 0.00% is a real
 *  observation and renders as such; only a MISSING change is "—". */
export function formatChangePair(
  pct: number | null,
  abs: number | null,
): { pctText: string; absText: string; positive: boolean | null } {
  if (pct === null || !Number.isFinite(pct)) {
    return { pctText: "—", absText: "—", positive: null };
  }
  const positive = pct >= 0;
  const pctText = `${positive ? "▲" : "▼"} ${positive ? "+" : ""}${pct.toFixed(2)}%`;
  const absText =
    abs !== null && Number.isFinite(abs)
      ? `(${positive ? "+" : ""}${abs.toFixed(2)})`
      : "—";
  return { pctText, absText, positive };
}

/**
 * The page-level badge text for a mixed market surface (dashboard ticker,
 * alerts header). Conservative like aggregatePresentationState — and when
 * the aggregate IS live, any delayed transport among the live entries
 * downgrades the word to DELAYED (a freshly fetched Yahoo quote is not a
 * realtime tick; docs/DATA_PROVIDER_MATRIX.md). G4 (founder round 23):
 * the cached aggregate is worded for the DATA actually present — the
 * last observed prices — not the serving mechanism ("CACHED" told the
 * user where the value came from, not what it is). Untranslated by
 * design: state vocabulary is machine wording, like ProvenanceChip/
 * statusLabel.
 */
export function aggregateMarketLabel(
  entries: Array<PresentationEntry | null | undefined>,
): string {
  const state = aggregatePresentationState(entries);
  if (state === "live") {
    const anyDelayed = entries.some(
      e =>
        e &&
        typeof e.price === "number" &&
        Number.isFinite(e.price) &&
        e.price > 0 &&
        e.status === "LIVE" &&
        isDelayedSource(e.source),
    );
    return anyDelayed ? "DELAYED MARKET DATA" : "LIVE MARKET DATA";
  }
  if (state === "cached") {
    return "LAST OBSERVED MARKET DATA";
  }
  return `${state.toUpperCase()} MARKET DATA`;
}

// ── Y3 (Round 12): honest observation stamps ────────────────────────────────
// Founder defect 4: "Observed 9:44:59 am" carried no date and no timezone,
// and on a weekend it presented a stale mid-session quote with no market
// cue. The stamp and the session qualifier live HERE (Rule 14 — one owner
// for presentation wording) and fail closed to null when no honest stamp
// can be formed.
//
// P0 (Round 52, founder order 2026-10-12): the freshness rule. The label
// is computed from the DISPLAY-TIME clock the caller passes (the widget's
// first paint uses the page's regeneration time so SSR and hydration stay
// byte-identical — Rule 18 — and a post-hydration effect recomputes with
// the viewer's clock). Market status derives from IST trading hours AT
// THAT TIME, never from the state frozen into the ISR HTML.

const IST_WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
const IST_MONTHS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
] as const;

/**
 * Y3: the IST stamp for an observation — "Thu 1 Oct, 09:44 IST".
 *
 * Computed arithmetically from the timestamp (lib/marketHours istParts) so
 * server render and browser hydration agree byte-for-byte regardless of the
 * viewer's locale or system timezone (Rule 18).
 */
export function formatIstStamp(date: Date): string {
  const p = istParts(date.getTime());
  const hh = String(Math.floor(p.minutesFromMidnight / 60)).padStart(2, "0");
  const mm = String(p.minutesFromMidnight % 60).padStart(2, "0");
  return `${IST_WEEKDAYS[p.weekday]} ${p.day} ${IST_MONTHS[p.month - 1]}, ${hh}:${mm} IST`;
}

/** P0 (Round 52, founder order 2026-10-12): a quote older than this is
 * STALE — "as of <time> · stale" — and never "market open · intraday
 * quote". The intraday claim requires freshness, not a calendar-date
 * match. */
export const STALE_AFTER_MS = 15 * 60 * 1000;

/**
 * P0/Y3: the full observation line — stamp, freshness, market state,
 * session qualifier — computed at DISPLAY TIME.
 *
 *   "Thu 1 Oct, 09:44 IST · market open · intraday quote"       (fresh, open)
 *   "Thu 1 Oct, 09:44 IST · market closed · last session quote" (fresh, closed)
 *   "Thu 1 Oct, 09:44 IST · market closed · stale — not from the last session"
 *   "as of Thu 1 Oct, 09:44 IST · stale"                        (older than 15 min)
 *
 * Fail-closed (Rules 3/16): a missing or unparsable observation time
 * returns null — the UI renders no clock at all, never a fabricated one.
 * The market state is DERIVED from IST trading hours at `nowMs`
 * (marketState — the same pure computation the server uses), and the
 * session qualifier compares the observation's IST calendar date with
 * that state's session date. An observation older than STALE_AFTER_MS is
 * labelled stale whatever the market state — the founder's order is
 * absolute (the pre-P0 tree granted "intraday quote" to any same-date
 * observation, so a 13:28 quote kept claiming intraday all afternoon).
 */
export function observationLabel(
  observedIso: string | null | undefined,
  nowMs: number,
): string | null {
  if (typeof observedIso !== "string" || !observedIso) return null;
  const ms = Date.parse(observedIso);
  if (!Number.isFinite(ms)) return null;

  const stamp = formatIstStamp(new Date(ms));

  // P0: the freshness rule comes first — an old quote never renders the
  // intraday (or last-session) claim, whatever the market state is.
  if (nowMs - ms > STALE_AFTER_MS) {
    return `as of ${stamp} · stale`;
  }

  const market = marketState(nowMs);
  const obsDate = istParts(ms).isoDate;
  if (market.open) {
    return obsDate === market.sessionDate
      ? `${stamp} · market open · intraday quote`
      : `${stamp} · market open · stale — not from today's session`;
  }
  return obsDate === market.sessionDate
    ? `${stamp} · market closed · last session quote`
    : `${stamp} · market closed · stale — not from the last session`;
}

/**
 * Round 53 (founder order 12 Oct 2026, item 2 — the cache P0): the
 * SERVER-render label. Founder's words verbatim: "remove market status from
 * the server-rendered HTML entirely. Render 'as of <time> (server render)'
 * and let the client compute open or closed. Acceptance: the bare URL never
 * states 'market open' from a stale render."
 *
 * Why this exists: a prerender cannot know when the viewer will read it —
 * the founder's fetches pulled a 13:28-stamped render at 20:30 IST. Any
 * market-status wording baked at regeneration time can be hours wrong at
 * display time. The server render therefore claims NOTHING that depends on
 * the viewer's clock: only the observation stamp, the monotonic staleness
 * marker, and the "(server render)" disclosure. Market status and the
 * intraday claim move to the client, which computes them from the viewer's
 * clock after hydration (LivePriceWidget's display-time tick).
 *
 * Staleness is monotonic — an observation stale at the regeneration clock
 * is stale at every later display time — so the "· stale" marker survives
 * the server render honestly. Freshness is NOT monotonic (a fresh-at-regen
 * observation may be stale by the time the viewer reads the page), which is
 * exactly why no other freshness claim is made here.
 *
 * Fail-closed exactly like observationLabel: a missing or unparsable
 * observation time returns null — the UI renders no clock at all.
 */
export function observationLabelServer(
  observedIso: string | null | undefined,
  nowMs: number,
): string | null {
  if (typeof observedIso !== "string" || !observedIso) return null;
  const ms = Date.parse(observedIso);
  if (!Number.isFinite(ms)) return null;

  const stamp = formatIstStamp(new Date(ms));
  if (nowMs - ms > STALE_AFTER_MS) {
    return `as of ${stamp} · stale (server render)`;
  }
  return `as of ${stamp} (server render)`;
}

/**
 * Chart heading for a presentation state (audit 2026-12-25 follow-up):
 * the heading derives from the observation's own state — LIVE only over
 * a live observation, LAST OBSERVED over a cached replay, neutral
 * otherwise. A hard-coded "LIVE PRICE CHART" heading over whatever the
 * transport returned was the forex-detail instance of the C1 defect.
 * While the first observation is in flight (`loading`) the heading
 * stays neutral — never a live claim on a fetch that has not landed.
 */
export function priceChartHeading(
  state: PresentationState,
  loading?: boolean,
): string {
  if (loading) return "PRICE CHART";
  switch (state) {
    case "live":
      return "LIVE PRICE CHART";
    case "cached":
    case "delayed":
    case "research":
      return "LAST OBSERVED PRICE CHART";
    case "unavailable":
      return "PRICE CHART — UNAVAILABLE";
    default:
      return "PRICE CHART";
  }
}
