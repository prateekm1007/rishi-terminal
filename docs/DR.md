# Database rollback runbook (E6-09)

The migration chain (`lib/db/migrations/001…N`) is **up-only**: no down
scripts exist, by design — a down-migration that un-does a schema change
can silently destroy data (dropping a column added by a bad migration
also drops whatever was written to it). The rollback story for this repo
is **restore-from-backup, then fix forward**, and the procedure is
drilled and timed (`scripts/drill/rollbackDrill.mjs`, evidence in
`docs/evidence/round15/b7-e6-09-rollback-drill.md`).

## Production topology this runbook assumes (FD-34)

- Production is the AWS ECS Express Mode service
  `arn:aws:ecs:ap-southeast-2:182056672179:service/rishi-terminal/rishi-terminal`
  (`ECS_SERVICE_ARN` in `.github/workflows/deploy-aws-ecs.yml`). The
  `deploy-aws-ecs` workflow on `main` is the **only** production deploy
  path (FD-34, 30 Dec 2026). Vercel is a preview surface that permanently
  redirects to the ECS origin (HTTP 308 observed on `/` and `/stocks`,
  2026-12-30T13:46Z); it serves no production build, so a Vercel
  rollback promotion changes nothing a production user sees.
- Every deploy builds `rishi-terminal:ecs-<sha12>` in ECR and updates the
  service's **primary container image** (and the `VERCEL_GIT_COMMIT_SHA`
  env that `/api/version` reports) through
  `aws ecs describe-express-gateway-service` →
  `aws ecs update-express-gateway-service --primary-container`, preserving
  every other environment variable and Secrets Manager reference. Those
  two calls, made by the workflow, are the only update path this runbook
  relies on.
- Database: Supabase project `mwkreqcbgpjqcpctwllf`, **free plan**,
  `pitr_enabled: false` (Management API `GET /v1/projects/{ref}/database/backups`,
  2026-12-30). Supabase's documentation states: "We automatically back up
  all Pro, Team, and Enterprise Plan projects on a daily basis" and "We
  recommend that free tier plan projects regularly export their data using
  the Supabase CLI db dump command"
  (`supabase.com/docs/guides/platform/backups`, updated 12 Nov 2026).
  **No provider backup of production is on record, and nothing in this
  repository exports it**: no workflow or script runs `pg_dump`,
  `supabase db dump` or any scheduled export (`grep` over
  `.github/workflows` + `scripts/`, 2026-12-30). The rows that cannot be
  re-derived from public sources are the append-only verdict ledgers
  (`verdicts_produced`, `verdicts_refused`, `verdict_outcomes`,
  `verdicts_meta`, C22), the `alerts*` family, `users` and
  `user_visit_state`; quotes, caches and seed reference data are
  re-derivable.

## When a migration breaks

1. **Detect.** CI applies every migration to a fresh Postgres 16 on each
   PR (the `Migrations & RLS invariants` job) — a migration that fails to
   apply, or breaks an invariant, is caught BEFORE production. If one
   slips past CI (data-dependent failure), the production signals are
   `/api/health` (`db`, `lastPriceIngestAt`) and `/api/version`.
   `post-deploy-smoke.yml` is **not coupled to the ECS deploy**: it runs
   on Vercel's `deployment_status` event — a Vercel build of `main` that
   the free daily cap can refuse (it did for `935b8f1a`: "Resource is
   limited"), in which case the smoke only *reports* the serving SHA —
   and it probes `RISHI_BASE_URL`. After every ECS deploy, poll
   `/api/version` until it serves the expected SHA, then dispatch
   `post-deploy-smoke.yml` by hand (`workflow_dispatch`, `expect_sha`);
   run 52765494626 is that probe for `935b8f1a` (success). A green
   `deploy-aws-ecs` run is not proof of live: measured merge → live 8m43s
   on `935b8f1a` (13:53:01Z → 14:01:44Z) and 8m49s on `a90554f1`.
2. **Stop the bleeding — roll the application tier back on ECS.** Deploy
   nothing further. Identify the last known-good SHA `GOOD`: the most
   recent `main` SHA whose `deploy-aws-ecs` run succeeded, whose
   `/api/version` matched it, and after which production probes passed.
   Then redeploy `GOOD` through the deploy workflow itself (FD-34 — the
   only production path):

   a. **Redeploy the known-good tree (no `main` change).** Point a ref at
      `GOOD` and dispatch the workflow from it:
      ```
      git tag rollback/<sha12> GOOD && git push origin rollback/<sha12>
      gh workflow run deploy-aws-ecs.yml --ref rollback/<sha12>
      ```
      `workflow_dispatch` is a declared trigger in the workflow file; the
      run builds `ecs-<GOOD12>` from that ref's tree (`IMAGE_TAG` is the
      dispatched ref's `github.sha`) and updates the service exactly as a
      push deploy does.
   b. **Or fix `main` forward:** `git revert <bad-merge>` in a PR and
      merge it; once PR #672's path filter is on `main` the merge deploys
      automatically. It also owes the C8 cadence unless an emergency
      change is authorized under C38 (attributed, scoped, expiring — never
      self-approved by the change author).
   c. **AWS console/CLI only:** `aws ecs update-express-gateway-service
      --service-arn <ECS_SERVICE_ARN> --primary-container file://<primary-container.json>
      --region ap-southeast-2`, with `image` set to
      `<ECR_REGISTRY>/rishi-terminal:ecs-<GOOD12>` and
      `VERCEL_GIT_COMMIT_SHA=<GOOD>` — the same call the workflow makes.
      The workflow sets no ECR lifecycle policy; whether the account has one
      is not verified from here. This path needs AWS credentials the
      coding sessions do not hold (`OWNER_ACTION`).

   **Verify either way:** `/api/version` `sha == GOOD`, `/api/health`
   `db: true`, then `gh workflow run post-deploy-smoke.yml -f expect_sha=GOOD`.
   *Drill status: NOT DRILLED as a rollback on production (C40 drill
   pending — the procedure is derived from the deploy workflow's own
   trigger, tag and update logic, not from an executed rollback).*
3. **Restore the data tier — only what exists today.** With
   `pitr_enabled: false` on the free plan there is **no point-in-time
   target**, and per the Supabase documentation quoted above **no
   automatic daily backup**. Do the following in order:

   - **Capture the damaged state first.** `pg_dump` the production
     database to a file before any restore attempt, so a bad restore
     cannot make things worse: `pg_dump "$DATABASE_URL" -Fc -f prod-damaged-<ts>.dump`
     (the connection string is owner-held — `OWNER_ACTION`).
   - **If a backup or export exists** (see "Backup policy" for what would
     make that true), restore the most recent one taken BEFORE the
     migration batch from the Supabase dashboard. "Restoring to an earlier
     point in time replaces the current database state" and "the project
     is inaccessible during this process" (same documentation page) —
     plan the downtime. Everything written after that backup is lost;
     record the actual data-loss window in the incident. To inspect
     before overwriting production, restore to a separate project —
     `rishi-terminal-staging` is the isolated target; never point staging
     at production to make a drill pass (C40).
   - **If none exists, say so:** the batch cannot be restored. Fix forward
     (step 4) from the damaged state, and record `RPO: no recovery point`
     in the incident. That is today's real status until the decision in
     "Backup policy" is taken.
4. **Fix forward.** Correct the migration in a PR, re-apply the chain.
   Never edit an applied migration in place for a silently-divergent
   schema — the fix lands as a new migration or an amended PR before
   first application.

## Approved recovery targets (C40) — see `docs/PRODUCTION_SLO_AND_RECOVERY.md`

Recorded 2026-12-30; corrected the same day to the topology above (the
full record, with the measurements behind each number, lives in
`docs/PRODUCTION_SLO_AND_RECOVERY.md`):

- Application tier RTO **≤ 15 min** — a redeploy of a known-good SHA
  through `deploy-aws-ecs`; the measured ECS rollout is 2.5–3.5 min and
  merge → live ≈ 9 min. The rollback procedure above is documented, not
  drilled.
- Data tier RTO **≤ 4 h** — a goal, not a measurement: the restore drill
  against the staging project (`rishi-terminal-staging`) is still pending.
- RPO **≤ 24 h** — a **target, not a capability**. Production has no
  provider backup today (free plan, `pitr_enabled: false`, no scheduled
  export), so no recovery point exists until one is created; a PITR
  timestamp is **not** a usable target today. Reaching a tighter RPO is a
  paid decision (`FOUNDER DECISION NEEDED` — options in the SLO record).
- Approving authority: the founder, by explicit delegation in the
  2026-12-30 session, recorded by session `[coder-7bbd8a67]` and corrected
  by `[owner-delegate]`. Approval is not compliance.

## Backup policy

- **Today (free plan, PITR disabled):** no provider backup exists and no
  export is scheduled. **Before every production migration batch, record
  in the PR the recovery point that is actually available**: the
  timestamp and location of the latest export or backup — or the
  explicit line "no recovery point: this batch cannot be restored".
  A PITR timestamp may be recorded only once PITR is enabled and the
  decision is written into `docs/FOUNDER_DECISIONS.md`.
- **Future (Pro plan — a paid decision, `FOUNDER DECISION NEEDED`):**
  daily backups ("Pro Plan projects can access the last 7 days of daily
  backups") and, as a paid add-on, PITR ("in the worst case scenario, PITR
  achieves a Recovery Point Objective (RPO) of two minutes"). Note that
  "If you enable PITR, we will no longer take Daily Backups" (Supabase
  documentation). None of that is in place; nothing on this page may
  describe it as available.
- The drill below measures the procedure on an empty harness database;
  production timings scale with data volume — re-run on staging when
  the staging project is re-enabled and record the numbers here.

## The drill

```bash
# pg + embedded-postgres are NOT repo dependencies — they live in a
# harness checkout. Point the driver at one:
node scripts/drill/rollbackDrill.mjs --harness /path/to/pgtest
```

What it proves, in order:

1. a pre-migration snapshot can be taken cheaply (template copy on the
   harness; pg_dump of the platform backup / export in production);
2. the full chain 001…N applies to a fresh database in order;
3. a failing migration batch is DETECTED and leaves **no partial state**
   (statement-batch atomicity — a mid-file failure does not commit the
   earlier statements);
4. restore-from-snapshot recovers the pre-migration state;
5. the chain re-applies cleanly after the fix (fix-forward).

Timings from the Round-15 drill (harness, empty database — production
numbers TBD when staging is re-enabled): snapshot 0.0 s, apply 25
migrations 0.1 s, restore 0.1 s, re-apply 0.1 s, total 0.8 s.
