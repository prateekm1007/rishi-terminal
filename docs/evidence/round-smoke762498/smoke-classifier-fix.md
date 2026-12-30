# smoke762498 — post-deploy smoke RELIANCE record-classifier correction

Session `[builder-smoke762498]` · branch `fix/smoke762498-record-class` ·
base `origin/main@3782f74408ec1d262f6dfda8acc87369600a8c3e` · CI-only PR.

## Diagnosis (actual served HTML, before any detector change)

Canonical host per FD-34:
`https://ri-2ee86e92ce714a90a2695afa519769ee.ecs.ap-southeast-2.on.aws`,
`/api/version` = `3782f744…` at probe time.

`GET /stock/RELIANCE` first byte (186,014 bytes), comment-stripped marker counts:

| Marker | Count | Meaning |
|---|---:|---|
| `NO VERDICT — ILLUSTRATIVE SEED DATA` | 0 | no seed record |
| `INSUFFICIENT DATA — NO VERDICT IS PRODUCED` | 0 | no missing record |
| `RISHI COMMENTARY` / `Pillar Breakdown` | 0 / 0 | OLD RishiScoreDual verdict layout not rendered on this path |
| `RISHI CONSENSUS` | 1 | CURRENT `ConsensusHero` verdict surface |
| `Rishi Council` | 2 | CURRENT `RishiCouncil` verdict surface |
| `data-ledger-verdict` | 0 | `LedgerVerdictCard` NOT rendered (`hasLedgerVerdict:false` in the RSC props) |

Underlying contract: `verdictsAllowed("delayed") === true`
(`lib/dataQuality.ts:76`); the live fundamentals overlay gives RELIANCE
`dataQuality:"delayed"` and the page renders the full consensus + council.
The legitimate class is therefore **verdict (delayed-overlay, current
markers)** — NOT ledger. The ledger card remains a separate legitimate
class in the classifier because `LedgerVerdictCard` (C22 append-only
ledger) renders for other symbol states. The old detector failed because
its two literal section labels are stale copy, not because a record was
missing. The same 2 failures reproduced against the demoted Vercel host
serving pre-#681 SHA `787bd6c0`, proving the drift predates #681.

## Fail-first raw evidence

- New regression test written first; before the module existed:
  `Test Files 1 failed (1)` / `Tests no tests` / exit 1
  (`fail-first-red.txt`).
- OLD `origin/main` smoke script run against ECS with
  `--expect-sha 3782f744…` (`smoke-ecs-before-fix.txt`), verbatim tail:
  ```
  FAIL  bare-cache seedleak RELIANCE record-control — record class: none (seed=0 missing=0 verdict-sections=0/2)
  FAIL  seedleak RELIANCE record-control — record class: none (seed=0 missing=0 verdict-sections=0/2)
  post-deploy-smoke: FAIL — 2 failed check(s)
  ```
  exit 1.

## Fix

- `scripts/ci/recordClass.mjs` (new, pure): marker constants +
  `classifyRecordClass(html)` with classes
  `missing > seed > ledger > verdict(≥2 distinct surfaces) > none`.
  Verdict surface groups: `consensus-hero` (`RISHI CONSENSUS`),
  `rishi-council` (`Rishi Council`), legacy `commentary`
  (`RISHI COMMENTARY`), legacy `pillar-breakdown` (`Pillar Breakdown`).
  `none` still fails — the gate predicate is unchanged.
- `scripts/ci/postDeploySmoke.mjs`: uses the classifier for the RELIANCE
  record-control (detail now prints seed/missing/ledger/surfaces/groups);
  default base changed from the demoted Vercel host to the canonical ECS
  origin (`RISHI_BASE_URL` still overrides). Seed/missing/leak/QVPS
  controls and the SBIN/BANKBARODA trichotomy are untouched.
- `.github/workflows/post-deploy-smoke.yml`: job `RISHI_BASE_URL` mapped
  from repo variable `vars.RISHI_BASE_URL` (already the ECS URL) with the
  ECS literal fallback; manual `workflow_dispatch` now honours
  `expect_sha` (previously the empty `deployment_status.state` sent
  dispatches down the no-expect branch); failed deployment_status still
  runs WITHOUT `--expect-sha` and reports the actually-served SHA (C2).

## Passing raw evidence

- `vitest run test/postDeploySmoke.recordClass.test.ts test/probeLiveness.selfTest.test.ts`
  → **2 files, 12 tests passed**, exit 0 (`green-unit.txt`).
- `tsc --noEmit` exit 0.
- `eslint` on the three changed code files: 0 errors (1 pre-existing
  warning in postDeploySmoke.mjs, `holidaysForYear`, untouched).
- `vitest run test/workflows.shape.test.ts` → **10/10 passed**.
- FIXED smoke against canonical ECS with exact expected SHA
  (`smoke-ecs-after-fix.txt`), verbatim key lines:
  ```
  PASS  bare-cache seedleak RELIANCE record-control — record class: verdict (seed=0 missing=0 ledger=0 verdict-surfaces=2/2 [consensus-hero,rishi-council])
  PASS  seedleak RELIANCE record-control — record class: verdict (…)
  post-deploy-smoke: PASS (https://ri-…amazonaws.com, sha 3782f74408ec)
  ```
  Full run exit 0.

## Collision / scope

Open PRs #635 #636 #638 #639 #640 #641 #642 #643 re-enumerated: none
touches `postDeploySmoke.mjs`, `recordClass.mjs`, or
`post-deploy-smoke.yml`; only #642 carries a migration (045). This PR
adds no migration (`DEPLOY_ORDER: n/a`; next free remains 046). Token
`smoke762498` absent from all remote branches/PRs at claim time.

## Risk / rollback

CI-script + workflow only; no app/runtime/schema change. Rollback:
`git revert <merge-sha>`; the workflow's previous behaviour is restored.
After merge, the first ECS `deployment_status`/manual smoke should run
with the ECS base and exact SHA; the Vercel deployment_status event may
race the ECS rollout (known, pre-existing architecture — the ECS deploy
workflow is the canonical deployer); a manual
`gh workflow run post-deploy-smoke.yml -f expect_sha=<ecs-sha>` is the
deterministic post-deploy proof.
