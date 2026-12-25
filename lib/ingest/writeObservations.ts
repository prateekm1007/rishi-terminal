/**
 * lib/ingest/writeObservations — the Actions -> Supabase write path for
 * the licence-safe lane (c3aa9bc6, PRR-2.4).
 *
 * Invariants (each pinned by test/licenceSafeIngest.test.ts):
 *   - MECHANICAL LICENCE GATE: the register in lib/licensing.ts decides
 *     storage eligibility BEFORE any fetcher runs; an unlicensed feed
 *     injected with rows writes nothing.
 *   - QUARANTINE ON FAILURE: one source throwing / returning
 *     UNAVAILABLE never aborts the others and never writes partial or
 *     fabricated rows for the failed feed; prior good rows are untouched.
 *   - IDEMPOTENT + TIMESTAMP-PRESERVING: inserts use
 *     ON CONFLICT (feed_id, symbol, period) DO NOTHING
 *     (ignoreDuplicates: true) — a retry stores 0 new rows and the first
 *     write's observed_at/fetched_at survive verbatim.
 *   - Every feed attempt is logged (success/partial/failed/
 *     not_configured) so freshness is measured from the runs table.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { feedLicenceRow, feedStorageEligible } from "@/lib/licensing";
import type { LicenceSafeObservation, SourceResult } from "./licenceSafeSources";

export interface IngestRunLog {
  feedId: string;
  status: "success" | "partial" | "failed" | "not_configured";
  rowsStored: number;
  rowsSkipped: number;
  reason: string | null;
  startedAt: string;
  finishedAt: string;
}

export interface ObservationStore {
  insertObservations(rows: LicenceSafeObservation[], fetchedAt: string): Promise<{ stored: number; skipped: number }>;
  logRun(run: IngestRunLog): Promise<void>;
}

export interface FeedRunner {
  feedId: string;
  run: () => Promise<SourceResult>;
}

export interface FeedSummary {
  feedId: string;
  status: IngestRunLog["status"];
  stored: number;
  skipped: number;
  reason: string | null;
  logFailed?: boolean;
}

export interface IngestSummary {
  feeds: FeedSummary[];
  totals: { stored: number; skipped: number; failedFeeds: number };
}

function saneRow(row: LicenceSafeObservation, feedId: string): LicenceSafeObservation | null {
  if (!row || typeof row.symbol !== "string" || row.symbol.trim() === "" || row.symbol.length > 128) return null;
  if (typeof row.period !== "string" || row.period.trim() === "" || row.period.length > 64) return null;
  if (row.value !== null && !Number.isFinite(row.value)) return null;
  return { ...row, feedId };
}

export async function runLicenceSafeIngest(opts: {
  feeds: readonly FeedRunner[];
  store: ObservationStore;
  presentEnv: ReadonlySet<string>;
  now?: () => Date;
}): Promise<IngestSummary> {
  const now = opts.now ?? (() => new Date());
  const summaries: FeedSummary[] = [];

  for (const feed of opts.feeds) {
    const startedAt = now().toISOString();
    let summary: FeedSummary;
    let log: IngestRunLog;

    const row = feedLicenceRow(feed.feedId);
    if (!row) {
      log = { feedId: feed.feedId, status: "failed", rowsStored: 0, rowsSkipped: 0, reason: "licence gate: unknown feed", startedAt, finishedAt: now().toISOString() };
      summary = { feedId: feed.feedId, status: "failed", stored: 0, skipped: 0, reason: log.reason };
    } else if (!row.storage || row.display !== "licensed") {
      log = { feedId: feed.feedId, status: "failed", rowsStored: 0, rowsSkipped: 0, reason: `licence gate: storage not entitled for ${feed.feedId}`, startedAt, finishedAt: now().toISOString() };
      summary = { feedId: feed.feedId, status: "failed", stored: 0, skipped: 0, reason: log.reason };
    } else if (!feedStorageEligible(feed.feedId, opts.presentEnv)) {
      // Licence-clean but keyless (CMC): honest not_configured, runner never invoked.
      const reason = `missing required key ${row.requiresKey ?? ""} (founder action)`.trim();
      log = { feedId: feed.feedId, status: "not_configured", rowsStored: 0, rowsSkipped: 0, reason, startedAt, finishedAt: now().toISOString() };
      summary = { feedId: feed.feedId, status: "not_configured", stored: 0, skipped: 0, reason };
    } else {
      try {
        const result = await feed.run();
        if (result.status === "NOT_CONFIGURED") {
          log = { feedId: feed.feedId, status: "not_configured", rowsStored: 0, rowsSkipped: 0, reason: result.reason, startedAt, finishedAt: now().toISOString() };
          summary = { feedId: feed.feedId, status: "not_configured", stored: 0, skipped: 0, reason: result.reason };
        } else if (result.status === "UNAVAILABLE") {
          log = { feedId: feed.feedId, status: "failed", rowsStored: 0, rowsSkipped: 0, reason: result.reason, startedAt, finishedAt: now().toISOString() };
          summary = { feedId: feed.feedId, status: "failed", stored: 0, skipped: 0, reason: result.reason };
        } else {
          const clean: LicenceSafeObservation[] = [];
          let invalid = 0;
          for (const r of result.rows) {
            const s = saneRow(r, feed.feedId);
            if (s) clean.push(s);
            else invalid++;
          }
          const { stored, skipped } = await opts.store.insertObservations(clean, result.fetchedAt);
          const skippedTotal = skipped + invalid;
          const partial = result.warnings.length > 0 || invalid > 0;
          const reason = [
            ...result.warnings,
            ...(invalid > 0 ? [`${invalid} malformed row(s) quarantined`] : []),
            ...(result.reconciliation?.verdict === "DIVERGENT" ? [`ECB reconciliation DIVERGENT (${result.reconciliation.maxDivergencePct?.toFixed(3)}%)`] : []),
          ].join("; ") || null;
          log = {
            feedId: feed.feedId,
            status: partial ? "partial" : "success",
            rowsStored: stored,
            rowsSkipped: skippedTotal,
            reason,
            startedAt,
            finishedAt: now().toISOString(),
          };
          summary = { feedId: feed.feedId, status: log.status, stored, skipped: skippedTotal, reason };
        }
      } catch (e) {
        const reason = e instanceof Error ? e.message : "runner failed";
        log = { feedId: feed.feedId, status: "failed", rowsStored: 0, rowsSkipped: 0, reason, startedAt, finishedAt: now().toISOString() };
        summary = { feedId: feed.feedId, status: "failed", stored: 0, skipped: 0, reason };
      }
    }

    try {
      await opts.store.logRun(log);
    } catch {
      summary = { ...summary, logFailed: true };
    }
    summaries.push(summary);
  }

  return {
    feeds: summaries,
    totals: {
      stored: summaries.reduce((n, f) => n + f.stored, 0),
      skipped: summaries.reduce((n, f) => n + f.skipped, 0),
      failedFeeds: summaries.filter((f) => f.status === "failed").length,
    },
  };
}

/**
 * Supabase-backed store (migration 042). Insert uses
 * ON CONFLICT DO NOTHING via ignoreDuplicates: true; the RETURNING
 * clause reports only rows actually inserted, so stored vs skipped
 * (already-present) counts are exact under retries.
 */
export function supabaseLicenceSafeStore(db: SupabaseClient): ObservationStore {
  return {
    async insertObservations(rows, fetchedAt) {
      if (rows.length === 0) return { stored: 0, skipped: 0 };
      const payload = rows.map((r) => ({
        feed_id: r.feedId,
        symbol: r.symbol,
        period: r.period,
        value: r.value,
        unit: r.unit,
        currency: r.currency,
        observed_at: r.observedAt,
        fetched_at: fetchedAt,
        source: r.source,
        attribution: r.attribution,
        attributes: r.attributes ?? {},
      }));
      let stored = 0;
      for (let i = 0; i < payload.length; i += 500) {
        const chunk = payload.slice(i, i + 500);
        const { data, error } = await db
          .from("licence_safe_observations")
          .upsert(chunk, { onConflict: "feed_id,symbol,period", ignoreDuplicates: true })
          .select("feed_id,symbol,period");
        if (error) throw new Error(`licence_safe_observations upsert: ${error.message}`);
        stored += data?.length ?? 0;
      }
      return { stored, skipped: payload.length - stored };
    },
    async logRun(run) {
      const { error } = await db.from("licence_safe_ingest_runs").insert({
        feed_id: run.feedId,
        status: run.status,
        rows_stored: run.rowsStored,
        rows_skipped: run.rowsSkipped,
        reason: run.reason,
        started_at: run.startedAt,
        finished_at: run.finishedAt,
      });
      if (error) throw new Error(`licence_safe_ingest_runs insert: ${error.message}`);
    },
  };
}
