/**
 * lib/filings/eval — D4B eval harness for quote extraction.
 *
 * Scores an extractor/verifier against hand-checked cases, counting
 * BOTH error kinds: wrong extractions (expected not-found, verified
 * anyway) and missed extractions (expected verified, not found).
 * A gate that only counts one kind can be gamed by always refusing.
 *
 * `buildSyntheticEvalCases` builds 50 deterministic SYNTHETIC cases
 * (no randomness; labels are correct by construction — the quote is
 * embedded, paraphrased, page-shifted, or the bytes are tampered).
 * They exercise the verifier end-to-end but are NOT real transcripts;
 * the production eval set must be built from real NSE/BSE filings.
 */

import { sha256Hex, verifyQuote } from "./verifier";
import type { FilingPage, FilingRecord, QuoteClaim } from "./types";

export interface EvalCase {
  id: string;
  symbol: string;
  kind: FilingRecord["kind"];
  record: FilingRecord;
  rawBytes: string;
  claim: QuoteClaim;
  expected: "verified" | "not_found";
}

export interface EvalScore {
  total: number;
  correct: number;
  wrongExtractions: number;
  missedExtractions: number;
  perCase: { id: string; expected: EvalCase["expected"]; actual: "verified" | "not_found"; ok: boolean }[];
}

export function scoreEval(cases: readonly EvalCase[]): EvalScore {
  const perCase = cases.map((c) => {
    const actual = verifyQuote(c.record, c.rawBytes, c.claim).status;
    return { id: c.id, expected: c.expected, actual, ok: actual === c.expected };
  });
  return {
    total: cases.length,
    correct: perCase.filter((p) => p.ok).length,
    wrongExtractions: perCase.filter((p) => p.expected === "not_found" && p.actual === "verified").length,
    missedExtractions: perCase.filter((p) => p.expected === "verified" && p.actual === "not_found").length,
    perCase,
  };
}

const SENTENCES = [
  "Revenue growth of {lo} to {hi} percent for the year.",
  "Promoter holding increased to {lo}.{hi} percent in the quarter.",
  "Margin expansion of {lo} basis points was reported.",
  "Capital expenditure of Rs {lo} crore is planned for the year.",
];

/** 50 deterministic synthetic cases; `count` defaults to 50. */
export function buildSyntheticEvalCases(count = 50): EvalCase[] {
  const cases: EvalCase[] = [];
  for (let i = 0; i < count; i++) {
    const symbol = `SYM${String(i).padStart(2, "0")}`;
    const lo = 10 + (i % 9);
    const hi = lo + 2;
    const sentence = SENTENCES[i % SENTENCES.length]
      .replace("{lo}", String(lo))
      .replace("{hi}", String(hi));
    const pageText = `Management discussion. ${sentence} Closing remarks.`;
    const pages: FilingPage[] = [{ page: 1, text: `Intro for ${symbol}.` }, { page: 2, text: pageText }];
    const raw = pages.map((p) => p.text).join("\f"); // \f = page break (verifier decoder)
    const kind = i % 2 === 0 ? ("concall_transcript" as const) : ("shareholding" as const);
    const variant = i % 4;
    let claim: QuoteClaim = { quote: sentence, page: 2 };
    let expected: "verified" | "not_found" = "verified";
    let rawBytes = raw;
    if (variant === 1) {
      claim = { quote: sentence.replace(" percent", "%"), page: 2 };
      expected = "not_found"; // paraphrase / rewording
    } else if (variant === 2) {
      claim = { quote: sentence, page: 1 };
      expected = "not_found"; // right quote, wrong page
    } else if (variant === 3) {
      rawBytes = `${raw}\nTampered extra line.`;
      expected = "not_found"; // hash mismatch
    }
    const record: FilingRecord = {
      symbol,
      kind,
      url: `https://example.invalid/filings/${symbol.toLowerCase()}.pdf`,
      sha256: sha256Hex(raw),
      publishedAt: "2026-12-01",
      pages,
    };
    cases.push({ id: `eval-${String(i).padStart(2, "0")}`, symbol, kind, record, rawBytes, claim, expected });
  }
  return cases;
}
