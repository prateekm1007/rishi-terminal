/**
 * lib/filings/ingest — one ingestion run over a list of companies (D4B).
 *
 * Network, clock and storage are passed in. Each document is downloaded
 * once: its address is the key, and the SHA-256 is of the bytes received.
 */

import { createHash } from "node:crypto";
import { classifyPages, extractPdfPages, EXTRACTOR, type ContentState, type PageText } from "./extract";
import {
  announcementsUrl, lastEndedQuarters, parseAnnouncements, parsePledge, parseShareholding,
  percentStatedInXbrl, pledgeUrl, shareholdingUrl,
  type FilingRef, type PromoterPledge, type ShareholdingRef,
} from "./nse";
import { SourceRefusedError, SourceUnreachableError } from "./transport";

export type StoredContentState = ContentState | "xbrl";

export interface StoredFiling extends FilingRef {
  isin: string;
  sha256: string;
  byteLength: number;
  contentState: StoredContentState;
  pages: PageText[];
  extractor: string | null;
  shareholding: {
    promoterPct: number | null;
    publicPct: number | null;
    employeeTrustPct: number | null;
    /** The percentages come from NSE's list; true when the hashed document states them too. */
    statedInDocument: boolean;
  } | null;
}

export interface StoredPledge extends PromoterPledge {
  symbol: string;
  isin: string;
  /** The day it was read. NSE serves only the current figure. */
  observedOn: string;
  sourceUrl: string;
  sha256: string;
}

export interface FilingStore {
  /** Which of these addresses are stored, and what each one held. */
  known(urls: readonly string[]): Promise<ReadonlyMap<string, StoredContentState>>;
  saveFiling(filing: StoredFiling): Promise<void>;
  savePledge(pledge: StoredPledge): Promise<void>;
}

export interface IngestDeps {
  now: () => number;
  /** Waits between two requests to the exchange. */
  pause: () => Promise<void>;
  fetchBytes: (url: string) => Promise<Uint8Array>;
  store: FilingStore;
}

export interface Company { symbol: string; isin: string }
export interface Coverage { found: string[]; missing: string[] }
export interface CompanyResult {
  symbol: string;
  transcripts: Coverage;
  shareholding: Coverage;
  pledgeRead: boolean;
  errors: string[];
}
export interface IngestResult {
  /** "stopped": the exchange refused, or could not be reached; see stopReason. */
  status: "ok" | "partial" | "stopped";
  stopReason: string | null;
  /** Filings stored by this run. */
  stored: number;
  companies: CompanyResult[];
  notAttempted: string[];
}

const MAX_UNREACHABLE_IN_A_ROW = 3;
const sha256 = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

function readJson(bytes: Uint8Array): unknown {
  const text = new TextDecoder().decode(bytes);
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`expected JSON, got: ${text.slice(0, 80)}`);
  }
}

async function readDocument(ref: FilingRef | ShareholdingRef, isin: string, bytes: Uint8Array): Promise<StoredFiling> {
  const { kind, symbol, quarterEnd, publishedAt, sourceUrl, exchangeRef } = ref;
  const base = { kind, symbol, quarterEnd, publishedAt, sourceUrl, exchangeRef, isin, sha256: sha256(bytes), byteLength: bytes.byteLength };
  if ("promoterPct" in ref) {
    const xml = new TextDecoder().decode(bytes);
    if (!/^\uFEFF?\s*</.test(xml) || /<html/i.test(xml.slice(0, 1000))) throw new Error(`${sourceUrl} is not XBRL`);
    const { promoterPct, publicPct, employeeTrustPct } = ref;
    const stated = [promoterPct, publicPct].every((p) => p !== null && percentStatedInXbrl(xml, p));
    return { ...base, contentState: "xbrl", pages: [], extractor: null, shareholding: { promoterPct, publicPct, employeeTrustPct, statedInDocument: stated } };
  }
  if (!new TextDecoder("latin1").decode(bytes.subarray(0, 1024)).includes("%PDF-")) throw new Error(`${sourceUrl} is not a PDF`);
  const pages = await extractPdfPages(bytes);
  return { ...base, contentState: classifyPages(pages), pages, extractor: EXTRACTOR, shareholding: null };
}

export async function ingestCompanies(
  companies: readonly Company[],
  deps: IngestDeps,
  options: { quarters: number },
): Promise<IngestResult> {
  const quarters = lastEndedQuarters(deps.now(), options.quarters);
  const today = new Date(deps.now()).toISOString().slice(0, 10);
  const results: CompanyResult[] = [];
  let stored = 0;
  let unreachable = 0;
  let gotAnswer = false;
  let stopReason: string | null = null;

  const get = async (url: string) => {
    try {
      const bytes = await deps.fetchBytes(url);
      gotAnswer = true;
      return bytes;
    } catch (err) {
      if (!(err instanceof SourceUnreachableError)) gotAnswer = true;
      throw err;
    } finally {
      await deps.pause();
    }
  };

  for (const { symbol, isin } of companies) {
    const errors: string[] = [];
    const found = { concall_transcript: new Set<string>(), shareholding: new Set<string>() };
    let pledgeRead = false;
    gotAnswer = false;

    /** Runs one step. A refusal ends the run; anything else is that step's error. */
    const step = async (what: string, run: () => Promise<void>) => {
      if (stopReason) return;
      try {
        await run();
      } catch (err) {
        errors.push(`${what}: ${message(err)}`);
        if (err instanceof SourceRefusedError) stopReason = err.message;
      }
    };

    const refs: (FilingRef | ShareholdingRef)[] = [];
    await step("announcements", async () => {
      const payload = readJson(await get(announcementsUrl(symbol, quarters[quarters.length - 1], today)));
      refs.push(...parseAnnouncements(payload, symbol).filter((r) => quarters.includes(r.quarterEnd)));
    });
    await step("shareholding", async () => {
      refs.push(...parseShareholding(readJson(await get(shareholdingUrl(symbol))), symbol, quarters));
    });
    await step("pledge", async () => {
      const sourceUrl = pledgeUrl(symbol);
      const bytes = await get(sourceUrl);
      const pledge = parsePledge(readJson(bytes));
      if (pledge) await deps.store.savePledge({ ...pledge, symbol, isin, observedOn: today, sourceUrl, sha256: sha256(bytes) });
      pledgeRead = pledge !== null;
    });

    let known: ReadonlyMap<string, StoredContentState> = new Map();
    await step("store", async () => { if (refs.length > 0) known = await deps.store.known(refs.map((r) => r.sourceUrl)); });
    const storeFailed = errors.some((e) => e.startsWith("store:"));
    for (const ref of storeFailed ? [] : refs) {
      await step(ref.sourceUrl.split("/").pop() ?? ref.kind, async () => {
        let state = known.get(ref.sourceUrl);
        if (!state) {
          const filing = await readDocument(ref, isin, await get(ref.sourceUrl));
          await deps.store.saveFiling(filing);
          stored += 1;
          state = filing.contentState;
        }
        if (state === "text" || state === "xbrl") found[ref.kind].add(ref.quarterEnd);
      });
    }

    const coverage = (kind: FilingRef["kind"]): Coverage => ({
      found: quarters.filter((q) => found[kind].has(q)),
      missing: quarters.filter((q) => !found[kind].has(q)),
    });
    results.push({ symbol, transcripts: coverage("concall_transcript"), shareholding: coverage("shareholding"), pledgeRead, errors });

    unreachable = gotAnswer ? 0 : unreachable + 1;
    if (unreachable >= Math.min(MAX_UNREACHABLE_IN_A_ROW, companies.length)) stopReason ??= `no answer for ${unreachable} ${unreachable === 1 ? "company" : "companies in a row"}; last: ${errors[0]}`;
    if (stopReason) break;
  }

  return {
    status: stopReason ? "stopped" : results.some((r) => r.errors.length > 0) ? "partial" : "ok",
    stopReason,
    stored,
    companies: results,
    notAttempted: companies.slice(results.length).map((c) => c.symbol),
  };
}
