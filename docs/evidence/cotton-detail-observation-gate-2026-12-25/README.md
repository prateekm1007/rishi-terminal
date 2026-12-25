# The commodity DETAIL page is gated on an observation, not on a registry value

Session tag: `[coder-c92340bb]` · branch `arena/c92340bb-rishi-terminal` · task
token `c92340bb` · PR #505.

Bases this evidence is measured against — both, because the file moved:

| label | commit | what it is |
|---|---|---|
| `2d4cd34` | `2d4cd34e830b9f82c8c6d2fc08742db19c0838e6` | #503's merge base — the era the audit measured (seed `82.5`, `27% ABOVE BREAKEVEN`, `At 46% of 52-week range`) |
| `c73d997` | merge of **#502** | today's base — #502 nulled the registry numerics and the cotton seed row |

The branch carries a **merge** of `c73d997`, not a rebase, so nothing is
force-pushed; `docs/HANDOFF-2026-12-25.md` §3 designates #505 first on
`components/commodities/CommodityDetailClient.tsx`, before #493.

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

#502 removed those particular numbers (nullable registry rows) but not the rule:
the page had no state word, headed a CACHED replay `LIVE PRICE CHART`, mounted
the chart with no observation, and printed `At Unavailable of 52-week range`. The
gate below is a provenance rule, so it holds whichever numbers the registry
carries — the registry is a reference layer, not an observation.

## The scale defect, and why there is no magnitude window in this PR

A genuine `0.68 $/lb` observation against the 72–95 band (the 77× defect #497
fixes) rendered `At -310% of 52-week range` and a `width:-310.09%` bar.

The handoff (§5.4) requires "unit/currency/scale compatibility instead of the
0.5×–2× heuristic" — and the first cut of this branch did use that heuristic. It
was wrong, and it is gone. The wire carries **no per-entry unit** (the unit is the
instrument table's; see `hooks/useLivePrices.ts`), so a client cannot validate
units per observation. What it can state as fact is **containment**: is the
observed price inside the reference band at all? Outside it, this PR quantifies
nothing and prints both numbers —

> Observed 0.68 $/lb is outside the reference 52-week band (72-95 $/lb). The band
> is reference data, not an observation of this price, so no position is published.

— so the ~100× gap stays visible instead of becoming a market position. A genuine
breakout above the band is withheld too: conservative on purpose, and recorded
here as a follow-up rather than hidden (a real position needs a band that is
itself an observation of the same series).

## What changed

1. `lib/pricePresentation.ts` — new `observedPrice(entry)`: the sanctioned way to
   obtain a price for an analytics surface. A number for `live`/`cached` (a replay
   carrying its original timestamp is still an observation); `null` for
   `static`/`derived`/`unavailable`.
2. `components/commodities/CommodityDetailClient.tsx` (re-applied on top of
   #502's version after the merge):
   - `observedPrice()` replaces `hasLivePrice`/`displayPrice` and the
     `commodity.price` fallback (dead `liveCommodity` seed object deleted).
   - header price, state word, 52-week panel/position/conclusion, From-52W rows,
     both cost-margin paths and the chart are gated on the observation.
   - `chartAsset: UniversalAsset | null` — no observation, no chart panels
     (`UniversalAsset.price` is non-nullable, so a reference number must not fill
     it); the heading is `PRICE CHART — NO OBSERVATION` /
     `LAST OBSERVED PRICE CHART` (CACHED) / `LIVE PRICE CHART`.
   - the observation's **own timestamp** is rendered next to the state word
     (`formatIstStamp` of the entry's `lastUpdated`), so a CACHED replay keeps
     `Thu 24 Dec, 15:30 IST` and is never stamped with the render time.
   - `productionCost` normalised to a local non-null with a `> 0` divide guard.
   - `defaultTab` prop, defaulted to `'overview'`, never passed in production — a
     **test seam** so SSR can mount the Technicals tab. Its consequence for the
     fail-first reading is spelled out below.
3. `test/commodityDetailObservationGate.test.ts` — 16 tests rendering the real
   component. Entries come from the real `normalizeBatchEntry`. Reference-range
   fixtures (72–95 cotton, 2200–2750 GOLD, costs 65/1850) reconstruct the
   post-#497 shape, because today's registry bounds are null — the handoff's
   "post-#502 seed rows are null" trap.

## Proof

| artifact | what it is | result |
|---|---|---|
| `fail-first-2d4cd34.txt` | this test against the detail client + `pricePresentation` + `data/markets` at #503's merge base | `Tests 13 failed \| 3 passed (16)`, exit 1 |
| `fail-first-c73d997.txt` | this test against the detail client + `pricePresentation` at today's base (#502 merged) | `Tests 12 failed \| 4 passed (16)`, exit 1 |
| `post-fix.txt` | same command on this branch | `Tests 16 passed (16)`, exit 0 |

**The four tests that pass at `c73d997` are exactly the four labelled controls**:
`positive control: the page actually rendered`, `MUST FAIL ON 2d4cd34: no
registry price …` (fails at `2d4cd34`, passes once #502 nulls the seed — kept as a
guard on the path, not on today's values), `never fabricates a breakeven margin`,
and `PASSES AT BASE — positive control: the overview derives both stats from the
observation`. Every gate assertion fails at base. Titles name the base they fail
on instead of a generic "PRE-FIX".

**The seam, stated plainly:** at base the Technicals tab cannot be mounted in SSR
at all (no `defaultTab`, and this repo has no DOM environment to click the tab),
so the Technicals-tab cases fail at `c73d997` for *two* reasons — the missing seam
and the missing gate. The Overview cases isolate the gate, and the technical case
is titled to say so. No production caller passes `defaultTab`.

Other gates on this tree: `npx tsc --noEmit` → 0 · `npx vitest run` → **266 files
/ 2927 tests passed** · `npx eslint` (touched files) → 0 errors · `npm run
lint:ratchet` → 211 warnings, baseline 236 · `validate:encoding`, `freeAccessAudit`,
`aiLoopAudit`, `routeAudit` → pass · `npm run build` → 0 · `branchCheck` → PASS.

## CI and deployment status — read precisely

- Run `51754401155` (SHA `16c8b80`) failed at the **C8 cadence gate with every
  substantive job skipped**. A skipped run is not a pass and is not counted here.
- Run `51765472900` (later SHA): Docker, Lint/typecheck/test/validate, Migrations,
  Lighthouse and Playwright all **passed**.
- The **Vercel preview check failed with `build-rate-limit`** — the account's
  free-plan build quota is exhausted fleet-wide (`upgradeToPro=build-rate-limit`),
  not a code failure. The preview status must not be read either way, and it does
  not establish a deployment.

## Addendum — #514 landed the cotton reference value (2026-12-25T11:02Z)

`lib/livePrice.ts` cotton STATIC is now `0.68 $/lb` (#514, the #497 successor),
and this branch is merged up to it. The detail page is unaffected by design: a
STATIC entry is not an observation, so the header still shows `—` with
`STATIC · STATIC-COMMODITIES` and the chart stays withheld. What changes is the
*scale trap* this PR guards: once #497's range lands, an observed `0.68` against a
`72-95` band is exactly the containment case above. Merged tree: 268 files / 2939
tests pass, `tsc` 0.

## Collision record

Fresh scan 2026-12-25T08:20Z: 221 `(pr, path)` rows across 26 open PRs. This PR
touches `lib/pricePresentation.ts` (no other open PR), the detail client (also
**#493**, after this one per the handoff), a new test and this directory. #502
merged into this file, so this branch carries merge commit `fdd1337` that resolves
the overlap. No other agent's branch was pushed to (C11). No SQL migration; next
free number remains **041**, `#444`'s duplicate `037` stays frozen.

## FD-24 — does not depend on it, does not decide it

FD-24 (null-seed display contract) is an ACTIVE PROPOSAL with a recorded FAIL
merge gate in the handoff; the founder has to record ACCEPT or DECLINE and this
session does not infer either. This PR needs no decision from FD-24: it does not
widen what may be displayed from a null seed — it strictly narrows what may be
published as a *price or a price-derived statistic*, which C35 requires regardless
of FD-24, and it adds state words and an observation stamp to the surface.

## Still broken elsewhere (other owners' files — not touched)

1. `lib/livePrice.ts:419` cotton STATIC `68.0` — #497.
2. `app/commodities/page.tsx:302` `⚡ LIVE` from a positive-price predicate — #493.
3. `components/crypto/CryptoDetailClient.tsx:59`, `components/bonds/BondDetailClient.tsx:22`
   still derive liveness from `price > 0` — #494/#495.
4. `app/api/gurus/route.ts:126,148` treats a positive `fetchLivePrice()` as an
   observation without checking `status` — #494.
5. `app/crypto/page.tsx` market-cap total — #500/#502.
6. `lib/adapters/bondAdapter.ts` `change24h: 0` for an unobserved change — #502/#495.
7. Seed **fundamentals** (contango, inventory, seasonality, supercycle, USD
   correlation) are still rendered without a seed label on this page — the C29
   seed-labelling lane, not a price-observation gate.

## C6 status — NOT done

Local proof only; nothing merged, deployed or probed. Done requires exact-head CI
green on the final SHA with no skipped required job, a production deploy, and a
browser probe of `https://rishi-terminal.vercel.app/commodities/COTTON` showing
`—` with `STATIC · STATIC-COMMODITIES`, no `82.5`, no `46%`, no `⚡ LIVE`, plus
`/api/version` equal to the merge commit. This sandbox has no egress to the
production host, so that probe is an owner action, not a claim made here.

## Owner-pending (unchanged)

- Founder records ACCEPT or DECLINE for **FD-24**; **FD-23** remains in effect.
- NSE/BSE filings and NSE Indices stay `founder-confirmed; letter pending
  archive`, `letterRef: null`; `NSE/MD/DATA/PERM/2026/0847` stays recorded with no
  verified archive artifact. Nothing upgraded here.
- C40/C41 (PITR drill, numeric RTO/RPO, approving authority) still unsatisfied.

## Cadence retry log (evidence, not decoration)

The C8 gate evaluates at CI-run time, so a push that lands inside the one-merge-
per-hour window runs the cadence step and skips every substantive job. Those runs
are recorded here as retries, never as passes:

| push (UTC) | run | outcome |
|---|---|---|
| 08:41 | `51757036284` | full battery PASS (Docker, Lint/typecheck/test, Migrations, Lighthouse, Playwright) |
| 10:56 | `51773968183` | full battery PASS; merge refused — base had moved (#512 → #514) |
| 11:03 | — | pushed inside the window opened by #514 → cadence-only red |
| 12:03 | `51782025246` | full battery PASS; merge refused — base had moved (#516) |
| 13:00 | this run | inside the window opened by #516 (12:07 + 60 min) |

The pattern is the handoff's trap, not a code problem: main moves every ~30-60
minutes from other lanes, and this repo requires the head branch to be up to date,
so a green run is only mergeable until the next main merge.
