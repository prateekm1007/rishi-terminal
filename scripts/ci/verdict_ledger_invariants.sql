-- ============================================================
-- verdict-ledger invariants (C22, migration 037) — real-Postgres proof
-- ============================================================
-- CI runs this on the Postgres 16 harness after migrations 001…037.
-- It proves, with seeded rows:
--   V1. UPDATE of a verdicts_produced row is rejected for service_role
--       (the role the server actually holds — it bypasses RLS, so the
--       trigger is the only guard).
--   V2. DELETE of a verdicts_produced row is rejected for service_role.
--   V3. The idempotent re-INSERT (same symbol+ist_date) is IGNORED —
--       one verdict per symbol per IST day, the first write stands
--       (C22: "writes ignore conflicts").
--   V4. UPDATE/DELETE of a verdict_outcomes row is rejected.
--   V5. A second outcome INSERT for the same (symbol, ist_date,
--       horizon) is ignored — the first measurement stands.
--   V6. A NULL forward_price outcome INSERTS fine — losses and missing
--       results are kept (C22), never deleted to look better.
--   V7. verdicts_meta stays mutable (disclosure, not a scored
--       judgment — the warmer's designed write path).

\set ON_ERROR_STOP on

\echo '── seed: one verdict row as service_role'
insert into public.verdicts_produced
  (symbol, ist_date, name, consensus, category, data_quality, field_sources,
   field_values, engine_version, fundamentals_source, baseline_price,
   baseline_source, baseline_observed_at, produced_at)
values
  ('TCS', '2026-12-23', 'Tata Consultancy', 62.5, 'Positive', 'live',
   '{"pe":"live"}'::jsonb,
   '{"pe":25.0}'::jsonb, 'rishi-merit-v1', 'nse-transport', 3800.50,
   'yahoo-bulk', now() - interval '1 hour', now() - interval '1 hour');

\echo '── V1: UPDATE of a verdict row is rejected for service_role'
do $$
begin
  begin
    update public.verdicts_produced set consensus = 99 where symbol = 'TCS';
    raise exception 'V1 FAILED: the UPDATE went through';
  exception
    when check_violation then null; -- the trigger raised: pass
  end;
end $$;

\echo '── V2: DELETE of a verdict row is rejected for service_role'
do $$
begin
  begin
    delete from public.verdicts_produced where symbol = 'TCS';
    raise exception 'V2 FAILED: the DELETE went through';
  exception
    when check_violation then null;
  end;
end $$;

\echo '── V3: a same-day re-INSERT is IGNORED (first write stands)'
insert into public.verdicts_produced
  (symbol, ist_date, name, consensus, category, data_quality, field_sources,
   field_values, engine_version, fundamentals_source, produced_at)
values
  ('TCS', '2026-12-23', 'Tata Consultancy', 99.9, 'Bullish', 'live',
   '{"pe":"live"}'::jsonb, '{"pe":99}'::jsonb, 'rishi-merit-v1',
   'nse-transport', now())
on conflict (symbol, ist_date) do nothing;

do $$
declare c numeric; v numeric;
begin
  select consensus into c, (field_values->>'pe')::numeric into v
  from public.verdicts_produced where symbol = 'TCS' and ist_date = '2026-12-23';
  if c <> 62.5 or v <> 25.0 then
    raise exception 'V3 FAILED: the re-INSERT rewrote the day''s verdict (consensus=%, pe=%)', c, v;
  end if;
end $$;

\echo '── V4: UPDATE/DELETE of a verdict_outcomes row is rejected'
insert into public.verdict_outcomes
  (symbol, ist_date, horizon_b_days, forward_price, forward_source,
   return_basis, baseline_price, engine_version, inputs)
values
  ('TCS', '2026-12-23', 5, 3950.25, 'yahoo-bulk', 'price', 3800.50,
   'rishi-merit-v1', '{"pe":25.0}'::jsonb);

do $$
begin
  begin
    update public.verdict_outcomes set forward_price = 9999 where symbol = 'TCS';
    raise exception 'V4a FAILED: the outcome UPDATE went through';
  exception
    when check_violation then null;
  end;
  begin
    delete from public.verdict_outcomes where symbol = 'TCS';
    raise exception 'V4b FAILED: the outcome DELETE went through';
  exception
    when check_violation then null;
  end;
end $$;

\echo '── V5: a duplicate outcome (same verdict, same horizon) is IGNORED'
insert into public.verdict_outcomes
  (symbol, ist_date, horizon_b_days, forward_price, forward_source,
   return_basis, baseline_price, engine_version, inputs)
values
  ('TCS', '2026-12-23', 5, 8888.00, 'yahoo-bulk', 'price', 3800.50,
   'rishi-merit-v1', '{"pe":25.0}'::jsonb)
on conflict (symbol, ist_date, horizon_b_days) do nothing;

do $$
declare p numeric;
begin
  select forward_price into p from public.verdict_outcomes
  where symbol = 'TCS' and ist_date = '2026-12-23' and horizon_b_days = 5;
  if p <> 3950.25 then
    raise exception 'V5 FAILED: the duplicate outcome rewrote the measurement (%)', p;
  end if;
end $$;

\echo '── V6: a NULL forward_price outcome is KEPT (missing results stay)'
insert into public.verdict_outcomes
  (symbol, ist_date, horizon_b_days, forward_price, forward_source,
   return_basis, baseline_price, engine_version, inputs)
values
  ('TCS', '2026-12-23', 10, null, null, 'price', 3800.50,
   'rishi-merit-v1', '{"pe":25.0}'::jsonb);

do $$
declare n int;
begin
  select count(*) into n from public.verdict_outcomes where symbol = 'TCS';
  if n <> 2 then
    raise exception 'V6 FAILED: expected 2 outcome rows (measured + missing), got %', n;
  end if;
end $$;

\echo '── V7: verdicts_meta stays mutable (disclosure, not judgment)'
insert into public.verdicts_meta (id, candidate_set, last_run_at, last_outcome)
values (1, '["TCS"]'::jsonb, now(), '{"produced":1}'::jsonb)
on conflict (id) do update set last_run_at = now();

update public.verdicts_meta set last_run_at = now() where id = 1;

\echo '── verdict-ledger invariants: ALL PASS'
