-- 042_licence_safe_observations.sql — licence-safe ingestion lane
-- (c3aa9bc6, 2026-12-25): GitHub Actions -> Supabase observations for
-- feeds whose data licence is recorded in lib/licensing.ts
-- FEED_LICENCE_REGISTER (Frankfurter/ECB FX reference, FRED yields,
-- World Bank macro, CoinMarketCap when keyed, GLEIF LEI identity).
--
-- DEPLOY_ORDER: apply 042 before deploying the licence-safe lane
-- (scripts/ingest/licenceSafe.ts --store and the status route read
-- these tables; a missing table fails closed, never fabricates).
-- Reserved above max(main=041, all open PRs checked 2026-12-25: none
-- carry a migration) per C28.
--
-- ADDITIVE ONLY. licence_safe_observations is insert-only by
-- construction: the writer upserts with ON CONFLICT DO NOTHING
-- (first write wins, upstream timestamps preserved verbatim), and
-- UPDATE/DELETE/TRUNCATE are revoked from every app role below.
-- licence_safe_ingest_runs is the append-only attempt log the
-- freshness verdicts (lib/ingest/freshness.ts) are measured from.
--
-- RLS deny-all for anon/authenticated (same pattern as 016/033/040/
-- 041): no policies on purpose; the service role is the only writer.
-- No user data in either table.
--
-- ROLLBACK: drop both tables (licence_safe_observations,
-- licence_safe_ingest_runs). Nothing pre-042 exists in them, the
-- lane reverts to honest UNAVAILABLE/MISSING verdicts, and no other
-- surface depends on these tables.

create table if not exists licence_safe_observations (
  feed_id     text not null,
  symbol      text not null check (length(symbol) between 1 and 128),
  period      text not null check (length(period) between 1 and 64),
  -- Null only for identity rows (GLEIF); a yield/price row always sets it.
  value       numeric,
  unit        text not null default '',
  currency    text,
  -- Upstream observation time; never the fetch time (C35).
  observed_at timestamptz,
  fetched_at  timestamptz not null,
  source      text not null,
  attribution text not null,
  attributes  jsonb not null default '{}'::jsonb,
  primary key (feed_id, symbol, period)
);

create index if not exists licence_safe_obs_fetched_idx
  on licence_safe_observations (feed_id, fetched_at desc);

create table if not exists licence_safe_ingest_runs (
  id          uuid primary key default gen_random_uuid(),
  feed_id     text not null,
  status      text not null check (status in ('success', 'partial', 'failed', 'not_configured')),
  rows_stored  integer not null default 0 check (rows_stored >= 0),
  rows_skipped integer not null default 0 check (rows_skipped >= 0),
  reason      text,
  started_at  timestamptz not null,
  finished_at timestamptz not null default now()
);

create index if not exists licence_safe_runs_feed_idx
  on licence_safe_ingest_runs (feed_id, finished_at desc);

alter table licence_safe_observations enable row level security;
alter table licence_safe_ingest_runs enable row level security;

revoke all on licence_safe_observations, licence_safe_ingest_runs from public, anon, authenticated;
revoke update, delete, truncate on licence_safe_observations, licence_safe_ingest_runs from service_role;
