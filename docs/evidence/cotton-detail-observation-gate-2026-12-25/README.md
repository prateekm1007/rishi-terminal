# The commodity DETAIL page is gated on an observation, not on a seed value

Session tag: `[coder-c92340bb]` · branch `arena/c92340bb-rishi-terminal` · task
token `c92340bb` · base `origin/main` = `2d4cd34e830b9f82c8c6d2fc08742db19c0838e6`
recorded 2026-12-25T08:35Z UTC.

## Why this exists (the auditor's finding on merged #503 — confirmed)

The audit said the #503 test "constructs `displayPrice = null` itself; the actual
component uses the seed fallback", so the post-merge C6 claim for the cotton
detail page was not established. That is correct, and it was verified in the real
component before anything was changed. `renderToStaticMarkup` of
`CommodityDetailClient` with COTTON and the upstream down (STATIC wire entry)
produced, at base `2d4cd34`:

| Rendered at base | Source of the number |
|---|---|
| `82.5` in the price header | `displayPrice = hasLivePrice ? … : commodity.price` (seed row) |
| `At 46% of 52-week range` | `pos52w` from that seed price — (82.5−72)/(95−72) = 45.65% |
| `27% ABOVE BREAKEVEN` | `commodity.costMargin` (seed 26.9) via `??` |
| `0% ABOVE BREAKEVEN` | `(costMargin ?? 0)` — the missing value rendered as 0 (C1) |
| chart asset price `82.5` | `chartAsset.price = displayPrice`, mounted unconditionally |

## A second defect the same render test found

With a **genuine** observation of `0.68 $/lb` (the scale PR #497 is about), the
page published `At -310% of 52-week range`: the observed price compared against a
reference range of `72–95` — two incompatible scales presented as a market
position (C34/C36). That comparison is now withheld, and GOLD (observation 2650
inside its 2200–2750 range) proves the ordinary case still renders `At 82%` and
`Near 52W high`.

## What changed

1. `lib/pricePresentation.ts` — new `observedPrice(entry)`: the **only**
   sanctioned way for an analytics surface to obtain a price. It returns a number
   for `live` / `cached` (a valid replay carrying its original timestamp) and
   `null` for `static` / `derived` / `unavailable`, with the instruction that the
   caller renders unavailability rather than substituting a seed value.
2. `components/commodities/CommodityDetailClient.tsx`
   - `displayPrice` is the observation or `null` — the `commodity.price` fallback
     is gone, and the dead `liveCommodity` seed object is deleted.
   - header price, 52-week panel, 52-week technical row + conclusion,
     From-52W-Low/High/Avg rows, both cost-margin render paths and the chart
     panels are all gated on the observation; the production-cost card states
     `— margin not computable` instead of fabricating `0%`.
   - the chart panels are not mounted at all without an observation
     (`chartAsset: UniversalAsset | null`), because `UniversalAsset.price` is
     non-nullable and a seed number must not fill it.
   - the header now carries the state word from `statusLabel` (`LIVE`,
     `Delayed · Yahoo Finance (unofficial)`, `STATIC · …`, `UNAVAILABLE`), and the
     chart heading reads `LAST OBSERVED PRICE CHART` for a CACHED replay instead
     of `LIVE PRICE CHART`.
   - `defaultTab` prop added as a **test seam only** (production callers pass
     nothing; the overview tab still renders first).
3. `test/commodityDetailObservationGate.test.ts` — 14 tests that render the real
   component: upstream-down negative controls (overview + technical tab), a
   LIVE-on-incompatible-range case, GOLD LIVE/CACHED positive controls.

## Proof (raw, this checkout)

- Fail-first (`git stash` of the two source files → base code):
  `fail-first-prefix.txt` — `Tests 10 failed | 4 passed (14)`, `exit code: 1`.
- Post-fix: `post-fix.txt` — `Tests 14 passed (14)`, `exit code: 0`.
- `npx tsc --noEmit` → exit 0.
- `npx vitest run` (whole suite) → `Test Files 262 passed (262)`,
  `Tests 2869 passed (2869)`, exit 0.
- `npx eslint components/commodities/CommodityDetailClient.tsx lib/pricePresentation.ts test/commodityDetailObservationGate.test.ts`
  → 0 errors, 1 pre-existing warning (`(commodity as any).exchange`).
- `npm run lint:ratchet` → `0 errors, 211 warnings`, below baseline 236.
- `npm run validate:encoding` → pass; `freeAccessAudit` → PASS; `aiLoopAudit` →
  OK (8/8); `routeAudit` → PASS; `npm run build` → exit 0.

## Collision record (fresh scan, 2026-12-25T08:20Z)

`gh pr list --state open --limit 60 --json number,files` → 221 `(pr, path)` rows
across 26 open PRs. Files this PR touches:

- `lib/pricePresentation.ts` — **no open PR touches it**.
- `components/commodities/CommodityDetailClient.tsx` — touched by **#493** and
  **#502**. This PR is therefore **stacked** on that file: it closes the C6 gap
  of a *merged* PR (#503), so it should land first of the three on this file and
  #493/#502 rebase onto it; if either lands first, this rebases and re-runs. No
  other agent's branch was pushed to (C11).
- `test/commodityDetailObservationGate.test.ts`,
  `docs/evidence/cotton-detail-observation-gate-2026-12-25/` — new paths.

No SQL migration: next free number remains **041**; `#444`'s duplicate `037`
stays frozen.

## Still broken elsewhere (deliberately not in scope — other owners' files)

1. `lib/livePrice.ts` cotton STATIC is still `68.0` — #497.
2. `app/commodities/page.tsx` list card: `⚡ LIVE` on a CACHED/positive price and
   the header observation count — #493/#502.
3. `components/crypto/CryptoDetailClient.tsx:59` and
   `components/bonds/BondDetailClient.tsx:22` still derive liveness from
   `price > 0` — #494/#495.
4. `app/api/gurus/route.ts:127,149` treats a positive `fetchLivePrice()` as an
   observation without checking `status` — #494.
5. `app/crypto/page.tsx` market-cap total from price × seed-ratio — #502/#500.
6. `lib/adapters/bondAdapter.ts` injects `change24h: 0` for an unobserved change
   — #502/#495.
7. Commodity detail still renders seed **fundamentals** (contango, inventory,
   seasonality, supercycle, USD correlation) without a seed label — that is the
   C29 seed-labelling lane (#502/#489), not a price-observation gate.

## C6 status — NOT done

Local proof only: nothing is merged, deployed or probed on production yet. Done
requires the exact-head CI to pass on this branch's final SHA, a production
deploy, and a browser probe of
`https://rishi-terminal.vercel.app/commodities/COTTON` showing `—` + `STATIC ·
STATIC-COMMODITIES`, no `⚡ LIVE`, no `46%`/`27%`/`82.5`, and
`/api/version` equal to the merge commit.

## Owner-pending from the audit (unchanged here)

- Founder decision on FD-23 before #502 merges (its own branch records
  `FOUNDER DECISION NEEDED`).
- NSE/BSE filings and NSE Indices stay `founder-confirmed; letter pending
  archive`, `letterRef: null`; `NSE/MD/DATA/PERM/2026/0847` stays recorded with
  no verified archive artifact in the checkout. Nothing upgraded here.
- C40 (PITR drill, numeric RTO/RPO, approving authority) still unsatisfied.

## CI cadence event (dated addendum, 2026-12-25T08:41Z)

The first exact-head CI run on this branch (`51754401155`, SHA `16c8b80`) failed
at **step 7, "Deploy cadence gate"** in 6 seconds; `Branch hygiene` and the
`Duplicate open-PR gate` passed, and every substantive job (dependency install,
typecheck, ESLint, ratchet, vitest, Docker, Playwright, Lighthouse) was
**skipped**. The cause is C8, not the code: merged #503 is production-relevant at
`07:38:43Z`, so the one-merge-per-hour window closed at `08:38:43Z` and the run
started inside it. This is exactly the pattern the audit flagged on #497/#500/
#493 — a cadence-only red is not a full-green run and is not reported as one.

The session's local `deployCadence --pr` call had reported PASS because this
checkout is a shallow clone (`git log --merges` sees no merge history), so the
local verdict is not evidence; the GitHub run is.

Re-run requested after the window (this commit), so the required jobs execute on
the final SHA. Nothing in the code changed for this retry.
