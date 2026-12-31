# Round warm-cadence - a warm-lane schedule at <= 10-minute spacing that keeps render freshness under the 15-minute rule - measured, PROPOSAL only

**PROPOSAL - no schedule was changed.** Nothing in this round touches AWS, the workflows, the smoke or any contract. The schedule change itself is an `OWNER_ACTION` with the exact AWS CLI commands in section 8.

- Token `warm-cadence-proposal` - branch `docs/warm-cadence-proposal` - docs only.
- `origin/main` checked: `3b8de957f59308dea4716a16c640f80f4bf94c34` (every file:line is at that SHA). Hosts probed on 2026-12-31: the ECS host (the smoke's target, `RISHI_BASE_URL`, serving `3b8de957`, `aws-ecs`) and the Vercel fallback (`https://rishi-terminal.vercel.app`, serving `3739548a`, `host vercel`); each number names its host.
- Raw companions in this folder: `quotes-warm-runs.txt` (GitHub run history), `health-samples.txt` (`lastPriceIngestAt` trace), `smoke-freshness-lines.txt` (two smoke runs), `observed-age-probes.txt` (Vercel host + a Yahoo sample), `ecs-row-oscillation.txt` (ECS host).
- Every number below carries its source; anything not read from the repo or measured in this round is marked UNVERIFIED. ASCII only (`<=`, `x`).

## 1. The binding constraint (C9) - not to be traded away

- `scripts/ci/postDeploySmoke.mjs:166` at `3b8de957`: `const STALE_AFTER_MS = 15 * 60 * 1000;`. The rule computes `const ageMin = Math.round((nowMs - l.ms) / 60000);` (:865) from the observation line rendered in the page (`Thu 31 Dec, 09:19 IST`) and fails when `nowMs - l.ms > STALE_AFTER_MS` (:866) with `open session: a ${ageMin}-minute-old observation line (must be <=15)` (:869). It is unchanged by this proposal.
- The smoke targets the ECS host: `.github/workflows/post-deploy-smoke.yml:63` and `scripts/ci/postDeploySmoke.mjs:109-111` (`RISHI_BASE_URL`, else the canonical ECS origin).

## 2. The current warm lane - the recorded cron expressions

The expressions are in the repo (two places, same strings):

- `docs/FOUNDER_DECISIONS.md:63` (row OA-8): "`warm-a` cron(45 3 ? * MON-FRI *) = 09:15 IST open tick; `warm-b` cron(0,15,30,45 4-9 ? * MON-FRI *) = every 15 min 04:00-09:45 UTC; `warm-c` cron(0 10 ? * MON-FRI *) = 10:00 UTC / 15:30 IST close tick - 26 ticks/day, each running all 6 slices paced ~75 s apart."
- `.github/workflows/warm-aws-probe.yml:503` (the create loop; introduced in commit `86d34a30`), timezone `Etc/UTC` (:513), `FlexibleTimeWindow` `Mode: OFF` (:515), `RetryPolicy` `MaximumRetryAttempts: 0` (:532). The GitHub `schedule:` cron in `quotes-warm.yml` was removed in commit `8cc6f0ae`; the workflow is `workflow_dispatch` only (`.github/workflows/quotes-warm.yml:24-37`).
- Cutover record `docs/FOUNDER_DECISIONS.md:66-70`: the rule set is the in-session warmer from 2026-12-28T19:29Z (OA-8: `list-schedules` 19:29:54Z, all three `State: ENABLED`, ARNs `arn:aws:scheduler:ap-southeast-2:182056672179:schedule/rishi-warm/warm-a|b|c`).
- UNVERIFIED: the live expressions and states in AWS today (no AWS credentials in this sandbox; the last read on record is OA-8's 2026-12-28 list).

Spacing today: 03:45 -> 04:00 is 15 min, then 15 min to 09:45, then 15 min to 10:00. **26 ticks, 15-minute spacing.**

The tick's command (`.github/workflows/warm-aws-probe.yml:223-275`, the registered warm-loop task): 6 x `POST {BASE}/api/ingest/quotes-warm?slice=k&of=6` to the public ECS URL (:85, :238), `setTimeout(r, 75000)` between slices (:235), `AbortSignal.timeout(300000)` per slice (:241), `process.exit(r.status)` on the first non-200 (:245) - the remaining slices of that tick are skipped; then two non-fatal legs `index-strip` and `fundamentals` with `CRON_SECRET` (:259-272); `RESULT warmloop complete 6/6 http=200` on success (:273).

A second, per-minute lane exists in code: the route docblock (`app/api/ingest/quotes-warm/route.ts:15-17`: "The production pg_cron job fires every minute with rotate=1&of=15") and `lib/db/migrations/030_quotes_warm_minute_pin.sql:14, :33, :42, :56-58` (the job is registered out-of-band; its URL is not in the repo - UNVERIFIED which host it posts to).

## 3. Measured spacing and duration

### 3.1 Spacing - `lastPriceIngestAt` (the `quotes_warm` ingestion stamp, DB-level, read via `/api/health` on the Vercel host)

| Sample set | Values | Source |
| --- | --- | --- |
| Reported in the brief | 04:06:23Z, 04:09:10Z, 04:47:17Z (gaps 167 s, 38 min 07 s) | founder direction; not re-traceable to a log this round (UNVERIFIED) |
| This round, 05:10:53-05:32:26Z, one GET every 20 s | 55 samples, 20 distinct values 05:10:23Z -> 05:32:21Z; 18 consecutive gaps **47-71 s** (median 64 s, mean 60.2 s) | `health-samples.txt` |
| Smokes | ticker line `09:19 IST` at 04:04:34Z (run 52898445918) and `09:59 IST` at 04:44:34Z (run 52903428499), each `16-minute-old ... (must be <=15)` on 6 checks | `smoke-freshness-lines.txt` |

One 228-s gap (05:10:23 -> 05:14:11) coincides with the sampler's own restart and is not evidence of a stalled lane. **The warm invocations already land about every minute**, not every 15.

### 3.2 Duration - GitHub Actions `quotes-warm.yml` run history

`GET .../actions/workflows/quotes-warm.yml/runs` (`quotes-warm-runs.txt`; duration = `updated_at - created_at`):

| Group | Runs | Duration | Notes |
| --- | --- | --- | --- |
| Last 15 runs (any branch) | 52330153581 success 491 s; 52313940127 success 493 s; four failures at 12-27 s; six arena `push` runs at 0 s | - | the two successes are forced manual dispatches on 2026-12-28 (`force=true`, 8 legs; OA-7 in `docs/FOUNDER_DECISIONS.md:62`) |
| Successful `schedule` runs on `main` (100 newest runs) | n = 28 | **382-454 s, median 384 s** | last one 51768956267 on 2026-12-25T10:15:34Z (385 s); every scheduled run from 2026-12-28 on failed in 12-27 s (auth), then the cron was removed |
| Successful `workflow_dispatch` on `main` | n = 3 | 388 s, 491 s, 493 s | - |

The workflow sleeps `sleep 75` between its 6 slices (`.github/workflows/quotes-warm.yml:81-82`) = 375 s of the total, so the measured 382-454 s is **375 s of pacing + 7-79 s of work** (median 9 s) for index-strip + 6 slices + the fundamentals leg.

### 3.3 What one warm invocation does (from the code)

| Step | Upstream work | Evidence @ 3b8de957 |
| --- | --- | --- |
| Equity slice (~150 of the 898-symbol universe for `of=6`; universe size from `/api/health` `total: 898`, slice size from OA-7's slice-0 body) | rows stale beyond the 60-s in-session TTL are claimed (`try_quote_cache_refresh`, 30-s claim) and refetched in one Yahoo bulk sweep: spark groups of 20, pool of 8, 8-s timeout per call; per-symbol chart fallback for symbols spark omits | `app/api/ingest/quotes-warm/route.ts:123-171`; `lib/quoteCache.ts:272-281`; `lib/marketHours.ts:129`; `lib/nse/bulkFetch.ts:76-77, :111-120, :167-168, :209-213` |
| Non-equity tiles | one point fetch per tile when stale (19 tiles per `/api/health`) | route `:182-191`; `lib/quotePath.ts` `nonEquityTileSymbols` |
| Quick set - `RELIANCE, SBIN, BANKBARODA, TCS, INFY, ITC, HDFCBANK` - every invocation | one bulk call | route `:202-217`; `lib/quotePath.ts:92-97` |
| `revalidatePath` x 9 + self-pings x 9 (20-s abort each, parallel) - every invocation | internal GETs, not upstream | route `:233-273` |
| Movers, verdicts | NSE movers + fallback; Screener.in / Yahoo+NSE for the candidate set, refusal backoff windows | route `:283, :300`; `lib/movers/nse.ts:54, :283`; `lib/verdicts/warm.ts:67-74` |
| Fundamentals overlay (fire-and-forget) | 12 symbols per batch, min 60-s gap | route `:143`; `lib/screener/liveOverlay.ts:38-40` |
| Platform bound | `maxDuration = 60` per invocation | route `:65` |

The route has **no rate limit and no backoff of its own**; the only spacing is the loop's 75 s. The workflow comment records why: "Back-to-back slices measured ~17% upstream 429 misses (Yahoo free tier throttles the burst)" (`.github/workflows/quotes-warm.yml:76-80`).

**Overlap:** the loop and the route have no mutex. Two concurrent invocations never bulk-fetch the same symbol twice - the DB claim decides one winner (`lib/quoteCache.ts:272-281`; the GitHub lane relies on the same mechanism, `.github/workflows/quotes-warm.yml:41`) - but the quick set, tiles, movers, verdicts, the 9 revalidations/pings and the overlay run once per invocation regardless. The GitHub lane serializes with `concurrency: group: quotes-warm` (:39-41); the EventBridge tick has no such guard (`warm-aws-probe.yml:233-250`). At 15-minute spacing EB ticks cannot overlap each other (375 s + legs); they do overlap the per-minute lane constantly.

### 3.4 Is the GitHub-hosted lane's duration comparable to the EventBridge lane?

Yes for the server work, with two caveats. Both lanes run the same 6 slices 75 s apart against the same public ECS URL (`quotes-warm.yml:47, :69, :86` vs `warm-aws-probe.yml:85, :238`), so the handler runs in the live service task in both cases. They differ in (1) the client - a GitHub runner vs an ECS one-off task (both via the public ALB) - and in Fargate/runner start-up, and (2) leg order - GitHub runs index-strip first, the EB loop runs the two legs after the slices. The EB loop logs per-slice `ms=` (:244) to CloudWatch, which this sandbox cannot read: **the EB tick's own duration is UNVERIFIED**; the GitHub 382-454 s is an upper-bound proxy with identical pacing.

## 4. Provider rate limits - only what the repo documents

- **Yahoo Finance's limits are undocumented in this repo.** No number exists: `lib/licensing.ts` has no Yahoo row at all (0 lines mention Yahoo); `docs/DATA_PROVIDER_MATRIX.md:16` says only "Yahoo chart/quote ... delayed snapshot; never labelled realtime", `:63` "Yahoo ToS - no bulk redistribution; derived single-symbol display with attribution", `:90` "Live probes recorded in Phase 5 stand: Yahoo ~95 ms"; `docs/FOUNDER_DECISIONS.md` has no Yahoo limit row.
- The only quantitative note is a comment: "`~17% upstream 429 misses`" for back-to-back slices (`.github/workflows/quotes-warm.yml:76-80`) - a dated observation without the request count it was measured at.
- Observed today (not limits, refusals): CI WebServer output on 2026-12-31 shows `[Yahoo] <symbol>: HTTP 401` x15 and `[NSE] <symbol>: HTTP 403` x15 from GitHub-hosted runners (PR #704's `ci-evidence.txt`); the self-call to `/api/history` from the CI runner was refused **429** x24 by the app's own `data:ip` limiter (`app/api/history/route.ts:133-136`). No live Yahoo 429/503 line appears in the CI logs pulled today.
- From this sandbox, three single GETs of Yahoo's spark endpoint answered `200` in 65-73 ms (`observed-age-probes.txt`); they say nothing about sustained rates.

## 5. The measurement that matters for the 15-minute rule (ECS host, 05:34-05:41Z)

Read `ecs-row-oscillation.txt` (the appended 05:34-05:38Z series, then the 05:38-05:41Z series). On the ECS host, served observation times (`observedAt`; `source yahoo-bulk` unless stated) for the quick-set symbols:

| Probe (UTC) | RELIANCE | SBIN | INFY |
| --- | --- | --- | --- |
| 05:34:56 | 04:26:11 (68.8 min, CACHED) | 05:34:51 (0.1 min, LIVE) | 05:10:00 (24.9 min, CACHED) |
| 05:35:49 | 05:35:44 (0.1 min, LIVE) | 05:34:55 (0.9, CACHED) | 05:35:47 (0.0, LIVE) |
| 05:36:26 | 05:35:44 (0.7, CACHED) | 04:51:57 (44.5 min, CACHED) | 05:35:47 (0.7, CACHED) |
| 05:37:28 | 05:37:01 (0.5, source `yahoo`) | 05:37:28 (0.0, LIVE) | 05:37:04 (0.4, `yahoo`) |
| 05:38:31 | **04:26:11 (72.3 min, CACHED)** | 05:38:30 (0.0, LIVE) | 05:10:00 (28.5, CACHED) |
| 05:38:59 / 05:40:01 / 05:41:04 | 04:26:11 (72.8 / 73.8 / 74.9) | 05:38:30 -> 05:39:59 -> **04:51:57 (49.1)** | 05:10:00 (29.0 / 30.0 / 31.1) |

Three facts, each measured:

1. When the ECS host itself refetches a row, Yahoo answers fresh: `05:34:51`, `05:34:55`, `05:35:44`, `05:37:28`, `05:39:59` - seconds old. Yahoo's own `regularMarketTime` for the same symbols, fetched from this sandbox in the fetcher's exact URL form, was `05:34:02-05:34:07Z` at 05:34:09Z (`observed-age-probes.txt`). Yahoo is not the lag.
2. The shared row for RELIANCE reverted to the **frozen `04:26:11Z` stamp within ~90 s** of the fresh write, and SBIN to `04:51:57Z`; INFY sat at `05:10:00Z` throughout. These are exactly the stamps the Vercel host's own refetches return (five probes at 05:26-05:34Z; at 05:27:12Z every row came back `LIVE` - a refetch landed in that request - with `04:26:11`, `04:51:57`, `05:10:00` - `observed-age-probes.txt`): Yahoo answers that egress with frozen observations, and that host accepts the warm secret (OA-7, `docs/FOUNDER_DECISIONS.md:62`).
3. `lastPriceIngestAt` advanced every 47-71 s the whole time (section 3.1), and `/api/health` read `equities fresh 490-638 of 898` (54.6-71.0 % at 05:10-05:34Z, `health-samples.txt`; the SLO is >= 80 % at `docs/PRODUCTION_SLO_AND_RECOVERY.md:89`).

Conclusion the evidence supports: **today's `16-minute-old` smoke failures are not bounded by the warm cadence.** Something lands rows in the shared cache with a fresh `refreshed_at` and a frozen `observed_at` about every minute, and the ECS host serves them within the 60-s TTL as `CACHED`. A tighter EventBridge schedule re-fetches more often into the same rows and would not change the observation line the smoke reads. The leading hypothesis - the per-minute pg_cron lane posts to the Vercel host, whose Yahoo answers are frozen, and writes those rows into the shared cache - is **UNVERIFIED**: the lane's target URL lives in the database (`cron.job`), not in the repo. Two reads settle it (owner, read-only):

```sql
select jobname, schedule, command from cron.job where jobname = 'quotes-warm';
select symbol, observed_at, refreshed_at from quote_cache where symbol in ('RELIANCE','SBIN','INFY','BANKBARODA') order by symbol;   -- repeat ~every 30 s for 3 minutes
```

If `refreshed_at` advances while `observed_at` stays frozen, the writer is identified by the `command` row; which host it posts to decides the fix (and that fix is a decision for the founder - none is proposed here).

## 6. The proposal - a <= 10-minute EventBridge spacing (PROPOSAL only)

### 6.1 Schedule

Four schedules in group `rishi-warm`, `Etc/UTC`, `FlexibleTimeWindow OFF`, same target as today:

| Schedule | Expression | Change | Ticks |
| --- | --- | --- | --- |
| `warm-a` | `cron(45 3 ? * MON-FRI *)` | unchanged (09:15 IST open tick) | 1 |
| `warm-a2` | `cron(55 3 ? * MON-FRI *)` | **new** - closes the 03:45 -> 04:00 gap | 1 |
| `warm-b` | `cron(0,10,20,30,40,50 4-9 ? * MON-FRI *)` | **changed** from `cron(0,15,30,45 4-9 ? * MON-FRI *)` - 04:00-09:50 | 36 |
| `warm-c` | `cron(0 10 ? * MON-FRI *)` | unchanged (15:30 IST close tick) | 1 |

**39 ticks per weekday session vs 26 today (+50 %); maximum spacing 10 min** (03:45 -> 03:55 -> 04:00 -> ... -> 09:50 -> 10:00). A three-schedule variant (move the open tick to `cron(50 3 ? * MON-FRI *)`, no `warm-a2`) gives 38 ticks; it is not proposed because it moves the verified open tick.

### 6.2 Worst-case render age = spacing + time to the first refresh + the 60-s ISR revalidate

The quick set is warmed and the 9 pages revalidated in **slice 0 of every tick** and again in every later slice (route `:202-217, :233-273`), so the relevant duration is slice 0's, not the whole tick's. Slice-0 duration on the EB lane is UNVERIFIED (CloudWatch); the GitHub lane bounds the whole tick's non-sleep work at 7-79 s (median 9 s), of which slice 0 is a part.

| Schedule | Worst case | Under 15 min? |
| --- | --- | --- |
| Today, 15-min spacing | 15 + 0.15...1.3 + 1 = **16.2-17.3 min** | **no** - by 1.2-2.3 min; the rule can only pass between ticks because the per-minute lane refreshes the rows |
| Proposed, 10-min spacing | 10 + 0.15...1.3 + 1 = **11.2-12.3 min** | yes, margin **2.7-3.8 min** (STALE_AFTER_MS unchanged, C9) |

This arithmetic is about render cadence. Section 5 shows what the smoke actually fails on today (frozen observation stamps), which no cadence fixes.

### 6.3 Added daily upstream volume

Per tick the loop is unchanged: 6 slices of ~150 symbols (898 symbol refreshes when all are stale, ~45 spark groups), 6 x (7 quick-set + up to 19 tile) point calls, 2 legs. 26 -> 39 ticks is **+50 % on the EventBridge lane** (~11,700 more symbol refreshes and ~590 more spark calls per session), **~+25 % over the combined EventBridge + per-minute lane volume** if the per-minute lane sweeps the universe once per 15 min as its docblock says (UNVERIFIED - its live schedule is in `cron.job`). Yahoo's documented limit for any of this: none (section 4).

### 6.4 Guard rails

- **Overlap.** No mutex exists (section 3.3). The DB claim keeps the bulk path single-winner; at 10-min spacing EB ticks still cannot overlap each other (375 s + legs < 600 s). The per-minute lane remains the overlapping partner. The new schedule adds no new overlap class.
- **Retry.** `MaximumRetryAttempts: 0` stays (`warm-aws-probe.yml:532`): a failed tick is not retried; the next tick is 10 min away instead of 15. A non-200 on any slice aborts the tick (:245) - the slices after it are skipped until the next tick.
- **A C39 watchdog independent of the warmer.** `docs/PRODUCTION_SLO_AND_RECOVERY.md:90` records "Price ingestion cadence in session - `lastPriceIngestAt` <= 15 min old - 1 min", and today that metric was green while RELIANCE's served observation was 69-75 min old. A watchdog that is independent of the warmer must read, from outside the warm path: (1) the **served** `observedAt` age of the quick set on the ECS host (`/api/prices/batch` as in `ecs-row-oscillation.txt`), (2) `quoteCache.equities.fresh/total` against the >= 80 % SLO (`:89`), and (3) the tick verdict itself - `RESULT warmloop complete 6/6 http=200` (`warm-aws-probe.yml:273`) in CloudWatch, or the target's exit code. `lastPriceIngestAt` alone is a false-green signal and `ingestion_log` carries no slice (route `:312-318`), so an EB tick and a minute-lane tick cannot be told apart from it.

### 6.5 Migration note - what to verify on the first in-session tick after the change (as the 2026-12-28 record did, `docs/FOUNDER_DECISIONS.md:70`)

1. `aws scheduler list-schedules --group-name rishi-warm` - four schedules, `ENABLED`, the four expressions of 6.1.
2. On the ECS `/api/health`: `lastPriceIngestAt` advancing, and `quoteCache.equities.fresh/total` (>= 80 % is the SLO; 54.6-71.0 % today).
3. CloudWatch: `RESULT warmloop complete 6/6 http=200` for the first three ticks at 03:45, 03:55 and 04:00, and the per-slice `ms=` (the number this round could not read).
4. A `post-deploy-smoke` run inside the session: the `render-freshness` checks (today's two runs failed at `16-minute-old`). If they still fail while `lastPriceIngestAt` is fresh, section 5's writer is still active - cadence is not the lever.
5. `ecs-row-oscillation.txt`'s three-probe sequence on the ECS host: RELIANCE/SBIN/INFY `observedAt` must not revert to a frozen stamp within 90 s of a fresh one.

## 7. What is NOT proposed here

- No change to `STALE_AFTER_MS` (C9). No change to the per-minute lane or to the Vercel host's warming - both are the founder's call after the two reads in section 5. No change to the route, the loop or the workflows.

## 8. OWNER_ACTION (not executed; no AWS credentials in this session)

The payload shape is the one the lane itself used (`warm-aws-probe.yml:509-535`); the target is read from the live schedule so that no ARN is typed by hand.

```bash
# 0. read the current rule set and export warm-b's target (read-only)
aws scheduler list-schedules --group-name rishi-warm --region ap-southeast-2 \
  --query 'Schedules[].{Name:Name,State:State,Expr:ScheduleExpression}'
aws scheduler get-schedule --group-name rishi-warm --name warm-b --region ap-southeast-2 > /tmp/warm-b-live.json
python3 - <<'PY'
import json
target = dict(json.load(open("/tmp/warm-b-live.json"))["Target"])
target["RetryPolicy"] = {"MaximumRetryAttempts": 0, "MaximumEventAgeInSeconds": 300}
def sched(name, expr):
    return {"Name": name, "GroupName": "rishi-warm", "ScheduleExpression": expr,
            "ScheduleExpressionTimezone": "Etc/UTC", "State": "ENABLED",
            "FlexibleTimeWindow": {"Mode": "OFF"}, "Target": target}
json.dump(sched("warm-b",  "cron(0,10,20,30,40,50 4-9 ? * MON-FRI *)"), open("/tmp/sched-warm-b.json", "w"))
json.dump(sched("warm-a2", "cron(55 3 ? * MON-FRI *)"),                    open("/tmp/sched-warm-a2.json", "w"))
json.dump(sched("warm-b",  "cron(0,15,30,45 4-9 ? * MON-FRI *)"), open("/tmp/sched-warm-b-rollback.json", "w"))
PY
# 1. warm-b -> every 10 minutes, 04:00-09:50 UTC
aws scheduler update-schedule --name warm-b --group-name rishi-warm --region ap-southeast-2 --cli-input-json file:///tmp/sched-warm-b.json
# 2. the 03:55 tick
aws scheduler create-schedule --name warm-a2 --group-name rishi-warm --region ap-southeast-2 --cli-input-json file:///tmp/sched-warm-a2.json
# 3. verify
aws scheduler list-schedules --group-name rishi-warm --region ap-southeast-2 \
  --query 'Schedules[].{Name:Name,State:State,Expr:ScheduleExpression}'
# rollback (restores today's 26-tick set)
aws scheduler update-schedule --name warm-b --group-name rishi-warm --region ap-southeast-2 --cli-input-json file:///tmp/sched-warm-b-rollback.json
aws scheduler delete-schedule --name warm-a2 --group-name rishi-warm --region ap-southeast-2
```

Apply outside the NSE session (after 10:30 UTC or before 03:45 UTC on a weekday, or on a weekend), then run the migration note's checks on the next session's first ticks.
