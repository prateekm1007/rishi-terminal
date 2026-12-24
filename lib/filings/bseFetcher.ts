/**
 * lib/filings/bseFetcher — D4B-BSE: the BSE filings fetcher (boundary
 * component of the D4 filings-evidence stack).
 *
 * OFF BY DEFAULT (C2, fail-closed): `BSE_FETCH_ENABLED` is a SOURCE
 * constant — the same shape as `PRICE_DATA_LICENSE` in lib/licensing.ts
 * and, before it, the RANKINGS_ENABLED lesson in lib/featureFlags.ts.
 * The founder flips it in the PR that records the filings-data
 * permission decision (FILINGS_DATA_PERMISSION — "Founder-confirmed;
 * letter pending archive", recorded in #468 and referenced from
 * lib/filings/types.ts). Until then every public entry returns the
 * explicit `disabled` state (503-class, the chatDisabled/FD-8
 * precedent in app/api/chat/route.ts) — never a silent fetch, never a
 * silent failure. No environment variable can flip it on (rule 7: the
 * server decides; an operator typo must not silently enable a fetcher
 * against an exchange whose terms are not yet answered in writing —
 * BSE is a scraped/terms-unverified source per lib/cache/storageRights.ts
 * and holds NO storage rights, so nothing this module returns may be
 * persisted either).
 *
 * The contract (one fetch, honest metadata, fail-closed everywhere):
 *   - fetchBseFiling({url, symbol, kind, publishedAt}) — fetches the
 *     filing document from a BSE announcement/corporate-filing URL with
 *     an HONEST User-Agent naming the product (no browser masquerade —
 *     the NSE movers headers are NOT copied here; this module identifies
 *     itself), a bounded timeout (AbortSignal.timeout, the pattern from
 *     scripts/ci/duplicatePRGate.mjs), and a URL allow-list (rule 9:
 *     validate at every trust boundary — only bseindia.com hosts).
 *   - publishedAt is the filing's OWN publication date, as the BSE
 *     announcement listing discloses it (the `pubDate` field of the
 *     announcement/corporate-filing listing payload — the document
 *     fetch itself discloses no date). The CALLER supplies it because
 *     the D4 ingestion layer will read it from the zod-validated BSE
 *     listing payload; this module only re-validates shape. A missing
 *     date means the record is NOT buildable (rule 18: never
 *     Date.now(), never "today") → the honest unavailable state with
 *     reason "missing_publication_date" (C1/C16).
 *   - buildFilingRecord composes url + raw bytes + publishedAt into the
 *     D4A FilingRecord (lib/filings/types). The sha256 comes from the
 *     ONE verifier (lib/filings/verifier sha256Hex — rule 14: no second
 *     hash implementation anywhere).
 *   - Page text: HTML documents are extracted deterministically (tags
 *     stripped, script/style dropped, whitespace collapsed via the
 *     verifier's normalizeWhitespace semantics). A PDF payload is NOT
 *     pretended: the dependency tree has no PDF text extractor
 *     (package.json: no pdf-parse/playwright dep), so a PDF returns the
 *     honest "pdf_text_extraction_unavailable" state (C1) — adding an
 *     extractor is a separate decision with its own licence review.
 *   - There is NO zod-parsed JSON payload in this module because the
 *     DOCUMENT fetch returns bytes, not JSON; the listing-payload schema
 *     belongs to the ingestion layer that reads pubDate. If a JSON
 *     payload is ever parsed here, it must be zod-validated (rule 9).
 *
 * NOT WIRED (C21): no route, scheduler or ingestion layer calls this
 * module yet. The first production caller WILL be the D4 ingestion
 * layer (scripts/ingest/ — founder decision pending, fenced for this
 * lane), which will: read the BSE announcement listing (zod-validated,
 * pubDate from the listing payload), call fetchBseFiling for each
 * filing document, and hand the FilingRecord + raw bytes to the D4A
 * verifier (verifyQuote) before any quote is displayed. Until that
 * layer exists, this module is the honest boundary: tested, off,
 * unused at runtime.
 */

import "server-only";

import type { FilingKind, FilingPage, FilingRecord } from "./types";
import { normalizeWhitespace, sha256Hex } from "./verifier";

/** The founder decision gate. OFF until the filings-permission letter is
 *  archived and the founder flips it in its own PR. Source constant —
 *  not env, not client-visible (rule 7). The public entry
 *  `fetchBseFiling` refuses while this is false; the one-constant flip
 *  turns the public entry on (the delegation is source-pinned in
 *  test/d4b.bseFetcher.test.ts, the rankingsFlag precedent). */
export const BSE_FETCH_ENABLED = false as const;

/** The honest gate read. Exists so tests can pin that no env spelling
 *  flips the fetcher on (mirroring rankingsEnabled's matrix test). */
export function bseFetchEnabled(): boolean {
  return BSE_FETCH_ENABLED;
}

/** Honest product identity — names the product and its deployment URL,
 *  and points to the repo for contact. NOT a browser User-Agent: the
 *  module must not masquerade as Chrome (the existing NSE/BSE price
 *  fetchers pre-date this rule; this filings fetcher does not copy
 *  them — a scraper that lies about what it is cannot honestly cite
 *  the document it fetched). */
export const BSE_FETCH_USER_AGENT =
  "RishiTerminal/1.0 (+https://rishi-terminal.vercel.app; contact via repo)" as const;

/** Bounded timeout — AbortSignal.timeout, the pattern from
 *  scripts/ci/duplicatePRGate.mjs (30 s there; a filing document over a
 *  fresh connection gets the same bound the repo's data fetchers use).
 *  Injectable via FetchBseFilingInput.timeoutMs so the timeout test
 *  pins the refusal in milliseconds instead of waiting out the real
 *  bound. */
const BSE_FETCH_TIMEOUT_MS = 10_000;

/** The D4A filing-kind vocabulary — the ONE registry (lib/filings/types).
 *  Anything else is refused (rule 9). */
const FILING_KINDS: ReadonlySet<string> = new Set(["concall_transcript", "shareholding"]);

/** URL allow-list: only BSE announcement/corporate-filing hosts. A
 *  fetcher that follows any URL it is handed is an SSRF-shaped hole
 *  (rule 9: validate at every trust boundary). */
const BSE_ALLOWED_HOSTS: ReadonlySet<string> = new Set([
  "www.bseindia.com",
  "bseindia.com",
]);

/** Injectable fetch for tests (the NseFetchLike pattern — the real
 *  transport is global fetch). */
export type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

export interface FetchBseFilingInput {
  /** The BSE announcement/corporate-filing document URL. */
  url: string;
  /** Registry symbol the filing belongs to. */
  symbol: string;
  /** The D4A FilingKind vocabulary only. */
  kind: FilingKind;
  /** The filing's OWN publication date (ISO calendar date, YYYY-MM-DD)
   *  as the BSE listing payload discloses it. NEVER the fetch time —
   *  null (source disclosed no date) means the record is not buildable. */
  publishedAt: string | null;
  /** Test seam (the repo's NseFetchLike pattern); default global fetch. */
  doFetch?: FetchLike;
  /** Timeout override in ms (test seam — pins the timeout refusal fast);
   *  defaults to the bounded BSE_FETCH_TIMEOUT_MS. */
  timeoutMs?: number;
}

export type BseFilingResult =
  | {
      status: "disabled";
      /** The 503-class refusal state (C2) — the chatDisabled precedent. */
      reason: "bse_fetch_disabled";
      httpStatus: 503;
    }
  | {
      status: "unavailable";
      reason:
        | "network_error"
        | "timeout"
        | `http_${number}`
        | "missing_publication_date"
        | "pdf_text_extraction_unavailable"
        | "url_not_allowed"
        | "invalid_filing_kind"
        | "empty_body";
    }
  | {
      status: "fetched";
      /** The composed D4A record (sha256 via the verifier, pub date from
       *  the source, deterministic HTML page text). */
      record: FilingRecord;
      /** The raw bytes as fetched — the verifier re-hashes THESE to prove
       *  the record against tampering. */
      rawBytes: Uint8Array;
    };

/** Fail-closed URL gate: https + BSE hosts only. */
export function isAllowedBseUrl(url: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  return parsed.protocol === "https:" && BSE_ALLOWED_HOSTS.has(parsed.hostname);
}

/** ISO calendar-date shape check (YYYY-MM-DD). Shape only — the date's
 *  truth is the listing payload's, passed through verbatim (never
 *  re-derived from the clock). */
function isIsoCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const ms = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === value;
}

/**
 * Deterministic HTML → page text. The document BODY is the quotable
 * text: `<head>` (title/meta — document metadata, not content),
 * script and style contents are dropped entirely; remaining tags are
 * stripped; whitespace is collapsed with the verifier's
 * normalizeWhitespace semantics so verifyQuote's matching and the
 * extracted page text agree on one normalization. HTML filings are
 * single-page documents (the page-break concept belongs to paginated
 * PDFs, which this module honestly refuses instead of pretending).
 */
export function extractHtmlPages(html: string): FilingPage[] {
  const withoutNonText = html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style\s*>/gi, " ")
    .replace(/<head\b[^>]*>[\s\S]*?<\/head\s*>/gi, " ")
    .replace(/<\/(p|div|br|li|tr|h[1-6])\s*>/gi, " ") // block ends → a space between sentences
    .replace(/<[^>]+>/g, " ");
  const text = normalizeWhitespace(withoutNonText
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'"));
  return text.length > 0 ? [{ page: 1, text }] : [];
}

/** The PDF magic bytes at the head of the payload. */
function looksLikePdf(bytes: Uint8Array): boolean {
  const head = new TextDecoder().decode(bytes.slice(0, 5));
  return head === "%PDF-";
}

/**
 * Compose a FilingRecord from fetched bytes. Pure — no fetch, no clock:
 * `publishedAt` must be the filing's OWN publication date (the caller
 * read it from the source payload); a missing/unshaped date throws
 * (fail-closed, rule 18 — the caller renders the unavailable state,
 * never a record stamped "today").
 */
export function buildFilingRecord(input: {
  url: string;
  rawBytes: Uint8Array;
  symbol: string;
  kind: FilingKind;
  publishedAt: string | null;
  pages: FilingPage[];
}): FilingRecord {
  if (!input.publishedAt || !isIsoCalendarDate(input.publishedAt)) {
    throw new Error(
      "filings: publication date missing or not an ISO calendar date — the record is not buildable (never Date.now())",
    );
  }
  return {
    symbol: input.symbol,
    kind: input.kind,
    url: input.url,
    sha256: sha256Hex(input.rawBytes), // the ONE hash (lib/filings/verifier — rule 14)
    publishedAt: input.publishedAt,
    pages: input.pages,
  };
}

/** Classify a transport failure into the honest unavailable reason. */
function transportReason(err: unknown): "network_error" | "timeout" {
  const name = err instanceof Error ? err.name : "";
  const message = err instanceof Error ? err.message : String(err);
  // AbortSignal.timeout raises TimeoutError (a DOMException subclass);
  // an explicitly-aborted signal surfaces as AbortError — both are the
  // bounded-timeout refusal, never a partial result.
  if (name === "TimeoutError" || name === "AbortError" || /timeout|abort/i.test(message)) {
    return "timeout";
  }
  return "network_error";
}

/**
 * The PUBLIC entry: the switch first, then the core. OFF by default →
 * `disabled` (503-class) without touching the network. The founder
 * flips `BSE_FETCH_ENABLED` in the PR that records the permission
 * decision; the tests exercise the enabled core directly through
 * `fetchBseFilingWhenEnabled` (a source constant cannot and must not
 * be flipped from env — rule 7 — and a test that bypassed the switch
 * by mutating module state would prove nothing about the shipped gate).
 */
export async function fetchBseFiling(input: FetchBseFilingInput): Promise<BseFilingResult> {
  // 0. The feature switch — before ANY validation or network work (the
  //    chatDisabled kill-switch ordering in app/api/chat/route.ts).
  if (!bseFetchEnabled()) {
    return { status: "disabled", reason: "bse_fetch_disabled", httpStatus: 503 };
  }
  return fetchBseFilingWhenEnabled(input);
}

/**
 * The enabled-path core — the contract the D4 ingestion layer will call
 * through `fetchBseFiling` once the founder flips the switch. Exported
 * so the ugly-path/happy-path tests below pin its behavior WITHOUT
 * weakening the shipped OFF state (the route/core split the repo uses
 * for chat: `chatDisabled()` gates app/api/chat/route.ts's POST; the
 * core functions stay individually tested).
 *
 * Allow-list the URL, require the source's own publication date, fetch
 * with the honest UA and a bounded timeout, and compose the D4A record
 * from the raw bytes. Every failure is an explicit unavailable state —
 * no numbers, no cache, no partial trust (C18).
 */
export async function fetchBseFilingWhenEnabled(
  input: FetchBseFilingInput,
): Promise<Exclude<BseFilingResult, { status: "disabled" }>> {
  // 1. Trust boundary: only BSE filing URLs, only the D4A kind vocabulary.
  if (!isAllowedBseUrl(input.url)) {
    return { status: "unavailable", reason: "url_not_allowed" };
  }
  if (!FILING_KINDS.has(input.kind)) {
    return { status: "unavailable", reason: "invalid_filing_kind" };
  }
  // 2. The publication date must be the source's own — a filing whose
  //    publication date is unknown is not verifiable provenance (C1).
  if (!input.publishedAt || !isIsoCalendarDate(input.publishedAt)) {
    return { status: "unavailable", reason: "missing_publication_date" };
  }
  // 3. The fetch — honest UA, bounded timeout, no caching of failures.
  const doFetch = input.doFetch ?? ((u, init) => fetch(u, init));
  let res: Response;
  try {
    res = await doFetch(input.url, {
      headers: {
        "User-Agent": BSE_FETCH_USER_AGENT,
        Accept: "text/html, application/xhtml+xml, application/pdf;q=0.9, */*;q=0.1",
      },
      signal: AbortSignal.timeout(input.timeoutMs ?? BSE_FETCH_TIMEOUT_MS),
      cache: "no-store", // a terms-unverified source: no CDN copy either
    });
  } catch (err) {
    return { status: "unavailable", reason: transportReason(err) };
  }
  if (!res.ok) {
    return { status: "unavailable", reason: `http_${res.status}` as const };
  }
  // 4. Raw bytes — the hash and the verifier both consume THESE bytes.
  let rawBytes: Uint8Array;
  try {
    rawBytes = new Uint8Array(await res.arrayBuffer());
  } catch {
    return { status: "unavailable", reason: "network_error" };
  }
  if (rawBytes.length === 0) {
    return { status: "unavailable", reason: "empty_body" };
  }
  // 5. Honest page-text extraction: HTML deterministic, PDF refused.
  if (looksLikePdf(rawBytes)) {
    // No PDF text extractor exists in the dependency tree (checked
    // package.json — no pdf-parse/playwright). Pretending to extract
    // would fabricate page text (C1); returning the bytes without pages
    // would let a record exist whose pages[] nobody can quote.
    return { status: "unavailable", reason: "pdf_text_extraction_unavailable" };
  }
  const pages = extractHtmlPages(new TextDecoder().decode(rawBytes));
  if (pages.length === 0) {
    return { status: "unavailable", reason: "empty_body" };
  }
  // 6. Compose the record — sha256 via the verifier, pub date from the
  //    source (validated above, so buildFilingRecord cannot throw here).
  return {
    status: "fetched",
    record: buildFilingRecord({
      url: input.url,
      rawBytes,
      symbol: input.symbol,
      kind: input.kind,
      publishedAt: input.publishedAt,
      pages,
    }),
    rawBytes,
  };
}

