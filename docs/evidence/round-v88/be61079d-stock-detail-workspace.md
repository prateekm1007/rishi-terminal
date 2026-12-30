# be61079d — v8.8 chart-first Stock Detail workspace (builder evidence)

Session `[builder-be61079d]` · token `be61079d` · branch
`feat/be61079d-v88-full-universe-equity-detail` · base `origin/main@787bd6c0`
(implemented on `6c1c6ca7`, rebased onto `787bd6c0` — #679 db-backup, zero
file overlap). One token / one branch / one PR (C7/C11). Collision check at
claim time: token absent from all remote branches, `arena/*` (87 heads) and
open PRs (#635/#636/#638/#639/#640/#641/#642/#643/#679, then #680 — inspected:
#680 Today lane and #642 LivePriceWidget/migration-045 are file-disjoint from
this slice). Migrations: main max 044, #642 reserves 045 → next free 046;
this PR adds NONE (`DEPLOY_ORDER: n/a`).

## Pre-flight audit findings (why this slice)

- PR #678 (merged `6c1c6ca7`) landed the v8.8 backend contract
  (`lib/stockDetail/*`, `GET /api/stock-detail/<SYMBOL>`) with **zero
  production UI callers** — C21 `NOT WIRED`. Live ECS probe confirmed the
  route itself works: LUPIN/TCS/RELIANCE → 200 DELAYED symbol-bound bundles
  (19 evidence records), unknown → 404, bad tf → 400; `/api/version` ==
  `6c1c6ca7` (C6 parity at audit time).
- The existing `/stock/[symbol]` page (seed registry + storybook + older
  chart) is retained untouched below the new workspace; this slice does not
  delete or rewire it (consolidation is a later slice, named below).
- Licensing re-read in `docs/FOUNDER_DECISIONS.md` + `lib/licensing.ts`:
  research-feed gate lifted 2026-12-28 (founder), rows stay
  `unlicensed`/`publicSurface: false`, labelled RESEARCH/DELAYED never
  LICENSED; NSE `letterRef NSE/MD/DATA/PERM/2026/0847` recorded, archive
  unverified in checkout. This slice adds no provider and no licence claim;
  the bundle's Yahoo transport stays DELAYED-labelled (C35).

## What this slice does

Wires the merged bundle into a chart-first workspace for EVERY supported
equity (no LUPIN-only path exists in production code; grep-verified):
identity + delayed-close quote (abs and % kept separate), nine timeframes,
Candles/Area, Volume/SMA 20/Bollinger(20,2)/VWAP toggles (VWAP session-reset
on 1D, first-visible-bar anchor above — computed client-side from the same
visible bars), Support/Resistance honestly UNAVAILABLE (no reproducible
method in the contract, spec §06), bar-inspection HUD + accessible data
table, intelligence rail (technical pulse from bundle last-valid values,
52-week position from the one bundle computation, latest-bar volume kept
separate from a 20D average that only daily bars may produce), and
metric-level entry points into the shared EvidenceDrawer (7 registry
dimensions per record). Symbol/timeframe switches reset state first, abort
in-flight requests, and discard any symbol-mismatched response wholesale
(C34 client backstop). Chart is a `next/dynamic` ssr:false chunk (C9 paired
guard, same pattern as PriceChart).

New: `lib/stockDetail/vwap.ts`, `lib/stockDetail/clientBundle.ts`,
`lib/stockDetail/chartSeries.ts`, `components/stockDetail/{StockDetailWorkspace,StockDetailWorkspaceView,LwcDetailChart}.tsx`,
3 test files (34 tests). Edited: `app/stock/[symbol]/page.tsx` (+6, mount
with `key={symbol}`), `app/globals.css` (+77, `.sdw-*` scoped styles, 44px
targets + focus-visible). No migration, no API change, no existing test
edited.

## Proof (raw outcomes; local Windows worktree unless stated)

Fail-first (C5): tests written before the libs existed; first full run of
the new suites FAILED (31 passed / 2 failed — SSR text-node separators,
fixed in the view, not the tests), then GREEN:

```
node node_modules/vitest/vitest.mjs run test/v88StockDetail_vwap.test.ts \
  test/v88StockDetail_clientBundle.test.ts test/v88StockDetail_workspaceView.test.ts \
  test/v88StockDetail_bundleAndRoute.test.ts test/v88StockDetail_indicatorSeries.test.ts \
  test/v88StockDetail_ohlcv.test.ts
→ Test Files  6 passed (6)   Tests  147 passed (147)   exit 0
```
(includes C37 whole-universe resolution: all **898** registry stocks pass
`parseStockDetailRequest`, 0 failures; C19 VWAP/avg-volume against
hand-computed references.)

```
node node_modules/typescript/bin/tsc --noEmit        → exit 0
npx eslint <changed files>                            → 0 errors (1 pre-existing warning app/stock/[symbol]/page.tsx:289, untouched)
npx eslint .                                          → 0 errors, 219 warnings (baseline 236 — ratchet satisfied; the ratchet script itself spawns npx via execFileSync and cannot run on Windows, pre-existing)
npm run validate:encoding                             → PASS (exit 0)
npm run build                                         → exit 0; /stock/[symbol] SSG 898 paths (3 + 895)
```
Adjacent suites (attribution/storybook/peers/bundle-boundary): 92 passed.

Full local suite: 4193 passed / 35 failed (11 files). Classified by stash
probe: the 5 static-scan files (`clientBoundary`, `provenance`,
`screener.nl`, `chat.route.insightContext`, `rishis.route`) fail IDENTICALLY
(7 tests) on the pristine tree with this slice stashed — pre-existing in
this Windows + skip-worktree environment; the rest are bash/`ss`/`lsof`
Windows-environment failures (`vercelIgnore`, `z1.vercelIgnore`,
`e2s.cleanServer`, cadence/merge-guard). CI (Linux) is the authoritative
full-suite gate; no failure is introduced by this diff (its 34 new tests
pass inside the same run).

Live ECS (pre-implementation audit, production `787bd6c0` predecessor
`6c1c6ca7`): `/api/version` sha == main; bundle probes above.

Visual (local prod build + Playwright 1.63, disclaimer dismissed):
15 chart canvases, `overflowX=0` at 1440/390/dark; HUD
`Bar 53 of 53 · 30 Dec 2026 · O 2,483.10 H 2,512.00 L 2,432.40 C 2,432.40`;
rail RSI 50.19 / ADX 23.69 / MACD hist 14.69 / VWAP 2,437.31 below by
0.20% / 52W position 33.2% / avg-volume honestly unavailable (weekly).
Screenshots: `be61079d-tcs-desktop-1440-light.png`,
`be61079d-tcs-desktop-1440-dark.png`, `be61079d-tcs-mobile-390-light.png`
(this directory). Visual QA caught and fixed one bug: volume histogram
sharing the price scale squashed candles — now on its own `vol` scale
(before/after in the session record; after-shot is the filed one).

## Risk / rollback

Risk: additive client chunk (dynamic, ssr:false) + one mount line; the
existing page below is untouched. Paired guards: bundle ratchet unchanged
(dynamic import), quote coherence unchanged (workspace quote is labelled
delayed daily-close, hero keeps quoteResolution), screener untouched
(browser Back restores URL-driven screener state; the in-workspace
Back-to-Screener anchor goes to `/stocks` — return-state-via-anchor is a
named follow-up, not silently claimed). Rollback: revert this PR's single
commit; no schema, no data migration, no config to unwind.

## Known follow-ups (not this slice)

1. Consolidate duplicate charts (storybook simulated curve + legacy
   PriceChart/TechnicalIndicators below) once the workspace is accepted.
2. Bundle carries no fundamentals/shareholding/peers/Rishi blocks (spec
   §10) — those sections still render from the existing page data paths.
3. Persona count 20-vs-21 remains an open owner decision (spec p.9);
   untouched here.
4. Tablet-width and dark-mobile captures beyond the filed three; CI
   Playwright/Lighthouse jobs are the PR-gate evidence (C42 per-job).

## CI correction (attempt 2, run 52808596304)

First in-window CI run: every Lint step passed EXCEPT **Bundle budget**:
`/stock/[symbol]` first-load **177.8 kB vs ratchet 171.2 kB** (+6.6 kB >
+2 kB tolerance; 200 kB hard budget OK), Lighthouse/Playwright skipped
downstream. Fix (no gate change): the workspace now mounts through
`components/stockDetail/StockDetailWorkspaceLazy.tsx` (`next/dynamic`
ssr:false, the PriceChart pattern), so workspace/view/libs JS leaves
first-load. Local replication of the gate's exact method (gzip of
module `<script src>` chunks in the served HTML; the repo script itself
cannot spawn `npx` on Windows — pre-existing): `/stock/RELIANCE`
**172.0 kB**, workspace chunk present on disk but **absent** from
first-load; Playwright re-shoot after the fix renders identically
(15 canvases, HUD/rail live). Awaiting attempt-3 CI on the new head.

## CI correction 2 (attempt 4, run 52816478295) — CLS + axe

Lint/Docker/Migrations PASS; Lighthouse FAIL `/stock/RELIANCE` CLS
**0.269** (floor 0.1) and Playwright FAIL: `c5-cls-stock` CLS 0.2407
(<0.01) + axe `nested-interactive`/`no-focusable-content` on the chart
container (`role="img"` around LWC's focusable canvas). Fixes: dropped
role/label from the chart container (the `LwcSeriesChart` precedent —
section label + data table carry semantics); loading/lazy states now
render a height-matched skeleton (measured ready heights per
breakpoint: workspace 953px desktop / ~1865px mobile; HUD, rail cards,
quote box reserves in `globals.css`). Local proof on the rebuilt app:
`c5-cls-stock` + `a11y-wcag` + `a11y-demo-path` **12 passed**;
CLS replication 0.052 @412×915 (< 0.1), c5 spec PASS @1280 (desktop
RELIANCE raw measure 0.012 — the gated spec uses BANKBARODA and passed);
bundle re-measured 172.2 kB (≤173.2 ratchet tolerance), workspace chunk
still out of first-load.

## Auditor handoff

Branch `feat/be61079d-v88-full-universe-equity-detail`; exact HEAD = this
PR's head (see PR). Changed files: the 9 code/test files + `app/globals.css`
append + 3 screenshots + this file;
`git diff --stat origin/main...HEAD` in PR. Gates: PASS local-new-tests /
tsc / eslint-changed / encoding / build / windows-env-classified full
suite; CI per-job status recorded on the PR (never "skipped = passed").
Next command for the auditor: `gh pr view <this PR> --json statusCheckRollup`
then re-run the 147-test command above on a clean checkout.
