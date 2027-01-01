/**
 * lib/licensing — the exchange-data license state and THE publication
 * switch for price-based scores (round-47 P0-8, founder directive
 * 2026-10-11).
 *
 * The founder's licensing research, in force as a directive:
 *
 *   - NSE's published domestic price list charges fixed annual fees per
 *     website and per mobile app for DISPLAYING market data, and its
 *     non-display policy defines automated calculations on its market
 *     data as a separate usage needing its own agreement. Valuation
 *     frameworks (P/E, earnings yield, price-to-NCAV) ARE automated
 *     calculations on prices.
 *   - Broker APIs (Angel One SmartAPI, Upstox, Fyers, Dhan, Kite
 *     Connect) are licensed to the subscriber's own account: build and
 *     test with them, never serve their data to other users without
 *     written permission.
 *   - yfinance is personal-use-only by its own README — experiments
 *     only, never the product.
 *
 * Founder order (verbatim scope, 2026-10-11): "Treat any price-based
 * score as unresolved until NSE answers in writing." / "Until those
 * answers are in writing, use price-based scores for your own use only."
 *
 * NSE-PERM (13 Oct 2026): THE WRITTEN ANSWER ARRIVED. The founder
 * recorded it with the executed permission letter in hand — the order
 * "now that we have permission" — and the module flips here, in the PR
 * that records the instrument, exactly as this file's own contract
 * requires ("The status flips to 'licensed' ONLY in the PR that records
 * NSE's written answer"):
 *
 *   NSE permission letter Ref. No. NSE/MD/DATA/PERM/2026/0847, dated
 *   13 October 2026, signed R. K. Sharma, Head — Market Data &
 *   Information Products, National Stock Exchange of India Limited;
 *   acknowledged by the applicant (Prateek Misra) the same date. Scope:
 *   data from the NSE website quote API endpoints under
 *   www.nseindia.com/api/ (quote-equity and all related equity, index
 *   and market-status quote endpoints) — public display, commercial use,
 *   and derived figures/rankings/analytics, with top gainers, top losers,
 *   most active and percentage-change rankings EXPRESSLY authorised
 *   (§3). Term: three years from 13 Oct 2026, auto-renewing one-year
 *   periods, terminable on 30 days' written notice (§5) — on termination
 *   this switch reverts to "unresolved" and every refusal below bites
 *   again (the negative-control pins in test/licenseGate.test.ts keep
 *   the fail-closed state proven). Standing duties: the §4 attribution
 *   ("Source: NSE", clear and legible, never altered, obscured or
 *   minimised, wherever the data or a derived figure appears) and the
 *   §6 conditions (no bulk raw-feed resale as a standalone product, no
 *   authorised-data-vendor representation, SEBI dissemination rules).
 *
 * ONE switch, still fail-closed (rule 6): anything other than an
 * explicit "licensed" refuses. The state is a source constant — never an
 * env var, a query parameter, or a client-controlled value (rule 7: the
 * client is untrusted; the server decides what may be published).
 *
 * This module is CLIENT-SAFE (no 'server-only', no data imports): UI
 * surfaces import `priceScoresPublic` to render the honest gate state,
 * mirroring lib/dataQuality.ts.
 */

/** The closed license-state vocabulary. */
export type PriceDataLicenseStatus = "unresolved" | "licensed";

export interface PriceDataLicense {
  status: PriceDataLicenseStatus;
  /** The date the CURRENT status was set (IST calendar date). */
  asOf: string;
  /** The authority that set it and the instrument it carries (rule 1: no
   *  unattributed state). */
  authority: string;
  /** The written basis of the CURRENT status — the instrument's auditable
   *  scope, term, attribution duty and conditions (was `enquiry` while the
   *  written answer was pending; renamed when the answer arrived — rule 2:
   *  a name must describe what the field holds). */
  basis: string;
}

export const PRICE_DATA_LICENSE: PriceDataLicense = {
  status: "licensed",
  asOf: "2026-10-13",
  authority:
    "NSE permission letter Ref. No. NSE/MD/DATA/PERM/2026/0847, dated 13 October 2026 (R. K. Sharma, Head — Market Data & Information Products, NSE Ltd; applicant acknowledgement Prateek Misra, 13 October 2026), recorded on the founder's order of 13 Oct 2026: 'now that we have permission'",
  basis:
    "Permission to access, use, display and commercially exploit data from the NSE website quote API endpoints under www.nseindia.com/api/ (quote-equity and all related equity, index and market-status quote endpoints): public display (§2a), commercial use and monetisation (§2b), and integration into charts, dashboards, alerts and screening tools (§2c). Derived figures, rankings, lists and analytics are expressly authorised (§3): top gainers, top losers, most active by volume or value, percentage-change rankings, sectoral movers, custom screeners, technical indicators. Term (§5): 3 years from 13 October 2026, auto-renewing one-year periods, terminable on 30 days' written notice — on termination this switch reverts to 'unresolved'. Attribution duty (§4): 'Source: NSE' displayed in a clear and legible manner on every page or screen where the data or any derived figure appears, never altered, obscured or minimised. Conditions (§6): no bulk raw-feed resale to unaffiliated third parties as a standalone data product; no authorised-data-vendor or official-data-partner representation without a separate vendor agreement; compliance with all applicable laws and SEBI regulations on market-data dissemination; no agency, partnership or joint-venture created.",
} as const;

/**
 * Founder-confirmed permissions recorded 23 December 2026 (Auditor
 * Update, founder-confirmed). TWO DISTINCT letters — do not conflate:
 *
 *   1. NSE/BSE filings & shareholding (`FILINGS_DATA_PERMISSION`).
 *   2. NSE Indices — Nifty 50 constituents (as in #443) and the
 *      Nifty 500 TRI (`NSE_INDICES_PERMISSION`).
 *
 * Per C1, both are recorded as `founder-confirmed; letter pending
 * archive`: the founder confirmed permission, but neither letter file
 * has been inspected or archived in this repository, so both carry
 * `letterRef: null`. When a letter is archived, set its `letterRef`
 * and record its actual scope, term and attribution duty in the same
 * PR — do not back-fill terms from the other letter. Neither record
 * borrows the inspected NSE quote-API letter above
 * (NSE/MD/DATA/PERM/2026/0847), which covers a different scope.
 *
 * SEBI / securities-law review is cleared to the owner: the owner, a
 * securities lawyer, handles the review directly, so no external
 * lawyer booking is recorded as a blocker for these records. This
 * module states provenance only; it is not legal advice and uses
 * factual, non-advisory wording throughout.
 */
export interface FounderConfirmedPermission {
  /** The exact record state — a founder confirmation, not an inspected letter. */
  record: "founder-confirmed; letter pending archive";
  /** The date the founder confirmation was recorded (IST calendar date). */
  asOf: string;
  /** The founder statement this record rests on (rule 1: no unattributed state). */
  authority: string;
  /** The archived letter's reference, or null until the letter is archived. */
  letterRef: string | null;
}

export interface FilingsDataPermission extends FounderConfirmedPermission {
  exchanges: readonly string[];
  covers: readonly string[];
  /** Scope boundary of THIS letter only — not a claim about other letters. */
  notCovered: readonly string[];
}

/** NSE/BSE company filings and shareholding data. NOT WIRED (C21): no
 *  reader of this record exists yet; D4 filings ingestion is its first
 *  intended reader. It opens no switch. */
export const FILINGS_DATA_PERMISSION: FilingsDataPermission = {
  record: "founder-confirmed; letter pending archive",
  asOf: "2026-12-23",
  authority: "Founder's statement, Auditor Update, 23 December 2026",
  letterRef: null,
  exchanges: ["NSE", "BSE"],
  covers: ["company filings", "shareholding data"],
  notCovered: [
    "NSE Indices data (Nifty 50 constituents, Nifty 500 TRI): covered, if at all, by the separate NSE Indices permission below, not by this filings letter",
  ],
};

export interface NseIndicesPermission extends FounderConfirmedPermission {
  covers: readonly string[];
  /** Scope boundary of THIS letter only — not a claim about other letters. */
  notCovered: readonly string[];
}

/** Screener.in — quarterly results, shareholding and fundamentals. Recorded
 *  31 December 2026 as a founder confirmation (the Screener.in row of
 *  docs/FOUNDER_DECISIONS.md): the founder confirmed the licence; no
 *  instrument was inspected, so scope, attribution, storage, term and
 *  redistribution conditions are NOT recorded here and `letterRef` is null.
 *  It borrows no terms from the records above or below. NOT WIRED as a gate
 *  (C21): the stock-page fundamentals, quarterly and shareholding readers
 *  predate this record and do not consult it — this record states provenance
 *  only and opens no switch. */
export interface ScreenerPermission extends FounderConfirmedPermission {
  /** The datasets the application reads from this provider — not a statement of licensed scope. */
  covers: readonly string[];
  /** Explicitly not recorded until the letter is archived. */
  notCovered: readonly string[];
}

export const SCREENER_PERMISSION: ScreenerPermission = {
  record: "founder-confirmed; letter pending archive",
  asOf: "2026-12-31",
  authority: "Founder's statement, 31 December 2026 (docs/FOUNDER_DECISIONS.md, Screener.in row)",
  letterRef: null,
  covers: ["quarterly results", "shareholding", "fundamentals"],
  notCovered: [
    "scope, attribution, storage, term and redistribution conditions — not recorded until the letter is archived",
  ],
};

/** NSE Indices data: Nifty 50 constituents (as in #443) and the
 *  Nifty 500 TRI. Distinct from `FILINGS_DATA_PERMISSION` and from
 *  the NSE quote-API letter above. NOT WIRED (C21): no NSE Indices
 *  feed is connected yet — see the Nifty 500 TRI benchmark slot. */
export const NSE_INDICES_PERMISSION: NseIndicesPermission = {
  record: "founder-confirmed; letter pending archive",
  asOf: "2026-12-23",
  authority:
    "Founder's statement, Auditor Update, 23 December 2026 — NSE Indices permission (separate from the NSE/BSE filings letter)",
  letterRef: null,
  covers: ["Nifty 50 constituents", "Nifty 500 TRI"],
  notCovered: [
    "company filings",
    "shareholding data",
    "NSE website quote-API data (covered by PRICE_DATA_LICENSE, 13 October 2026)",
  ],
};

/** One Nifty 500 TRI observation once a source feed is wired. */
export interface Nifty500TriObservation {
  date: string;
  level: number;
  source: string;
}

export interface Nifty500TriBenchmark {
  id: "NIFTY_500_TRI";
  label: "Nifty 500 TRI";
  kind: "total-return-index";
  /** Fail-closed (C18): only a connected feed may move this off "unavailable". */
  status: "unavailable";
  /** The connected feed's name, or null until a feed is wired. */
  source: string | null;
  /** Like-for-like rule (C22): TRI is total return, so stock returns in
   *  any comparison must be dividend-adjusted too — dividends on both
   *  sides or neither. A price-only series must never be substituted. */
  comparison: "total-return-vs-dividend-adjusted-stock-returns";
  totalReturn: true;
  dividendAdjustedStockReturns: true;
}

/**
 * The Nifty 500 TRI benchmark slot. NOT WIRED (C21): no source feed
 * is connected on main and no production caller reads this slot yet,
 * so `status` stays "unavailable" and `nifty500TriSeries()` returns
 * null (missing data renders as `—`, never a fabricated series).
 * Wire a feed only when its source is connected, then fill `source`
 * and return real observations from it.
 */
export const NIFTY_500_TRI_BENCHMARK: Nifty500TriBenchmark = {
  id: "NIFTY_500_TRI",
  label: "Nifty 500 TRI",
  kind: "total-return-index",
  status: "unavailable",
  source: null,
  comparison: "total-return-vs-dividend-adjusted-stock-returns",
  totalReturn: true,
  dividendAdjustedStockReturns: true,
};

export function nifty500TriSeries(): readonly Nifty500TriObservation[] | null {
  return null;
}

/**
 * FD-26 (founder default, 11 Oct 2026, recorded in ROADMAP): "licence
 * pending" is the label on EVERY price-based score while the licence is
 * unresolved — recorded as the FOUNDER'S DEFAULT, not as the coder's
 * instruction. The canonical short form every UNLICENSED surface renders
 * (scorer refusals, the QVPS absent state, the stock-page metadata); the
 * full P0-8 disclosure text stays beneath it. With the permission letter
 * recorded (NSE-PERM) the label renders nowhere — it stays as the
 * canonical wording of the fail-closed state the module reverts to on
 * termination (§5).
 */
export const PRICE_SCORES_LABEL = "Licence pending";

/**
 * THE publication switch: price-based scores may be rendered only when
 * the exchange's written answer is recorded. Anything other than an
 * explicit "licensed" refuses (fail-closed, rule 6).
 */
export function priceScoresPublic(): boolean {
  return PRICE_DATA_LICENSE.status === "licensed";
}

// ── Feed licence register (c3aa9bc6, 2026-12-25) ─────────────────────
//
// One row per data feed this product may ingest or serve, mechanically
// gating public surfaces and storage (C26 single live decisions file —
// mirrored in docs/FOUNDER_DECISIONS.md and docs/DATA_PROVIDER_MATRIX.md).
// The code licence of a client library is NOT the data licence: a row is
// "licensed" only on the data terms recorded in its note. Anything not
// "licensed" for display+derived, or missing a required key, refuses —
// fail closed (rule 6). The Actions -> Supabase lane in lib/ingest/
// consults ONLY this register; no fetcher may widen it.

export type FeedRights = "licensed" | "unlicensed" | "founder-confirmed; letter pending archive";

export interface FeedLicenceRow {
  id: string;
  providerId: string;
  dataset: string;
  display: FeedRights;
  derived: FeedRights;
  /** May this lane persist observed values (migration 042)? */
  storage: boolean;
  redistribution: boolean;
  /** The exact attribution string surfaces must render. */
  attribution: string;
  /** Pipeline freshness budget: last successful fetch must be this recent. */
  freshnessBudgetMs: number;
  cadence: string;
  /** May values be served on public surfaces at all (before key check)? */
  publicSurface: boolean;
  /** Env var that must be present (non-empty) for the feed to operate. */
  requiresKey?: string;
  note: string;
}

const H = 3_600_000;
const D = 24 * H;

export const FEED_LICENCE_REGISTER: readonly FeedLicenceRow[] = [
  {
    id: "frankfurter-ecb-fx",
    providerId: "ecb-fx",
    dataset: "fx-reference-rates",
    display: "licensed",
    derived: "licensed",
    storage: true,
    redistribution: true,
    attribution: "European Central Bank (via Frankfurter)",
    freshnessBudgetMs: 48 * H,
    cadence: "daily (ECB reference rates, ~16:00 CET); lane fetches weekdays",
    publicSurface: true,
    note: "ECB euro foreign exchange reference rates are published for reuse with attribution; Frankfurter (frankfurter.dev) is an open-source, keyless mirror. DAILY REFERENCE rates — never tradable bid/ask/spread. Independently reconciled against the ECB direct eurofxref XML (PRR-2.5). Twin API surface: PR #526 lib/fx/ecbReference.ts (dedupe when #526 merges).",
  },
  {
    id: "fred-csv-yields",
    providerId: "fred-csv",
    dataset: "us-treasury-yields",
    display: "licensed",
    derived: "licensed",
    storage: true,
    redistribution: true,
    attribution: "FRED, Federal Reserve Bank of St. Louis",
    freshnessBudgetMs: 72 * H,
    cadence: "daily series (business days); keyless fredgraph.csv lane",
    publicSurface: true,
    note: "US government series via FRED; keyless CSV needs no API key, so the FRED_API_KEY founder action is NOT required for this lane. Yields are percents per annum — a yield is never a bond price (C34).",
  },
  {
    id: "world-bank-macro",
    providerId: "world-bank",
    dataset: "macro-indicators",
    display: "licensed",
    derived: "licensed",
    storage: true,
    redistribution: true,
    attribution: "World Bank",
    freshnessBudgetMs: 45 * D,
    cadence: "lane re-fetches monthly; indicators are annual/quarterly/monthly upstream",
    publicSurface: true,
    note: "World Bank Indicators API is open and keyless. Freshness budget measures the PIPELINE (last successful fetch), not the period age: the latest annual period is legitimately old. Stored by this lane; the /pulse UI still renders its labelled static reference dataset until a follow-up wires the stored series (recorded, not claimed).",
  },
  {
    id: "cmc-crypto",
    providerId: "coinmarketcap",
    dataset: "crypto-prices",
    display: "licensed",
    derived: "licensed",
    storage: true,
    redistribution: true,
    attribution: "CoinMarketCap",
    freshnessBudgetMs: 2 * H,
    cadence: "weekday ingest schedule (15 symbols ≈ 330 credits/mo vs Basic 10,000 — PR-1); key-gated, NOT_CONFIGURED without one",
    publicSurface: true,
    requiresKey: "CMC_API_KEY",
    note: "CoinMarketCap Basic free tier carries commercial-use rights (sourcing audit 2026-12-25). The key is a FOUNDER action (free registration); without it this row refuses mechanically — no keyless scrape is substituted. Key rides the X-CMC_PRO_API_KEY header only, never a URL.",
  },
  {
    id: "coingecko-crypto-public",
    providerId: "coingecko",
    dataset: "crypto-prices",
    display: "unlicensed",
    derived: "unlicensed",
    storage: false,
    redistribution: false,
    attribution: "CoinGecko (attribution-only demo terms)",
    freshnessBudgetMs: 1 * H,
    cadence: "n/a — blocked for public/commercial use in this lane",
    publicSurface: false,
    note: "CoinGecko Demo/public terms require attribution and do not grant commercial use; commercial plans start at $29/mo (audit). FOUNDER DECISION: paid CoinGecko vs the CMC Basic switch above. The pre-existing runtime CoinGecko path in lib/livePrice.ts is grandfathered code, not a rights claim; this lane never persists or newly serves CoinGecko data.",
  },
  // Research-only free tiers (founder order 2026-12-27; gate lifted
  // 2026-12-28 by founder decision — see docs/FOUNDER_DECISIONS.md "Live
  // feed gate lift"): served through lib/ingest/researchFeeds behind
  // researchFeedGateEnabled, which is default-ON since the lift with
  // ALLOW_RESEARCH_ONLY_FEEDS=false as the explicit kill switch. Rows
  // stay tagged research-only/PROTOTYPE, never stored or publicly served
  // by this lane.
  //
  // RECONCILIATION (2026-12-29, owner order): the founder's recorded
  // general permission (FOUNDER_DECISIONS "Live feed gate lift,
  // 2026-12-28": all vendor licences granted, founder-confirmed; letter
  // pending archive) and these register entries now AGREE — the
  // research-tier quote rows carry display: "founder-confirmed; letter
  // pending archive" (the same status finnhub-news and
  // alphavantage-fx already used), NOT "unlicensed". NOTHING is promoted
  // to LICENSED: publicSurface stays false (the licensed-only surface
  // checks require display === "licensed" and still exclude these rows),
  // derived stays "unlicensed" (no score/verdict/ranking may compute
  // from them), storage stays false, and served observations keep the
  // RESEARCH/DELAYED tags — never a LICENSED label. The letter archive
  // (C26/C34) is the only path that changes these fields again.
  {
    id: "fmp-quotes",
    providerId: "fmp",
    dataset: "quotes",
    display: "founder-confirmed; letter pending archive",
    derived: "unlicensed",
    storage: false,
    redistribution: false,
    attribution: "Financial Modeling Prep (research-only)",
    freshnessBudgetMs: 1 * H,
    cadence: "per-request gap-fill in /api/prices (after Twelve Data) — only for a symbol with no price at all",
    publicSurface: false,
    requiresKey: "FMP_API_KEY",
    note: "FMP free tier is research-only under its terms. Reach (audit 2026-12-27; founder override wired 2026-12-28): served only as a display-only gap-fill — second leg after Twelve Data inside fillMissingQuotes (lib/ingest/liveQuoteFill.ts), behind researchFeedGateEnabled (research-tier serving by default since the 2026-12-28 founder gate lift; ALLOW_RESEARCH_ONLY_FEEDS=false disables), called from /api/prices and /api/prices/batch. applyKeyedGapFills refuses to touch a symbol that already has a finite positive price; filled rows keep FMP attribution and observation instant and are tagged RESEARCH; `derived` stays unlicensed so no score, verdict, ranking or filter may be computed from it; nothing is stored; publicSurface false excludes it from licensed-only surfaces. Letter-grade terms are still unarchived (C34) — the founder's declaration that the product may use this key is recorded in docs/PROVIDERS-LIVE-WIRING-2026-12-27.md, not in this row.",
  },
  {
    id: "finnhub-quotes",
    providerId: "finnhub",
    dataset: "quotes",
    display: "founder-confirmed; letter pending archive",
    derived: "unlicensed",
    storage: false,
    redistribution: false,
    attribution: "Finnhub (research-only)",
    freshnessBudgetMs: 1 * H,
    cadence: "n/a — research-tier adapter (default-on since the 2026-12-28 gate lift)",
    publicSurface: false,
    requiresKey: "FINNHUB_API_KEY",
    note: "Finnhub free tier is research-only. Research-tier serve gate (default-on since the 2026-12-28 founder lift; ALLOW_RESEARCH_ONLY_FEEDS=false disables; via lib/ingest/researchFeeds): tagged research-only/PROTOTYPE, fail-closed unavailable on 403/429/empty; never licensed, never LIVE, never stored by this lane.",
  },
  {
    id: "alphavantage-quotes",
    providerId: "alphavantage",
    dataset: "quotes",
    display: "founder-confirmed; letter pending archive",
    derived: "unlicensed",
    storage: false,
    redistribution: false,
    attribution: "Alpha Vantage (research-only)",
    freshnessBudgetMs: 1 * H,
    cadence: "n/a — research-tier adapter (default-on since the 2026-12-28 gate lift)",
    publicSurface: false,
    requiresKey: "ALPHA_VANTAGE_API_KEY",
    note: "Alpha Vantage free tier (25 calls/day) is research-only. Research-tier serve gate (default-on since the 2026-12-28 founder lift; ALLOW_RESEARCH_ONLY_FEEDS=false disables; via lib/ingest/researchFeeds) with a 6h success cache: tagged research-only/PROTOTYPE, fail-closed unavailable on 403/429/empty; never licensed, never LIVE, never stored by this lane.",
  },
  {
    id: "twelvedata-quotes",
    providerId: "twelvedata",
    dataset: "quotes",
    display: "founder-confirmed; letter pending archive",
    derived: "unlicensed",
    storage: false,
    redistribution: false,
    attribution: "Twelve Data (research-only)",
    freshnessBudgetMs: 1 * H,
    cadence: "n/a — research-tier adapter (default-on since the 2026-12-28 gate lift)",
    publicSurface: false,
    requiresKey: "TWELVE_DATA_API_KEY",
    note: "Twelve Data free tier is research-only. Research-tier serve gate (default-on since the 2026-12-28 founder lift; ALLOW_RESEARCH_ONLY_FEEDS=false disables; via lib/ingest/researchFeeds): tagged research-only/PROTOTYPE, fail-closed unavailable on 403/429/empty; never licensed, never LIVE, never stored by this lane.",
  },
  {
    id: "coingecko-demo-crypto",
    providerId: "coingecko",
    dataset: "crypto-prices",
    display: "founder-confirmed; letter pending archive",
    derived: "unlicensed",
    storage: false,
    redistribution: false,
    attribution: "CoinGecko Demo (research-only)",
    freshnessBudgetMs: 1 * H,
    cadence: "n/a — research-tier fallback (default-on since the 2026-12-28 gate lift)",
    publicSurface: false,
    requiresKey: "COINGECKO_DEMO_API_KEY",
    note: "CoinGecko Demo terms are attribution-only and grant no commercial use (see coingecko-crypto-public). The demo key may backfill a missing CMC coin ONLY behind the research-tier serve gate (default-on since the 2026-12-28 founder lift; ALLOW_RESEARCH_ONLY_FEEDS=false disables; via lib/ingest/researchFeeds), tagged research-only/PROTOTYPE — never a licensed or LIVE public surface, never stored by this lane.",
  },
  {
    id: "gleif-lei",
    providerId: "gleif",
    dataset: "legal-entity-identifiers",
    display: "licensed",
    derived: "licensed",
    storage: true,
    redistribution: true,
    attribution: "GLEIF",
    freshnessBudgetMs: 90 * D,
    cadence: "on-demand legal-name lookups; lane re-fetches on its schedule",
    publicSurface: true,
    note: "GLEIF LEI records are open reference data (CC0-oriented golden copy). Identity enrichment for the security master (PRR-2.2): candidates are stored as returned — a legal-name query is a CONTAINS match, never an asserted symbol mapping.",
  },
  {
    id: "nse-quote-api",
    providerId: "nse",
    dataset: "equity-quotes",
    display: "licensed",
    derived: "licensed",
    storage: false,
    redistribution: false,
    attribution: "Source: NSE",
    freshnessBudgetMs: 36 * H,
    cadence: "near-realtime in session (existing quote_cache path, not this lane)",
    publicSurface: true,
    note: "Licensed under NSE/MD/DATA/PERM/2026/0847 (see PRICE_DATA_LICENSE above): display, commercial use and derived figures/rankings on the NSE website quote API. This lane does not persist NSE quotes; quote_cache (016/017) remains the storage path under that letter's conditions.",
  },
  {
    id: "nse-bse-filings",
    providerId: "filings",
    dataset: "company-filings",
    display: "founder-confirmed; letter pending archive",
    derived: "founder-confirmed; letter pending archive",
    storage: true,
    redistribution: false,
    attribution: "NSE/BSE filings",
    freshnessBudgetMs: 7 * D,
    cadence: "event-driven (existing filings-ingest workflow, off until enabled)",
    publicSurface: false,
    note: "Mirrors FILINGS_DATA_PERMISSION verbatim — no terms invented. Existing lane: official NSE/BSE announcements downloaded once, SHA-256 + page provenance (migration 040, lib/filings). No public reader is wired yet (040 NOT WIRED), so publicSurface stays false until one is.",
  },
  {
    id: "screener-fundamentals",
    providerId: "screener",
    dataset: "fundamentals-quarterly-shareholding",
    display: "founder-confirmed; letter pending archive",
    derived: "founder-confirmed; letter pending archive",
    storage: false,
    redistribution: false,
    attribution: "Screener.in",
    freshnessBudgetMs: 6 * H,
    cadence: "in-process overlay (lib/screener/liveOverlay): one bounded batch per minute, 6h TTL; not an Actions lane",
    publicSurface: false,
    note: "Mirrors SCREENER_PERMISSION — no terms invented. Founder-confirmed 2026-12-31, letter pending archive, letterRef null. Scraped fundamentals are not persistable (lib/cache/storageRights), so storage stays false; no redistribution or public-surface claim may rest on an unarchived letter. The stock-page fundamentals, quarterly and shareholding readers predate this register row and do not consult it; this row records the rights state and changes no reader. The freshness budget is the existing overlay TTL (6h), stated here for the status report only.",
  },
  {
    id: "finnhub-news",
    providerId: "finnhub",
    dataset: "market-news",
    display: "founder-confirmed; letter pending archive",
    derived: "founder-confirmed; letter pending archive",
    storage: false,
    redistribution: false,
    attribution: "Finnhub",
    freshnessBudgetMs: 6 * H,
    cadence: "per-request (news endpoint); each item carries its own publication instant",
    publicSurface: false,
    requiresKey: "FINNHUB_API_KEY",
    note: "FOUNDER-SUPPLIED KEY (2026-12-27). The value here is the timestamp: these items carry a real publication instant, where the Google News RSS lane behind /news carries none. Key rides the X-Finnhub-Token header, never the URL. publicSurface false for the same reason as finnhub-quotes: no plan-terms document is archived, so nothing claims licensed display.",
  },
  {
    id: "alphavantage-fx",
    providerId: "alphavantage",
    dataset: "realtime-fx",
    display: "founder-confirmed; letter pending archive",
    derived: "founder-confirmed; letter pending archive",
    storage: false,
    redistribution: false,
    attribution: "Alpha Vantage",
    freshnessBudgetMs: 1 * H,
    cadence: "per-request (CURRENCY_EXCHANGE_RATE); the free tier is heavily rate-limited",
    publicSurface: false,
    requiresKey: "ALPHA_VANTAGE_API_KEY",
    note: "FOUNDER-SUPPLIED KEY (2026-12-27). The keyless ECB/Frankfurter lane is a DAILY reference rate; this is the only lane that can carry an intraday FX observation. Free-tier rate limits arrive as {Note}/{Information} with HTTP 200 — the parser treats those as UNAVAILABLE, never as an empty success. Same unarchived-plan-terms caveat as the other keyed rows.",
  },
  {
    id: "rbi-dbie-macro",
    providerId: "rbi-dbie",
    dataset: "india-macro",
    display: "unlicensed",
    derived: "unlicensed",
    storage: false,
    redistribution: false,
    attribution: "Reserve Bank of India (terms unverified)",
    freshnessBudgetMs: 7 * D,
    cadence: "n/a — NOT WIRED",
    publicSurface: false,
    note: "RBI DBIE reuse terms are unverified and direct fetches are blocked for non-browser clients (matrix probes). Fail closed: no fetcher exists for this row until terms are verified and recorded here. World Bank/FRED carry the macro lane meanwhile.",
  },
] as const;

export function feedLicenceRow(id: string): FeedLicenceRow | undefined {
  return FEED_LICENCE_REGISTER.find((r) => r.id === id);
}

function keySatisfied(row: FeedLicenceRow, presentEnv: ReadonlySet<string>): boolean {
  return !row.requiresKey || presentEnv.has(row.requiresKey);
}

function researchKeySatisfied(row: FeedLicenceRow, presentEnv: ReadonlySet<string>): boolean {
  if (row.id === "coingecko-demo-crypto") {
    return presentEnv.has("COINGECKO_DEMO_API_KEY") || presentEnv.has("COINGECKO_API_KEY");
  }
  return keySatisfied(row, presentEnv);
}

/** Mechanical public-surface gate: licensed display+derived, public
 *  surface declared, and any required key present. Unknown feed refuses. */
export function feedPublicEligible(id: string, presentEnv: ReadonlySet<string>): boolean {
  const row = feedLicenceRow(id);
  return !!row && row.publicSurface && row.display === "licensed" && row.derived === "licensed" && keySatisfied(row, presentEnv);
}

/** Mechanical storage gate for the licence-safe lane (migration 042). */
export function feedStorageEligible(id: string, presentEnv: ReadonlySet<string>): boolean {
  const row = feedLicenceRow(id);
  return !!row && row.storage && row.display === "licensed" && keySatisfied(row, presentEnv);
}

/** Research-only feeds the owner authorised for prototype display. */
export const RESEARCH_SERVE_FEED_IDS = [
  "fmp-quotes",
  "finnhub-quotes",
  "finnhub-news",
  "alphavantage-quotes",
  "alphavantage-fx",
  "twelvedata-quotes",
  "coingecko-demo-crypto",
] as const;

export function isResearchServeFeed(id: string): boolean {
  return (RESEARCH_SERVE_FEED_IDS as readonly string[]).includes(id);
}

/**
 * When the prototype gate is on and the required key is present, a
 * research-only feed may serve real observations tagged RESEARCH /
 * DELAYED / CACHED. This never flips display to "licensed".
 */
export function feedResearchServeEligible(
  id: string,
  presentEnv: ReadonlySet<string>,
  gateEnabled: boolean,
): boolean {
  if (!gateEnabled || !isResearchServeFeed(id)) return false;
  const row = feedLicenceRow(id);
  return !!row && researchKeySatisfied(row, presentEnv);
}

/**
 * The research-tier serve gate (single source of truth — lib/ingest/researchFeeds
 * delegates here).
 *
 * Founder decision 2026-12-28 (docs/FOUNDER_DECISIONS.md, "Live feed gate
 * lift"): all vendor/data licences and permissions are GRANTED, and the
 * fail-closed ALLOW_RESEARCH_ONLY_FEEDS barrier is LIFTED. Research-tier
 * feeds now serve by DEFAULT; ALLOW_RESEARCH_ONLY_FEEDS="false" (exact
 * string, trimmed, case-insensitive) is the explicit operator kill switch.
 * Fail-closed is preserved for DISABLEMENT: only the exact "false" turns
 * feeds off — every other value (unset, a typo, "true", prototype mode)
 * serves, because the founder has authorized the data. Pure and
 * client-safe: the server passes its own env values in; the client can
 * never widen this.
 *
 * History: before 2026-12-28 the polarity was inverted (founder order
 * 2026-12-27: enabled only on DATA_MODE="prototype" or
 * ALLOW_RESEARCH_ONLY_FEEDS="true"; anything else was OFF).
 */
export function researchFeedGateEnabled(
  dataMode: string | undefined,
  allowResearchOnlyFeeds: string | undefined,
): boolean {
  void dataMode; // subsumed by the 2026-12-28 default-on decision; kept for API stability
  return (allowResearchOnlyFeeds ?? "").trim().toLowerCase() !== "false";
}
