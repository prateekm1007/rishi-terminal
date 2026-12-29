-- ============================================================
-- 045 — QUOTE-CACHE COVERAGE: SESSION SPLIT (owner order 2026-12-29)
-- ============================================================
-- THE INCIDENT: after the NSE close the /api/health coverage metric
-- decays to fresh = 0 within 30 minutes and stays there all evening —
-- the fetch-window metric (observed_at within p_fresh_seconds) has no
-- post-close semantics, so a healthy evening cache reads as a production
-- outage ("zero-fresh quote coverage", live 2026-12-29T11:57Z:
-- fresh 0/898 equities, 0/19 tiles, while every row IS the captured
-- session close).
--
-- THE FIX (one metric per concept — Rule 14): keep `fresh` (the intraday
-- fetch-window count, unchanged) and ADD `session`: rows whose
-- observation falls on the CURRENT NSE session date — the same
-- session-match clause the closed-market serve rule uses
-- (lib/quoteCache closedMarketRowFresh). A post-close reader sees
-- fresh = 0 (honest: no intraday fetches) WITH session = the close
-- coverage (the incident alarm becomes a truthful pair, never a false
-- one).
--
-- The session date is COMPUTED IN JS (lib/marketHours marketState — the
-- NSE calendar with sourced holidays lives there) and passed as
-- p_session_date (text, 'YYYY-MM-DD', IST). The SQL compares
-- (observed_at AT TIME ZONE 'Asia/Kolkata')::date::text — never its own
-- calendar (drift impossible; art. 14).
--
-- ADDITIVE ONLY: p_session_date defaults to NULL and the session counts
-- are null in that case (the runtime older than this migration reports
-- the old shape; /api/health treats null session counts as absent, not
-- zero — Rule 16). Idempotent: safe to re-run.
--
-- Callers: /api/health via the service key only (EXECUTE revoked from
-- PUBLIC/anon/authenticated — same pattern as 022). quote_cache stays
-- RLS deny-all.

-- Replace the 022 overload entirely (same name, widened signature): the
-- 3-arg form is DROPPED first so no stale overload remains executable —
-- the service-role-only posture transfers to the one function that exists.
DROP FUNCTION IF EXISTS public.quote_cache_coverage(text[], text[], integer);

CREATE OR REPLACE FUNCTION public.quote_cache_coverage(
  p_universe      text[],
  p_tiles         text[],
  p_fresh_seconds integer DEFAULT 1800,
  p_session_date  text   DEFAULT NULL
)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'equities', jsonb_build_object(
      'fresh', (SELECT count(*) FROM public.quote_cache
                 WHERE symbol = ANY (p_universe)
                   AND observed_at > now() - make_interval(secs => greatest(p_fresh_seconds, 60))),
      'session', CASE WHEN p_session_date IS NULL THEN NULL
                      ELSE (SELECT count(*) FROM public.quote_cache
                             WHERE symbol = ANY (p_universe)
                               AND (observed_at AT TIME ZONE 'Asia/Kolkata')::date::text = p_session_date) END,
      'total', cardinality(p_universe)
    ),
    'tiles', jsonb_build_object(
      'fresh', (SELECT count(*) FROM public.quote_cache
                 WHERE symbol = ANY (p_tiles)
                   AND observed_at > now() - make_interval(secs => greatest(p_fresh_seconds, 60))),
      'session', CASE WHEN p_session_date IS NULL THEN NULL
                      ELSE (SELECT count(*) FROM public.quote_cache
                             WHERE symbol = ANY (p_tiles)
                               AND (observed_at AT TIME ZONE 'Asia/Kolkata')::date::text = p_session_date) END,
      'total', cardinality(p_tiles)
    ),
    'asOf', now()::text
  );
$$;

-- Executable only by service_role (unchanged posture from 022).
REVOKE EXECUTE ON FUNCTION public.quote_cache_coverage(text[], text[], integer, text) FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION public.quote_cache_coverage(text[], text[], integer, text) TO service_role;
