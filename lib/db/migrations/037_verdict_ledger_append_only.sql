-- 037_verdict_ledger_append_only.sql — C22 (constitution v3, B-32):
-- "Scored judgments are append-only. Verdicts and outcomes live in
--  separate insert-only tables, enforced by triggers and revoked
--  UPDATE/DELETE/TRUNCATE (the service role bypasses RLS). Writes
--  ignore conflicts. Store the input values and engine version."
--
-- The B-32 finding, verbatim: "the verdict ledger used upserts" —
-- lib/verdicts/store.ts wrote verdicts_produced with
-- `.upsert(rows, { onConflict: "symbol,ist_date" })`, so a later write
-- SILENTLY REWROTE the day's production record (a re-run after a code
-- change could reshape the historical track record). An editable track
-- record proves nothing (C22's logic line).
--
-- ADDITIVE + GUARD ONLY (the 007/008/013/016 lesson): no existing
-- column changes, no data rewrite. The unique (symbol, ist_date)
-- constraint from 036 STAYS — it is the dedup that makes
-- INSERT .. ON CONFLICT DO NOTHING idempotent (C22: "writes ignore
-- conflicts"), so the first verdict of the day is the permanent one.
--
-- Layers (same shape as 010's rishi_snapshots guard, which this
-- completes for the verdict ledger):
--   1. verdicts_produced: BEFORE UPDATE OR DELETE row trigger raising
--      for EVERY role (service_role bypasses RLS — triggers do not).
--   2. verdicts_meta: stays mutable (it is disclosure, not a scored
--      judgment — the candidate set and the last run's outcome), but
--      only its ONE row exists (id=1 check constraint, 036).
--   3. verdict_outcomes: NEW insert-only table — the forward-return
--      leg of the ledger. Verdicts (day 0) and outcomes (the measured
--      forward price) are separate rows so neither can be rewritten to
--      match the other. Like-for-like basis (C22): the return basis is
--      recorded on the row (price-return by default; total return with
--      dividends when the writer has them, never mixed), and engine
--      version + input values are stored with every row.
--   4. REVOKE UPDATE/DELETE/TRUNCATE from anon/authenticated AND
--      service_role on both tables (belt under the trigger braces).
--   5. Self-check: the guards are re-verified every time this
--      migration runs (CI re-applies migrations on every run).

-- ── 0. C22 columns on the existing ledger (additive) ──────────
-- Store the input values and engine version with every verdict row.
-- Both are NULLABLE: pre-037 rows keep NULL (their inputs are
-- reconstructed from field_sources disclosure, never fabricated).
alter table public.verdicts_produced
  add column if not exists field_values jsonb;
alter table public.verdicts_produced
  add column if not exists engine_version text;

-- ── 1. verdicts_produced becomes append-only ──────────────────
CREATE OR REPLACE FUNCTION public.reject_verdict_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'verdicts_produced is append-only: UPDATE and DELETE are rejected for every role (C22 — an editable track record proves nothing; corrections INSERT, they never rewrite)'
  USING ERRCODE = 'check_violation';
END;
$$;

DROP TRIGGER IF EXISTS verdicts_produced_append_only ON public.verdicts_produced;
CREATE TRIGGER verdicts_produced_append_only
  BEFORE UPDATE OR DELETE ON public.verdicts_produced
  FOR EACH ROW EXECUTE FUNCTION public.reject_verdict_mutation();

-- ── 2. verdicts_meta stays mutable (disclosure, not judgment) ──
-- (no trigger: the warmer's upsert of the single meta row is the
-- designed write path; it carries no scored history.)

-- ── 3. verdict_outcomes: insert-only, separate from verdicts ──
create table if not exists verdict_outcomes (
  id                bigint generated always as identity primary key,
  -- Which verdict this outcome measures. No FK to verdicts_produced:
  -- the outcome must record even when the verdict row is from a
  -- different retention window; the pair is logical, not enforced.
  symbol            text not null,
  ist_date          text not null,          -- the VERDICT's IST day (day 0)
  -- The measured outcome. horizon_b_days is the trading-day horizon
  -- the forward return covers; measured_at is when the price was
  -- observed (day horizon + 1). A NULL forward_price records "no
  -- result" — C22: keep losses and missing results.
  horizon_b_days    int not null check (horizon_b_days > 0),
  forward_price     numeric check (forward_price is null or forward_price > 0),
  forward_source    text,
  measured_at       timestamptz not null default now(),
  -- Like-for-like basis (C22): the two sides of the return use the
  -- same basis. 'price' = price return on both sides; 'total' =
  -- dividends included on both sides. Never mixed on one row.
  return_basis      text not null check (return_basis in ('price', 'total')),
  -- Provenance of the measurement (C22: store the input values).
  baseline_price    numeric not null check (baseline_price > 0),
  engine_version    text not null,          -- SCORE_ENGINE_VERSION at verdict time
  inputs            jsonb not null,         -- the verdict's input values (field map)
  unique (symbol, ist_date, horizon_b_days)
);

create index if not exists verdict_outcomes_ist_date_idx on verdict_outcomes (ist_date);

alter table verdict_outcomes enable row level security;

-- Append-only guard, same trigger shape as verdicts_produced.
CREATE OR REPLACE FUNCTION public.reject_outcome_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'verdict_outcomes is append-only: UPDATE and DELETE are rejected for every role (C22 — an editable track record proves nothing)'
  USING ERRCODE = 'check_violation';
END;
$$;

DROP TRIGGER IF EXISTS verdict_outcomes_append_only ON public.verdict_outcomes;
CREATE TRIGGER verdict_outcomes_append_only
  BEFORE UPDATE OR DELETE ON public.verdict_outcomes
  FOR EACH ROW EXECUTE FUNCTION public.reject_outcome_mutation();

-- ── 4. Revoke the mutating DML from every non-owner role ──────
-- (036 created these tables with Supabase default grants; 013's
-- default-privilege TRUNCATE revoke covers TRUNCATE but not
-- UPDATE/DELETE.)
REVOKE UPDATE, DELETE, TRUNCATE ON public.verdicts_produced FROM anon, authenticated, service_role;
REVOKE UPDATE, DELETE, TRUNCATE ON public.verdict_outcomes  FROM anon, authenticated, service_role;
-- anon/authenticated keep NO access at all on these tables (036's
-- deny-all RLS with no policies; make the grants match):
REVOKE ALL ON public.verdicts_produced FROM anon, authenticated;
REVOKE ALL ON public.verdict_outcomes  FROM anon, authenticated;

-- ── 5. Self-check ─────────────────────────────────────────────
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgrelid = 'public.verdicts_produced'::regclass
      AND NOT tgisinternal
      AND tgname = 'verdicts_produced_append_only'
      AND tgenabled IN ('O', 'A', 'R')
  ) THEN
    RAISE EXCEPTION '037 self-check FAILED: verdicts_produced_append_only trigger missing';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgrelid = 'public.verdict_outcomes'::regclass
      AND NOT tgisinternal
      AND tgname = 'verdict_outcomes_append_only'
      AND tgenabled IN ('O', 'A', 'R')
  ) THEN
    RAISE EXCEPTION '037 self-check FAILED: verdict_outcomes_append_only trigger missing';
  END IF;
  IF has_table_privilege('service_role', 'public.verdicts_produced', 'UPDATE')
     OR has_table_privilege('service_role', 'public.verdicts_produced', 'DELETE') THEN
    RAISE EXCEPTION '037 self-check FAILED: service_role can still UPDATE/DELETE verdicts_produced';
  END IF;
  IF has_table_privilege('service_role', 'public.verdict_outcomes', 'UPDATE')
     OR has_table_privilege('service_role', 'public.verdict_outcomes', 'DELETE') THEN
    RAISE EXCEPTION '037 self-check FAILED: service_role can still UPDATE/DELETE verdict_outcomes';
  END IF;
END;
$$;
