-- ============================================================
-- 038_alert_runs.sql — D3 (Founder Order 2026-12-23): every alert
-- evaluator run is logged.
--
-- A row is inserted as 'running' before anything is evaluated and moves
-- once to 'ok', 'partial' or 'failed'. A row left 'running' is a run that
-- was killed. Finished rows cannot be changed and no row can be deleted,
-- by any role including service_role (which bypasses RLS, not triggers).
--
-- No user_id and no user data: counts only. Clients never read this table;
-- /api/alerts returns the last run's time and state.
-- (037 is reserved by the open D2 pull request.)
--
-- Also: an alert event keeps the time and source its price came with, so
-- the page can state both (C18; NSE permission letter, section 4).
-- ============================================================

CREATE TABLE alert_runs (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  source TEXT NOT NULL CHECK (source IN ('vercel_cron', 'pg_cron', 'manual')),
  status TEXT NOT NULL DEFAULT 'running' CHECK (status IN ('running', 'ok', 'partial', 'failed')),
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  finished_at TIMESTAMPTZ,
  -- lib/alerts/evaluate.ts EvaluationSummary; null when evaluation threw.
  summary JSONB,
  error_code TEXT CHECK (length(error_code) <= 64),
  CHECK ((status = 'running') = (finished_at IS NULL))
);

CREATE INDEX idx_alert_runs_started ON alert_runs(started_at DESC);

ALTER TABLE alert_runs ENABLE ROW LEVEL SECURITY; -- no policies: deny all clients
REVOKE ALL ON alert_runs FROM PUBLIC, anon, authenticated;
REVOKE DELETE, TRUNCATE ON alert_runs FROM service_role;

CREATE OR REPLACE FUNCTION guard_alert_runs() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.status = 'running' AND NEW.status <> 'running'
     AND NEW.id = OLD.id AND NEW.source = OLD.source AND NEW.started_at = OLD.started_at THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'alert_runs: % refused (a run is finished once and never edited or deleted)', TG_OP
    USING ERRCODE = '42501';
END $$;

CREATE TRIGGER alert_runs_guard BEFORE UPDATE OR DELETE ON alert_runs
  FOR EACH ROW EXECUTE FUNCTION guard_alert_runs();
CREATE TRIGGER alert_runs_no_truncate BEFORE TRUNCATE ON alert_runs
  FOR EACH STATEMENT EXECUTE FUNCTION guard_alert_runs();

ALTER TABLE alerts_events
  ADD COLUMN observed_at TIMESTAMPTZ,
  ADD COLUMN observed_source TEXT CHECK (length(observed_source) <= 64);
