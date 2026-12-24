# Clean S0G patch for LANE-0

Source: detached worktree from `origin/main @ 7148df7` (merge #477),
cherry-picking ONLY the two S0G commits, reworded to the single
token `[S0G]`. Verified in the clean worktree: `tsc --noEmit` 0,
eslint 0 errors, vitest 2737/2737 (253 files). No D4B/D3 files,
no `lib/licensing.ts` changes.

Commits (clean tree):
- `059719802c5abdb8cdcd809c5f4e03c545b69259` fix(S0G): null seed index prices (Unavailable), guard commodity/forex scorers, factual chat wording
- `e896afe5126e6d9739481054ae43c7fbd1ec8b1e` fix(S0G): null bond/crypto/forex/commodity seed numerics, guard scorers, supersede FD-23

Apply on a new branch from `main @ 7148df7` (or after #484 lands):

    git checkout -b fix/s0g-null-seed-numerics origin/main
    git am docs/s0g-clean-patch/0001-*.patch docs/s0g-clean-patch/0002-*.patch

Then open the replacement PR, confirm `branchCheck PASS [S0G]`,
and merge last in the C8 queue (#482 -> #483 -> #484 -> S0G).
