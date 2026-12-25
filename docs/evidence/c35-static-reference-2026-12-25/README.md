# C35 — a STATIC reference value is not an observation (evidence)

Session tag: `[coder-5f8a89ab]`
Branch: `arena/5f8a89ab-rishi-terminal`
Base checked: `origin/main` = `170b609ff13ddfa1dea28f3cb6ef5740a27300ea`
(`Merge pull request #501` — Constitution **v4** is on main; PR #501 is MERGED at
`170b609`, merge time `2026-12-25T07:14:20Z`).
Recorded: 2026-12-25T07:30Z UTC.
Task token: `5f8a89ab` (the branch-name token the C7 gate accepts for an Arena
session branch; commit subject `fix(5f8a89ab): …`).

## The defect being closed

`lib/livePrice.ts:1023-1029` serves a reference-table value honestly labelled
STATIC on the wire:

```ts
if (COMMODITY_STATIC_USD[symbol]) {
  return {
    price: COMMODITY_STATIC_USD[symbol],
    change: null,
    source: "static-commodities",
    status: "STATIC",
    observedAt: null, // a reference table entry has no observation time
  };
}
```

`hooks/useLivePrices.ts` (pre-fix) then placed that number on `PriceData.price`
— the same field every genuine observation uses:

```ts
price: num(raw.price),
```

Every consumer whose only liveness test is "is the price positive?" therefore
treated the reference as a quote. Verbatim, at base `170b609`:

| File:line | Predicate | Rendered consequence |
|---|---|---|
| `app/commodities/page.tsx:248` | `isLive = typeof liveEntry?.price === 'number' && liveEntry.price > 0` | `⚡ LIVE` badge (`:277`), price `$68.00` (`:304`), 52W range bar (`:318`) |
| `app/commodities/page.tsx:59` | `observedCount = … p.price > 0` | STATIC counted as an observation in the header |
| `components/commodities/CommodityDetailClient.tsx:58` | `hasLivePrice = … price > 0` | header price (`:363`), 52W position (`:643-644`), From 52W Low/High + 52W Avg (`:663-665`), production-cost margin (`:139`) |
| `app/bonds/page.tsx:48`, `components/bonds/BondDetailClient.tsx:22`, `components/crypto/CryptoDetailClient.tsx:59` | same predicate | same class of defect on the bond and crypto surfaces |

Cotton is the reported case (`COMMODITY_STATIC_USD.COTTON = 68.0`, `observedAt:
null`); the defect is structural, not cotton-specific.

## What changed (2 source files, 1 test, this evidence dir)

1. `hooks/useLivePrices.ts` — the ONE transport normalizer every batch consumer
   reads. `price` is now documented and enforced as the **observation channel**;
   a `STATIC` entry's number moves to `referencePrice` (verbatim, never scaled)
   with `price: null`, `status` / `source` unchanged and no observation time
   invented. `BatchPriceEntry` now types the nulls and `observedAt` the wire
   actually carries.
2. `lib/pricePresentation.ts` — `presentationState` and
   `aggregatePresentationState` accept `referencePrice`, so a STATIC entry stays
   **static** (distinct from `unavailable`, C35) and a page mixing a STATIC tile
   with LIVE ones still reads `STATIC MARKET DATA`.
3. `test/c35.staticReferenceNotObservation.test.ts` — 11 tests: fail-first on
   the wire→predicate path, positive controls (LIVE and CACHED still light every
   predicate; live-only badge still reads LIVE), and the STATIC/UNAVAILABLE
   distinction.

No consumer file was edited. That is the point: the consumers' own `price > 0`
predicates now fail closed because the reference can no longer reach `price`.

## Proof (raw, from this checkout)

- Fail-first, sources reverted to `170b609` (`git stash push hooks/useLivePrices.ts lib/pricePresentation.ts`):
  `docs/evidence/c35-static-reference-2026-12-25/fail-first-prefix.txt`
  → `Tests 4 failed | 7 passed (11)`, `exit code: 1`.
- Post-fix: `docs/evidence/c35-static-reference-2026-12-25/post-fix.txt`
  → `Tests 11 passed (11)`, `exit code: 0`.
- `npx tsc --noEmit` → exit 0 (clean).
- `npx vitest run` (whole suite) → `Test Files 261 passed (261)`,
  `Tests 2855 passed (2855)`, exit 0 — no existing contract regressed.
- `npx eslint hooks/useLivePrices.ts lib/pricePresentation.ts test/c35.staticReferenceNotObservation.test.ts`
  → 0 errors (1 pre-existing warning at the T18 `symbolsRef` effect, present at
  base).
- `npm run lint:ratchet` → `0 errors, 211 warnings`, below baseline 236.
- `npm run freeAccessAudit` → PASS; `npm run aiLoopAudit` → OK (8/8);
  `npm run routeAudit` → PASS; `npm run validate:encoding` → pass.
- `npm run build` → exit 0.

## What this does NOT fix (deliberately out of scope — other owners' files)

1. **The static cotton NUMBER.** `COMMODITY_STATIC_USD.COTTON = 68.0` is
   unchanged here; the numeric correction is PR #497's (`lib/livePrice.ts`).
   This contract pins that *whatever* the table says is a reference, never a
   quote. Neither change alone is sufficient.
2. **The commodity detail chart still receives the seed price.**
   `components/commodities/CommodityDetailClient.tsx:59` sets
   `displayPrice = hasLivePrice ? price : commodity.price` and `:122-126` feeds
   that to `chartAsset` (rendered by `AssetTerminal`/`AssetPriceChart` at `:602-603`). With this contract the header and every derived figure
   are suppressed, but the chart is still constructed from a seed value. Those
   files are owned by open PR #493 (`lib/commodities/presentation.ts`,
   `show52w`/`pos52w`) and #489 (seed numerics); fixing it here would collide.
3. **`app/api/gurus/route.ts:127,149`** applies the same `price > 0` test to
   `fetchLivePrice` output server-side, so a STATIC commodity can still feed
   seed-derived verdict scores. That file is owned by open PR #494.
4. `data/markets.ts` cotton seed row (`price 82.5`, `high52w 95`, `low52w 72`)
   is unchanged — #489 owns that file.

## Collision record (fresh scan, 2026-12-25T07:22Z)

`gh pr list --state open --limit 60 --json number,files` → 218 `(pr, path)`
rows across 26 open PRs. Files this PR touches:

- `hooks/useLivePrices.ts` — **no open PR touches it**.
- `lib/pricePresentation.ts` — **no open PR touches it**.
- `test/c35.staticReferenceNotObservation.test.ts`,
  `docs/evidence/c35-static-reference-2026-12-25/` — new paths.

Same-area owners, deliberately not touched: #497 and #500 (`lib/livePrice.ts`),
#493 and #489 (`app/commodities/page.tsx`,
`components/commodities/CommodityDetailClient.tsx`, `data/markets.ts`), #494
(`app/api/gurus/route.ts`, crypto surfaces), #495 (bond surfaces).

Migration scan: this PR adds **no** SQL migration. Next candidate number on main
remains 041 (main carries 037–040; #444 still proposes a duplicate 037 and stays
frozen).

## C6 status — NOT done

Merged: no. Deployed: no. Live probe: none. Per C6/C25 this work is
**LOCAL_VERIFIED + pushed branch**, not production-certified; it owes an
exact-head CI run, a merge, a deployed `/api/version` SHA and a positive-control
production probe (the post-fix cotton page must render `—` with a
REFERENCE/STATIC chip, not `$68.00 ⚡ LIVE`).

## Addendum text for the #497 owner (C11: this session may not push to that branch)

> `[coder-5f8a89ab]` Dated addendum 2026-12-25T07:30Z. The committed collision
> record in this PR ("no other open PR touches either changed file") is
> superseded: #500 is open on `lib/livePrice.ts` as well. Separately, the
> provenance defect the auditor raised is being closed by
> `arena/5f8a89ab-rishi-terminal` (C35 static-reference channel split in
> `hooks/useLivePrices.ts` + `lib/pricePresentation.ts`), which is
> complementary to this PR's numeric correction and must land before this one
> can claim the value is "never presented as live". Historical probe evidence
> in this PR is unchanged.
