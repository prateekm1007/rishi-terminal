/**
 * scripts/ingest/filings.ts — the filings worker (D4B). Its schedule is
 * .github/workflows/filings-ingest.yml (installed; off until the owner
 * sets FILINGS_INGEST_ENABLED).
 *
 *   npx tsx scripts/ingest/filings.ts --probe TCS     downloads and reports; stores nothing
 *   npx tsx scripts/ingest/filings.ts                 all companies; needs
 *                                                     SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
 *
 * Exits 1 when the exchange refused or could not be reached, and when the
 * run could not be logged. Other errors are listed and end as a warning.
 */

import { appendFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import universe from "@/data/filings-universe.json";
import { ingestCompanies, type FilingStore, type IngestResult } from "@/lib/filings/ingest";
import { logRun, supabaseFilingStore } from "@/lib/filings/store";
import { fetchExchange } from "@/lib/filings/transport";
import { FILINGS_DATA_PERMISSION as PERMISSION } from "@/lib/licensing";

const QUARTERS = 4;
const PAUSE_MS = 2_000;

function printingStore(): FilingStore {
  return {
    known: async () => new Map(),
    saveFiling: async (f) => console.log(`${f.symbol} ${f.quarterEnd} ${f.kind} ${f.contentState} pages=${f.pages.length} bytes=${f.byteLength} sha256=${f.sha256} published=${f.publishedAt} ${f.sourceUrl}${f.shareholding ? ` ${JSON.stringify(f.shareholding)}` : ""}`),
    savePledge: async (p) => console.log(`${p.symbol} pledge ${p.pledgedPctOfPromoter}% of promoter shares, as of ${p.asOf}`),
  };
}

/** Text from the exchange goes into a markdown table and log lines. */
const oneLine = (s: string) => s.replace(/[\r\n|<>`]+/g, " ").slice(0, 300);

function summary(r: IngestResult): string {
  const total = r.companies.length * QUARTERS;
  const sum = (k: "transcripts" | "shareholding") => r.companies.reduce((n, c) => n + c[k].found.length, 0);
  return [
    `## Filings ingestion: ${r.status}`,
    `Permission: ${PERMISSION.record} (${PERMISSION.asOf}).`,
    ...(r.stopReason ? [`Stopped: ${oneLine(r.stopReason)}. Not attempted: ${r.notAttempted.join(", ") || "none"}.`] : []),
    `New filings: ${r.stored}. Transcripts: ${sum("transcripts")} of ${total}. Shareholding: ${sum("shareholding")} of ${total}.`,
    "",
    "| Company | Transcripts missing | Shareholding missing | Errors |",
    "|---|---|---|---|",
    ...r.companies.map((c) => `| ${c.symbol} | ${c.transcripts.missing.join(", ") || "none"} | ${c.shareholding.missing.join(", ") || "none"} | ${c.errors.map(oneLine).join("; ") || "none"} |`),
    "",
  ].join("\n");
}

async function main(argv: string[]): Promise<number> {
  const probe = argv[0] === "--probe";
  if (argv.length > 0 && (!probe || argv.length !== 2)) throw new Error("usage: filings.ts [--probe SYMBOL[,SYMBOL]]");
  const wanted = probe ? argv[1].split(",").map((s) => s.trim().toUpperCase()) : null;
  const companies = universe.companies.filter((c) => !wanted || wanted.includes(c.symbol));
  if (wanted && companies.length !== wanted.length) throw new Error("--probe: a symbol is not in data/filings-universe.json");

  const { SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: key } = process.env;
  if (!probe && (!url || !key)) throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required");
  const db = probe ? null : createClient(url!, key!, { auth: { persistSession: false, autoRefreshToken: false } });

  const startedAt = new Date().toISOString();
  const result = await ingestCompanies(companies, {
    now: Date.now,
    pause: () => new Promise((r) => setTimeout(r, PAUSE_MS)),
    fetchBytes: (u) => fetchExchange(u),
    store: db ? supabaseFilingStore(db) : printingStore(),
  }, { quarters: QUARTERS });

  const report = summary(result);
  console.log(report);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, report);
  if (db) await logRun(db, result, startedAt);
  if (result.status === "partial") console.log("::warning::Some filings could not be read; see the run summary.");
  return result.status === "stopped" ? 1 : 0;
}

main(process.argv.slice(2)).then(
  (code) => { process.exitCode = code; },
  (err) => { console.error(err instanceof Error ? err.message : err); process.exitCode = 1; },
);
