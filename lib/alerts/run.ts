// lib/alerts/run.ts (D3): one evaluator run, always logged.
//
// The log row is written BEFORE anything is evaluated. If it cannot be
// written, nothing is evaluated: a run nobody can see did not happen. A row
// still 'running' long after it started is a run that was killed.

import type { EvaluationSummary } from './evaluate';

export const RUN_SOURCES = ['vercel_cron', 'pg_cron', 'manual'] as const;
export type RunSource = (typeof RUN_SOURCES)[number];
export type FinishedStatus = 'ok' | 'partial' | 'failed';

export interface RunLog {
  start(source: RunSource, startedAt: string): Promise<string>;
  finish(
    id: string,
    result: { status: FinishedStatus; finishedAt: string; summary: EvaluationSummary | null; errorCode: string | null },
  ): Promise<void>;
}

export interface RunDeps {
  log: RunLog;
  source: RunSource;
  evaluate: () => Promise<EvaluationSummary>;
  now?: () => Date;
}

/** Partial = the run completed, but some alerts could not be checked. */
export function statusOf(summary: EvaluationSummary): 'ok' | 'partial' {
  return summary.errors > 0 || summary.noObservation > 0 ? 'partial' : 'ok';
}

export async function runAlertEvaluation(
  deps: RunDeps,
): Promise<{ runId: string; status: 'ok' | 'partial'; summary: EvaluationSummary }> {
  const now = deps.now ?? (() => new Date());
  const runId = await deps.log.start(deps.source, now().toISOString());
  let summary: EvaluationSummary;
  try {
    summary = await deps.evaluate();
  } catch (err) {
    await deps.log.finish(runId, {
      status: 'failed',
      finishedAt: now().toISOString(),
      summary: null,
      errorCode: 'evaluation_threw',
    });
    throw err;
  }
  const status = statusOf(summary);
  await deps.log.finish(runId, { status, finishedAt: now().toISOString(), summary, errorCode: null });
  return { runId, status, summary };
}
