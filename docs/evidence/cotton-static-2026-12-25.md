# COTTON-STATIC — evidence record (C10, Appendix C)

Task token: COTTON-STATIC · PR #497 · branch fix/cotton-static-cents
Audit baseline: main @ cb393e1; rebased onto 451e1e4 (post-#484) at 73e97fc.
All commands run in the isolated worktree; raw output quoted verbatim.

## 1. The defect (independent unit evidence)

ICE Cotton No.2 contract specification (ice.com/products/254): quotes in
"U.S. cents and hundredths of a cent per pound" — 68 cents/lb = $0.68/lb.
`COMMODITY_STATIC_USD.COTTON = 68.0` (comment: "USD per pound (cents)") was
served against the seed row's `$/lb` unit.

## 2. PRE-FIX production probe (recorded before any merge)

```
$ curl -s https://rishi-terminal.vercel.app/api/version
{"sha":"451e1e4e196bb401daada0966e69479a45962fab","now":"2026-12-25T05:25:06.058Z","node":"v24.24.0"}

$ curl -s "https://rishi-terminal.vercel.app/api/prices?symbols=COTTON"
{"COTTON":{"price":68,"change":null,"source":"static-commodities","status":"STATIC","observedAt":null,"lastUpdated":null}}

probe time: 2026-12-25T05:25:08Z — main @ 451e1e4 deployed, COTTON = 68 STATIC.
```

The served value stays STATIC/reference after the fix (honest labelling); only
the magnitude becomes unit-true. It is never presented as a new live quote.

## 3. Fail-first test run (on unfixed main @ cb393e1)

```
$ npx vitest run test/cottonStaticCents.test.ts
     × cotton is 0.68 dollars per pound, never 68 (the ICE quote is 68 cents/lb) 6ms
     ✓ positive control: the other USD rows are dollar-magnitude per their units 0ms
     × the served static price renders < $2 against the seed unit $/lb (cotton market reality) 1ms
  AssertionError: expected 68 to be 0.68 // Object.is equality
  AssertionError: expected 68 to be less than 2
  Test Files  1 failed (1 failed)   — exit 1
```

## 4. Post-fix run (branch @ 73e97fc, rebased onto 451e1e4)

```
$ npx vitest run test/cottonStaticCents.test.ts
 ✓ test/cottonStaticCents.test.ts (3 tests) 3ms
      Tests  3 passed (3)   — exit 0
```

Positive control included: BRENTCRUDE/PLATINUM magnitudes pinned untouched.

## 5. Branch hygiene

```
$ npm run check:branch
branch-check: PASS (fix/cotton-static-cents) — 1 token(s) [COTTON-STATIC], 1 commit(s) audited against cb393e102017
(rebase onto 451e1e4: clean, no conflict; the fix hunk is untouched by #484)

$ git diff --stat origin/main...HEAD
 lib/livePrice.ts               |  7 ++++++-
 test/cottonStaticCents.test.ts | 39 ++++++++++++++++++++++++++++++++++++++
 2 files changed, 45 insertions(+), 1 deletion(-)
```

## 6. Collision record (complete-path sweep, 26 open PRs, 2026-12-25)

`lib/livePrice.ts` was co-touched by open PR #361 (fix/fd15-ref-markets).
RESOLVED this session: #361 triaged and closed (comment 8057074960); its
unique founder-order core salvaged as #498 (salvage/fd15-coingecko-mktcap
@ f7032fe, different hunk of the same file — CoinGecko marketCap, no
overlap with the COTTON static block; both hunks merge independently).
No other open PR or remote arena branch touches either of #497's files.

## 7. DEPLOY_ORDER

None — no migrations. (Migration ledger on prod: 036→040 applied in order.)

## 8. Post-merge live proof plan (C6 — PENDING until executed)

After the governed merge + Vercel production deploy of the merge SHA:

1. `curl -s https://rishi-terminal.vercel.app/api/version` → sha == merge SHA.
2. `curl -s "https://rishi-terminal.vercel.app/api/prices?symbols=COTTON"`
   → `{"price":0.68,...,"status":"STATIC"}` (unit-true, still honestly STATIC).
3. Rendered `/commodities/COTTON` page shows `$0.68` with the reference chip
   (not LIVE), and the 52W bar hidden per #493's contract when the price is
   outside the static range.

Until all three hold: COTTON-STATIC = **UNVERIFIED IN PRODUCTION**, not PASS.
