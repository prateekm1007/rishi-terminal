# One deployment, one SHA (2026-12-27, audit item 1)

## The finding

Production was two products wearing one URL:

| Host | `/api/version` sha | Node | `/stocks` universe |
| --- | --- | --- | --- |
| Vercel | `ad448c9f` | v24.24.0 | 898 rows |
| AWS ECS | `fb26217c` | v22.24.0 | 896 rows |

ECS was one merge behind — the merge of that morning was absent from it. No
gate noticed, because no gate looked: `/api/version` existed, both hosts
answered it, and nothing compared the answers. `post-deploy-smoke` asserts a
SHA when a deployment fires, but it is *push*-shaped, not *fleet*-shaped: it
proves one deployment is live, never that the other host agrees.

## The gate

`scripts/ci/checkShaParity.mjs` + the `sha-parity` workflow (hourly, on every
push to `main`, and on demand; read-only, no secret). The workflow file itself
is staged in `docs/pending-workflows/sha-parity.yml` — see the note at the
bottom of this file.

It fails when:

- two hosts serve different commits — the original defect;
- a host answers with no 40-hex SHA (`sha: "unknown"` is not agreement; it is
  the absence of evidence, and silence there is how a stale build hides);
- every host agrees but not on the commit under review (`--expect`), i.e. a
  lagging deploy after a merge — the "merged ≠ deployed" trap (C6);
- no host answers at all (exit 3: parity cannot be claimed when it cannot be
  measured).

It **reports, and does not fail** on one configured host — and says so in the
output ("this run checked identity, not parity"), so a green single-host run
is never mistaken for parity having been checked.

Hosts come from the `PROD_BASE_URLS` repository variable, defaulting to the
known pair (Vercel + `ri-2ee86e92…ecs.ap-southeast-2.on.aws`).

## The endpoint had to get honest first

`app/api/version` only knew Vercel's variable names. ECS answered correctly
only because `deploy-aws-ecs.yml` writes a variable *named* `VERCEL_GIT_COMMIT_SHA`
into the task definition — an accident waiting to be tidied away by someone
reasonably deleting a Vercel-named variable from an AWS config. It now resolves
the SHA through a documented precedence (`VERCEL_GIT_COMMIT_SHA`,
`NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA`, `GIT_COMMIT_SHA`, `SOURCE_VERSION`,
`RAILWAY_GIT_COMMIT_SHA`), validates that it is a real 40-hex commit, reports
**which variable supplied it** (`shaSource`) and **which host it is**
(`host`: `vercel` / `aws-ecs` / `unknown`).

Host identity is derived from `VERCEL=1` or the ECS metadata variables — never
from the SHA variable's *name*, for exactly the reason above.

## Expected noise

The `push` trigger asserts the pushed SHA, so it goes red between the merge and
both hosts finishing their deploys. That red is the point and it clears itself;
if it does not clear within a deploy cycle, the finding is real. The hourly
scheduled run is the steady state and should be green.

## Still open

Parity is *asserted*, not *achieved*: the two hosts still deploy on separate
pipelines and either can drift. Whether the product should run one host at all
is a founder decision (cost, region, quota) and is not made here.

## Why the workflow is staged

`.github/workflows/` is refused to this Agent's GitHub App (`workflows: write`
is not granted), so the workflow bytes sit in `docs/pending-workflows/` and are
installed with `node scripts/ci/installPendingWorkflows.mjs --apply`. The
script (`scripts/ci/checkShaParity.mjs`) and the endpoint (`/api/version`) are
live on this branch now; only the schedule that runs them is waiting on that
permission. Until then: **the gate exists, nobody is running it on a timer.**
