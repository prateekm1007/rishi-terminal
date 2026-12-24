// lib/alerts/evaluate.ts (X3-08) — the server-side alert evaluator.
//
// Founder Round-16 C7 acceptance (tests, not vibes):
//   - "trigger fires once across two evaluator runs" — the store's
//     insertEventIfAbsent (UNIQUE (trigger_id, event_key) + ON CONFLICT
//     DO NOTHING at the database) returns true only for the FIRST run;
//     the second run's insert is a no-op and no delivery happens.
//   - "unsubscribe stops delivery" — opted-out users still get the EVENT
//     recorded (their in-app history stays honest) but delivery_status
//     is 'skipped_unsubscribed' and the provider is never called.
//   - "rate limit enforced (Constitution art. 12: persistent counter)" —
//     consumeRateLimit is the store's atomic upsert-increment; over-cap
//     events are recorded 'skipped_rate_limited'.
//
// The evaluator is dependency-injected (store, prices, scores, clock) so
// the acceptance tests run without a database; the Supabase-backed store
// (lib/alerts/store.ts) carries the same contract against Postgres, and
// scripts/ci/rls_invariants.sql proves the DB-level halves (unique
// constraint, counter, RLS) on the CI Postgres.

import { alertEventKey, rateLimitBucket } from './eventKeys';
import { getAlertProvider, buildAlertEmailBody, buildUnsubscribeUrl } from './delivery';
import { isPriceKind, type TriggerKind } from './kinds';
import { verdictsAllowed, type DataQuality } from '@/lib/dataQuality';

export interface AlertTriggerRow {
  id: string;
  user_id: string;
  symbol: string;
  kind: TriggerKind;
  threshold: number;
}

export interface NewAlertEvent {
  trigger_id: string;
  user_id: string;
  event_key: string;
  observed_value: number;
  /** When the source says the value was true, and which source. Null for scores. */
  observed_at: string | null;
  observed_source: string | null;
}

/** A price with its own time and source, so an alert can state both. */
export interface AlertObservation {
  value: number;
  observedAt: string;
  source: string;
}

/** The storage contract the evaluator depends on. */
export interface AlertsStore {
  listActiveTriggers(): Promise<AlertTriggerRow[]>;
  /** true = this call created the row (first evaluator run); false = the
   *  event already existed (idempotent replay). */
  insertEventIfAbsent(event: NewAlertEvent): Promise<boolean>;
  /** Record the terminal delivery state for the event just inserted. */
  markDeliveryStatus(event_key: string, trigger_id: string, status: string): Promise<void>;
  isOptedOut(user_id: string): Promise<boolean>;
  /** Atomic persistent counter: increments and returns whether the call
   *  was inside the cap (Constitution 12 — the DB upsert is the counter). */
  consumeRateLimit(user_id: string, bucket: string, cap: number): Promise<boolean>;
  /** The user's email + their unsubscribe token (created on first use). */
  getUserEmailAndToken(user_id: string): Promise<{ email: string; token: string } | null>;
}

export interface EvaluatorDeps {
  store: AlertsStore;
  /** Price observations (INR) per symbol; null = no observation. */
  price(symbol: string): Promise<AlertObservation | null>;
  /** Called once per run with every symbol price() will be asked for, so
   *  the caller can load them in bulk instead of one request per trigger. */
  loadPrices?(symbols: string[]): Promise<void>;
  /** Consensus score and the quality of the data behind it. The evaluator,
   *  not the caller, decides whether that quality may fire an alert. */
  score(symbol: string): Promise<{ value: number | null; dataQuality: DataQuality }>;
  now: Date;
  /** Deliveries per user per hour (the persistent counter's cap). */
  rateCapPerHour: number;
  /** The public origin for unsubscribe links. */
  appOrigin: string;
  /** Injectable for tests; defaults to the env-driven selection. */
  provider?: ReturnType<typeof getAlertProvider>;
  log?: (line: string) => void;
}

export interface EvaluationSummary {
  triggersConsidered: number;
  eventsCreated: number;
  deliveriesAttempted: number;
  delivered: number;
  skippedUnsubscribed: number;
  skippedRateLimited: number;
  skippedNoProvider: number;
  failed: number;
  /** Score triggers not checked because the score rests on seed data. */
  skippedSeedScore: number;
  /** filing_new triggers: no filing source exists until D4. */
  skippedNoFilingSource: number;
  /** Triggers with no usable observation this run (null is never 0). */
  noObservation: number;
  /** Triggers whose evaluation threw; the rest of the run continued. */
  errors: number;
}

export async function evaluateAlerts(deps: EvaluatorDeps): Promise<EvaluationSummary> {
  const { store } = deps;
  const provider = deps.provider !== undefined ? deps.provider : getAlertProvider();
  const log = deps.log ?? (() => {});
  const summary: EvaluationSummary = {
    triggersConsidered: 0,
    eventsCreated: 0,
    deliveriesAttempted: 0,
    delivered: 0,
    skippedUnsubscribed: 0,
    skippedRateLimited: 0,
    skippedNoProvider: 0,
    failed: 0,
    skippedSeedScore: 0,
    skippedNoFilingSource: 0,
    noObservation: 0,
    errors: 0,
  };

  const triggers = await store.listActiveTriggers();
  summary.triggersConsidered = triggers.length;
  await deps.loadPrices?.([...new Set(triggers.filter((t) => isPriceKind(t.kind)).map((t) => t.symbol))]);

  for (const trigger of triggers) {
    try {
      await evaluateTrigger(trigger);
    } catch (err) {
      summary.errors++;
      log(`[alerts] trigger ${trigger.id} failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  return summary;

  async function evaluateTrigger(trigger: AlertTriggerRow): Promise<void> {
    // Observe the trigger's series (fail-closed on missing data: no
    // observation -> no event; a missing price is never 0).
    let observed: number | null = null;
    let price: AlertObservation | null = null;
    if (isPriceKind(trigger.kind)) {
      price = await deps.price(trigger.symbol);
      observed = price?.value ?? null;
    } else if (trigger.kind === 'score_above' || trigger.kind === 'score_below') {
      const score = await deps.score(trigger.symbol);
      if (!verdictsAllowed(score.dataQuality)) {
        summary.skippedSeedScore++;
        return;
      }
      observed = score.value;
    } else {
      // filing_new: no filing source exists until D4. Honest skip, never a
      // fabricated event.
      summary.skippedNoFilingSource++;
      return;
    }
    if (observed === null || !Number.isFinite(observed)) {
      summary.noObservation++;
      return;
    }

    const fires =
      trigger.kind === 'price_above' || trigger.kind === 'score_above'
        ? observed >= trigger.threshold
        : observed <= trigger.threshold;
    if (!fires) return;

    const event_key = alertEventKey({
      kind: trigger.kind,
      symbol: trigger.symbol,
      threshold: trigger.threshold,
      now: deps.now,
    });

    const created = await store.insertEventIfAbsent({
      trigger_id: trigger.id,
      user_id: trigger.user_id,
      event_key,
      observed_value: observed,
      observed_at: price?.observedAt ?? null,
      observed_source: price?.source ?? null,
    });
    if (!created) return; // second evaluator run: the database says no.
    summary.eventsCreated++;

    // Delivery pipeline (unsubscribe -> rate limit -> provider).
    if (await store.isOptedOut(trigger.user_id)) {
      await store.markDeliveryStatus(event_key, trigger.id, 'skipped_unsubscribed');
      summary.skippedUnsubscribed++;
      return;
    }
    const allowed = await store.consumeRateLimit(
      trigger.user_id,
      rateLimitBucket(deps.now),
      deps.rateCapPerHour,
    );
    if (!allowed) {
      await store.markDeliveryStatus(event_key, trigger.id, 'skipped_rate_limited');
      summary.skippedRateLimited++;
      return;
    }
    summary.deliveriesAttempted++;

    if (provider === null) {
      // FD-5 undecided: record honestly, never fake a send.
      await store.markDeliveryStatus(event_key, trigger.id, 'skipped_no_provider');
      summary.skippedNoProvider++;
      return;
    }

    const user = await store.getUserEmailAndToken(trigger.user_id);
    if (!user) {
      await store.markDeliveryStatus(event_key, trigger.id, 'failed');
      summary.failed++;
      return;
    }
    const unsubscribeUrl = buildUnsubscribeUrl(deps.appOrigin, user.token);
    try {
      const res = await provider.sendAlertEmail({
        to: user.email,
        subject: `Rishi Terminal: ${trigger.symbol} alert`,
        body: buildAlertEmailBody({
          symbol: trigger.symbol,
          kind: trigger.kind,
          observed,
          threshold: trigger.threshold,
          source: price?.source ?? null,
          unsubscribeUrl,
        }),
        unsubscribeUrl,
      });
      if (res.ok) {
        await store.markDeliveryStatus(event_key, trigger.id, 'delivered');
        summary.delivered++;
      } else {
        await store.markDeliveryStatus(event_key, trigger.id, 'failed');
        summary.failed++;
        log(`[alerts] delivery failed for ${event_key}: ${res.error ?? 'unknown'}`);
      }
    } catch (err) {
      await store.markDeliveryStatus(event_key, trigger.id, 'failed');
      summary.failed++;
      log(`[alerts] delivery threw for ${event_key}: ${String(err)}`);
    }
  }
}
