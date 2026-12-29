# Phase 0 — slice evidence & open decisions (2026-12-30)

Worktree `C:\Users\Administrator\wt-v81`, branch stack below. All numbers are
the locked PDF's own acceptance fixtures, pinned as test fixtures — never
transplanted as app data (the prototype's hardcoded SECTORS/MOVERS/… remain
banned in code).

## Local branch stack (unpushed — no GitHub write auth this session)

```
feat/v81-master-storybook   3a037f65  docs: Phase -1 gate-closing evidence + Phase 0 baseline
   └─ feat/v81-slice0-pnl     ecc67c11  slice 0.1 — paise money layer + HPR/gated returns
        └─ feat/v81-slice0-resilience  efac8d3b  slice 0.2 — resilience engine
```

Each slice is one vertical slice = one future PR. Intended PR topology:
`slice0-pnl → feat/v81-master-storybook`, `slice0-resilience → slice0-pnl`.

## Slice 0.1 — `lib/lab/money.ts`, `lib/lab/returns.ts`
- Paise is the unit of record. `dailyPnl = qty × (LTP − PrevClose)` on a
  previous-close basis, paise-exact. TCS fixture `10 × (2461.00 − 2492.40) =
  −314.00` reproduces to the paise; the forbidden prototype path
  `qty × LTP × |%change| = −310.09` is asserted NOT to occur.
- `returns.ts`: HPR is the only default period-return label (TWR only with a
  documented, geometrically-linked sub-period chain; no GIPS claim). 1Y/3Y/5Y
  historical bars are GATED on all six PDF verification fields — unsigned bars
  are hidden, the chart structure stays locked.

## Slice 0.2 — `lib/lab/resilience.ts`
- `portfolio.resilience.v1`: six components, PDF p.5 base weights
  (25.5 / 21.25 / 12.75 / 12.75 / 12.75 / 15.0), six locked clamped formulas.
- Missing component is excluded and re-normalised over the available set;
  historical-vol missing is never "0 risk". Score SUPPRESSED when weight
  coverage < 60% (strict `<`), never zero-filled.
- 4-decimal published intermediates so the spec's clean values reproduce
  exactly; only the score rounds to the PDF's 0.1 display unit.

## Test + type evidence
```
$ npx vitest run test/v81.returns.test.ts test/v81.resilience.test.ts
Test Files  2 passed (2)
     Tests  31 passed (31)      # 14 returns + 17 resilience fixtures
$ npx tsc --noEmit
exit 0                            # whole project type-checks clean
```
Reproducible TCS acceptance values pinned: resilience 42/100 · 5/6 = 83.33%
count · 85.0% weight coverage · contributions 30/12/0/0/0; HPR
20,000→24,610 = +23.05%; daily P&L −₹314.00.

## Collision check (C24/C27, public API, 2026-12-30)
8 open PRs (#643, #642, #641, #640, #639, #638, #636, #635), all `fix(...)`
targeting `main` in the licensing/quote-cache/observation-age/session-label/
crypto-history/US-yields/renamed-ticker lanes. **None touch the v8.1 Lab.**
My slices add new files only (`lib/lab/{money,returns,resilience}.ts` + tests
+ docs) → no collision. Re-verify before opening each PR.

## Push / PR blocker
- `gh` keyring token for `prateekm1007` is **invalid**; `GITHUB_TOKEN` /
  `GH_TOKEN` env are **unset**. No GitHub write auth this session.
- Reads (collision check) work via the public API; **pushing branches and
  creating PRs do not.**

## Open founder decisions (block the NEXT gate, not these slices)
1. **ECS vs Vercel canonical domain** — last open Phase −1 item. ECS is live
   and serving `main` at 3af5c6ba; Vercel prod was 5 commits behind. Which
   domain is canonical for the v8.1 rollout?
2. **What-If "Diversification 58/100"** — NOT reproducible under the locked
   2-asset HHI formula (diversification ≤ 55.56; HHI = 0.505 at 55/45 → 55.0).
   Formula wins over the example; the 58 is logged as a spec conflict for your
   ruling (slice 0.5 will compute div from the formula and annotate the 58).
