# Phase 0 — test-suite baseline on Windows (recorded 2026-12-30)

Full `npx vitest run` in worktree `C:\Users\Administrator\wt-v81`
(branch `feat/v81-master-storybook`, HEAD `3af5c6ba` = origin/main).

## Headline

```
Test Files  10 failed | 359 passed (369)
     Tests  34 failed | 3710 passed (3744)
```

**All 34 failures are Windows-local-environment artifacts. None indicate main
is red.** The repo's CI runs on Linux and PR #649 (the main tip) merged green.

## Root-cause triage of the 34 (by mechanism)

| Failing file (count) | Mechanism | Why it is Windows-only |
|---|---|---|
| `z1.vercelIgnore.test.ts` (13), `vercelIgnore.test.ts` (7) | spawn `scripts/ci/vercel-ignore.sh` | bash not on Windows → exit `127` (command not found) |
| `e2s.cleanServer.test.mjs` (5) | spawn `python3 -m http.server`; read `/proc/net/tcp` | `python3` absent; `/proc` is Linux-only |
| `c2.deployCadencePr.test.mjs` (1), `mergeGuard.selfTest.test.ts` (1) | `spawnSync(process.execPath …)` ENOENT | this nvm4w Node path does not spawn cleanly under the harness |
| `clientBoundary.test.ts` (1) | `path.relative(REPO, f)` expected to equal `"components/dashboard/DashboardClient.tsx"` | `path.relative` returns **backslash** rels on Windows; the literal is forward-slash |
| `chat.route.insightContext.test.ts` (1) | exclusion `f.endsWith("lib/intelligence/chatContext.ts")` | forward-slash `endsWith` never matches a Windows backslash path, so the module's own def file is (mis)counted as a 2nd consumer |
| `provenance.test.ts` (3) | `routeOf()` regex `/(^|\/)page\.tsx?$/` + `split(path.sep)` | on Windows the sep is `\`, so the regex fails to strip `page.tsx` → keys come out file-form `/alerts/page.tsx` instead of route-form `/alerts` |
| `screener.nl.test.ts` (1), `rishis.route.test.ts` (1) | expected importer/definer path strings use forward slashes | backslash actuals on Windows |

Each of the "content-looking" failures (clientBoundary, chatContext,
provenance) was verified by reading the test: the failing comparison is a
**path-separator** or **subprocess** issue, not a missing file or a real
second consumer. `components/dashboard/DashboardClient.tsx` exists
(`Test-Path` → True); `lib/intelligence/chatContext.ts` is the module's own
definition (correctly excluded on Linux).

## Implication for Phase 0

- The Phase 0 v81 work adds **pure-logic** shared-calculation modules
  (`lib/lab/money.ts`, `lib/lab/resilience.ts`, `lib/lab/returns.ts`) plus
  platform-independent unit tests (`test/v81.*.test.ts`). These pass on
  Windows **and** Linux — no path/subprocess dependence.
- I am **not** modifying the 10 failing files: they pass on CI and fixing
  them is out of Phase 0 scope (and would churn working tests).
- If the founder wants these green on a Windows dev box, that is a separate
  cross-platform test-harness task (add `path` normalization + skip-guards for
  bash/python3) — flagged, not done here.
