# round-smoke-rollout-wait — #695 closure evidence

## Run captured and why

- **Run:** `52908079399` — workflow `post-deploy-smoke` (`.github/workflows/post-deploy-smoke.yml`), run 227, job `Live content smoke (production)` (job id `163798622923`).
- **Why this run:** it is the post-deploy-smoke run triggered by the #695 merge commit on main.
  - Run `head_sha` = `3b8de957f59308dea4716a16c640f80f4bf94c34` = merge commit of PR #695 (`Merge pull request #695 from prateekm1007/fix/smoke-rollout-wait`, commit timestamp 2026-12-31T05:19:22Z).
  - Run `event` = `workflow_run` (the smoke lane fires after the deploy workflow run), `created_at` = 2026-12-31T05:22:51Z — ~3.5 min after the merge landed.
  - No run-numbering or SHA ambiguity: the task's candidate run id (52908079399) **is** the #695 post-merge smoke run, so it was captured as-is; no alternative run was selected.
- **Run metadata (via `gh api .../actions/runs/52908079399`):** status `completed`, conclusion `success`, `concluded_at` ~2026-12-31T05:27:43Z (job completed 05:27:43Z).

## Timestamps

| Event | UTC |
| --- | --- |
| #695 merge commit (3b8de957) on main | 2026-12-31T05:19:22Z |
| Smoke run created (workflow_run) | 2026-12-31T05:22:51Z |
| Job started | 2026-12-31T05:22:52Z |
| Wait step: first observation (served old SHA `3739548ace28…`) | 05:23:06Z |
| Wait step: 13th retry still serving `3739548ace28…` | 05:27:13Z |
| Wait step: served == expected `3b8de957f593…` (bounded wait exits 0) | 05:27:34Z |
| Smoke verdicts + final PASS | 05:27:35Z–05:27:40Z |
| Job completed / run concluded | 2026-12-31T05:27:43Z |

## What was captured (files in this folder)

- `run-52908079399-wait-step.txt` — verbatim raw log of the rollout-wait step: the step script echo, the env block (`RISHI_BASE_URL`, `EXPECT=3b8de957…`, `ROLLOUT_WAIT_SECONDS=900`, `ROLLOUT_POLL_SECONDS=20`), and **all 14 `served=… / expected=…` observation lines** (13× served the previous live SHA `3739548ace2893eaa3772b046ef3988830eea0e5` at ~20s cadence, then 1× served `3b8de957…` = expected).
- `run-52908079399-verdicts.txt` — verbatim raw log of the `postDeploySmoke.mjs` step: `event: workflow_run` header, `deploy workflow_run conclusion=success head_branch=main head_sha=3b8de957…`, every per-check verdict line, and the final `post-deploy-smoke: PASS (https://ri-2ee86e92ce714a90a2695afa519769ee.ecs.ap-southeast-2.on.aws, sha 3b8de957f593)` line.
- `run-52908079399-job-163798622923-full-log.txt` — the complete raw job log (278 lines) as downloaded from `gh api .../actions/jobs/163798622923/logs`, for full provenance.

Raw logs only; no log content was edited. The `.txt` files preserve the runner's per-line UTC timestamps.

## Per-check verdict summary (from `run-52908079399-verdicts.txt`)

All checks EXECUTED, all GREEN (PASS):

| Check | Verdict |
| --- | --- |
| version — live sha matches expected | PASS |
| movers-session | PASS (no snapshot yet — honest empty state, executed not skipped) |
| page-integrity (bare-cache + hydrated): /stock/SBIN, /stock/BANKBARODA, RELIANCE seedleak, /rishis | PASS |
| section "Key Metrics" / "Peer Comparison" | PASS |
| verdict-state "RISHI COMMENTARY" / "Pillar Breakdown" suppressed on seed data | PASS |
| price "PRICE UNAVAILABLE" absent | PASS |
| release-marker "Licence pending" vs recorded "licensed"; /rishis "CHAT-ONLY" >= 1 | PASS |
| render-freshness | PASS — "no observation line (unavailable page) — nothing to age" on all probed pages |
| seedleak RELIANCE ("HIGH Data" 0, "REDUCE" 0, old QVPS badge 0, QVPS score on seed 0) | PASS |
| rishis roster region (positive control) | PASS |
| nullzero "Promoter Hold0.0%" / "D/E Ratio0.0x" 0; panel control hidden-for-banks >= 1 | PASS |

Final line: `post-deploy-smoke: PASS (https://ri-…on.aws, sha 3b8de957f593)`. Run conclusion `success`; job conclusion `success`.

## C42 classification (no fixes made here)

- `version` PASSED: after the bounded wait observed the previous SHA 13× (~4.5 min at the 20s cadence), the live origin served `3b8de957…` within the 900s budget — exactly the defect #695's wait step was built to absorb (the prior smoke failures on `version — live sha <previous> != expected`).
- `render-freshness` did **not** fail: every freshness line reports "no observation line (unavailable page) — nothing to age", i.e. no open-session observation was present to age. The KNOWN warm-cadence/TTL defect (open-session observation > 15 minutes → freshness FAIL, belongs to the #642/#641 lanes) was **not triggered** by this run. Nothing here is reclassified or relaxed.
- No smoke threshold was touched and `scripts/ci/postDeploySmoke.mjs` is not modified by this PR (docs-only; `docs/**` is in the deploy-aws-ecs skip scope).

## Branch / base notes

- Branch `docs/smoke695ev-closeout` cut from main at `50635eba` (main tip at capture time; `git ls-remote` verified). One commit, docs/evidence/** only.
- Evidence fetched 2026-12-31 ~08:45–08:48 UTC via `gh api` (runs, jobs, job logs).
