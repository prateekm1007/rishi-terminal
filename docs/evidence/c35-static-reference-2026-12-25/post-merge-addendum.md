# Post-merge addendum — C35 static-reference channel split

**This file is an addendum. `README.md` in this directory is historical evidence
(recorded 07:30Z) and is not rewritten (C10).**

Session tag: `[coder-5f8a89ab]` · branch `arena/5f8a89ab-rishi-terminal` ·
recorded 2026-12-25T07:45Z UTC.

## Merged

| Item | Value |
|---|---|
| PR | #503 — `fix(C35-STATIC): a STATIC reference value never rides the price observation channel` |
| Branch HEAD | `9d3e4c4` |
| Merge commit (main) | `0c9cbde2de0a1cbcbf82421e5d3c3dc48ac6df5f` |
| Merged at | `2026-12-25T07:38:43Z` |
| Exact-head CI | run `51747614804` — **7/7 pass, zero skipped**: `Lint, typecheck, test, validate` (3m17s), `Docker Space image` (1m59s), `Migrations & RLS invariants` (37s), `Playwright smoke` (2m8s), `Lighthouse gate` (2m12s), `Vercel – rishi-terminal`, `Vercel Preview Comments` |

The earlier code PRs in this lane did not have a run like that: #497 and #500
still show `Lint, typecheck, test, validate` **fail in 18s** with Playwright and
Lighthouse **skipping** (runs `51739111175` / `51739120697`) — the C8 cadence
step runs before `npm ci`, so nothing else is evaluated. #503's run is the first
full-green code run in this lane today.

## Deployed (C6)

| Item | Value |
|---|---|
| Production deployment record | sha `0c9cbde2de0a1cbcbf82421e5d3c3dc48ac6df5f`, environment `Production – rishi-terminal`, created `2026-12-25T07:39:39Z` |
| post-deploy-smoke (fires on `deployment_status`) | run `51749000572`, head sha `0c9cbde…`, **success** |
| Previous production deployment | `de51691…` (06:24:33Z) — the pre-fix build the auditor probed |

## Live / rendered proof — partial, stated as such

The sandbox this session runs in reaches `github.com`, npm and PyPI only. Direct
egress to `rishi-terminal.vercel.app` and `api.vercel.com` fails (curl exit 35),
and the Playwright browser download is blocked, so **no browser probe of the
production page was possible**. What was run instead, against a locally started
production build (`next start`) of exactly the merged code:

```
$ POST /api/prices/batch {"symbols":["COTTON","GOLD"]}   (real route, real build)
wire COTTON        : {"price":68,"change":null,"source":"static-commodities","status":"STATIC","observedAt":null,"lastUpdated":null,"changePercent24h":null}
normalized COTTON  : {"price":null,"referencePrice":68,"change":null,"changePercent24h":null,"volume24h":null,"lastUpdated":null,"status":"STATIC","source":"static-commodities"}
isLive / hasLive   : false / false          (the predicates at app/commodities/page.tsx:248 and CommodityDetailClient.tsx:58)
presentationState  : static | STATIC · STATIC-COMMODITIES
observedCount      : 0                      (page header count, app/commodities/page.tsx:59)
render (price cell): — (REFERENCE chip)     (was: $68.00 ⚡ LIVE)
```

GOLD returned `{"status":"UNAVAILABLE"}` in the same call, so this probe *is* the
C18 upstream-down condition: the reference path is the only one that answered,
and it now fails closed.

**Owner command to finish C6 (needs a browser, i.e. not this sandbox):**

```sh
open https://rishi-terminal.vercel.app/commodities/COTTON
# expect: price "—" with a REFERENCE chip, no "⚡ LIVE", 52W position "—",
#         no From-52W-Low/High and no Cost Margin figure
curl -s https://rishi-terminal.vercel.app/api/version | jq -r .sha
# expect: 0c9cbde2de0a1cbcbf82421e5d3c3dc48ac6df5f
```

The wire is deliberately unchanged (`price: 68, status: STATIC`): the server
label was already honest, the defect was on the client. Changing the wire is
PR #497's file (`lib/livePrice.ts`) and is not this session's to touch (C11).

## Re-baseline of the audit text this session was given

State at `origin/main` = `170b609` (07:14:20Z) → now `0c9cbde` (07:38:43Z),
re-checked with `gh` at 07:45Z:

1. **The audit's baseline is stale.** It records main as `de51691` and calls
   PR #501 "open and unmerged", main "Constitution v3". `gh pr view 501` →
   `state: MERGED`, `mergedAt 2026-12-25T07:14:20Z`, merge commit `170b609`;
   `CONSTITUTION.md` on main is `# CONSTITUTION — Rishi Terminal (v4)` with
   C34–C42. v4 is current policy.
2. **#499 is no longer 5-job green.** `gh pr checks 499` → **7 pass, 0 fail**
   at head `dd6ffa072844`. Its body/base metadata and the missing
   `generation-method.md` digest are still open issues (not verified here).
3. **#489 is CLOSED**, not open. The collision record committed in this
   directory's `README.md` (07:30Z) lists #489 as the owner of
   `data/markets.ts` and the commodity components; that is now out of date for
   #489 only — **#493 remains open** on
   `app/commodities/page.tsx`, `components/commodities/CommodityDetailClient.tsx`
   and `lib/commodities/presentation.ts`, so the chart/`show52w` work stays with
   #493's owner.
4. **#497 / #500 / #493 remain red** for the same reason (cadence gate first,
   everything else skipped) as of 07:45Z. Note the gate is time-based: this
   session's merge at 07:38:43Z is production-relevant, so the next
   production-relevant merge is not permitted before **08:38:43Z**.
5. No migration was added by #503. Next free migration number is still **041**;
   `#444`'s duplicate `037` stays frozen.

## Still open in the cotton lane (not this PR's scope)

1. `COMMODITY_STATIC_USD.COTTON = 68.0` — the number itself; #497's file.
2. `CommodityDetailClient.tsx:59,122-126` — `displayPrice` still falls back to
   the seed price for the chart; #493's files.
3. `app/api/gurus/route.ts:127,149` — the same `price > 0` predicate server-side
   can still turn a STATIC commodity into seed-derived verdict scores; #494's
   file.
4. `data/markets.ts` cotton seed row (`82.5`, `high52w 95`, `low52w 72`).
