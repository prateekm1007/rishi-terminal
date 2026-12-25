/**
 * lib/filings/nse — reads NSE's filing lists (D4B). Pure: no network.
 *
 * Shapes were read from NSE's responses on 2026-12-23. A payload that does
 * not match throws: an error body must never look like "no filings".
 */

import { z } from "zod";
import { parseNseTimestamp } from "@/lib/movers/nse";
import { isExchangeUrl } from "./transport";

const API = "https://www.nseindia.com/api";

export interface FilingRef {
  kind: "concall_transcript" | "shareholding";
  symbol: string;
  /** For a transcript this is inferred: the last quarter ended before publication. */
  quarterEnd: string;
  publishedAt: string;
  sourceUrl: string;
  exchangeRef: string;
}

export interface ShareholdingRef extends FilingRef {
  kind: "shareholding";
  promoterPct: number | null;
  publicPct: number | null;
  employeeTrustPct: number | null;
}

export interface PromoterPledge {
  asOf: string;
  /** Null when the company has no promoter shares. */
  pledgedPctOfPromoter: number | null;
  pledgedShares: number;
  promoterShares: number;
}

// ── Dates ─────────────────────────────────────────────────────────────

const IST_OFFSET_MS = 5.5 * 3_600_000;
const istDate = (ms: number) => new Date(ms + IST_OFFSET_MS).toISOString().slice(0, 10);

/** The last quarter end strictly before this instant's date in India. */
export function quarterEndBefore(instant: string | number): string {
  const [year, month] = istDate(new Date(instant).getTime()).split("-").map(Number);
  const lastDay = new Date(Date.UTC(year, Math.floor((month - 1) / 3) * 3, 0));
  // A quarter's own last day belongs to the quarter still running.
  return lastDay.toISOString().slice(0, 10);
}

export function lastEndedQuarters(now: number, count: number): string[] {
  const out = [quarterEndBefore(now)];
  while (out.length < count) out.push(quarterEndBefore(`${out[out.length - 1]}T00:00:00+05:30`));
  return out.slice(0, count);
}

/** "30-SEP-2026" → "2026-09-30". */
function nseDate(raw: string): string | null {
  const iso = parseNseTimestamp(`${raw.trim()} 00:00:00`);
  return iso ? istDate(Date.parse(iso)) : null;
}

// ── Addresses ─────────────────────────────────────────────────────────

const ddmmyyyy = (iso: string) => iso.split("-").reverse().join("-");

/** No category filter: Infosys files its transcripts under "Updates". */
export function announcementsUrl(symbol: string, from: string, to: string): string {
  return `${API}/corporate-announcements?index=equities&symbol=${encodeURIComponent(symbol)}&from_date=${ddmmyyyy(from)}&to_date=${ddmmyyyy(to)}`;
}
export const shareholdingUrl = (symbol: string) =>
  `${API}/corporate-share-holdings-master?index=equities&symbol=${encodeURIComponent(symbol)}`;
export const pledgeUrl = (symbol: string) =>
  `${API}/corporate-pledgedata?index=equities&symbol=${encodeURIComponent(symbol)}`;

// ── Announcements ─────────────────────────────────────────────────────

const announcementSchema = z.object({
  symbol: z.string(),
  an_dt: z.string(),
  seq_id: z.union([z.string(), z.number()]).transform(String),
  attchmntFile: z.string().nullish(),
  attchmntText: z.string().nullish(),
});

function parseRows<T extends { symbol: string }>(schema: z.ZodType<T>, payload: unknown, symbol: string, what: string): T[] {
  const parsed = z.array(schema).safeParse(payload);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new Error(`unexpected ${what} payload at ${issue?.path.join(".") || "root"}: ${issue?.message}`);
  }
  const other = parsed.data.find((r) => r.symbol !== symbol);
  if (other) throw new Error(`asked for ${symbol} ${what}, got a row for ${other.symbol}`);
  return parsed.data;
}

const SHAREHOLDER_MEETING = /annual general|extra-?\s?ordinary general|postal ballot|(?:^|[^A-Za-z])[AE]GM/i;

/** Recordings, schedules and presentations share the category, so the wording decides. */
export function isTranscriptAnnouncement(row: { attchmntFile?: string | null; attchmntText?: string | null }): boolean {
  const words = `${row.attchmntText ?? ""} ${row.attchmntFile?.split("/").pop() ?? ""}`;
  return /transcript/i.test(words) && !SHAREHOLDER_MEETING.test(words);
}

export function parseAnnouncements(payload: unknown, symbol: string): FilingRef[] {
  return parseRows(announcementSchema, payload, symbol, "announcements").flatMap((row) => {
    if (!isTranscriptAnnouncement(row) || !row.attchmntFile || !isExchangeUrl(row.attchmntFile)) return [];
    const publishedAt = parseNseTimestamp(row.an_dt);
    if (!publishedAt) throw new Error(`announcement ${row.seq_id} has an unreadable time: ${row.an_dt}`);
    return [{ kind: "concall_transcript" as const, symbol, quarterEnd: quarterEndBefore(publishedAt), publishedAt, sourceUrl: row.attchmntFile, exchangeRef: row.seq_id }];
  });
}

// ── Shareholding ──────────────────────────────────────────────────────

const shareholdingSchema = z.object({
  symbol: z.string(),
  date: z.string(),
  broadcastDate: z.string(),
  pr_and_prgrp: z.string().nullish(),
  public_val: z.string().nullish(),
  employeeTrusts: z.string().nullish(),
  recordId: z.union([z.string(), z.number()]).transform(String),
  xbrl: z.string().nullish(),
});

function percent(raw: string | null | undefined): number | null {
  const text = raw?.trim();
  if (!text || !/^\d+(\.\d+)?$/.test(text)) return null; // not disclosed is not 0
  const n = Number(text);
  return n <= 100 ? n : null;
}

/** One filing per requested quarter: the latest broadcast one that has a document. */
export function parseShareholding(payload: unknown, symbol: string, quarters: readonly string[]): ShareholdingRef[] {
  const latest = new Map<string, ShareholdingRef>();
  for (const row of parseRows(shareholdingSchema, payload, symbol, "shareholding")) {
    const quarterEnd = nseDate(row.date);
    const publishedAt = parseNseTimestamp(row.broadcastDate);
    // Listing changes and buybacks trigger filings dated off quarter-end.
    if (!quarterEnd || !quarters.includes(quarterEnd)) continue;
    if (!publishedAt || !row.xbrl || !isExchangeUrl(row.xbrl)) continue;
    const seen = latest.get(quarterEnd);
    if (seen && seen.publishedAt >= publishedAt) continue;
    latest.set(quarterEnd, {
      kind: "shareholding", symbol, quarterEnd, publishedAt, sourceUrl: row.xbrl, exchangeRef: row.recordId,
      promoterPct: percent(row.pr_and_prgrp), publicPct: percent(row.public_val), employeeTrustPct: percent(row.employeeTrusts),
    });
  }
  return quarters.flatMap((q) => latest.get(q) ?? []);
}

/** The XBRL writes 66.03% as 0.6603. Compares whole values, not substrings. */
export function percentStatedInXbrl(xml: string, pct: number): boolean {
  for (const [, value] of xml.matchAll(/>\s*(\d+(?:\.\d+)?)\s*</g)) {
    if (Math.abs(Number(value) - pct / 100) < 1e-9) return true;
  }
  return false;
}

// ── Promoter pledge ───────────────────────────────────────────────────

const pledgeSchema = z.object({
  data: z.array(z.object({
    shp: z.string(),
    percPromoterShares: z.string(),
    totPromoterHolding: z.string(),
    totPromoterShares: z.string(),
  })),
});

/**
 * NSE's `broadcastDt` here is the time of the request, so it is not used.
 * `numSharesPledged` counts every depository pledge; the promoters' own is
 * `totPromoterShares`.
 */
export function parsePledge(payload: unknown): PromoterPledge | null {
  const parsed = pledgeSchema.safeParse(payload);
  if (!parsed.success) throw new Error(`unexpected pledge payload: ${parsed.error.issues[0]?.message}`);
  const rows = parsed.data.data.map((r) => ({ ...r, asOf: nseDate(r.shp) }));
  if (rows.length === 0) return null;
  const row = rows.reduce((a, b) => ((b.asOf ?? "") > (a.asOf ?? "") ? b : a));
  const [pledgedShares, promoterShares] = [row.totPromoterShares, row.totPromoterHolding].map((s) => Number(s.trim() || NaN));
  if (!row.asOf || !Number.isSafeInteger(pledgedShares) || !Number.isSafeInteger(promoterShares)) {
    throw new Error("unexpected pledge payload: unreadable date or share count");
  }
  if (promoterShares === 0) return { asOf: row.asOf, pledgedPctOfPromoter: null, pledgedShares, promoterShares };
  const stated = percent(row.percPromoterShares);
  const computed = (100 * pledgedShares) / promoterShares;
  if (stated === null || Math.abs(stated - computed) > 0.0101) {
    throw new Error(`the stated pledge ${row.percPromoterShares.trim()}% does not match its share counts (${computed.toFixed(2)}%)`);
  }
  return { asOf: row.asOf, pledgedPctOfPromoter: stated, pledgedShares, promoterShares };
}
