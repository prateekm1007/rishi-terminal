/**
 * lib/filings/extract — page text from filing PDFs (D4B).
 * Used by the filings worker. The app reads stored pages, not PDFs.
 */

import { extractText } from "unpdf";

/** Stored with each filing so its pages can be re-extracted and compared. */
export const EXTRACTOR = "unpdf@3.1.0";

export interface PageText {
  /** 1-based PDF page, counting any cover letter. */
  page: number;
  text: string;
}

export type ContentState = "text" | "letter_only" | "scanned";

/** Postgres JSON refuses NUL and unpaired surrogates. */
export function cleanText(text: string): string {
  return text.replaceAll("\u0000", "").replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, "\ufffd");
}

export async function extractPdfPages(bytes: Uint8Array): Promise<PageText[]> {
  // PDF.js takes ownership of its buffer; give it a copy.
  const { text } = await extractText(Uint8Array.from(bytes));
  return text.map((t, i) => ({ page: i + 1, text: cleanText(t) }));
}

/** A results call runs to tens of thousands of characters; a cover letter to about one thousand. */
const MIN_TRANSCRIPT_CHARS = 5_000;
const MIN_SCANNED_PAGES = 3;

/** Some companies file only a letter that links to the transcript, and some file page images. */
export function classifyPages(pages: readonly PageText[]): ContentState {
  const chars = pages.reduce((n, p) => n + p.text.trim().length, 0);
  if (chars >= MIN_TRANSCRIPT_CHARS) return "text";
  return pages.length >= MIN_SCANNED_PAGES ? "scanned" : "letter_only";
}
