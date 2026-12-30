# Phase 0 — slice evidence & open decisions (2026-12-30)

Worktree `C:\Users\Administrator\wt-v81`, branch stack below. All numbers are
the locked PDF's own acceptance fixtures, pinned as test fixtures — never
transplanted as app data (the prototype's hardcoded SECTORS/MOVERS/… remain
banned in code).

## Branch stack (all pushed, 2026-12-30; re-stacked for lint fix + doc placement)

Branches are strictly nested; each slice adds exactly one commit. Commit
subjects (hashes change on every re-stack, so they're not pinned here — the
live heads are the PR refs #651/#652/#653/#660/#661/#662):

```
feat/v81-master-storybook   docs: evidence + baseline + *.cjs lint override
   └─ feat/v81-slice0-pnl         feat(v81·lab 0.1): paise money layer + HPR/gated returns
        └─ feat/v81-slice0-resilience  feat(v81·lab 0.2): resilience engine
             └─ feat/v81-slice0-registry  feat(v81·lab 0.3): 9-field registry + 7 dims + parity
                  └─ feat/v81-slice0-frameworks  feat(v81·lab 0.4): 20-row arena + max-min
                       └─ feat/v81-slice0-whatif  feat(v81·lab 0.5): What-If simulator + X-Ray
```

Hash history (for audit trail, all superseded): first push
ecc67c11/efac8d3b/97e15ee0/3d9e4f4d/cec1e047 → post-lint-fix re-stack
103e1eb7/94f73346/03ac3a37/32bbd2cd/dc88dd42 → final post-doc re-stack
e2c9f0de/261dbd5c/27b1bfa8/2490eb69/f32c3856.

Each slice is one vertical slice = one PR. PR topology (stacked, draft
downstream of the first merge):

| PR | head → base | state |
|----|-------------|-------|
| #651 | master-storybook → main | open |
| #652 | slice0-pnl → master-storybook | open |
| #653 | slice0-resilience → slice0-pnl | draft |
| #660 | slice0-registry → slice0-resilience | draft |
| #661 | slice0-frameworks → slice0-registry | draft |
| #662 | slice0-whatif → slice0-frameworks | draft |

**CI note (lint fix `ca8d5d4d`):** the first runs of #651–#662 failed at the
ESLint step on `@typescript-eslint/no-require-imports` — 13 errors from the
Phase −1 measurement scripts (`scripts/phase-minus-one/*.cjs`) plus the
pre-existing `scripts/ci/clockShift.cjs`. `require()` is native to `.cjs`;
the override is scoped to `**/*.cjs` only (no rule downgraded elsewhere, C5).
Local evidence: `npx eslint .` → 0 errors (228 pre-existing warnings).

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
- TCS 42/100 · 5/6 = 83.33% count · 85.0% weight coverage · contributions
  30/12/0/0/0 pinned.

## Slice 0.3 — `lib/lab/metricRegistry.ts`
- The "restored 9-field Metric Registry" (PDF p.1/p.5): `assertMetricRegistry`
  enforces ALL nine fields (metric_id, formula, inputs, source, as_of,
  version, confidence, status, limitations) on every derived metric.
- 7 metadata dimensions (provenance · freshness · value type · cadence ·
  derivation · observation age · expiry) and the 7-state badge
  (LIVE/DELAYED/CACHED/STALE/REFERENCE/SIMULATED/UNAVAILABLE) + the DERIVED
  qualifier (a qualifier, not an eighth state).
- Precedence & expiry (PDF p.4, verbatim): cached past expiry downgrades to
  STALE — never silently Live; simulated never replaces observed market
  prices; the oldest input governs `as_of`.
- Parity contract (PDF p.11 "Quote/Mood/D/E parity"): `assertParity` is the
  one-computation-every-surface guard; `deParity` pins that "0.00 D/E. Zero
  leverage" is a REAL value while a missing/non-positive equity is "—".

## Slice 0.4 — `lib/lab/frameworkRows.ts`
- The 20-row Compare Arena (PDF p.8): DELTA = aScore − bScore with an
  explicit HIGHER side (A/B/TIE) — zero grouped rows; the 6-pillar delta
  table over the same op.
- Disagreement Index = **max − min** over per-framework scores (the PDF's
  61-pt spread, pinned for TCS: 100 − 39 = 61). Deliberately separate from
  `lib/engine/disagreementIndex.ts` (entropy/std-dev composite — untouched).
- `highestLowest`: the 10-bar set with earlier-row tie-break (the PDF keeps
  Graham & Kedia, drops Schloss among the three 58s); lowest re-displayed
  high→low. Mean = 68.65 → the PDF overview's 69/100.
- 5-field persona reply contract (framework · methodology · portfolio
  inputs used · evidence cited · clear limitations).
- The PDF's 20-row TCS/360ONE table + pillar table are TEST FIXTURES only
  (`test/v81.frameworks.test.ts`), never shipped data.

## Slice 0.5 — `lib/lab/whatIf.ts`
- `allocateWholeUnits` (price-first, p.2 defect #2): a unit estimate exists
  only with an observed price + provenance state; unresolved ⇒ null +
  PRICE_UNRESOLVED, never "0.00 shares @ ₹0". P.7 example pinned: ₹20,000
  @ ₹104 ⇒ 192 whole, ₹32 cash remainder, 192.31 fractional math, ₹19,968
  invested.
- `simulateWhatIf`: NEW VALUE (HYP.) = current + FULL cash added (₹44,610);
  55% TCS · 45% G-Sec display weights over full-precision fractions; HHI +
  the locked diversification formula imported from slice 0.2 (no
  re-derivation). PURE — deep-freeze test proves previews never mutate
  saved holdings.
- `persistHypothetical`: the only Current→Persisted promotion; refused for
  unpriced scenarios (`WhatIfNotPriced`) — explicit save, per p.7.
- `yieldBasisLabel`: "6.84% YTM · Not risk-free (duration risk)" — a bond
  rate is never printed bare when duration risk applies.
- `applyXRay`/`xRayGrid`: paise-exact shock application with explicit
  LOSS / NEUTRAL / GAIN text labels (color never the sole indicator); the
  9 p.7 rows pin to the paise (−₹12,797 … +₹984).

## Test + type evidence (whole v8.1 Lab suite)
```
$ npx vitest run test/v81.returns.test.ts test/v81.resilience.test.ts \
      test/v81.registry.test.ts test/v81.frameworks.test.ts test/v81.whatif.test.ts
 Test Files  5 passed (5)
      Tests  91 passed (91)   # 14 + 17 + 27 + 14 + 19
$ npx tsc --noEmit
exit 0                          # whole project type-checks clean
```
Reproducible acceptance values pinned: resilience 42/100 · 83.33% · 85.0% ·
30/12/0/0/0; HPR +23.05%; daily P&L −₹314.00; TCS framework mean 69 (68.65)
· spread 61; What-If 192 whole + ₹32 · ₹44,610 · 55/45 · X-Ray 9 rows.

## Collision check (C24/C27, public API, 2026-12-30)
8 open PRs at first sweep (#635–#643), all `fix(...)` targeting `main` in
the licensing/quote-cache/observation-age/session-label/crypto-history/
US-yields/renamed-ticker lanes. **None touch the v8.1 Lab.** The slices add
new files only (`lib/lab/*` + tests + docs) → no collision. Re-verify
before each merge.

## Push / PR auth — RESOLVED
The session started without GitHub write auth (keyring token invalid, no
env token; dry-run push → "Invalid username or token"). The founder then
delegated write access via a session PAT, used strictly in-shell for push +
`gh pr create` — never committed, never written to the repo. All six
branches are pushed and the PR stack above is open.

## Open founder decisions (block the NEXT gate, not these slices)
1. **ECS vs Vercel canonical domain** — last open Phase −1 item. ECS is live
   and serving `main` at 3af5c6ba; Vercel prod was 5 commits behind. Which
   domain is canonical for the v8.1 rollout?
2. **What-If "Diversification 58/100"** — NOT reproducible under the locked
   2-asset HHI formula (diversification ≤ 55.56; this example computes
   55.0). Formula wins over the example; pinned in-test as a spec conflict
   (`test/v81.whatif.test.ts`, "SPEC CONFLICT" describe block) awaiting your
   ruling.
