/** lib/filings/store — Supabase storage for the filings worker (migration 040). */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { FilingStore, IngestResult, StoredContentState } from "./ingest";

function check(what: string, error: { message: string } | null): void {
  if (error) throw new Error(`${what}: ${error.message}`);
}

export function supabaseFilingStore(db: SupabaseClient): FilingStore {
  return {
    async known(urls) {
      const { data, error } = await db.from("filings").select("source_url,content_state").in("source_url", [...urls]);
      check("read filings", error);
      return new Map((data ?? []).map((r) => [r.source_url as string, r.content_state as StoredContentState]));
    },
    async saveFiling(f) {
      const { error } = await db.from("filings").upsert({
        kind: f.kind, symbol: f.symbol, isin: f.isin, exchange_ref: f.exchangeRef, source_url: f.sourceUrl,
        sha256: f.sha256, byte_length: f.byteLength, published_at: f.publishedAt, quarter_end: f.quarterEnd,
        content_state: f.contentState, pages: f.pages, extractor: f.extractor, shareholding: f.shareholding,
      }, { onConflict: "source_url", ignoreDuplicates: true });
      check("save filing", error);
    },
    async savePledge(p) {
      const { error } = await db.from("promoter_pledge_readings").upsert({
        symbol: p.symbol, isin: p.isin, observed_on: p.observedOn, as_of: p.asOf,
        pledged_pct_of_promoter: p.pledgedPctOfPromoter, pledged_shares: p.pledgedShares, promoter_shares: p.promoterShares,
        source_url: p.sourceUrl, sha256: p.sha256,
      }, { onConflict: "symbol,observed_on", ignoreDuplicates: true });
      check("save pledge", error);
    },
  };
}

export async function logRun(db: SupabaseClient, r: IngestResult, startedAt: string): Promise<void> {
  const errors = r.companies.flatMap((c) => c.errors.map((e) => `${c.symbol} ${e}`));
  const { error } = await db.from("ingestion_log").insert({
    job_name: "filings-ingest",
    status: { ok: "success", partial: "partial", stopped: "error" }[r.status],
    records_in: r.companies.length,
    records_out: r.stored,
    error_msg: [r.stopReason, ...errors].filter(Boolean).join(" | ").slice(0, 2000) || null,
    source: "NSE",
    started_at: startedAt,
    finished_at: new Date().toISOString(),
  });
  check("log run", error);
}
