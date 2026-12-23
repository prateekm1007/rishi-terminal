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
  // Empty: NSE Indices data is recorded separately below
  // (NSE_INDICES_PERMISSION) — it was never part of the NSE/BSE
  // filings permission.
  notCovered: [],
  letterRef: null,
};

/**
 * NSE Indices data — Nifty 500 TRI (Founder statement, 23 Dec 2026).
 *
 * The founder states that NSE Indices consent has been given. Nobody
 * working in this repository has read the letter, so its terms
 * (storage, display, attribution, term) are unknown and are not
 * summarised here. When the letter is archived, set `letterRef` and
 * record its actual scope in the same PR.
 *
 * NOT WIRED (C21): nothing reads this record yet, and no TRI data
 * source exists in the codebase — the TRI slot still renders `null` /
 * "—" until a feed is wired through this record.
 */
export interface IndexDataPermission {
  record: "Founder-confirmed; letter pending archive";
  asOf: string;
  authority: string;
  covers: readonly string[];
  /** The letter's reference number, or null until it is archived. */
  letterRef: string | null;
}

export const NSE_INDICES_PERMISSION: IndexDataPermission = {
  record: "Founder-confirmed; letter pending archive",
  asOf: "2026-12-23",
  authority: "Founder's statement, 23 December 2026",
  // Distinct from the NSE/BSE filings letter: these are index-data
  // permissions (constituent lists and the total-return index).
  covers: ["Nifty 50 constituents", "Nifty 500 TRI"],
  letterRef: null,
};

export interface NseIndicesPermission extends FounderConfirmedPermission {
  covers: readonly string[];
  /** Scope boundary of THIS letter only — not a claim about other letters. */
  notCovered: readonly string[];
}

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
