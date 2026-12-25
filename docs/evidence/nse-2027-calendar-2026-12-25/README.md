# NSE 2027 calendar, in-repo queue state, and the FD-33 renumber

Session tag: `[coder-ff59712e]` · branch `arena/ff59712e-rishi-terminal` · base
`ab96ee2` (main at session start) · **successor to #511** (`arena/c3d8e21f-rishi-terminal@a62c8cd`), whose branch
went dirty and is not a session branch of mine to push to.

## What this carries

1. **`data/nse-holidays.json`** — the file now carries per-year arrays. 2026's
   fifteen adopted dates are unchanged; 2027's ten weekday closures are added
   with provenance: NSE capital-market circular **NSE/CMTR/78111, 21 December
   2026**, retrieved 25 Dec 2026. No date was invented, and a year without an
   adopted array degrades to weekend-only — extra refreshes on an unknown
   holiday, never a wrong "market open" claim.
2. **`lib/marketHours.ts`** — `holidaysForYear(year)` replaces the single flat
   2026 set inside `marketState()` and in the session walk-back, so the label
   arithmetic knows 2027 too. `NSE_HOLIDAYS_IST` stays as the legacy flat view
   for existing imports.
3. **`scripts/ci/postDeploySmoke.mjs`** — the watchdog reads the same per-year
   facts (it must not import the module it watches), and gains the
   `expectedSessionDate()` helper the P0 movers probe needs.
4. **`QUEUE_STATE.md`** — the single in-repo queue file the auditor required
   (C26: the handoff was out of the repository). Carried from #511 and
   corrected: the P0 lane is recorded as **#508 → landed as #517 (`a358991`)**,
   with #508/#519 noted as closed superseded, and the header says plainly that
   the file was re-checked against `git`/`gh` at this SHA.
5. **`docs/FOUNDER_DECISIONS.md`** — the null-seed contract is recorded as
   **FD-33**, RENUMBERED TWICE per the ATC ruling ("FD-24" collided with the
   founder's 11 Oct "Top Buy Signals" decision, "FD-32" with the index-strip
   number), plus the **#502 gate-violation record**: merged at `c73d997` while
   its merge gate was in force, not reverted, still awaiting the founder's
   ACCEPT/DECLINE. **No decision is inferred or recorded here** — FD-23 remains
   in effect.
6. **`docs/RELEASE.md`** — the ledger conflict is resolved by keeping main's
   later corrections and folding in the lane facts this PR makes true (#513
   closed, #512/#516/#505/#517/#520 merged, `#444` closed with migration 041 on
   main), and the two now-stale "FD-24 / renumber pending" lines are corrected.

## Fail-first, and why the behavioural file exists

| artifact | what it is | result |
|---|---|---|
| `fail-first.txt` | `lib/marketHours.ts` at `ab96ee2` (2026-only calendar) with the 2027 facts and specs kept | `Test Files 2 failed (2)`, `Tests 10 failed \| 3 passed (13)`, exit 1 |
| `post-fix.txt` | the same command on this branch | `Test Files 2 passed (2)`, `Tests 13 passed (13)`, exit 0 |

`test/holidays2027.test.ts` (from #511) imports the new `holidaysForYear`, so at
base it fails at import — an honest but weak signal. `test/holidays2027.behaviour.test.ts`
is added here and imports **only `marketState`**, which exists before and after,
so its failures are wrong answers: at base, 26 Jan / 10 Mar / 22 Mar / 29 Oct
2027 all reported **open at 11:00 IST**, and the pre-open session label walked
onto 26 Jan 2027 as if it had traded. That is the defect, reproduced.

## Gates on this tree

`npx tsc --noEmit` 0 · `npx vitest run` **273 files / 2976 tests passed** ·
`node scripts/ci/postDeploySmoke.mjs --self-test` GREEN · `npm run lint:ratchet`
**213** warnings (baseline 236) · `validate:encoding`, `freeAccessAudit`,
`aiLoopAudit`, `routeAudit` pass · `npm run build` 0.

## What this does not do

- It does not deploy anything: production still serves `c73d997` while Vercel
  answers **402 `DEPLOYMENT_DISABLED`** (founder action). `MERGED ≠ DEPLOYED ≠
  LIVE ≠ ACCEPTED`.
- It does not decide FD-33 and does not touch FD-23.
- It does not touch ingestion, the warmer, or the stale prices (2026-11-23).
