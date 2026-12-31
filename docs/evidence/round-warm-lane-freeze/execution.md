# Warm-lane freeze — §5 diagnosis executed, interim fix applied (2026-12-31)

Task token: `quotes-lane-freeze`. Session: `[steward-31f9]`. Founder order
2026-12-31 item 4: run the two read-only SQL queries from #707 proposal §5,
identify the writer, fix it before any EventBridge schedule change.
All SQL executed read-only except the one documented `cron.alter_job` below.

## 1. Read 1 — the pg_cron lane (cron.job)

```sql
select jobid, jobname, schedule, active, command from cron.job order by jobid;
```

One row (the #707 §5 hypothesis named `quotes-warm`; the actual jobname is
`quotes-warm-rotating`):

| jobid | jobname | schedule | active (before) | command |
| --- | --- | --- | --- | --- |
| 6 | quotes-warm-rotating | `* 3-10 * * 1-5` | true | `SELECT net.http_post('https://rishi-terminal.vercel.app/api/ingest/quotes-warm?rotate=1&of=15', '{}'::jsonb, NULL::jsonb, '{"Authorization": "Bearer <redacted — a 40-char secret accepted by the VERCEL host>"}'::jsonb, 120000);` |

**The lane still posts to the demoted Vercel host**, every minute,
03:00-10:59 UTC Mon-Fri — the cutover (2026-12-28, EventBridge `rishi-warm`
primary) never repointed it.

## 2. Read 2 — quote_cache sampling (7 samples, 30 s apart, 08:46:24-08:49:34Z)

```sql
select symbol, observed_at, refreshed_at from quote_cache
where symbol in ('RELIANCE','SBIN','INFY','BANKBARODA') order by symbol;
```

Raw rows: `docs/evidence/round-warm-lane-freeze/samples-before.txt` and
`samples-after.txt` (this PR). The §5 signature, measured:

- BANKBARODA `observed_at` frozen at `08:25:58+00` across all 7 samples while
  `refreshed_at` advanced `08:45:13 → 08:47:15 → 08:49:14`.
- RELIANCE was FRESH (`observed 08:47:53`, written by the ECS host at
  `08:47:59`) at sample 6, then sample 7 (08:49:34) shows it REVERTED to the
  frozen `08:14:26+00` — and RELIANCE, SBIN and BANKBARODA all carry the SAME
  `refreshed_at` `08:49:14.365` (one batch write, one millisecond): the
  per-minute lane overwrote three fresh/stale rows with Vercel-sourced frozen
  observations within ~90 s of the ECS host's own fresh write. Exactly the
  §5 predicted behavior ("reverted to the frozen stamp within ~90 s").
- INFY stayed fresh throughout (ECS-host refetches; `observed_at` seconds
  behind `refreshed_at`).

## 3. Production corroboration (same window)

`post-deploy-smoke` run 52933922672 (the 50635eba deploy, 08:46-08:50Z) failed:

```
FAIL  version — live sha 5794bfb2aac0 != expected 50635eba3c2d
FAIL  bare-cache render-freshness /stock/SBIN — open session: a 17-minute-old observation line (must be ≤15)
FAIL  bare-cache render-freshness /stock/BANKBARODA — open session: a 17-minute-old observation line (must be ≤15)
```

The "17-minute-old" lines are the frozen stamps this lane writes — the smoke's
15-minute rule cannot pass while the lane is active, independent of cadence
(#707 §5's conclusion, now measured).

## 4. The interim fix — disable the lane (executed 2026-12-31T08:58-08:59Z, bounded by the lane's last batch write 08:58:14.803 and the post-disable sampling start 08:59:11Z)

The COMPLETE fix is repointing the lane at the ECS origin (#707 §5: "which
host it posts to decides the fix"), but the lane's embedded Bearer is the
Vercel-era secret: a direct probe returned `HTTP 401 {"error":"Unauthorized"}`
against `https://ri-...ecs.ap-southeast-2.on.aws/api/ingest/quotes-warm`.
The ECS-accepted value is the repository secret `QUOTES_WARM_SECRET` (proof:
GitHub Actions `quotes-warm` run 52934084614 against the ECS origin completed
`success`, all 6 slices HTTP 200, 08:47-08:57Z) — a value this session cannot
read (rule 33: no local vault; write-only secrets API).

Stopping the C1/C35 violation (a fresh `refreshed_at` stamped over a frozen
`observed_at`, served as CACHED) could not wait for the token:

```sql
select cron.alter_job(job_id => 6, active => false);
-- => [{"alter_job":""}]
select jobid, jobname, active from cron.job where jobid = 6;
-- => [{"jobid":6,"jobname":"quotes-warm-rotating",...,"active":false}]
```

Post-disable verification (6 samples, 08:59:42-09:02Z, `samples-after.txt`):
the frozen rows' `refreshed_at` stays pinned at the lane's last write
(`08:58:14.803`) — the every-minute batch writes STOPPED; the only new writes
are ECS-host refetches carrying fresh observation+refresh pairs seconds apart
(INFY `09:01:24/09:01:28`, RELIANCE `09:00:33/09:00:38`) — the healthy
pattern. `/api/health` equities fresh at sampling start: 761/898.

Fully reversible (§6). Coverage note: the EventBridge primary lane already
refreshes all 6 slices every 15 minutes; the per-minute lane swept the same
universe once per 15 minutes (1/15 per call) — cadence is preserved by EB,
with fresh observations; the between-ticks render age is the honest staleness
#707 §6.2 measures (worst case 16.2-17.3 min at today's 15-min spacing), a
SCHEDULE decision that stays with the founder per the #707 PROPOSAL.

## 5. Completion (OWNER_ACTION — needs one secret value)

Repoint, once the ECS-accepted `QUOTES_WARM_SECRET` value is provided (or run
by the founder):

```sql
select cron.alter_job(
  job_id => 6,
  command => 'SELECT net.http_post(''https://ri-2ee86e92ce714a90a2695afa519769ee.ecs.ap-southeast-2.on.aws/api/ingest/quotes-warm?rotate=1&of=15'', ''{}''::jsonb, NULL::jsonb, jsonb_build_object(''Authorization'', ''Bearer '' || ''<ECS-accepted QUOTES_WARM_SECRET>''), 120000);',
  active => true
);
```

Then verify: `cron.job` readback, two minutes of §2 sampling showing
`observed_at` advancing with `refreshed_at`, and the §5 three-probe sequence
(no revert within 90 s of a fresh write).

## 6. Rollback

```sql
select cron.alter_job(job_id => 6, active => true);
```

restores the exact prior state (command unchanged by the disable).
