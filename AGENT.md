## Mandatory Pre-Flight (Execute Before Any Edit)
1. `git fetch --all --prune` and read `CONSTITUTION.md`, `docs/FOUNDER_DECISIONS.md`, and the latest handoff file.
2. Print `origin/main` SHA, your current branch name, and whether your session is restricted to one branch.
3. Capability probe: check whether your token can `actions:write` (rerun CI) and push new branches. If not, classify blocked actions immediately as `OWNER_ACTION` with the exact URL/command — do not burn a turn retrying 403s.
4. Full collision sweep: list ALL open PRs (titles + changed files + migration numbers) and check remote `arena/*` tips for existing commits matching your task token. If a matching commit/PR exists, stop and reuse/cherry-pick it — do NOT rebuild.
5. Check licensing status in `lib/licensing.ts` + `docs/FOUNDER_DECISIONS.md`. Note `founder-confirmed; letter pending archive` verbatim where applicable (C1).
6. For multi-part tasks, spawn subagents in isolated `git worktree`s with disjoint file scopes (`npm ci` per worktree) and assign one Merge Steward.

## Mandatory Closing Report (<= 20 Lines, Zero Fluff)
- Branch + exact pushed HEAD SHA + `git diff --stat` (or explicitly state `LOCAL_UNVERIFIED`).
- Separate **GitHub Actions status** (pass/fail per job) from **Vercel deploy status** (`402` blocked ≠ code failure).
- List any **migration deploy order** (`037 -> 038 -> 039`).
- List **exact `OWNER_ACTION` blockers** (URL or single CLI command), separated from code status.
- Never repeat/echo credentials or raw tokens.
