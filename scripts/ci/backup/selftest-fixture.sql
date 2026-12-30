-- ============================================================
-- selftest-fixture.sql — deterministic rows for the db-restore-drill
-- self-test job.
-- ============================================================
-- Applied to the `postgres` database of the CI postgres:16 service AFTER
-- scripts/ci/pg_harness.sql + the full migration chain (the same
-- mechanism as .github/workflows/ci.yml). Every row below is synthetic:
-- `.invalid` e-mail hosts, fixed UUIDs, fixed IST dates.
--
-- The counts are deliberately DISTINCT per table:
--   users 3 · alerts 5 · alerts_triggers 7 · alerts_events 11 ·
--   alerts_rate_limit 4 · alerts_preferences 2 · alert_runs 6 ·
--   user_visit_state 9 · verdicts_produced 13 · verdicts_refused 8 ·
--   verdicts_meta 1 · verdict_outcomes 10
-- so that a count attributed to the wrong table (a swapped key in the
-- manifest, or a restore that loads one table's rows into another) is a
-- visible mismatch rather than a coincidence.
--
-- Order: auth.users first — migration 002's `on_auth_user_created`
-- trigger creates each public.users row, and every `alerts*` row then
-- references it. Children follow their parents. The DO block at the end
-- fails the whole transaction if any table carries another count.
-- ============================================================

begin;

-- ── 0. auth.users → public.users (3 + 3) ─────────────────────────
insert into auth.users (id, email) values
  ('aaaaaaaa-aaaa-4000-8000-000000000001', 'fixture-01@example.invalid'),
  ('aaaaaaaa-aaaa-4000-8000-000000000002', 'fixture-02@example.invalid'),
  ('aaaaaaaa-aaaa-4000-8000-000000000003', 'fixture-03@example.invalid');

-- ── 1. alerts (5) — v1 alerts (001) ─────────────────────────────
insert into alerts (id, user_id, symbol, alert_type, condition_value, is_active) values
  ('aaaaaaaa-aaaa-4000-8000-000000000101', 'aaaaaaaa-aaaa-4000-8000-000000000001', 'RELIANCE', 'price_above',    1500.00, true),
  ('aaaaaaaa-aaaa-4000-8000-000000000102', 'aaaaaaaa-aaaa-4000-8000-000000000001', 'TCS',       'price_below',    3200.50, true),
  ('aaaaaaaa-aaaa-4000-8000-000000000103', 'aaaaaaaa-aaaa-4000-8000-000000000002', 'INFY',      'percent_change',    3.00, false),
  ('aaaaaaaa-aaaa-4000-8000-000000000104', 'aaaaaaaa-aaaa-4000-8000-000000000002', 'HDFCBANK',  'volume_spike',      2.50, true),
  ('aaaaaaaa-aaaa-4000-8000-000000000105', 'aaaaaaaa-aaaa-4000-8000-000000000003', 'SBIN',      'rishi_score',      70.00, true);

-- ── 2. alerts_triggers (7) — well under the 25-per-user cap (027) ──
insert into alerts_triggers (id, user_id, symbol, kind, threshold, active) values
  ('aaaaaaaa-aaaa-4000-8000-000000000201', 'aaaaaaaa-aaaa-4000-8000-000000000001', 'RELIANCE', 'price_above', 2500.0000, true),
  ('aaaaaaaa-aaaa-4000-8000-000000000202', 'aaaaaaaa-aaaa-4000-8000-000000000001', 'TCS',       'score_above',   75.0000, true),
  ('aaaaaaaa-aaaa-4000-8000-000000000203', 'aaaaaaaa-aaaa-4000-8000-000000000001', 'INFY',      'price_below', 1400.0000, false),
  ('aaaaaaaa-aaaa-4000-8000-000000000204', 'aaaaaaaa-aaaa-4000-8000-000000000002', 'HDFCBANK',  'filing_new',      0.0000, true),
  ('aaaaaaaa-aaaa-4000-8000-000000000205', 'aaaaaaaa-aaaa-4000-8000-000000000002', 'SBIN',      'score_below',    40.0000, true),
  ('aaaaaaaa-aaaa-4000-8000-000000000206', 'aaaaaaaa-aaaa-4000-8000-000000000002', 'INFY',      'price_above', 1500.0000, true),
  ('aaaaaaaa-aaaa-4000-8000-000000000207', 'aaaaaaaa-aaaa-4000-8000-000000000003', 'TCS',       'price_above', 4000.0000, true);

-- ── 3. alerts_events (11) — one row per (trigger, event_key) (027) ──
insert into alerts_events (id, trigger_id, user_id, event_key, observed_value, delivery_status, delivered_at) values
  ('aaaaaaaa-aaaa-4000-8000-000000000301', 'aaaaaaaa-aaaa-4000-8000-000000000201', 'aaaaaaaa-aaaa-4000-8000-000000000001', 'price_above:RELIANCE:2500:2026-01-05T09', 2510.2500, 'delivered',               '2026-01-05T09:30:00Z'::timestamptz),
  ('aaaaaaaa-aaaa-4000-8000-000000000302', 'aaaaaaaa-aaaa-4000-8000-000000000201', 'aaaaaaaa-aaaa-4000-8000-000000000001', 'price_above:RELIANCE:2500:2026-01-05T10', 2525.0000, 'delivered',               '2026-01-05T10:30:00Z'::timestamptz),
  ('aaaaaaaa-aaaa-4000-8000-000000000303', 'aaaaaaaa-aaaa-4000-8000-000000000202', 'aaaaaaaa-aaaa-4000-8000-000000000001', 'score_above:TCS:75:2026-01-05T09',         76.2000, 'pending',                 null),
  ('aaaaaaaa-aaaa-4000-8000-000000000304', 'aaaaaaaa-aaaa-4000-8000-000000000204', 'aaaaaaaa-aaaa-4000-8000-000000000002', 'filing_new:HDFCBANK:0:2026-01-05T11',        1.0000, 'skipped_no_provider',     null),
  ('aaaaaaaa-aaaa-4000-8000-000000000305', 'aaaaaaaa-aaaa-4000-8000-000000000205', 'aaaaaaaa-aaaa-4000-8000-000000000002', 'score_below:SBIN:40:2026-01-05T09',         38.5000, 'skipped_unsubscribed',    null),
  ('aaaaaaaa-aaaa-4000-8000-000000000206', 'aaaaaaaa-aaaa-4000-8000-000000000206', 'aaaaaaaa-aaaa-4000-8000-000000000002', 'price_above:INFY:1500:2026-01-05T11',     1512.0000, 'skipped_rate_limited',    null),
  ('aaaaaaaa-aaaa-4000-8000-000000000307', 'aaaaaaaa-aaaa-4000-8000-000000000207', 'aaaaaaaa-aaaa-4000-8000-000000000003', 'price_above:TCS:4000:2026-01-05T12',      4001.7500, 'delivered',               '2026-01-05T12:30:00Z'::timestamptz),
  ('aaaaaaaa-aaaa-4000-8000-000000000308', 'aaaaaaaa-aaaa-4000-8000-000000000201', 'aaaaaaaa-aaaa-4000-8000-000000000001', 'price_above:RELIANCE:2500:2026-01-06T09', 2518.1000, 'delivered',               '2026-01-06T09:30:00Z'::timestamptz),
  ('aaaaaaaa-aaaa-4000-8000-000000000309', 'aaaaaaaa-aaaa-4000-8000-000000000203', 'aaaaaaaa-aaaa-4000-8000-000000000001', 'price_below:INFY:1400:2026-01-06T10',     1395.4000, 'failed',                  null),
  ('aaaaaaaa-aaaa-4000-8000-000000000310', 'aaaaaaaa-aaaa-4000-8000-000000000205', 'aaaaaaaa-aaaa-4000-8000-000000000002', 'score_below:SBIN:40:2026-01-06T10',         39.9000, 'skipped_rate_limited',    null),
  ('aaaaaaaa-aaaa-4000-8000-000000000311', 'aaaaaaaa-aaaa-4000-8000-000000000206', 'aaaaaaaa-aaaa-4000-8000-000000000002', 'price_above:INFY:1500:2026-01-06T11',     1503.2500, 'delivered',               '2026-01-06T11:30:00Z'::timestamptz);

-- ── 4. alerts_rate_limit (4) — hour_bucket is exactly 13 chars ──
insert into alerts_rate_limit (user_id, hour_bucket, delivered) values
  ('aaaaaaaa-aaaa-4000-8000-000000000001', '2026-01-05T09', 3),
  ('aaaaaaaa-aaaa-4000-8000-000000000001', '2026-01-05T10', 1),
  ('aaaaaaaa-aaaa-4000-8000-000000000002', '2026-01-05T11', 4),
  ('aaaaaaaa-aaaa-4000-8000-000000000003', '2026-01-05T12', 1);

-- ── 5. alerts_preferences (2) ────────────────────────────────────
insert into alerts_preferences (user_id, opted_out) values
  ('aaaaaaaa-aaaa-4000-8000-000000000001', false),
  ('aaaaaaaa-aaaa-4000-8000-000000000003', true);

-- ── 6. alert_runs (6) — (status = 'running') = (finished_at IS NULL) ──
insert into alert_runs (source, status, finished_at, summary, error_code) values
  ('pg_cron',     'ok',      '2026-01-05T09:00:05Z'::timestamptz, '{"evaluated": 7, "fired": 2}'::jsonb, null),
  ('pg_cron',     'partial', '2026-01-05T10:00:06Z'::timestamptz, '{"evaluated": 7, "fired": 1, "failed": 1}'::jsonb, null),
  ('pg_cron',     'failed',  '2026-01-05T11:00:01Z'::timestamptz, null, 'quotes_unavailable'),
  ('manual',      'ok',      '2026-01-05T11:30:00Z'::timestamptz, '{"evaluated": 7, "fired": 0}'::jsonb, null),
  ('vercel_cron', 'ok',      '2026-01-06T09:00:04Z'::timestamptz, '{"evaluated": 7, "fired": 2}'::jsonb, null),
  ('pg_cron',     'running', null, null, null);

-- ── 7. user_visit_state (9) — one cursor per (user, symbol) ──────
insert into user_visit_state (user_id, symbol, last_visited_at) values
  ('aaaaaaaa-aaaa-4000-8000-000000000001', 'RELIANCE', '2026-01-05T08:10:00Z'::timestamptz),
  ('aaaaaaaa-aaaa-4000-8000-000000000001', 'TCS',      '2026-01-05T08:11:00Z'::timestamptz),
  ('aaaaaaaa-aaaa-4000-8000-000000000001', 'INFY',     '2026-01-05T08:12:00Z'::timestamptz),
  ('aaaaaaaa-aaaa-4000-8000-000000000001', 'HDFCBANK', '2026-01-05T08:13:00Z'::timestamptz),
  ('aaaaaaaa-aaaa-4000-8000-000000000002', 'SBIN',     '2026-01-05T09:20:00Z'::timestamptz),
  ('aaaaaaaa-aaaa-4000-8000-000000000002', 'INFY',     '2026-01-05T09:21:00Z'::timestamptz),
  ('aaaaaaaa-aaaa-4000-8000-000000000002', 'TCS',      '2026-01-05T09:22:00Z'::timestamptz),
  ('aaaaaaaa-aaaa-4000-8000-000000000003', 'RELIANCE', '2026-01-05T10:30:00Z'::timestamptz),
  ('aaaaaaaa-aaaa-4000-8000-000000000003', 'TCS',      '2026-01-05T10:31:00Z'::timestamptz);

-- ── 8. verdicts_produced (13) — id is GENERATED ALWAYS AS IDENTITY ──
-- data_quality is 'live' or 'delayed' only; (symbol, ist_date) unique.
insert into verdicts_produced (symbol, ist_date, name, consensus, category, data_quality, field_sources,
                               fundamentals_source, baseline_price, baseline_source, baseline_observed_at,
                               produced_at, field_values, engine_version)
select s.symbol, '2026-01-05', s.name, s.consensus, s.category, s.quality,
       jsonb_build_object('pe', 'live', 'opm', 'delayed'),
       'nse_live', s.baseline_price, 'quote_cache',
       '2026-01-05T03:45:00Z'::timestamptz, '2026-01-05T03:46:00Z'::timestamptz,
       jsonb_build_object('consensus', s.consensus, 'category', s.category), 'fixture-engine-1'
from (values
  ('RELIANCE', 'Reliance Industries', 68.5, 'buy',     'live',    2500.10),
  ('TCS',      'Tata Consultancy',    71.0, 'buy',     'live',    3850.40),
  ('INFY',     'Infosys',             55.5, 'neutral', 'live',    1500.25),
  ('HDFCBANK', 'HDFC Bank',           62.0, 'buy',     'delayed', 1650.90),
  ('SBIN',     'State Bank of India', 40.5, 'neutral', 'live',      820.55),
  ('ICICIBANK','ICICI Bank',          49.0, 'neutral', 'delayed', 1250.30),
  ('TATAMOTORS','Tata Motors',        37.5, 'avoid',   'live',     990.15),
  ('AUBANK',   'AU Small Finance',    22.0, 'avoid',   'live',     710.60),
  ('BANDHANBNK','Bandhan Bank',        18.5, 'avoid',   'delayed', 185.20),
  ('CANBK',    'Canara Bank',         44.0, 'neutral', 'live',     110.45),
  ('LT',       'Larsen & Toubro',     61.0, 'buy',     'live',    3600.75),
  ('ITC',      'ITC',                 52.5, 'neutral', 'live',     420.85),
  ('WIPRO',    'Wipro',               26.0, 'avoid',   'delayed',  560.95)
) as s(symbol, name, consensus, category, quality, baseline_price);

-- ── 9. verdicts_refused (8) — the refusal backoff ledger ─────────
insert into verdicts_refused (symbol, ist_date, reason, attempts, last_tried_at) values
  ('RELIANCE', '2026-01-04', 'fundamentals_stale', 3, '2026-01-04T04:15:00Z'::timestamptz),
  ('TCS',      '2026-01-04', 'fundamentals_stale', 3, '2026-01-04T04:15:00Z'::timestamptz),
  ('INFY',     '2026-01-04', 'no_quote',           2, '2026-01-04T04:16:00Z'::timestamptz),
  ('HDFCBANK', '2026-01-04', 'no_quote',           1, '2026-01-04T04:17:00Z'::timestamptz),
  ('SBIN',     '2026-01-04', 'field_missing:opm',  2, '2026-01-04T04:18:00Z'::timestamptz),
  ('ICICIBANK','2026-01-04', 'field_missing:pe',   1, '2026-01-04T04:19:00Z'::timestamptz),
  ('TATAMOTORS','2026-01-04', 'no_quote',           4, '2026-01-04T04:20:00Z'::timestamptz),
  ('AUBANK',   '2026-01-04', 'fundamentals_stale', 1, '2026-01-04T04:21:00Z'::timestamptz);

-- ── 10. verdicts_meta (1) — single row, id = 1 ───────────────────
insert into verdicts_meta (id, candidate_set, last_run_at, last_outcome, candidate_source,
                           candidate_universe_size, candidate_fetched_on)
values (1,
        '["RELIANCE","TCS","INFY","HDFCBANK","SBIN","ICICIBANK","TATAMOTORS","AUBANK","BANDHANBNK","CANBK","LT","ITC","WIPRO"]'::jsonb,
        '2026-01-05T03:46:00Z'::timestamptz,
        '{"produced": 13, "refused": 8}'::jsonb,
        'nse_listing', 944, '2026-01-04');

-- ── 11. verdict_outcomes (10) — (symbol, ist_date, horizon) unique;
--      a NULL forward_price records "no result" and is kept (C22) ──
insert into verdict_outcomes (symbol, ist_date, horizon_b_days, forward_price, forward_source,
                             measured_at, return_basis, baseline_price, engine_version, inputs)
values
  ('RELIANCE', '2025-12-29', 5,  2490.20, 'quote_cache', '2025-12-29T03:46:00Z'::timestamptz, 'price', 2480.00, 'fixture-engine-1', '{"consensus": 66.0}'::jsonb),
  ('RELIANCE', '2025-12-29', 21, 2530.70, 'quote_cache', '2025-12-29T03:46:00Z'::timestamptz, 'price', 2480.00, 'fixture-engine-1', '{"consensus": 66.0}'::jsonb),
  ('TCS',      '2025-12-29', 5,     null, null,         '2025-12-29T03:46:00Z'::timestamptz, 'price', 3800.00, 'fixture-engine-1', '{"consensus": 69.5}'::jsonb),
  ('TCS',      '2025-12-29', 21,  3822.10, 'quote_cache', '2025-12-29T03:46:00Z'::timestamptz, 'price', 3800.00, 'fixture-engine-1', '{"consensus": 69.5}'::jsonb),
  ('INFY',     '2025-12-29', 5,   1488.00, 'quote_cache', '2025-12-29T03:46:00Z'::timestamptz, 'total', 1495.00, 'fixture-engine-1', '{"consensus": 54.0}'::jsonb),
  ('INFY',     '2025-12-29', 21,  1511.40, 'quote_cache', '2025-12-29T03:46:00Z'::timestamptz, 'total', 1495.00, 'fixture-engine-1', '{"consensus": 54.0}'::jsonb),
  ('HDFCBANK', '2025-12-29', 5,   1645.00, 'quote_cache', '2025-12-29T03:46:00Z'::timestamptz, 'price', 1660.00, 'fixture-engine-1', '{"consensus": 60.5}'::jsonb),
  ('SBIN',     '2025-12-29', 5,    815.10, 'quote_cache', '2025-12-29T03:46:00Z'::timestamptz, 'price',  822.00, 'fixture-engine-1', '{"consensus": 39.5}'::jsonb),
  ('TATAMOTORS','2025-12-29', 5,   985.30, 'quote_cache', '2025-12-29T03:46:00Z'::timestamptz, 'price',  992.00, 'fixture-engine-1', '{"consensus": 36.0}'::jsonb),
  ('LT',       '2025-12-29', 21,  3644.90, 'quote_cache', '2025-12-29T03:46:00Z'::timestamptz, 'total', 3590.00, 'fixture-engine-1', '{"consensus": 59.5}'::jsonb);

-- ── 12. the counts this fixture promises ────────────────────────
do $$
declare
  expected constant jsonb := '{
    "users": 3,
    "alerts": 5,
    "alerts_triggers": 7,
    "alerts_events": 11,
    "alerts_rate_limit": 4,
    "alerts_preferences": 2,
    "alert_runs": 6,
    "user_visit_state": 9,
    "verdicts_produced": 13,
    "verdicts_refused": 8,
    "verdicts_meta": 1,
    "verdict_outcomes": 10
  }'::jsonb;
  t text;
  n bigint;
  bad text := '';
begin
  foreach t in array (select array_agg(k order by k) from jsonb_object_keys(expected) k) loop
    execute format('select count(*) from public.%I', t) into n;
    if n <> (expected ->> t)::bigint then
      bad := bad || format(' %s: expected %s, found %s;', t, expected ->> t, n);
    end if;
  end loop;
  if bad <> '' then
    raise exception 'selftest fixture row counts are wrong:%', bad;
  end if;
  raise notice 'selftest fixture verified: % table(s) at their promised counts',
    (select count(*) from jsonb_object_keys(expected));
end
$$;

commit;
