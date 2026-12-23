# Merge Steward Handoff — 2026-12-23

Session tag: `[merge-steward]`
Checked against: `origin/main` at `f724f733a19a97b634c606c8c6d6618cf40b0d17` (#466, merged 2026-12-23T14:03:27Z)
State recorded at: 2026-12-23T15:02Z UTC

## Auth note

`gh`/`git` used the already-configured GitHub login (`prateekm1007`). No
token pasted in chat was used or stored.

## PR state (re-checked 15:00–15:02 UTC)

| PR | Token | Head | State | Quality check | Migrations |
|---|---|---|---|---|---|
| #464 | C17 | `f7d3b4eefa797913b98fbb3f46bfb95b6efa5be7` | OPEN, BLOCKED | FAIL in 10 s — C8 cadence gate only | pass |
| #467 | D2 | `e01ed8e944c73da39400cd93655e12ed56a110bc` | OPEN, BLOCKED | FAIL in 13 s — C8 cadence gate only | pass |
| #468 | D3 | `5764331661cf84122fdc5de16d09e19da8f4d6ca` | OPEN **Draft**, BLOCKED | FAIL in 8 s — C8 cadence gate only | pass |

Proof the failures are cadence-only: `node scripts/ci/deployCadence.mjs --pr
--base origin/main` in detached worktrees of each head exits 1 now and 0 at
`--now 2026-12-23T15:10Z`, reporting "earliest safe merge
2026-12-23T15:03:26.000Z". The cadence step runs before `npm ci`, so no
other step has evaluated yet on GitHub. Vercel fails on all three with
"Account is blocked" (the 402 founder-pending item).

Local verification (isolated worktrees, `npm ci` each, read-only):

- #464: `tsc` 0; `test/c17.duplicateGate.test.ts` 7/7; fail-first proof
  exits 1; pagination proof exits 0.
- #467: `tsc` 0; `test/verdicts.today.test.ts` 19/19. Migration 037:
  `BEFORE UPDATE OR DELETE` triggers on both tables plus
  `REVOKE UPDATE, DELETE, TRUNCATE` from anon/authenticated/service_role;
  writer uses `.upsert(..., ignoreDuplicates: true)` (PostgREST renders
  `INSERT … ON CONFLICT DO NOTHING`); `field_values` + `engine_version`
  stored. Caveat: TRUNCATE is blocked by REVOKE, not by a trigger
  (row triggers cannot catch TRUNCATE); the table owner can still truncate.
- #468: `tsc` 0; D3 tests 50/50 (alerts server, store contract, filings
  permission). Cron wired in `vercel.json`; migration 038 adds `alert_runs`.

## Corrections to the tasking (verified, C1)

1. **D3 head is `5764331`, not `eda9fa1`.** `eda9fa1` is the middle commit
   of #468; `5764331` on top of it records the NSE/BSE filings permission
   in `lib/licensing.ts` ("Founder-confirmed; letter pending archive").
   Pushing `eda9fa1` to `feat/d3-server-alerts` would drop that record.
   The licensing record already exists in #468 — do not duplicate it.
2. **No merge can land from this session.** Each merge needs a fresh push
   to its owner's branch to re-evaluate the now-stale cadence check
   (C11: never push to another agent's branch without handoff).
   #468's body hands off D3 explicitly; #464/#467 have no such handoff.
   `gh pr merge --admin` would weaken the gate and is not used.
3. **C8 sequence once owners re-push:** #464 → #467 → replacement D3,
   one production-relevant merge per hour, in that order (both #464 and
   #467 edit `.github/workflows/ci.yml`, in disjoint hunks). First safe
   window after the next owner push: see next-safe-merge times below.

## This session's work (branch `arena/5472e0ce-rishi-terminal`)

New, disjoint files only — nothing #464/#467/#468 touch:

- `lib/filings/types.ts`, `lib/filings/verifier.ts` — D4 deterministic
  quote/page/hash verification + once-per-filing (SHA-256-keyed) cache.
  Offline and **NOT WIRED** (C21): no fetcher, route, or store yet.
- `test/d4.filingsVerifier.test.ts` — 10/10 pass; `tsc` 0; eslint 0.

## BLOCKED / FOUNDER DECISION NEEDED

- **BLOCKED — owner re-pushes:** #464/#467 owners must push (any no-op
  commit) after their C8 window so CI re-evaluates; steward merges after.
  **C8 next safe merge UTC:** `2026-12-23T15:03:26Z` for the first merge
  only; each subsequent merge is +60 min from the previous.
- **FOUNDER DECISION NEEDED — D2B 50-symbol list:** no authoritative
  Nifty 50 constituent list exists in the repo (only illustrative seed
  levels). Confirm the exact 50 (e.g. adopt #443's `lib/verdicts/candidates.ts`
  after #467 merges) before any `VERDICT_CANDIDATES` expansion. The Nifty
  500 TRI slot stays `null` / `—` until NSE Indices consents in writing.
- **BLOCKED — D3 replacement PR:** push `5764331` (not `eda9fa1`) to
  `feat/d3-server-alerts`, open the replacement, close Draft #468 (C14).
  **Apply migration 038 BEFORE deploying D3** — `/api/alerts` 500s without it.
- **FOUNDER PENDING:** share the NSE/BSE letter (archive; set
  `letterRef`), request NSE Indices written consent, unblock Vercel (402),
  book securities lawyer (SEBI RA review). D4 ingestion itself is blocked
  on a verified transcript/shareholding source; `GUIDANCE`/`FILING` events,
  invalidation rules, Thesis Tripwires and the ~50-transcript eval set
  are not started (they touch `lib/verdicts/*` / `lib/alerts/*`, owned by
  #467/#468 — serialize after those merge, C13).

## Addendum — 2026-12-23T15:08Z UTC (`[merge-steward]`)

- Slot 1 attempted: `gh run rerun 51351824831 --failed` → "cannot be rerun";
  direct API `POST …/rerun-failed-jobs` → `403 Resource not accessible by
  integration`. The configured token cannot retrigger Actions. A push to
  #464's branch is barred by the session one-branch rule and by C11 (no
  owner handoff). **Slot 1 stays BLOCKED on a CI retrigger** — an owner or
  a full-scope token must push/re-run; the steward then merges. No merge
  was attempted on the red required check.
- D2B data check: seed-registry `mktcap` is unprovable placeholder data
  (MRF #1 at 128,500,000 Cr; RELIANCE 58th, INFY 180th). Prep built as
  `lib/verdicts/registrySlice.ts` (pure, deterministic, 5/5 tests) and
  **not wired** into `VERDICT_CANDIDATES`. Adopting a seed slice needs a
  founder decision; sourced mktcap is the better default.
- D4A files and D2B prep committed on `arena/5472e0ce-rishi-terminal`.
  Opening `feat/d4a-filings-verifier` requires creating another branch,
  which this session may not do; the PR is ready to open from the
  committed SHA once a token-carrying branch exists.

## Next exact commands (steward, after owner re-pushes)

```sh
gh pr checks 464            # must be 6/6 except the Vercel account block
gh pr merge 464 --merge     # only inside the C8 window
# then, +60 min later, after #467 owner rebases onto the new main:
gh pr checks 467 && gh pr merge 467 --merge
# then, +60 min later, the D3 replacement PR (head 5764331):
# apply migration 038 first, then gh pr merge <replacement> --merge
```
