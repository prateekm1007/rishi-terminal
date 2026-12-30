# Production SLOs, error budgets and recovery targets — the C38 / C40 / C41 record

**Status (2026-12-30):** baselines MEASURED; targets APPROVED by delegation (see
"Approving authority"); instrumentation NOT IN PLACE, so **C38 is NOT SATISFIED**;
recovery drill PENDING, so **C40 is NOT SATISFIED**; the C41 qualifying clock is
**NOT STARTED** (prerequisites below are not met). Nothing on this page claims
compliance — it records what was measured, what was decided, and what is still owed.
**Corrected 2026-12-30 (`[owner-delegate]`):** the first version named "the
platform's daily backup" as the RPO basis. Supabase documents daily backups for
"Pro, Team, and Enterprise Plan projects" only; production is on the free plan.
**No backup of production exists on record.** The rows below now say so.

This file is the operational record Constitution C38–C41 require. Values are
changed by a PR that states the new measurement or decision; history is not
rewritten (append a dated line under "Changes").

## Platform facts (measured 2026-12-30)

| Layer | Fact | Evidence |
|---|---|---|
| Application | AWS ECS Express Mode, `ap-southeast-2`; `deploy-aws-ecs` on push to `main` is the only production deploy path (FD-34) | last 30 `deploy-aws-ecs` runs on `main`: **30 success / 30** |
| Rollout duration | workflow 2 min 30 s – 3 min 30 s; **merge → live SHA ≈ 9 min** | run start → `updated_at`: `f3f8cbbe` 2m30s · `58d4acf1` 3m13s · `ce863c31` 2m38s · `e2a466e3` 3m21s · `ff62376f` 3m19s · `e069eab1` 3m30s. End to end, measured on `a90554f1` (#671): merge 09:30:41Z → workflow success 09:34:03Z → live `/api/version` still `f3f8cbbe` until **09:39:32Z** (polled every 30 s). A green `deploy-aws-ecs` run is therefore not proof of "live" — poll `/api/version` (C6) |
| Deploy trigger | until #672, every push to `main` rolled ECS, docs-only merges included (three such rollouts on 2026-12-30: `320eaa18`, `e2a466e3`, `58d4acf1`) — the C8 docs exemption assumed the Vercel ignored-build-step. #672 merged 13:53:01Z (`935b8f1a`) and adds `on.push.paths` = `ECS_DEPLOY_PATHS` (`scripts/ci/deployEcsPaths.mjs`): markdown, `docs/` (except `docs/methodology/`, baked into the image), `scripts/ci`, `artifacts` and `.github` no longer deploy; unknown paths still deploy (fail closed) | **Positive control:** the #672 merge pushed exactly one `deploy-aws-ecs` run — 52764001420, `success` (`test/deployEcsPaths.test.ts` is in scope). **Negative control:** this PR's own docs-only merge must create NO `deploy-aws-ecs` run — verdict recorded on #675 after merge |
| Database | Supabase `mwkreqcbgpjqcpctwllf`, organization plan **free**; `pitr_enabled: false`, no WAL-G backups; no provider SLA. **No provider backup exists.** The repository carries its own export since 2026-12-31: `.github/workflows/db-backup.yml` (every 6 h) dumps the irreplaceable tables with `pg_dump` from the official `postgres:<major>` image matching the server, counts every table before and after the dump (the dump is retaken until the counts agree; a role that row-level security would filter is refused), encrypts the archive with age (X25519; `age` v1.2.1 pinned by SHA-256) and shreds the plaintext before exit 0; `.github/workflows/db-restore-drill.yml` restores the newest artifact and verifies every row count. **Code-complete is not a backup: no backup exists until the secrets are set and the first scheduled run succeeds** — as of 2026-12-31 no `db-backup` run exists (`OWNER_ACTION`, `docs/DR.md` "Backup access"). Irreplaceable if lost: the append-only verdict ledgers (`verdicts_*`, `verdict_outcomes`, C22), `alerts*`, `users`, `user_visit_state` | Management API `GET /v1/projects/{ref}/database/backups`, 2026-12-30; Supabase documentation page quoted (updated 12 Nov 2026); repo grep 2026-12-30 found no export (true until the workflows above were added 2026-12-31); local end-to-end run of both scripts on an embedded Postgres 16, 2026-12-31: 12 tables / 79 fixture rows restored, md5-identical to the source, three negative controls each failing with their own exit code |
| Staging database | Supabase `rishi-terminal-staging` (`gfqzlmyvlbwzvmpxsobk`), created 2026-12-30, free plan, `us-west-2` (same region as production); migrations `001…044` applied in order + security master | schema parity with production (information_schema, read-only): 46 tables / 412 columns on both, identical sets; `securities` 2593 = 2593; `symbol_history` 2697 vs 2698 (one post-populate rename row exists only in production) |
| Staging wiring | GitHub environment `staging` carries `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (names only are listed here) | live controls: GoTrue health 200 · `rpc/health_probe` 200 with service role, **401 (42501)** with anon · `ingestion_log` insert → read → delete → read round-trip |
| Legacy host | `rishi-terminal.vercel.app` no longer serves a production build: `/` and `/stocks` both answer **HTTP 308 → `https://ri-2ee86e92ce714a90a2695afa519769ee.ecs.ap-southeast-2.on.aws/…`** (#673 merged 10:30Z; measured 13:46Z with `curl -s -o /dev/null -w "%{http_code} %{redirect_url}"`). ECS head at the same minute (`996b7de0` live): `<link rel="canonical">` and `og:url` = the ECS origin, 0 `rishi-terminal.vercel.app` strings in the HTML; `robots.txt` `Sitemap:` = ECS; sitemap **940 / 940** `<loc>` on the ECS host, 0 on Vercel. FD-34 asked for a 301; a 308 is the permanent redirect Vercel emits — same effect, method-preserving | live probes 2026-12-30T13:46Z against `996b7de0` |

## Latency baseline (C10: the user-facing metric, not one API)

`bash scripts/measureTtfb.sh <ECS origin> 6 table` at 2026-12-30T08:45Z against
`f3f8cbbe`, **from the Z.ai sandbox (vantage 47.57.242.119) — not an India
vantage point**; the founder's India-device rows are still owed.

60 / 60 hits HTTP 200. Warm passes (2–6), n = 50: **p50 0.878 s · p95 0.961 s ·
max 0.979 s**. Cold-ish pass 1: 0.851 s – 1.705 s.

| Route | cold (s) | warm p50 (s) | warm p95 (s) |
|---|---|---|---|
| `/` | 0.961 | 0.880 | 0.959 |
| `/stock/RELIANCE` | 1.705 | 0.875 | 0.943 |
| `/stock/TCS` | 0.851 | 0.954 | 0.979 |
| `/stock/HDFCBANK` | 1.204 | 0.875 | 0.917 |
| `/stock/SBIN` | 0.958 | 0.855 | 0.914 |
| `/stock/INFY` | 1.333 | 0.889 | 0.945 |
| `/stock/CANBK` | 0.965 | 0.906 | 0.939 |
| `/stock/BANDHANBNK` | 0.961 | 0.910 | 0.973 |
| `/stock/AUBANK` | 0.940 | 0.852 | 0.906 |
| `/stock/TATAMOTORS` | 0.941 | 0.895 | 0.961 |

## Freshness baseline (C35)

`GET /api/health` on ECS at 2026-12-30T08:50:19Z (NSE session open):
`status ok · db true · lastPriceIngestAt 08:49:16Z · lastFundamentalsIngestAt
2026-12-29 13:55:54Z · quoteCache equities fresh 749/898 (83.4 %) · tiles 14/19
(73.7 %) · window 1800 s`.

## Scheduled workflows (C39) — Actions history, last 30 runs each, 2026-12-30T08:50Z

**Correction (same day):** the four `*warm*` workflows are **manual-dispatch
verifiers, not schedules** — `6148d4e7` (2026-12-29, PR #617) reduced
`quotes-warm` to `workflow_dispatch` when EventBridge `rishi-warm` went live.
Their counts below are historical manual runs, not scheduled breaches. The
production warming schedule is **EventBridge `rishi-warm`**, whose execution
history lives in AWS and was **not measured here** (no AWS access); the last
manual verification on record is `warm-aws-probe` run #9 (2026-12-29): 6/6
slices HTTP 200 (commit message of `6148d4e7`).

| Workflow | Trigger on `main` | Outcomes | Note |
|---|---|---|---|
| EventBridge `rishi-warm` → ECS | AWS schedule | **NOT MEASURED** | evidence must come from AWS (EventBridge / ECS / the warm endpoint's logs) |
| `licence-safe-ingest` | cron `32 15 * * 1-5` | success 7 · skipped 1 | |
| `filings-ingest` | cron `43 19 * * 1-5` | failure 2 · skipped 3 | 5 runs in the window |
| `quotes-warm` | manual dispatch only | failure 28 · success 2 | every failure: `HTTP 401` at `/api/ingest/quotes-warm` ("check the CRON_SECRET Actions secret; FD-32"). The Actions secret no longer matches the ECS deployment — a real misconfiguration of a manual tool, not a scheduled breach |
| `warm-aws-probe` | manual dispatch only | failure 4 · success 6 · cancelled 1 | fails at "Aggregate leg verdicts (fails the run when a core leg is not green)" — a legitimate detection |
| `warm-force`, `eb-probe` | manual dispatch only | failure 3 · success 1; success 1 | |
| `audit-logs`, `audit-live-crawl`, `apply-migration-044` | manual / one-shot | all success (2, 2, 1) | |

## Approved SLOs and error budgets (window: rolling 30 days)

Targets are set from the baselines above with headroom. "Instrumentation" says
whether the SLI is measured automatically today — **none is**, which is why C38
stays open even though targets exist.

| SLI | SLO | Error budget (30 d) | Baseline | Instrumentation |
|---|---|---|---|---|
| Page TTFB p95, 10-route panel | ≤ 2.5 s | 5 % of page views may exceed 2.5 s | 0.961 s (sandbox vantage) | NONE — manual `scripts/measureTtfb.sh` |
| Page availability, same panel (HTTP 200) | ≥ 99.0 % | 7.2 h of unavailability | 60/60 in one sample — **not** an availability figure | NONE — no periodic probe history |
| Quote-cache freshness in session | ≥ 80 % of equities fresh (1800 s window) | — | 83.4 % | exposed by `/api/health`, no alert |
| Price ingestion cadence in session | `lastPriceIngestAt` ≤ 15 min old | — | 1 min | exposed, no alert |
| Scheduled workflow success | ≥ 95 % of runs succeed or are a correctly classified no-op | 5 % of runs | GitHub-scheduled: `licence-safe-ingest` 7/7 (1 skipped), `filings-ingest` 0 success / 2 failure / 3 skipped. Production warming (EventBridge `rishi-warm`): **NOT MEASURED** — AWS-side history required | Actions history only; nothing for the AWS schedule; no alert |

The 99.0 % availability target reflects the platform as it is: a free-tier
database and a single ECS service, neither with an SLA. Raising it requires the
paid tiers below, not a number on this page.

## RTO / RPO (C40)

| Target | Value | Basis |
|---|---|---|
| Application tier RTO | ≤ 15 min | redeploy a known-good SHA: measured merge → live ≈ 9 min on `a90554f1` (workflow 2.5–3.5 min + ECS rollout ≈ 5.5 min), plus detection |
| Data tier RTO | ≤ 4 h | **not measured** — the restore drill on staging is pending; this is the goal the drill is measured against |
| RPO | **≤ 6 h** — **a target, not a capability until the first scheduled backup succeeds** | Chosen 2026-12-31 (`[owner-delegate]`): the `db-backup` cadence is every 6 h (cron `0 */6 * * *`), so once runs succeed the recovery point is at most 6 h old. **As of 2026-12-31 no recovery point exists**: the workflow fails closed (exit 2, no artifact) while its secrets are unset, and none is set (`docs/DR.md`, "Backup access"). Before that: no provider backup on the free plan and no export until the workflows were added. Continuous PITR remains a paid upgrade ("in the worst case scenario, PITR achieves a Recovery Point Objective (RPO) of two minutes"; "If you enable PITR, we will no longer take Daily Backups") — `FOUNDER DECISION NEEDED`; the Pro plan's daily backups (RPO ≤ 24 h) are a separate paid option. |

**Approving authority.** The founder (`prateekm1007`), by explicit delegation in
the 2026-12-30 session ("I delegate all owners actions using PAT"), recorded by
session `[coder-7bbd8a67]`. Approval of a target is not compliance with it.

**Drill status.** AUTOMATION IN PLACE, FIRST RUN OWED (2026-12-31).
`.github/workflows/db-restore-drill.yml` (cron Mondays 03:00 UTC, manual
`drill`, and a `selftest` job on every pull request that touches the backup
code) finds the newest successful `db-backup` run, downloads its artifact,
restores it with `pg_restore --data-only` into an empty Postgres 16 on the
runner and compares every table's row count with the manifest (tolerance 0);
`drill-report.json` records the measured decrypt / restore / verify durations
and the data age. The self-test proves the pipeline and three negative
controls (a tampered count, a flipped byte, the wrong key must each fail
with their own exit code) on fixture data; locally on an embedded Postgres 16
the whole self-test job ran green on 2026-12-31 (14 steps, 0 failed; 12
tables / 79 rows restored byte-identical to the source). **Against
production data nothing has been drilled**: until the first scheduled backup
succeeds the `drill` job fails with "no successful db-backup run exists".
**C40 stays NOT SATISFIED until the first scheduled backup succeeds AND the
automated drill passes with run logs attached to this record.** The isolated
staging database (`rishi-terminal-staging`, created 2026-12-30) remains the
right place to rehearse a restore into a Supabase-shaped project; never point
staging at production to make a test pass (C40). The application-tier
rollback (`docs/DR.md`, step 2) is a separate drill and is also NOT DRILLED.

## C41 — 30-day unattended qualification: NOT STARTED

| Prerequisite | State |
|---|---|
| Exact SHA deployed | MET — ECS `/api/version` = `935b8f1a` = `main`, re-checked 2026-12-30T14:01:44Z (merge → live 8m43s; manual smoke run 52765494626 with `expect_sha` succeeded) |
| Approved SLOs instrumented (burn rate monitored, alerts to the named owner) | NOT MET |
| Recovery and restoration drills performed | NOT MET (drill pending) |
| Starting state independently accepted | NOT MET |
| All critical schedules evidenced (C39) and no unresolved P0/P1 reliability defect | NOT MET — the production warming schedule (EventBridge `rishi-warm`) has no execution history in this record; AWS-side evidence is required before the clock can start |

The clock starts only when every row reads MET, with its starting timestamp and
deployed SHA recorded here first.

## Changes

- 2026-12-30 — record created from the measurements above; targets approved by
  delegation; C38 / C40 NOT SATISFIED; C41 NOT STARTED. `[coder-7bbd8a67]`
- 2026-12-30 (correction, same session) — the first version counted
  `quotes-warm` 28/30 as a scheduled-workflow breach. It is not: its schedule
  was removed on 2026-12-29 (`6148d4e7`) in favour of EventBridge
  `rishi-warm`, which this record cannot measure. The SLO row and the C41
  row now say NOT MEASURED instead of in breach. `[coder-7bbd8a67]`
- 2026-12-30 (correction, `[owner-delegate]`) — FD-34 applied to the recovery
  docs: `docs/DR.md` no longer points production at "Vercel rollback
  promotion" (ECS is the only production deploy path); the RPO basis "the
  platform's daily backup" is withdrawn — the free plan has no provider backup
  and no export is scheduled, so **no recovery point exists today**; the 308
  legacy-host redirect, the ECS head metadata and the 940 / 940 sitemap were
  measured at `996b7de0`. C38 / C40 stay NOT SATISFIED; C41 stays NOT STARTED.
- 2026-12-31, `[owner-delegate]` (founder direction delivered in-session
  2026-12-30) — automated, encrypted backups added: `.github/workflows/
  db-backup.yml` (every 6 h: `pg_dump` from the matching client image, counted
  before and after the dump, age-encrypted, plaintext shredded) and
  `.github/workflows/db-restore-drill.yml` (weekly restore drill + a
  self-test with three C32 negative controls on every PR), scripts under
  `scripts/ci/backup/`. Database row and RPO row updated: chosen RPO **≤ 6 h**
  once the first scheduled run succeeds — **no backup exists until the
  secrets are set and that run succeeds** (`OWNER_ACTION`, `docs/DR.md`
  "Backup access"). Drill status: automation in place, first run owed.
  C38 / C40 stay NOT SATISFIED; C41 stays NOT STARTED.
