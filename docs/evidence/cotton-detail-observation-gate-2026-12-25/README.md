# The commodity DETAIL page is gated on an observation, not on a registry value

Session tag: `[coder-c92340bb]` · branch `arena/c92340bb-rishi-terminal` · task
token `c92340bb` · PR #505.

Bases this evidence is measured against — both, because the file moved:

| label | commit | what it is |
|---|---|---|
| `2d4cd34` | `2d4cd34e830b9f82c8c6d2fc08742db19c0838e6` | #503's merge base — the era the audit measured (seed `82.5`, `27% ABOVE BREAKEVEN`, `At 46% of 52-week range`) |
| `c73d997` | merge of **#502** | today's base — #502 made the registry numerics nullable and nulled the cotton seed row |

Recorded 2026-12-25T08:4xZ UTC.

## Why this exists (the auditor's finding on merged #503 — confirmed)

The audit said the #503 test "constructs `displayPrice = null` itself; the actual
component uses the seed fallback", so the post-merge C6 claim for the cotton
detail page was not established. Correct, and verified in the real component by
`renderToStaticMarkup` at `2d4cd34`, COTTON, upstream down (STATIC wire entry):

| Rendered at `2d4cd34` | Source of the number |
|---|---|
| `82.5` in the price header | `displayPrice = hasLivePrice ? … : commodity.price` |
| `At 46% of 52-week range` | `pos52w` from that seed — (82.5−72)/(95−72) = 45.65% |
| `27% ABOVE BREAKEVEN` | `commodity.costMargin` (seed 26.9) through `??` |
| `0% ABOVE BREAKEVEN` | `(costMargin ?? 0)` — a missing margin rendered as 0 (C1) |
| chart asset price `82.5` | `chartAsset.price = displayPrice`, mounted unconditionally |

Merged #502 removed those particular numbers (nullable registry rows) but not
the rule: the page still had no state word, still headed a CACHED replay
`LIVE PRICE CHART`, still mounted the chart with no observation, and still
printed `At Unavailable of 52-week range`. The gate below is a provenance rule,
so it holds whichever numbers the registry carries — and the registry is a
reference layer, not an observation.

## A second defect the same render test found

With a **genuine** `0.68 $/lb` observation and the 72–95 reference range (the 77×
scale defect #497 is about), the page published `At -310% of 52-week range` and a
`width:-310.09%` bar — two incompatible scales presented as a market position
(C34/C36). The comparison is now withheld with an explicit reason, and GOLD
(2650 inside 2200–2750) proves the ordinary case still renders `At 82%` and
`Near 52W high`.

## What changed (two files + one test)

1. `lib/pricePresentation.ts` — new `observedPrice(entry)`: the sanctioned way to
   obtain a price for any analytics surface. A number for `live`/`cached` (a
   replay carrying its original timestamp is still an observation); `null` for
   `static`/`derived`/`unavailable`.
2. `components/commodities/CommodityDetailClient.tsx` (re-applied on top of
   #502's version after the merge):
   - `observedPrice()` replaces `hasLivePrice`/`displayPrice` and the
     `commodity.price` fallback (dead `liveCommodity` seed object deleted).
   - header price, state word, 52-week panel/position/conclusion, From-52W rows,
     both cost-margin paths and the chart are gated on the observation.
   - `chartAsset: UniversalAsset | null` — no observation, no chart panels
     (`UniversalAsset.price` is non-nullable, so a reference number must not
     fill it); the heading is `PRICE CHART — NO OBSERVATION` /
     `LAST OBSERVED PRICE CHART` (CACHED) / `LIVE PRICE CHART`.
   - `rangeIncompatible` guard + `pos52wReason` copy for the scale defect.
   - `productionCost` normalised to a local non-null with a `> 0` divide guard.
   - `defaultTab` prop, defaulted to `'overview'`, never passed in production —
     a **test seam** so SSR can mount the Technicals tab. Its consequence for
     the fail-first reading is spelled out below.
3. `test/commodityDetailObservationGate.test.ts` — 16 tests that render the real
   component. Entries come from the real `normalizeBatchEntry`. Reference-range
   fixtures (72–95 cotton, 2200–2750 GOLD, costs 65/1850) supply the post-#497
   shape, because today's registry bounds are null.

## Proof

| artifact | what it is | result |
|---|---|---|
| `fail-first-2d4cd34.txt` | this test against the detail client + `pricePresentation` + `data/markets` at #503's merge base | `Tests 13 failed \| 3 passed (16)`, exit 1 |
| `fail-first-c73d997.txt` | this test against the detail client + `pricePresentation` at today's base (#502 merged) | `Tests 12 failed \| 4 passed (16)`, exit 1 |
| `post-fix.txt` | same command on this branch | `Tests 16 passed (16)`, exit 0 |

**The four tests that pass at `c73d997` are exactly the four labelled controls**,
and each was named for it: `positive control: the page actually rendered`,
`MUST FAIL ON 2d4cd34: no registry price …` (it fails at `2d4cd34` and passes
once #502 nulls the seed — kept as a guard on the path, not on today's values),
`never fabricates a breakeven margin`, and `PASSES AT BASE — positive control:
the overview derives both stats from the observation`. Every gate assertion fails
at base. Titles carry the base they fail on rather than a generic "PRE-FIX".

**The seam, stated plainly:** at base the Technicals tab cannot be mounted in
SSR at all (no `defaultTab`, and this repo has no DOM environment to click the
tab), so the three Technicals-tab cases fail at `c73d997` for *two* reasons —
the missing seam and the missing gate. The Overview cases isolate the gate, and
the technical case is titled to say so. No production caller passes `defaultTab`.

Other gates on the final tree: `npx tsc --noEmit` → 0 · `npx vitest run` → 266
files / 2926 tests passed · `npx eslint` (touched files) → 0 errors · `npm run
lint:ratchet` → 211 warnings, baseline 236 · `validate:encoding`, `freeAccessAudit`,
`aiLoopAudit`, `routeAudit` → pass · `npm run build` → 0 · `branchCheck` → PASS.

## Collision record

Fresh scan 2026-12-25T08:20Z: 221 `(pr, path)` rows across 26 open PRs. This PR
touches `lib/pricePresentation.ts` (no other open PR), the detail client (also
**#493**), a new test and this evidence directory. #502 has since merged into
this file, so this branch carries a merge commit (`fdd1337`) that resolves the
overlap — the merge, not a rebase, so nothing is force-pushed. No other agent's
branch was pushed to (C11). No SQL migration; next free number remains **041**,
`#444`'s duplicate `037` stays frozen.

## Still broken elsewhere (other owners' files — not touched)

1. `lib/livePrice.ts`: cotton STATIC `68.0` — #497.
2. `app/commodities/page.tsx` list card: predicates and the observation count —
   #493/#502.
3. `components/crypto/CryptoDetailClient.tsx:59`, `components/bonds/BondDetailClient.tsx:22`
   still derive liveness from `price > 0` — #494/#495.
4. `app/api/gurus/route.ts:127,149` treats a positive `fetchLivePrice()` as an
   observation without checking `status` — #494.
5. `app/crypto/page.tsx` market-cap total — #500/#502.
6. `lib/adapters/bondAdapter.ts` `change24h: 0` for an unobserved change — #502/#495.
7. Seed **fundamentals** (contango, inventory, seasonality, supercycle, USD
   correlation) are still rendered without a seed label on this page — that is
   the C29 seed-labelling lane (#502/#489), not a price-observation gate.

## C6 status — NOT done

Local proof only. Nothing is merged, deployed or probed. Done requires: exact-head
CI green on this branch's final SHA (all required jobs executed, none skipped),
a production deploy, and a browser probe of
`https://rishi-terminal.vercel.app/commodities/COTTON` showing `—` with
`STATIC · STATIC-COMMODITIES`, no `82.5`, no `46%`, no `⌀ LIVE`, plus
`/api/version` equal to the merge commit. An earlier run of this branch
(`51754401155`) failed at the **C8 cadence gate** with every substantive job
skipped — that is a skipped run, not a pass, and is not counted as CI green here.

## Owner-pending (unchanged)

- Founder decision on **FD-23** before #502's lane continues (that branch records
  `FOUNDER DECISION NEEDED`).
- NSE/BSE filings and NSE Indices stay `founder-confirmed; letter pending
  archive`, `letterRef: null`; `NSE/MD/DATA/PERM/2026/0847` stays recorded with
  no verified archive artifact. Nothing upgraded here.
- C40 (PITR drill, numeric RTO/RPO, approving authority) still unsatisfied.
