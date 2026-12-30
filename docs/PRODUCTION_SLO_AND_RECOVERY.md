# Production SLOs, error budgets and recovery targets — the C38 / C40 / C41 record

**Status (2026-12-30):** baselines MEASURED; targets APPROVED by delegation (see
"Approving authority"); instrumentation NOT IN PLACE, so **C38 is NOT SATISFIED**;
recovery drill PENDING, so **C40 is NOT SATISFIED**; the C41 qualifying clock is
**NOT STARTED** (prerequisites below are not met). Nothing on this page claims
compliance — it records what was measured, what was decided, and what is still owed.

This file is the operational record Constitution C38–C41 require. Values are
changed by a PR that states the new measurement or decision; history is not
rewritten (append a dated line under "Changes").

## Platform facts (measured 2026-12-30)

| Layer | Fact | Evidence |
|---|---|---|
| Application | AWS ECS Express Mode, `ap-southeast-2`; `deploy-aws-ecs` on push to `main` is the only production deploy path (FD-34) | last 30 `deploy-aws-ecs` runs on `main`: **30 success / 30** |
| Rollout duration | workflow 2 min 30 s – 3 min 30 s; **merge → live SHA ≈ 9 min** | run start → `updated_at`: `f3f8cbbe` 2m30s · `58d4acf1` 3m13s · `ce863c31` 2m38s · `e2a466e3` 3m21s · `ff62376f` 3m19s · `e069eab1` 3m30s. End to end, measured on `a90554f1` (#671): merge 09:30:41Z → workflow success 09:34:03Z → live `/api/version` still `f3f8cbbe` until **09:39:32Z** (polled every 30 s). A green `deploy-aws-ecs` run is therefore not proof of "live" — poll `/api/version` (C6) |
| Deploy trigger | every push to `main` rolls ECS, docs-only merges included (three such rollouts on 2026-12-30: `320eaa18`, `e2a466e3`, `58d4acf1`) — the C8 docs exemption assumed the Vercel ignored-build-step | PR #672 adds the skip filter |
| Database | Supabase `mwkreqcbgpjqcpctwllf`, organization plan **free**; `pitr_enabled: false`, no WAL-G backups; no provider SLA | Management API `GET /v1/projects/{ref}/database/backups`, 2026-12-30 |
| Staging database | Supabase `rishi-terminal-staging` (`gfqzlmyvlbwzvmpxsobk`), created 2026-12-30, free plan, `us-west-2` (same region as production); migrations `001…044` applied in order + security master | schema parity with production (information_schema, read-only): 46 tables / 412 columns on both, identical sets; `securities` 2593 = 2593; `symbol_history` 2697 vs 2698 (one post-populate rename row exists only in production) |
| Staging wiring | GitHub environment `staging` carries `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (names only are listed here) | live controls: GoTrue health 200 · `rpc/health_probe` 200 with service role, **401 (42501)** with anon · `ingestion_log` insert → read → delete → read round-trip |
| Legacy host | `rishi-terminal.vercel.app` still serves `dfa38cb6` with HTTP 200 until #673 deploys (the `vercel.json` redirect rule failed Vercel's schema) | commit statuses on `f3f8cbbe`; FD-34 acceptance comment on #670 |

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
| RPO | ≤ 24 h | the most the platform gives today: daily backups, PITR disabled (free plan). **Recommended: ≤ 5 min via PITR — requires the Pro plan, a paid decision: `FOUNDER DECISION NEEDED`.** |

**Approving authority.** The founder (`prateekm1007`), by explicit delegation in
the 2026-12-30 session ("I delegate all owners actions using PAT"), recorded by
session `[coder-7bbd8a67]`. Approval of a target is not compliance with it.

**Drill status.** PENDING. The prerequisite that was missing — an isolated
staging database — exists as of 2026-12-30. The drill: restore a backup into
`rishi-terminal-staging`, time it, record the measured recovery time and data
loss against the RTO/RPO above, and never point staging at production to make a
test pass.

## C41 — 30-day unattended qualification: NOT STARTED

| Prerequisite | State |
|---|---|
| Exact SHA deployed | MET — ECS `/api/version` = `f3f8cbbe` = `main` |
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
