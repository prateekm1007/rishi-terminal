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
  **No provider backup of production is on record.** Since 2026-12-31 the
  repository carries its own export — `.github/workflows/db-backup.yml`
  (every 6 h, age-encrypted `pg_dump` of the irreplaceable tables) and
  `.github/workflows/db-restore-drill.yml` (weekly restore drill) — but
  **no backup exists until the owner sets the secrets and the first scheduled
  run succeeds** ("Backup access" below). Until 2026-12-31 nothing in this
  repository exported it (`grep` over `.github/workflows` + `scripts/`,
  2026-12-30). The rows that cannot be re-derived from public sources are
  the append-only verdict ledgers (`verdicts_produced`, `verdicts_refused`,
  `verdict_outcomes`, `verdicts_meta`, C22), the `alerts*` family, `users` and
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

   **The deploy job now verifies the rollout and fails on rollback** (task
   deploy-rollout-stability, 2026-12-31 — the lift condition of the auditor's
   HOLD on #695). `deploy-aws-ecs` no longer reports success when the service
   update is merely accepted: its last step runs `scripts/ci/deployVerify.mjs`,
   which polls `/api/version` until the pushed SHA is served (3 consecutive
   polls within 600 s), holds it for 900 s (the `ECS_ROLLOUT_STABLE_SECONDS`
   repository variable; unset → 900), and then decides. Exit 1 `ROLLBACK
   DETECTED`: the service reverted from the pushed release — start this
   procedure; the log carries both SHAs and the timestamps. Exit 2 `ROLLOUT
   NOT SERVED`: the release never came up within 600 s (the logged last served
   SHA says what did). Exit 3 `ORIGIN UNREACHABLE`: three consecutive polls were
   unverified (non-200, timeout, unparseable body), or the final sample at the
   end of the hold could not be verified — an unverified poll is never counted
   as a rollback, and no stable verdict is reported over an unverified or
   unresolved end. Exit 0 `ROLLOUT STABLE`: served and held for the
   whole window; any other non-zero code (4 internal, 64 usage) also fails the
   job. The job reports success only once the stable window has elapsed, so a
   green `deploy-aws-ecs` run now means the release was served and stayed
   served — this closes the "green run is not proof of live" gap in step 1 for
   deploys made after this change. The 900 s window is an assumption until the
   Express Mode alarm evaluation window is confirmed from AWS evidence; tune
   the variable rather than editing the workflow. **Caveat for step 2a:**
   `gh workflow run --ref rollback/<sha12>` runs the workflow file as it is at
   that tag, so a tag on a commit that predates this change dispatches the
   workflow WITHOUT the verification step and can report success as soon as
   the update is accepted; after such a dispatch, verify the rollback by hand
   from a checkout at or after this change, naming the origin explicitly
   (a local shell does not export the workflow's `NEXT_PUBLIC_BASE_URL`):
   `node scripts/ci/deployVerify.mjs --sha <GOOD> --base https://ri-2ee86e92ce714a90a2695afa519769ee.ecs.ap-southeast-2.on.aws`
   — the same origin the workflow file sets — and read the exit code the same
   way (0 served within 600 s and held 900 s by default; 1 the service moved
   away from `GOOD`).
3. **Restore the data tier — only what exists today.** With
   `pitr_enabled: false` on the free plan there is **no point-in-time
   target**, and per the Supabase documentation quoted above **no
   automatic daily backup**. The only recovery points are the
   `db-backup` artifacts, and only once that workflow has run successfully
   (check the `db-backup` run history: there were none before the workflow
   existed, and there are none until its secrets are set).
   Do the following in order:

   - **Capture the damaged state first.** `pg_dump` the production
     database to a file before any restore attempt, so a bad restore
     cannot make things worse: `pg_dump "$DATABASE_URL" -Fc -f prod-damaged-<ts>.dump`
     (the connection string is owner-held — `OWNER_ACTION`).
   - **If a `db-backup` artifact exists**, it is the newest successful run's
     `rishi-db-backup-<run id>` artifact: `backup-manifest.json` (row
     counts, SHA-256 of the plaintext archive and of the encrypted file)
     and one `.dump.age`. Open it with the identity and check it the way
     the drill does (`scripts/ci/backup/pg-restore-verify.sh` against an
     empty database with `DRILL_APPLY_SCHEMA=1` is the verified path —
     it restores with `pg_restore --data-only --disable-triggers` from the
     `postgres:<major>` image the manifest names). **Restoring into
     production itself is NOT DRILLED**: rehearse it on
     `rishi-terminal-staging` first and record the measured recovery time
     and data-loss window in `docs/PRODUCTION_SLO_AND_RECOVERY.md` (C40).
     Everything written after that backup is lost; record the actual
     data-loss window in the incident. Never point staging at production
     to make a drill pass (C40).
   - **If none exists, say so:** the batch cannot be restored. Fix forward
     (step 4) from the damaged state, and record `RPO: no recovery point`
     in the incident. That is today's real status until the decision in
     "Backup policy" is taken and the `OWNER_ACTION` below is done.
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
- RPO **≤ 6 h** — a **target, not a capability until the first scheduled
  backup succeeds** (chosen 2026-12-31; before that the target was ≤ 24 h
  with no mechanism behind it). The `db-backup` workflow runs every 6 h and
  fails closed while its secrets are unset, so no recovery point exists
  until the `OWNER_ACTION` under "Backup access" is done; a PITR timestamp
  is **not** a usable target today. Reaching a tighter RPO is a paid
  decision (`FOUNDER DECISION NEEDED` — options in the SLO record).
- Approving authority: the founder, by explicit delegation in the
  2026-12-30 session, recorded by session `[coder-7bbd8a67]` and corrected
  by `[owner-delegate]`. Approval is not compliance.

## Backup policy

- **Today (free plan, PITR disabled): code-complete, not yet running.**
  `.github/workflows/db-backup.yml` (cron `0 */6 * * *`, manual dispatch)
  exports the 12 irreplaceable tables with `pg_dump --format=custom
  --no-owner --no-privileges -t <table>` from the official `postgres:<major>`
  image matching the server's major (read from `server_version_num`; a
  mismatching client refuses), **counts every table before and after the
  dump and retakes the dump until the counts agree** (exit 3 if they never
  do — the manifest's counts are therefore the archive's contents),
  encrypts the archive with age (X25519; `age` v1.2.1 pinned by SHA-256),
  shreds the plaintext before exit 0 is possible, and uploads only
  `*.dump.age` + `backup-manifest.json` (30 days). `.github/workflows/
  db-restore-drill.yml` restores the newest artifact every Monday 03:00 UTC
  into an empty Postgres 16 on the runner and verifies every row count
  (tolerance 0); a self-test with three negative controls runs on every
  pull request that touches the backup code. **No backup exists until the
  secrets are set and the first scheduled run succeeds** (`OWNER_ACTION`
  below). Chosen RPO **≤ 6 h** once that holds; continuous PITR remains a
  paid upgrade. **Before every production migration batch, record in the
  PR the recovery point that is actually available**: the run id and
  `created_at_utc` of the latest successful `db-backup` — or the explicit
  line "no recovery point: this batch cannot be restored". `auth.users`
  (e-mails and password hashes) is **not** dumped unless the repository
  variable `BACKUP_EXTRA_TABLES` opts in (e.g. `auth.users`): this
  repository is public and Actions artifacts are downloadable by anyone
  with read access, so encryption is the only control over their contents
  — opt in knowingly, and prefer the off-GitHub mirror below when you do.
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

### Backup access (OWNER_ACTION)

Until these are done, `db-backup` exits 2 ("required variable … is empty")
on every scheduled run, no artifact is produced, and **no backup exists**.
Connection: Supabase direct connections need IPv6, which GitHub-hosted
runners do not have — the practical connection is the **session pooler on
port 5432** (`aws-0-<region>.pooler.supabase.com`, user
`<role>.<project ref>`), **not** the transaction pooler on 6543.

(a) **A read-only login role** — in the Supabase SQL editor. The grants
    below are the ones the scripts were verified to need (2026-12-31, local
    Postgres 16): `pg_dump` also reads the three identity sequences, and a
    role without `BYPASSRLS` would have every RLS-protected table exported
    **silently empty** — `pg-backup.sh` refuses to run under such a role and
    names the tables RLS would hide. Replace the password with a strong one
    generated locally; never commit it.

    ```sql
    create role rishi_backup_ro login password '<strong-password>' bypassrls;
    grant usage on schema public to rishi_backup_ro;
    grant select on verdicts_produced, verdicts_refused, verdicts_meta, verdict_outcomes,
                      alerts, alerts_triggers, alerts_events, alerts_rate_limit,
                      alerts_preferences, alert_runs, users, user_visit_state
      to rishi_backup_ro;
    grant select on sequence verdicts_produced_id_seq, verdicts_refused_id_seq,
                         verdict_outcomes_id_seq
      to rishi_backup_ro;
    -- only if BACKUP_EXTRA_TABLES opts in (privacy trade-off above):
    -- grant usage on schema auth to rishi_backup_ro;
    -- grant select on auth.users to rishi_backup_ro;
    ```
    If the SQL editor refuses `bypassrls` for a custom role on this project,
    use the session-pooler URL of the `postgres` role for (b) instead — the
    role that applied the migrations owns these tables, and owners are not
    subject to RLS (none of the 12 tables sets `FORCE ROW LEVEL SECURITY`).
    The first `db-backup` run settles the question either way: it refuses
    with the list of tables RLS would filter, or it succeeds with full
    counts.

(b) **`PROD_DB_BACKUP_URL`** — the session-pooler URL on port 5432 for that
    role: `postgresql://rishi_backup_ro.<project ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres`.

(c) **The age keypair** — generated locally with the same pinned `age`:
    `age-keygen -o backup-identity.txt 2> backup-keygen.log` writes the key
    file and prints `Public key: age1…` to stderr. Set two repository
    secrets: `BACKUP_AGE_RECIPIENT` = the `age1…` **public** line, and
    `BACKUP_AGE_IDENTITY` = **the whole key file** (its contents). With the
    GitHub CLI, reading each value from a file:
    `sed -n 's/^Public key: //p' backup-keygen.log > backup-recipient.txt`,
    then `gh secret set BACKUP_AGE_RECIPIENT < backup-recipient.txt`,
    `gh secret set BACKUP_AGE_IDENTITY < backup-identity.txt`, and
    `gh secret set PROD_DB_BACKUP_URL < prod-db-backup-url.txt` (a one-line
    file holding (b); delete it afterwards).
    Keep `backup-identity.txt` in the owner's password manager: without it
    the artifacts are unreadable — it is never recoverable from GitHub.

(d) **Optional but recommended — an off-GitHub mirror.** Actions artifacts
    alone are not off-site. When ALL of `BACKUP_S3_BUCKET`,
    `BACKUP_S3_ENDPOINT`, `BACKUP_S3_ACCESS_KEY_ID`, `BACKUP_S3_SECRET_ACCESS_KEY`
    (secrets) and `BACKUP_S3_REGION` (repository variable) are set, every
    run also copies the encrypted file and manifest to that S3-compatible
    bucket (R2, MinIO, S3) with the runner's preinstalled `aws` CLI;
    otherwise the mirror step prints `SKIPPED (no bucket secrets configured)`.
    Use a bucket restricted to a dedicated access key with put-only rights.

**What proves it worked** (C10 — a positive control, not the absence of an
error): the first successful `db-backup` run's summary lists every table
with a row count — compare `users` with `select count(*) from users` in the
SQL editor; the next Monday's `db-restore-drill` run passes with a
`drill-report.json` whose `counts_ok`, `dump_sha256_ok` and
`encrypted_sha256_ok` are all `true`. Attach both run logs to
`docs/PRODUCTION_SLO_AND_RECOVERY.md`; until then C40 stays NOT SATISFIED.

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
