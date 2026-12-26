# PRR census at baseline `6621d86` — 2026-12-25

Session tag `[coder-96015a86]`. Auditor direction 3 (Step 3): refresh the PRR
baseline and classify every open PR. Data read live from GitHub at 20:0x–20:1xZ
on 2026-12-25; check columns are the PR's latest commit rollup.

## Baseline

`main` = **`6621d86`** (2026-12-25 19:58:45Z, PR **#527** = Actions→Supabase
licence-safe ingest lane, migration **042**). Previous audit baseline `c73d997`
is three production merges behind (`3f7923a` #522 → `434969b` #523 → `6621d86`
#527).

Migration ledger on main: `041` (#516, index strip) and `042` (#527,
licence-safe observations) are **taken**; next reservable number is **`043`**.

**Production is still unverified.** The Vercel check says "Deployment has
completed" for `6621d86`, but no live `/api/version` probe has been run — this
sandbox has no egress to the deployment host, and the repository's own probe
workflow needs an Actions secret this session's credentials cannot write (see
`OWNER-ACTION.md`). `MERGED ≠ DEPLOYED ≠ LIVE`.

## The 25 open PRs

Every row shows the same two systemic failures; they are named once here rather
than repeated 25 times.

- **`Lint, typecheck, test, validate` fails on all 25.** These branches were cut
  before `3f7923a`/`434969b`/`6621d86` and each carries a red job. Not one of
  them can merge without a rebase onto `6621d86` and a fresh run.
- **`Vercel – rishi-terminal`** fails on 24 of 25 (402 `DEPLOYMENT_DISABLED`
  history) and passes on those re-pushed after the account recovered.

| # | state | failing job(s) | disposition |
|---|---|---|---|
| **528** World Bank annual macro | BEHIND, 2 pass | Lint/test, Vercel | **Reconcile with #527** (see below) |
| **526** ECB/Frankfurter FX | BEHIND, 2 pass | Lint/test, Vercel | **Reconcile with #527** (see below) |
| **509** P1 sweep — percent channels, null honesty | BEHIND, 3 pass | Lint/test, Vercel | **CI-only until FD-33**; then rebase, one C8 slot |
| **500** FD-15 CoinGecko same-snapshot | BEHIND, 2 pass | Lint/test, Vercel | **Serialize after #509** (`lib/livePrice.ts` overlap) |
| **495** PR-L bond honesty | **DIRTY**, 4 pass | Lint/test | 6/7 → resolve conflicts, rebase, 1 slot |
| **494** PR-K crypto coherence | **DIRTY**, 3 pass | Lint/test, Vercel | Rebase; after #500 (same snapshot path) |
| **493** PR-J commodity units | **DIRTY**, 4 pass | Lint/test | Rebase; pairs with audit 2(d) |
| **492** PR-I TechnicalIndicators LIVE label | BEHIND, 4 pass | Lint/test | **Directly serves audit 2(a)/(d)** — prioritise |
| **491** PR-H snapshotBatch → `getStockScore()` | BEHIND, 4 pass | Lint/test | Auditor priority: canonical score (direction 3 of the previous round) |
| **490** PR-F batch change/changepct | BEHIND, 4 pass | Lint/test | Serial with #491 (same route) |
| **488** PR-G history unavailable | BEHIND, 4 pass | Lint/test | Serialise with #495 (history routing) |
| **430** UNIVERSE-VERIFIED | **DIRTY**, 4 pass | Lint/test | Founder-adjacent (universe/claims) — hold |
| **421** TANSTACK /stocks table | **DIRTY**, 6 pass | Playwright smoke | Rebase; Playwright red needs a real diagnosis, not a re-run |
| **407** R55 Datalic adoptions | **DIRTY**, 5 pass | Lint/test | Docs-only; fold into a docs sweep |
| **406** A3 dependency licence register | BEHIND, 5 pass | Lint/test | Docs-only; **serves audit direction 4 (licensing register)** |
| **405** A4 unofficial sources | BEHIND, 5 pass | Lint/test | Docs-only; pairs with #406 |
| **390** ENG-2 formula contract | BEHIND, 2 pass | Lint/test, Vercel | Rebase |
| **374** CI-DISPATCH `workflow_dispatch` | BEHIND, 5 pass | Lint/test | Trivially rebase-able; useful for probe lanes |
| **362** R5 advice identifiers | **DIRTY**, 2 pass | Lint/test, Vercel | Rebase |
| **358** FD13 seed residuals | **DIRTY**, 2 pass | Lint/test, Vercel | Interacts with FD-33 — **hold** |
| **357** CHAT-FD8-GATE | BEHIND, 4 pass | Lint/test | Rebase |
| **350** LIVE-UNIVERSE | **DIRTY**, 2 pass | Lint/test, Vercel | Rebase; large |
| **348** ROUTING-SHELLS (a) | **DIRTY**, 2 pass | Lint/test, Vercel | Serial pair with #347 |
| **347** METHODOLOGY-CLEAN (b) | **DIRTY**, 2 pass | Lint/test, Vercel | Serial pair with #348 |

**8 DIRTY, 17 BEHIND, 0 CLEAN.** No open PR can merge as-is. Nothing here is a
collision with this session; the census is the deliverable, not the drains.

## #526 / #528 against #527

Both add a licence-safe reference feed; #527 built the *lane* those feeds should
ride (Actions → Supabase, migration `042`, `probe|store|apply-042` modes,
quarantine-on-failure). They are not duplicates of #527's lane, and #527 is not a
replacement for them: the correct relationship is **#526/#528 become feed
adapters inside #527's lane, not three parallel writers**.

Neither can be rebased blindly: #528 writes macro rows and #526 writes an FX
reference series, so each needs (a) a `feeds` entry in the #527 lane config, (b)
its freshness budget, and (c) an attribution row in the licence register (#406).
Recommendation to the auditor: **do not close either**; convert them to adapters
in two C8 slots after #527's first successful `store` run — which is blocked on
the Actions secrets below.

## Dependency chain this census establishes

`FD-33 ruling` → #509 → #500 → #494 (snapshot path)
`Actions secrets` → #527 store/apply-042 → #526 + #528 adapters → licence register #406/#405
`#492 + #493` → audit 2(a)/(d) label honesty
`#495` → #488 (history routing)

## Not claimed

No PR was rebased, merged or closed by this document. The counts are a snapshot;
they are stale the moment another lane pushes.
