import { NextRequest, NextResponse } from 'next/server';
import { requireCronAuth } from '@/lib/auth/cron';
import { alertsStore } from '@/lib/alerts/store';
import { evaluateAlerts, type AlertObservation } from '@/lib/alerts/evaluate';
import { loadAlertPrices } from '@/lib/alerts/prices';
import { runAlertEvaluation, type RunSource } from '@/lib/alerts/run';
import { runOutcomeScoring, HORIZON_B_DAYS } from '@/lib/verdicts/outcomes';
import { alertRunLog } from '@/lib/alerts/runLog';
import { STOCKS } from '@/data/stocks';
import { getStockScore } from '@/lib/scoring';

/**
 * D3: the scheduled alert evaluator. Checks every user's active alerts
 * once, records events idempotently, and logs the run in alert_runs.
 *
 * Schedule: vercel.json, weekdays 11:00 UTC. Vercel Hobby allows one run a
 * day and may start it anywhere inside the hour (16:30-17:29 IST), so the
 * run always reads the day's closing price. Vercel Cron sends GET with the
 * CRON_SECRET bearer; POST is for manual and database-scheduled runs.
 *
 * Delivery: FD-5 (provider) is undecided, so events are recorded with
 * 'skipped_no_provider' and shown on /alerts. Never a fake send.
 */
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

function sourceOf(req: NextRequest): RunSource {
  if ((req.headers.get('user-agent') ?? '').startsWith('vercel-cron/')) return 'vercel_cron';
  return req.nextUrl.searchParams.get('source') === 'pg_cron' ? 'pg_cron' : 'manual';
}

async function run(req: NextRequest) {
  const denied = requireCronAuth(req);
  if (denied) return denied;

  const now = new Date();
  let prices = new Map<string, AlertObservation>();
  try {
    const result = await runAlertEvaluation({
      log: alertRunLog(),
      source: sourceOf(req),
      evaluate: () =>
        evaluateAlerts({
          store: alertsStore(),
          loadPrices: async (symbols) => {
            prices = await loadAlertPrices(symbols, now.getTime());
          },
          price: async (symbol) => prices.get(symbol) ?? null,
          score: async (symbol) => {
            const stock = STOCKS[symbol];
            if (!stock) return { value: null, dataQuality: 'missing' };
            const report = getStockScore(stock);
            return { value: report.consensus, dataQuality: report.dataQuality };
          },
          now,
          rateCapPerHour: 10,
          appOrigin: process.env.NEXT_PUBLIC_APP_ORIGIN ?? req.nextUrl.origin,
          log: (line) => console.error(line),
        }),
    });
    // B-36/C33: score the day-H verdicts against today's prices in the
    // SAME run (the verdict_outcomes writer the ledger was missing). An
    // outcomes failure never fails the alerts run: disclosed, the alert
    // events already committed stand.
    let outcomes = null;
    try {
      outcomes = await runOutcomeScoring();
    } catch (err) {
      console.error('[alerts:evaluate:outcomes]', err);
      outcomes = { error: 'Outcome scoring failed; alerts result unaffected.' };
    }
    return NextResponse.json({ ok: true, ...result, horizonBDays: HORIZON_B_DAYS, outcomes });
  } catch (err) {
    console.error('[alerts:evaluate]', err);
    return NextResponse.json({ ok: false, error: 'Evaluation failed.' }, { status: 500 });
  }
}

export async function GET(req: NextRequest) {
  return run(req);
}

export async function POST(req: NextRequest) {
  return run(req);
}
