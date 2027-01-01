-- 046_quote_cache_observed_at_monotonic.sql
--
-- #707 permanent freshness fix (2027-01-01): a stale upstream observation
-- must never regress a fresher stored observed_at.
--
-- Evidence (docs/evidence/round-warm-cadence/ecs-row-oscillation.txt,
-- PR #707): a writer lands rows about every minute with a FRESH refreshed_at
-- but a FROZEN/OLDER observed_at (e.g. RELIANCE reverting to 04:26:11Z within
-- ~90 s of a fresh 05:35Z write). The leading hypothesis is the out-of-band
-- per-minute pg_cron job posting to a host whose Yahoo egress returns frozen
-- regularMarketTime stamps. The exact writer/host is an owner-only
-- cron.job read, but the shared quote_cache table is the convergence point
-- for EVERY writer (ECS warmer, Vercel fallback, pg_cron target, service
-- role). Enforcing freshest-observation-wins HERE protects all of them
-- regardless of which deployed code or host performs the upsert.
--
-- refreshed_at is intentionally left to the writer: it records when our
-- pipeline last touched the row and must keep advancing. Health/freshness
-- age is anchored on observed_at only (migration 022), so preserving the
-- fresher observed_at is what keeps the rendered observation honest.
--
-- ADDITIVE ONLY: one function + one trigger; no column changes, no RLS
-- change. Re-running is a safe no-op (create or replace / drop trigger if
-- exists then create).

create or replace function public.quote_cache_observed_at_monotonic()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  -- A writer that could not determine an upstream observation time must not
  -- erase a previously known observation (Rule 16 / C35: null is not newer).
  if new.observed_at is null then
    new.observed_at := old.observed_at;
  -- An older upstream stamp (the frozen-egress regression) must not replace
  -- the fresher stamp already stored. Equal timestamps pass through.
  elsif old.observed_at is not null and new.observed_at < old.observed_at then
    new.observed_at := old.observed_at;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_quote_cache_observed_at_monotonic on public.quote_cache;

create trigger trg_quote_cache_observed_at_monotonic
  before update of observed_at
  on public.quote_cache
  for each row
  execute function public.quote_cache_observed_at_monotonic();
