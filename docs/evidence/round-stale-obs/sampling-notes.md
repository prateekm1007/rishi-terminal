# round-stale-obs — sampling notes: why the two §5 SQL reads are OWNER_ACTION, and what was measured instead

Branch `docs/staleobs-p0-timestamp-diagnosis` (token `staleobs`), base `beb60e93`. Live probes 2026-12-31 08:51Z and 15:57Z UTC; API captures + write-up 2027-01-01 UTC (session builder lane, the work spanned midnight).
All statements here are labeled: **measured** (raw output in this folder or named elsewhere), **inferred** (reasoning), **OWNER_ACTION** (owner must run).

## 1. DB access from the builder sandbox: NOT AVAILABLE (measured)

Checked, in order:

1. **Local env vars** — a scan of this machine's process environment for `SUPABASE*`, `SUPA*`, `POSTGRES*`, `PG*`, `DATABASE_URL`, `RISHI*`, `CRON_SECRET` found **zero matches** (measured: `_envcheck` scan, 2026-12-31; nothing named, nothing to list).
2. **Committed / local `.env`** — the worktree root contains only `.env.example` (all values empty); no `.env`, `.env.local`, `.env.production` (measured: directory listing).
3. **Repo scripts that shell out to psql** — none. Every DB path in the repo is HTTP: the Supabase JS client (`lib/db/supabase.ts`, `lib/services/supabaseAdmin.ts`) or the Supabase Management API (`scripts/phase6Battery.ts:243-247` — `POST https://api.supabase.com/v1/projects/mwkreqcbgpjqcpctwllf/database/query` with a `SUPABASE_PAT` bearer). No psql binary on PATH either (measured: `Get-Command psql` → not found).

### The exact missing credentials (OWNER_ACTION input)

| Credential | Where it lives (measured/repo-recorded) | What it unlocks |
| --- | --- | --- |
| `SUPABASE_SERVICE_ROLE_KEY` | GitHub environment secrets `staging` + `filings-ingest` (`.github/workflows/filings-ingest.yml:11`, `docs/PRODUCTION_SLO_AND_RECOVERY.md:26` names both) and the ECS task definition (`rishi-terminal/runtime-*` Secrets Manager, `docs/FOUNDER_DECISIONS.md:62` OA-7); **values not enumerable via the GitHub API** (secrets are name-hidden; the env variable lists on both environments returned `{"variables":[],"total_count":0}` — secrets are not variables) | service-role reads: bypasses the `quote_cache` RLS deny-all (migration 016:33-35), can read `quote_cache` (query 2) and — via the Supabase Postgres connection or SQL editor — `cron.job` (query 1) |
| `SUPABASE_URL` | same locations as above | the connection base (public mirror `NEXT_PUBLIC_SUPABASE_URL` = `https://mwkreqcbgpjqcpctwllf.supabase.co` is in the repo variables — raw: `repo-variables.json` in this folder — but the public URL without the service-role key gets the anon role only) |
| `SUPABASE_PAT` (Supabase Management API personal access token) | owner-held; used by `scripts/phase6Battery.ts:49` (`SUPABASE_PAT ?? SUPABASE_MGMT_PAT`, project ref default `mwkreqcbgpjqcpctwllf` at :50) | the `database/query` endpoint — both §5 queries in one HTTP call |

### Why the keys that ARE locally visible don't suffice (measured)

- `NEXT_PUBLIC_SUPABASE_ANON_KEY` = `sb_publishable__PwOTbnzmbFJBwaqf73QUg_3qYTdUx9` (repo variable, raw: `repo-variables.json` in this folder) is the **public** publishable key. With it, PostgREST exposes only the `public` schema under RLS as the `anon` role:
  - `quote_cache`: `alter table quote_cache enable row level security;` with **no policies on purpose — deny-all for anon/authenticated, reads and writes go through the service role only** (`lib/db/migrations/016_quote_cache.sql:33-35` comment; :35 the ALTER; :67 the companion `revoke execute ... from anon, authenticated`). A anon-key `SELECT` would return **0 rows**, not data.
  - `cron.job` lives in the `cron` schema of the pg_cron extension — not in PostgREST's exposed schemas at all. Query 1 has no HTTP path with any locally-held credential.
- Conclusion: **both §5 queries are marked OWNER_ACTION** with the exact run paths in `cron-job-row.txt` (three alternative paths: Supabase SQL editor / service-role psql / Management API PAT) and `quote-cache-samples.tsv` (in-session 6×30 s sampling grid + decision rule).

## 2. What was measured instead (raw, this round)

| File | Content | When |
| --- | --- | --- |
| `live-probes.txt` (series A) | ECS host `POST /api/prices/batch` quick set ×4, 30 s apart + `/api/health` + `/api/version`: `lastPriceIngestAt` 08:50:12Z → 08:51:22Z → 08:52:09Z (gaps 70 s, 47 s — the per-minute lane is alive and writing, mirroring #707 §3.1's measured 47-71 s); BANKBARODA served CACHED at observedAt 08:50:49 (fresh) then, 33 s later, CACHED at 08:25:58 (26.2 min old) — the regression-to-older-observation shape of `ecs-row-oscillation.txt`; INFY served CACHED with a 08:45:24 observation (5.6 min old, fresh row) — the P0 shape at moderate age. | 2026-12-31 08:51-08:52Z (in-session) |
| `live-probes.txt` (series B, appended) | same probes post-close: ingestion frozen at 11:39:23Z; `quoteCache.equities` fresh 0/898; last in-session observations RELIANCE 09:00:33Z / SBIN 08:36:58Z / INFY 09:08:53Z / BANKBARODA 08:55:54Z; the ECS host now serves `5794bfb2` (per `/api/version` in the file — the deploy head at probe time). | 2026-12-31 15:57-15:58Z (post-close) |
| `live-probes.mjs` | the exact probe script (series is reproducible: `node docs/evidence/round-stale-obs/live-probes.mjs` from a worktree root; read-only, no secrets, public endpoints only). | — |
| `repo-variables.json` | raw `gh api` capture: the full repo-variable inventory (4 variables: `LICENCE_SAFE_INGEST_ENABLED=true`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_SUPABASE_URL`, `RISHI_BASE_URL` = the ECS origin — the target of the manual warm lane per `.github/workflows/quotes-warm.yml:47`) and the 404 body for a direct GET of `FILINGS_INGEST_ENABLED` (the variable is ABSENT — the cause of the filings-ingest scheduled skips, reported verbatim in `docs/diagnosis/round-stale-obs/diagnosis.md` §6). | 2026-12-31 |
| `filings-ingest-runs.json` | raw `gh api` capture: the two scheduled runs the owner reported (52650254429, 52872236989) with their full `jobs` arrays — both `status: completed`, `conclusion: skipped`, jobs `probe` + `store` both `skipped`. | 2026-12-31 |

## 3. The two owner reads (recap, one line each)

- **Query 1** (`cron-job-row.txt`): `select jobname, schedule, command from cron.job where jobname = 'quotes-warm';` — read-only; the `command` URL is the value that splits hypothesis H1 (lane → demoted Vercel host) from H2 (lane → ECS; frozen writer is Vercel residual traffic).
- **Query 2** (`quote-cache-samples.tsv`): `select symbol, observed_at, refreshed_at from quote_cache where symbol in ('RELIANCE','SBIN','INFY','BANKBARODA') order by symbol;` — 6 times, ~30 s apart, in-session; the decision rule is in the sheet.

Both reads need only the service-role credentials or a management PAT (the §1 table). No write of any kind is requested by this branch.
